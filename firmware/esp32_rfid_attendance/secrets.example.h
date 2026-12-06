#ifndef SECRETS_H
#define SECRETS_H

// Salin file ini menjadi "secrets.h" (file secrets.h diabaikan oleh .gitignore)
// atau unduh otomatis dari halaman "Perangkat RFID" di dashboard web.
// PENTING: Jangan pernah menanamkan Firebase Admin SDK key atau Service Account di ESP32.

// 1. Kredensial WiFi Sekolah (2.4 GHz)
static const char* WIFI_SSID = "NAMA_WIFI_SEKOLAH";
static const char* WIFI_PASSWORD = "PASSWORD_WIFI_SEKOLAH";

// 2. Identitas & Token API Perangkat (diterbitkan dari halaman Perangkat RFID)
static const char* DEVICE_ID = "esp32-gerbang-01";
static const char* DEVICE_API_TOKEN = "rfid_dev_GANTI_DENGAN_TOKEN_DARI_DASHBOARD";
static const char* FIRMWARE_VERSION = "1.0.0";

// 3. Endpoint Firebase Cloud Functions v2 (region asia-southeast1)
static const char* SCAN_RFID_URL =
    "https://asia-southeast1-gen-lang-client-0657045896.cloudfunctions.net/scanRfid";
static const char* HEARTBEAT_URL =
    "https://asia-southeast1-gen-lang-client-0657045896.cloudfunctions.net/deviceHeartbeat";

#endif // SECRETS_H
