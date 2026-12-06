export interface Esp32SecretsInput {
  wifiSsid: string;
  wifiPassword: string;
  deviceId: string;
  deviceToken: string;
  firmwareVersion: string;
  scanRfidUrl: string;
  heartbeatUrl: string;
}

export interface PinoutRow {
  modulePin: string;
  esp32Pin: string;
  purpose: string;
  warning?: string;
}

export interface FeedbackPatternRow {
  event: string;
  led: string;
  buzzer: string;
  httpCode: string;
}

export const DEFAULT_FUNCTIONS_REGION = 'asia-southeast1';

export const ESP32_RC522_PINOUT: readonly PinoutRow[] = [
  {
    modulePin: 'RC522 3.3V',
    esp32Pin: '3V3',
    purpose: 'Catu daya reader',
    warning: 'Wajib 3.3V (jangan 5V)',
  },
  { modulePin: 'RC522 GND', esp32Pin: 'GND', purpose: 'Ground' },
  { modulePin: 'RC522 SDA (SS)', esp32Pin: 'GPIO 5', purpose: 'SPI Chip Select' },
  { modulePin: 'RC522 SCK', esp32Pin: 'GPIO 18', purpose: 'SPI Clock' },
  { modulePin: 'RC522 MOSI', esp32Pin: 'GPIO 23', purpose: 'SPI Master Out' },
  { modulePin: 'RC522 MISO', esp32Pin: 'GPIO 19', purpose: 'SPI Master In' },
  { modulePin: 'RC522 RST', esp32Pin: 'GPIO 22', purpose: 'Reset modul RC522' },
  { modulePin: 'LED Hijau (+)', esp32Pin: 'GPIO 25', purpose: 'Status Hadir' },
  { modulePin: 'LED Kuning (+)', esp32Pin: 'GPIO 26', purpose: 'Terlambat / Duplikat' },
  { modulePin: 'LED Merah (+)', esp32Pin: 'GPIO 27', purpose: 'Ditolak / Error' },
  { modulePin: 'Buzzer (+)', esp32Pin: 'GPIO 33', purpose: 'Feedback audio' },
];

export const ESP32_FEEDBACK_PATTERNS: readonly FeedbackPatternRow[] = [
  {
    event: 'Hadir / Pulang tercatat',
    httpCode: '201 / 200 CHECKOUT',
    led: 'Hijau (1.0 dtk)',
    buzzer: '1× beep pendek (2400 Hz)',
  },
  {
    event: 'Terlambat',
    httpCode: '201 ATTENDANCE_RECORDED',
    led: 'Kuning (1.2 dtk)',
    buzzer: '2× beep sedang (1800 Hz)',
  },
  {
    event: 'Tersimpan di Buffer Offline',
    httpCode: 'WiFi Putus / LittleFS',
    led: 'Hijau + Kuning (0.9 dtk)',
    buzzer: '2× beep naik (1600 → 2200 Hz)',
  },
  {
    event: 'Duplikat / Sudah absen',
    httpCode: '409 / 200',
    led: 'Kuning kedip 2×',
    buzzer: '2× beep cepat (1400 Hz)',
  },
  {
    event: 'Kartu ditolak / Error',
    httpCode: '401 / 403 / 404',
    led: 'Merah (1.3 dtk)',
    buzzer: '1× beep panjang (900 Hz)',
  },
];

export function buildCloudFunctionUrls(
  projectId: string,
  region: string = DEFAULT_FUNCTIONS_REGION,
): { scanRfidUrl: string; heartbeatUrl: string } {
  const safeProject = projectId.trim();
  const safeRegion = region.trim() || DEFAULT_FUNCTIONS_REGION;
  const base = `https://${safeRegion}-${safeProject}.cloudfunctions.net`;
  return {
    scanRfidUrl: `${base}/scanRfid`,
    heartbeatUrl: `${base}/deviceHeartbeat`,
  };
}

export function escapeCppStringLiteral(raw: string): string {
  return raw
    .replace(/[\r\n\0]/g, '')
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"');
}

export function isValidHttpsEndpoint(url: string): boolean {
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'https:' && parsed.hostname.length > 0;
  } catch {
    return false;
  }
}

export function generateEsp32SecretsHeader(input: Esp32SecretsInput): string {
  const wifiSsid = escapeCppStringLiteral(
    input.wifiSsid.trim() || 'NAMA_WIFI_SEKOLAH',
  );
  const wifiPassword = escapeCppStringLiteral(
    input.wifiPassword || 'PASSWORD_WIFI_SEKOLAH',
  );
  const deviceId = escapeCppStringLiteral(input.deviceId.trim());
  const deviceToken = escapeCppStringLiteral(
    input.deviceToken.trim() || 'rfid_dev_GANTI_DENGAN_TOKEN_PERANGKAT',
  );
  const firmwareVersion = escapeCppStringLiteral(
    input.firmwareVersion.trim() || '1.0.0',
  );
  const scanRfidUrl = escapeCppStringLiteral(input.scanRfidUrl.trim());
  const heartbeatUrl = escapeCppStringLiteral(input.heartbeatUrl.trim());

  return [
    '#ifndef SECRETS_H',
    '#define SECRETS_H',
    '',
    '// Dibuat otomatis dari RFID Attendance System untuk perangkat ESP32 + RC522.',
    '// Simpan file ini sebagai "secrets.h" di folder firmware/esp32_rfid_attendance/.',
    '// JANGAN unggah file ini ke repositori publik.',
    '',
    `static const char* WIFI_SSID = "${wifiSsid}";`,
    `static const char* WIFI_PASSWORD = "${wifiPassword}";`,
    '',
    `static const char* DEVICE_ID = "${deviceId}";`,
    `static const char* DEVICE_API_TOKEN = "${deviceToken}";`,
    `static const char* FIRMWARE_VERSION = "${firmwareVersion}";`,
    '',
    `static const char* SCAN_RFID_URL = "${scanRfidUrl}";`,
    `static const char* HEARTBEAT_URL = "${heartbeatUrl}";`,
    '',
    '#endif // SECRETS_H',
    '',
  ].join('\n');
}
