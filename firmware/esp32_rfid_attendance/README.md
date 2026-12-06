# Firmware ESP32 + RFID RC522 — RFID Attendance System

Folder ini berisi firmware produksi Arduino C++ untuk terminal absensi siswa berbasis **ESP32** dan pembaca kartu **MFRC522 (13.56 MHz)** yang terhubung langsung ke **Firebase Cloud Functions v2** melalui HTTPS (TLS terverifikasi).

## 1. Kebutuhan Hardware

- 1× **ESP32 DevKit v1** (WiFi 2.4 GHz)
- 1× **Modul RFID RC522 (13.56 MHz)** + kartu/tag MIFARE Classic 1K / NTAG
- 3× LED indikator (Hijau, Kuning, Merah) + 3× resistor 220 Ω
- 1× Buzzer 3.3V (aktif atau pasif)
- Kabel jumper & catu daya USB 5V stabil

## 2. Diagram Koneksi Pin (Wiring)

> **PERINGATAN DAYA:** Modul RC522 **WAJIB** menggunakan pin **3.3V** ESP32. Jangan pernah menghubungkan RC522 ke pin 5V karena dapat merusak chip MFRC522 secara permanen.

| Pin RC522 | Pin ESP32 | Fungsi |
|---|---|---|
| `3.3V` | `3V3` | Daya 3.3V |
| `GND` | `GND` | Ground |
| `SDA (SS)` | `GPIO 5` | SPI Chip Select |
| `SCK` | `GPIO 18` | SPI Clock |
| `MOSI` | `GPIO 23` | SPI Master Out |
| `MISO` | `GPIO 19` | SPI Master In |
| `RST` | `GPIO 22` | Reset Reader |
| `IRQ` | *(Tidak dipakai)* | — |

| Komponen Feedback | Pin ESP32 | Indikasi |
|---|---|---|
| LED Hijau (+) | `GPIO 25` | Hadir tepat waktu / WiFi terhubung |
| LED Kuning (+) | `GPIO 26` | Terlambat / Scan ganda / Proses kirim |
| LED Merah (+) | `GPIO 27` | Kartu ditolak / Error jaringan / Auth gagal |
| Buzzer (+) | `GPIO 33` | Nada feedback audio |

## 3. Library Arduino IDE yang Diperlukan

Pasang library berikut melalui **Arduino IDE → Library Manager** (atau `platformio.ini`):

1. **Board Package**: `esp32` by Espressif Systems (v3.x / v2.0.14+)
2. **MFRC522** by GithubCommunity (v1.4.11+)
3. **ArduinoJson** by Benoit Blanchon (v7.x)

Library `WiFi`, `WiFiClientSecure`, `HTTPClient`, `LittleFS`, `time`, dan `SPI` sudah tersedia bawaan pada paket board ESP32.

## 4. Langkah Konfigurasi & Flashing

1. Deploy Cloud Functions terlebih dahulu (`firebase deploy --only functions`).
2. Masuk ke dashboard web **RFID Attendance System** → buka menu **Perangkat RFID**.
3. Daftarkan perangkat (misalnya `esp32-gerbang-01`), lalu klik **Buat Token API** dan salin token mentahnya.
4. Klik tombol **Konfigurasi ESP32 (`secrets.h`)** pada perangkat yang sama untuk mengunduh file `secrets.h` siap pakai, **atau** salin `secrets.example.h` menjadi `secrets.h` di folder ini dan isi `WIFI_SSID`, `WIFI_PASSWORD`, `DEVICE_ID`, `DEVICE_API_TOKEN`, dan URL Cloud Functions.
5. Buka `esp32_rfid_attendance.ino` di Arduino IDE, pilih board **ESP32 Dev Module** (pastikan skema partisi memiliki LittleFS / Default 4MB with spiffs), lalu **Upload**.
6. Buka **Serial Monitor (115200 baud)** untuk memantau koneksi WiFi, sinkronisasi SNTP, antrean buffer offline, dan log pemindaian kartu secara realtime.

## 5. Pemetaan Respons Server & Feedback Fisik

| HTTP Status & Kode | Arti | LED | Buzzer |
|---|---|---|---|
| `201` `ATTENDANCE_RECORDED` (`hadir`) / `200` `CHECKOUT_RECORDED` | Siswa tercatat **Hadir** atau **Pulang** | Hijau 1.0 dtk | 1× beep pendek cerah |
| `201` `ATTENDANCE_RECORDED` (`terlambat`) | Siswa tercatat **Terlambat** | Kuning 1.2 dtk | 2× beep sedang |
| *(WiFi putus / server 5xx)* | Tap aman disimpan di **Offline Buffer LittleFS** (otomatis sync saat online) | Hijau + Kuning 0.9 dtk | 2× beep naik (1600 → 2200 Hz) |
| `409` `DUPLICATE_SCAN` / `200` `ALREADY_RECORDED` | Kartu sudah dipindai / masih cooldown | Kuning kedip 2× | 2× beep cepat |
| `404` `CARD_NOT_FOUND` / `403` `CARD_INACTIVE` | Kartu belum terdaftar / hilang / nonaktif | Merah 1.3 dtk | 1× beep panjang rendah |
| `401` `UNAUTHORIZED` / Buffer penuh | Token salah/nonaktif atau memori buffer penuh (500 entri) | Merah 1.3 dtk | 1× beep panjang rendah |

## 6. Prinsip Keamanan & Reliabilitas Firmware

- **Tanpa Kunci Admin SDK**: ESP32 tidak pernah menyimpan kredensial Firebase Admin SDK atau Service Account.
- **Autentikasi Token Perangkat**: Hanya menggunakan Bearer token per perangkat yang dapat dirotasi atau dinonaktifkan kapan saja dari dashboard.
- **Verifikasi TLS Penuh**: Menggunakan `GTS_ROOT_R1_CA` pada `WiFiClientSecure` untuk mencegah serangan *Man-in-the-Middle* (tidak menggunakan `setInsecure()`).
- **Isolasi Rahasia**: `secrets.h` otomatis diabaikan oleh `.gitignore`.
