# Panduan Deployment Produksi — RFID Attendance System

## 1. Prasyarat
- Node.js 22+ dan Firebase CLI (`npm install -g firebase-tools`).
- Proyek Firebase: `gen-lang-client-0657045896` (paket **Blaze** aktif untuk menjalankan Cloud Functions v2).
- Database Cloud Firestore bernama `ai-studio-1bc35985-ef44-49ea-b961-262d493a76e5`.

## 2. Aktivasi Firebase Authentication
1. Buka **Firebase Console → Authentication → Sign-in method**.
2. Pastikan **Google** aktif (aktif secara bawaan) dan aktifkan **Email/Password** jika ingin menggunakan login email dan kata sandi.
3. Tambahkan akun administrator atau masuk dengan akun utama terverifikasi (`muhtaaza@gmail.com`), lalu kelola admin tambahan dari menu **Pengaturan → Manajemen Akses Administrator**.

## 3. Deploy Backend, Rules, Indexes, & Hosting
```bash
# 1. Login Firebase CLI dan pilih proyek
firebase login
firebase use gen-lang-client-0657045896

# 2. Siapkan environment Cloud Functions (database Firestore + rahasia webhook opsional)
cp functions/.env.example functions/.env
# (Opsional) Isi TELEGRAM_BOT_TOKEN, WEBHOOK_API_KEY, atau WEBHOOK_SIGNING_SECRET di functions/.env

# 3. Install dependensi & build Cloud Functions
npm --prefix functions install
npm --prefix functions run build

# 4. Build aplikasi web produksi
npm run build

# 5. Deploy seluruh infrastruktur Firebase
firebase deploy --only firestore:rules,firestore:indexes,functions,hosting
```

## 4. Provisioning Unit ESP32 + RC522
1. Buka aplikasi web → menu **Perangkat RFID** → klik **Daftarkan Perangkat** (mis. `esp32-gerbang-01`).
2. Klik **Buat Token API**, salin token mentah, lalu klik **Buat secrets.h** untuk mengisi SSID/kata sandi WiFi lokal dan mengunduh `secrets.h`.
3. Simpan `secrets.h` ke folder `firmware/esp32_rfid_attendance/` (file ini diabaikan oleh `.gitignore`).
4. Pasang library `MFRC522` dan `ArduinoJson` v7 di Arduino IDE, lalu upload `esp32_rfid_attendance.ino` ke ESP32 (sudah mendukung **Offline Buffer LittleFS** hingga 500 tap saat WiFi terputus).
5. Pastikan modul RC522 diberi daya **3.3V** (jangan 5V). Detail pinout dan pola feedback LED/buzzer tersedia di `firmware/esp32_rfid_attendance/README.md`.

## 5. Verifikasi Lokal Sebelum Rilis
```bash
# Lint aturan keamanan Firestore
npx eslint firestore.rules

# Jalankan seluruh unit test (rules, validasi, analitik, manajemen, token, backend, ESP32)
npx --yes tsx --test \
  firestore.rules.test.ts \
  src/lib/validation.test.ts \
  src/lib/dashboardAnalytics.test.ts \
  src/lib/managementUtils.test.ts \
  src/lib/deviceToken.test.ts \
  src/lib/esp32Provisioning.test.ts \
  functions/src/lib/backendLogic.test.ts

# Typecheck & produksi build
npm run lint
npm run build
```
