/**
 * RFID Attendance System — ESP32 + RC522 (13.56 MHz) Firmware
 *
 * Arsitektur keamanan & reliabilitas:
 * - Tidak menyimpan Firebase Admin SDK atau Service Account key.
 * - Mengautentikasi setiap permintaan HTTPS ke Firebase Cloud Functions
 *   menggunakan header `X-Device-Id` dan `Authorization: Bearer <DEVICE_API_TOKEN>`.
 * - Memverifikasi sertifikat TLS server melalui Google Trust Services Root R1 CA.
 * - Offline Buffer (LittleFS): saat WiFi atau server tidak dapat dijangkau,
 *   hasil tap disimpan ke flash internal (/offline_queue.jsonl, maks 500 entri)
 *   beserta stempel waktu SNTP UTC dan otomatis disinkronkan ulang saat online.
 * - Menerapkan debounce lokal (3.5 detik) + cooldown server-side di Cloud Functions.
 */

#include <Arduino.h>
#include <ArduinoJson.h>
#include <HTTPClient.h>
#include <LittleFS.h>
#include <MFRC522.h>
#include <SPI.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <time.h>

#include "root_ca.h"
#include "secrets.h"

// -----------------------------------------------------------------------------
// Konfigurasi Pin Hardware (ESP32 DevKit v1 + RC522 3.3V)
// -----------------------------------------------------------------------------
static constexpr uint8_t PIN_RC522_SS   = 5;   // SDA / CS
static constexpr uint8_t PIN_RC522_RST  = 22;  // RST
static constexpr uint8_t PIN_LED_GREEN  = 25;  // Hadir tepat waktu / Check-out
static constexpr uint8_t PIN_LED_YELLOW = 26;  // Terlambat / duplikat / buffer offline / menyambung WiFi
static constexpr uint8_t PIN_LED_RED    = 27;  // Ditolak / kartu tidak dikenal / error
static constexpr uint8_t PIN_BUZZER     = 33;  // Active/passive buzzer

// -----------------------------------------------------------------------------
// Parameter Waktu, Buffer Offline & Reliabilitas
// -----------------------------------------------------------------------------
static constexpr uint32_t HEARTBEAT_INTERVAL_MS    = 60000UL;  // 60 detik
static constexpr uint32_t WIFI_RETRY_INTERVAL_MS   = 10000UL;  // 10 detik
static constexpr uint32_t OFFLINE_SYNC_INTERVAL_MS = 5000UL;   // 5 detik jeda drain antrean offline
static constexpr uint32_t LOCAL_DUPLICATE_GUARD_MS = 3500UL;   // 3.5 detik anti-tap berulang
static constexpr uint16_t HTTP_TIMEOUT_MS          = 10000;    // 10 detik
static constexpr uint16_t MAX_OFFLINE_QUEUE_SIZE   = 500;      // Kapasitas maksimal antrean flash
static constexpr uint8_t  MAX_SYNC_PER_CYCLE       = 5;        // Maksimal kirim per siklus loop
static constexpr time_t   MIN_VALID_NTP_EPOCH      = 1700000000L;

static const char* OFFLINE_QUEUE_PATH     = "/offline_queue.jsonl";
static const char* OFFLINE_QUEUE_TMP_PATH = "/offline_queue.tmp";

MFRC522 rfid(PIN_RC522_SS, PIN_RC522_RST);

String lastCardUid = "";
unsigned long lastCardReadMs = 0;
unsigned long lastHeartbeatMs = 0;
unsigned long lastWifiAttemptMs = 0;
unsigned long lastOfflineSyncMs = 0;
bool initialHeartbeatSent = false;
bool littleFsReady = false;
bool ntpConfigured = false;
uint16_t pendingOfflineCount = 0;

// -----------------------------------------------------------------------------
// Utilitas Feedback Hardware (LED & Buzzer)
// -----------------------------------------------------------------------------
void setLeds(bool green, bool yellow, bool red) {
  digitalWrite(PIN_LED_GREEN, green ? HIGH : LOW);
  digitalWrite(PIN_LED_YELLOW, yellow ? HIGH : LOW);
  digitalWrite(PIN_LED_RED, red ? HIGH : LOW);
}

void beep(uint16_t frequencyHz, uint16_t durationMs) {
  tone(PIN_BUZZER, frequencyHz, durationMs);
  delay(durationMs + 25);
  noTone(PIN_BUZZER);
}

void feedbackPresent() {
  setLeds(true, false, false);
  beep(2400, 120);
  delay(900);
  setLeds(false, false, false);
}

void feedbackLate() {
  setLeds(false, true, false);
  beep(1800, 110);
  delay(70);
  beep(1800, 110);
  delay(950);
  setLeds(false, false, false);
}

void feedbackBuffered() {
  // Hijau + Kuning menyala bersamaan dengan 2 nada naik: tap aman tersimpan di buffer offline
  setLeds(true, true, false);
  beep(1600, 80);
  delay(45);
  beep(2200, 100);
  delay(750);
  setLeds(false, false, false);
}

void feedbackDuplicate() {
  for (int i = 0; i < 2; i++) {
    setLeds(false, true, false);
    beep(1400, 75);
    setLeds(false, false, false);
    delay(90);
  }
}

void feedbackRejected() {
  setLeds(false, false, true);
  beep(900, 420);
  delay(900);
  setLeds(false, false, false);
}

// -----------------------------------------------------------------------------
// Sinkronisasi Waktu SNTP (UTC Epoch untuk Timestamp Tap Offline)
// -----------------------------------------------------------------------------
void syncNtpIfNeeded() {
  if (ntpConfigured || WiFi.status() != WL_CONNECTED) {
    return;
  }
  configTime(0, 0, "pool.ntp.org", "time.google.com", "id.pool.ntp.org");
  ntpConfigured = true;
  Serial.println("[NTP] Sinkronisasi waktu UTC diaktifkan.");
}

uint64_t getCurrentValidEpochSec() {
  time_t nowSec = time(nullptr);
  if (nowSec >= MIN_VALID_NTP_EPOCH) {
    return static_cast<uint64_t>(nowSec);
  }
  return 0;
}

// -----------------------------------------------------------------------------
// Offline Buffer Persisten di Memori Flash (LittleFS JSON Lines)
// -----------------------------------------------------------------------------
uint16_t recountOfflineQueue() {
  if (!littleFsReady || !LittleFS.exists(OFFLINE_QUEUE_PATH)) {
    return 0;
  }
  File file = LittleFS.open(OFFLINE_QUEUE_PATH, FILE_READ);
  if (!file) {
    return 0;
  }
  uint16_t count = 0;
  while (file.available()) {
    String line = file.readStringUntil('\n');
    line.trim();
    if (line.length() > 0) {
      count++;
    }
  }
  file.close();
  return count;
}

void initOfflineStorage() {
  littleFsReady = LittleFS.begin(true);
  if (!littleFsReady) {
    Serial.println("[Buffer] PERINGATAN: LittleFS gagal diinisialisasi. Mode buffer offline nonaktif.");
    return;
  }
  pendingOfflineCount = recountOfflineQueue();
  Serial.printf("[Buffer] LittleFS siap. Antrean offline tersimpan: %u entri.\n", pendingOfflineCount);
}

bool enqueueOfflineScan(const String& rfidUid, uint64_t epochSec) {
  if (!littleFsReady) {
    Serial.println("[Buffer] LittleFS tidak tersedia, gagal menyimpan tap offline.");
    return false;
  }

  if (pendingOfflineCount >= MAX_OFFLINE_QUEUE_SIZE) {
    Serial.printf("[Buffer] Antrean penuh (%u/%u). Tap ditolak.\n",
                  pendingOfflineCount, MAX_OFFLINE_QUEUE_SIZE);
    return false;
  }

  File file = LittleFS.open(OFFLINE_QUEUE_PATH, FILE_APPEND);
  if (!file) {
    Serial.println("[Buffer] Gagal membuka file antrean offline.");
    return false;
  }

  JsonDocument entry;
  entry["u"] = rfidUid;
  entry["t"] = epochSec;

  String line;
  serializeJson(entry, line);
  file.println(line);
  file.close();

  pendingOfflineCount++;
  Serial.printf("[Buffer] Tap %s disimpan offline (epoch=%llu, total antrean=%u).\n",
                rfidUid.c_str(),
                static_cast<unsigned long long>(epochSec),
                pendingOfflineCount);
  return true;
}

// -----------------------------------------------------------------------------
// Manajemen Koneksi WiFi Non-Blocking
// -----------------------------------------------------------------------------
void connectWifiBlockingInitial() {
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);

  Serial.printf("[WiFi] Menghubungkan ke %s", WIFI_SSID);
  unsigned long startMs = millis();
  bool blink = false;

  while (WiFi.status() != WL_CONNECTED && (millis() - startMs) < 15000UL) {
    blink = !blink;
    setLeds(false, blink, false);
    Serial.print('.');
    delay(350);
  }
  Serial.println();

  if (WiFi.status() == WL_CONNECTED) {
    setLeds(true, false, false);
    Serial.printf("[WiFi] Terhubung! IP: %s | RSSI: %d dBm\n",
                  WiFi.localIP().toString().c_str(), WiFi.RSSI());
    syncNtpIfNeeded();
    beep(2200, 80);
    delay(300);
    setLeds(false, false, false);
  } else {
    setLeds(false, true, false);
    Serial.println("[WiFi] Belum terhubung saat boot. Mode offline buffer siap menerima tap.");
    delay(500);
    setLeds(false, false, false);
  }
}

bool ensureWifiConnected() {
  if (WiFi.status() == WL_CONNECTED) {
    syncNtpIfNeeded();
    return true;
  }

  unsigned long now = millis();
  if (now - lastWifiAttemptMs >= WIFI_RETRY_INTERVAL_MS) {
    lastWifiAttemptMs = now;
    Serial.println("[WiFi] Koneksi terputus, mencoba reconnect...");
    WiFi.disconnect(false, false);
    WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  }
  return false;
}

// -----------------------------------------------------------------------------
// Utilitas HTTPS POST Terautentikasi ke Firebase Cloud Functions
// -----------------------------------------------------------------------------
int postAuthenticatedJson(const char* url, const String& payload, String& responseBody) {
  WiFiClientSecure client;
  client.setCACert(GTS_ROOT_R1_CA);

  HTTPClient http;
  http.setTimeout(HTTP_TIMEOUT_MS);
  if (!http.begin(client, url)) {
    Serial.println("[HTTP] Gagal menginisialisasi koneksi TLS.");
    return -1;
  }

  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Device-Id", DEVICE_ID);
  http.addHeader("Authorization", String("Bearer ") + DEVICE_API_TOKEN);

  int statusCode = http.POST(payload);
  if (statusCode > 0) {
    responseBody = http.getString();
  } else {
    responseBody = http.errorToString(statusCode);
  }

  http.end();
  return statusCode;
}

// -----------------------------------------------------------------------------
// Sinkronisasi Otomatis Antrean Offline saat WiFi Kembali Online
// -----------------------------------------------------------------------------
void flushOfflineQueueBatch() {
  if (!littleFsReady || pendingOfflineCount == 0 || WiFi.status() != WL_CONNECTED) {
    return;
  }
  if (!LittleFS.exists(OFFLINE_QUEUE_PATH)) {
    pendingOfflineCount = 0;
    return;
  }

  File src = LittleFS.open(OFFLINE_QUEUE_PATH, FILE_READ);
  if (!src) {
    return;
  }

  File dst = LittleFS.open(OFFLINE_QUEUE_TMP_PATH, FILE_WRITE);
  if (!dst) {
    src.close();
    return;
  }

  uint8_t processed = 0;
  uint16_t remaining = 0;
  bool networkFailed = false;

  while (src.available()) {
    String line = src.readStringUntil('\n');
    line.trim();
    if (line.length() == 0) {
      continue;
    }

    if (networkFailed || processed >= MAX_SYNC_PER_CYCLE) {
      dst.println(line);
      remaining++;
      continue;
    }

    JsonDocument entry;
    if (deserializeJson(entry, line)) {
      // Buang baris rusak agar tidak menyumbat antrean
      continue;
    }

    const char* uid = entry["u"] | "";
    uint64_t epochSec = entry["t"] | 0ULL;
    if (strlen(uid) < 4) {
      continue;
    }

    JsonDocument reqDoc;
    reqDoc["rfidUid"] = uid;
    reqDoc["offlineBuffered"] = true;
    if (epochSec >= static_cast<uint64_t>(MIN_VALID_NTP_EPOCH)) {
      reqDoc["scannedAtEpoch"] = epochSec;
    }

    String payload;
    serializeJson(reqDoc, payload);

    String responseBody;
    int httpCode = postAuthenticatedJson(SCAN_RFID_URL, payload, responseBody);
    processed++;

    if (httpCode <= 0 || httpCode >= 500) {
      // Masih gagal jaringan / server error: simpan kembali & hentikan siklus ini
      Serial.printf("[Buffer] Sync %s tertunda (%d). Akan dicoba lagi.\n", uid, httpCode);
      dst.println(line);
      remaining++;
      networkFailed = true;
    } else {
      Serial.printf("[Buffer] Sync %s selesai (HTTP %d).\n", uid, httpCode);
    }
  }

  src.close();
  dst.close();

  LittleFS.remove(OFFLINE_QUEUE_PATH);
  if (remaining > 0) {
    LittleFS.rename(OFFLINE_QUEUE_TMP_PATH, OFFLINE_QUEUE_PATH);
  } else {
    LittleFS.remove(OFFLINE_QUEUE_TMP_PATH);
  }

  pendingOfflineCount = remaining;
  lastOfflineSyncMs = millis();

  if (remaining == 0 && processed > 0) {
    Serial.println("[Buffer] Seluruh antrean tap offline berhasil disinkronkan ke server.");
  }
}

// -----------------------------------------------------------------------------
// Heartbeat Perangkat (/deviceHeartbeat)
// -----------------------------------------------------------------------------
void sendHeartbeat() {
  if (!ensureWifiConnected()) {
    return;
  }

  JsonDocument reqDoc;
  reqDoc["firmwareVersion"] = FIRMWARE_VERSION;

  String payload;
  serializeJson(reqDoc, payload);

  String responseBody;
  int httpCode = postAuthenticatedJson(HEARTBEAT_URL, payload, responseBody);
  lastHeartbeatMs = millis();

  if (httpCode == 200) {
    initialHeartbeatSent = true;
    Serial.printf("[Heartbeat] OK (200) | Antrean offline: %u -> %s\n",
                  pendingOfflineCount, responseBody.c_str());
  } else {
    Serial.printf("[Heartbeat] Gagal (%d): %s\n", httpCode, responseBody.c_str());
  }
}

// -----------------------------------------------------------------------------
// Pembacaan & Pengiriman Scan Kartu RFID (/scanRfid)
// -----------------------------------------------------------------------------
String readCardUidHex() {
  String uid = "";
  uid.reserve(rfid.uid.size * 2);
  char hexBuf[3];
  for (byte i = 0; i < rfid.uid.size; i++) {
    snprintf(hexBuf, sizeof(hexBuf), "%02X", rfid.uid.uidByte[i]);
    uid += hexBuf;
  }
  return uid;
}

void processRfidScan(const String& rfidUid) {
  Serial.printf("[RFID] Kartu terdeteksi: %s\n", rfidUid.c_str());
  uint64_t tapEpoch = getCurrentValidEpochSec();

  if (!ensureWifiConnected()) {
    Serial.println("[RFID] WiFi offline — menyimpan tap ke buffer LittleFS.");
    if (enqueueOfflineScan(rfidUid, tapEpoch)) {
      feedbackBuffered();
    } else {
      feedbackRejected();
    }
    return;
  }

  // Indikasi sedang mengirim ke server
  setLeds(false, true, false);

  JsonDocument reqDoc;
  reqDoc["rfidUid"] = rfidUid;

  String payload;
  serializeJson(reqDoc, payload);

  String responseBody;
  int httpCode = postAuthenticatedJson(SCAN_RFID_URL, payload, responseBody);
  Serial.printf("[HTTP] POST /scanRfid -> %d | %s\n", httpCode, responseBody.c_str());

  // Jika jaringan putus di tengah request atau server 5xx, simpan otomatis ke offline buffer
  if (httpCode <= 0 || httpCode >= 500) {
    Serial.println("[RFID] Server tidak terjangkau — fallback ke buffer LittleFS.");
    if (enqueueOfflineScan(rfidUid, tapEpoch)) {
      feedbackBuffered();
    } else {
      feedbackRejected();
    }
    return;
  }

  JsonDocument resDoc;
  DeserializationError parseErr = deserializeJson(resDoc, responseBody);
  if (parseErr) {
    Serial.printf("[JSON] Gagal parsing respons: %s\n", parseErr.c_str());
    feedbackRejected();
    return;
  }

  const char* code = resDoc["code"] | "";
  const char* status = resDoc["status"] | "";
  const char* studentName = resDoc["studentName"] | "Siswa";
  const char* message = resDoc["message"] | "";

  if (httpCode == 201 && strcmp(code, "ATTENDANCE_RECORDED") == 0) {
    Serial.printf("[Absensi] %s tercatat %s.\n", studentName, status);
    if (strcmp(status, "terlambat") == 0) {
      feedbackLate();
    } else {
      feedbackPresent();
    }
    return;
  }

  if (httpCode == 200 && strcmp(code, "CHECKOUT_RECORDED") == 0) {
    Serial.printf("[Absensi] %s tercatat pulang.\n", studentName);
    feedbackPresent();
    return;
  }

  if (httpCode == 200 && strcmp(code, "ALREADY_RECORDED") == 0) {
    Serial.printf("[Absensi] %s sudah absen hari ini (%s).\n", studentName, status);
    feedbackDuplicate();
    return;
  }

  if (httpCode == 409 && strcmp(code, "DUPLICATE_SCAN") == 0) {
    int waitSec = resDoc["remainingSeconds"] | 0;
    Serial.printf("[Absensi] Scan duplikat (%s). Tunggu %d detik.\n", studentName, waitSec);
    feedbackDuplicate();
    return;
  }

  Serial.printf("[Absensi] Ditolak (%d / %s): %s\n", httpCode, code, message);
  feedbackRejected();
}

// -----------------------------------------------------------------------------
// Lifecycle Arduino
// -----------------------------------------------------------------------------
void setup() {
  Serial.begin(115200);
  delay(200);
  Serial.println("\n=== RFID Attendance System (ESP32 + RC522 + Offline Buffer) ===");
  Serial.printf("Device ID: %s | Firmware: v%s\n", DEVICE_ID, FIRMWARE_VERSION);

  pinMode(PIN_LED_GREEN, OUTPUT);
  pinMode(PIN_LED_YELLOW, OUTPUT);
  pinMode(PIN_LED_RED, OUTPUT);
  pinMode(PIN_BUZZER, OUTPUT);
  setLeds(false, false, false);

  initOfflineStorage();

  SPI.begin();
  rfid.PCD_Init();
  delay(50);

  byte version = rfid.PCD_ReadRegister(MFRC522::VersionReg);
  if (version == 0x00 || version == 0xFF) {
    Serial.println("[RC522] PERINGATAN: Modul RC522 tidak terdeteksi! Periksa kabel SPI & daya 3.3V.");
    feedbackRejected();
  } else {
    Serial.printf("[RC522] Siap (Firmware Reader: 0x%02X)\n", version);
  }

  connectWifiBlockingInitial();
  if (WiFi.status() == WL_CONNECTED) {
    sendHeartbeat();
    flushOfflineQueueBatch();
  }
}

void loop() {
  unsigned long now = millis();

  // 1. Pastikan WiFi tetap terhubung, kirim heartbeat, dan sinkronkan buffer offline
  if (ensureWifiConnected()) {
    if (!initialHeartbeatSent || (now - lastHeartbeatMs >= HEARTBEAT_INTERVAL_MS)) {
      sendHeartbeat();
    }
    if (pendingOfflineCount > 0 && (now - lastOfflineSyncMs >= OFFLINE_SYNC_INTERVAL_MS)) {
      flushOfflineQueueBatch();
    }
  }

  // 2. Polling kartu RFID 13.56 MHz pada modul RC522
  if (!rfid.PICC_IsNewCardPresent() || !rfid.PICC_ReadCardSerial()) {
    delay(25);
    return;
  }

  String uidHex = readCardUidHex();
  rfid.PICC_HaltA();
  rfid.PCD_StopCrypto1();

  if (uidHex.length() < 4) {
    return;
  }

  // 3. Debounce lokal agar kartu yang tetap menempel tidak membanjiri API/buffer
  if (uidHex == lastCardUid && (now - lastCardReadMs) < LOCAL_DUPLICATE_GUARD_MS) {
    Serial.printf("[RFID] Debounce lokal aktif untuk UID %s.\n", uidHex.c_str());
    return;
  }

  lastCardUid = uidHex;
  lastCardReadMs = now;

  processRfidScan(uidHex);
}
