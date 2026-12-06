# Security Specification — RFID Attendance System

## 1. Data Invariants

1. **Zero Unauthenticated Access**: No unauthenticated request may read or write any document across `/admins`, `/users`, `/classes`, `/students`, `/rfid_cards`, `/devices`, `/devices/{deviceId}/logs`, `/device_credentials`, `/attendance`, or `/settings`.
2. **Verified Identity & Strict RBAC**: Administrative mutations and school-wide operational reads require an authenticated, email-verified administrator (`isAdmin()`), verified either via the bootstrapped administrator email (`muhtaaza@gmail.com` with `email_verified == true`) or a trusted `/admins/{uid}` document. Administrators cannot delete their own `/admins/{uid}` document.
3. **PII Isolation**: `/users/{userId}` contains user email and role metadata and is readable only by the document owner (`userId == request.auth.uid`) or a verified administrator. Users cannot self-assign `role: "admin"` or mutate their own `role` field.
4. **Hashed Hardware Credentials (No Admin Keys on ESP32)**:
   - `/device_credentials/{deviceId}` is admin-only in Firestore and stores ONLY the 64-char lowercase hex SHA-256 hash (`tokenHash`) and non-sensitive display prefix (`tokenPrefix`), never the plaintext Bearer token.
   - Cloud Functions (`scanRfid`, `deviceHeartbeat`) validate `X-Device-Id` + `Authorization: Bearer <token>` via `crypto.timingSafeEqual`, enforce `active == true`, and disable browser CORS (`cors: false`) for hardware-only HTTPS calls.
   - Plaintext tokens are shown once upon generation/rotation; deleting a device atomically removes its credential document.
5. **Relational Integrity & Atomicity**:
   - A student document in `/students/{studentId}` MUST reference an existing class in `/classes/{classId}` on create.
   - An RFID card document in `/rfid_cards/{cardUid}` MUST have `uid == cardUid`, match uppercase hexadecimal `^[0-9A-F]{4,32}$`, and reference an existing student (verified via `existsAfter` to support atomic batch creation with `/students/{studentId}`).
   - A device log in `/devices/{deviceId}/logs/{logId}` and credential in `/device_credentials/{deviceId}` MUST verify their parent `/devices/{deviceId}` exists.
   - An attendance record in `/attendance/{attendanceId}` MUST reference existing `/students/{studentId}`, `/classes/{classId}`, and `/devices/{deviceId}` documents.
6. **Temporal Integrity & Immutability**:
   - All `createdAt` fields MUST equal `request.time` on creation and remain immutable on update.
   - All `updatedAt` fields MUST equal `request.time` on create/update.
7. **Strict Schema Enforcement**: Every write is guarded by a standalone `isValid[Entity]` helper enforcing `hasAll`, `hasOnly`, exact types, regex patterns, and `.size()` bounds.

## 2. Adversarial Payloads & Threat Model

| # | Attack Vector | Target Path / Endpoint | Malicious Payload / Context | Expected Result |
|---|---------------|------------------------|-----------------------------|-----------------|
| 1 | Unauthenticated Data Scraping | `/students` (`list`) | `auth: null` | `PERMISSION_DENIED` |
| 2 | Email Spoofing (Unverified Admin) | `/settings/school` (`update`) | `auth: { uid: "u1", token: { email: "muhtaaza@gmail.com", email_verified: false } }` | `PERMISSION_DENIED` |
| 3 | Privilege Escalation on Registration | `/users/u2` (`create`) | `{ uid: "u2", email: "staff@school.id", displayName: "Staff", role: "admin", createdAt: serverTime, updatedAt: serverTime }` | `PERMISSION_DENIED` |
| 4 | Role Self-Elevation on Update | `/users/u2` (`update`) | `{ role: "admin", updatedAt: serverTime }` by `u2` | `PERMISSION_DENIED` |
| 5 | Cross-User PII Read | `/users/u1` (`get`) | `auth: { uid: "u2", email_verified: true }` (non-admin) | `PERMISSION_DENIED` |
| 6 | Shadow Field Injection | `/classes/cls-1` (`create`) | Valid class fields + `{ isVerified: true }` | `PERMISSION_DENIED` |
| 7 | Path Variable ID Poisoning | `/classes/<150-char-invalid-id!>` (`create`) | Valid payload with oversized/symbol document ID | `PERMISSION_DENIED` |
| 8 | Orphaned Student Record | `/students/std-1` (`create`) | Valid student referencing non-existent `classId: "missing-class"` | `PERMISSION_DENIED` |
| 9 | Malformed RFID UID Injection | `/rfid_cards/invalid-uid` (`create`) | `{ uid: "not_hex!!", studentId: "std-1", status: "active", ... }` | `PERMISSION_DENIED` |
| 10 | Client Timestamp Backdating | `/attendance/att-1` (`create`) | `createdAt: Timestamp("2020-01-01T00:00:00Z")` != `request.time` | `PERMISSION_DENIED` |
| 11 | Value Poisoning on Settings | `/settings/school` (`update`) | `{ lateThresholdMinutes: 999999, checkInTime: "99:99" }` | `PERMISSION_DENIED` |
| 12 | Immutable `createdAt` Tampering | `/students/std-1` (`update`) | Mutating `createdAt` during an update alongside `fullName` | `PERMISSION_DENIED` |
| 13 | Plaintext / Non-Hash Credential Write | `/device_credentials/esp32-01` (`create`) | `{ tokenHash: "plain-secret", ... }` (not 64-char lowercase hex SHA-256) | `PERMISSION_DENIED` |
| 14 | Forged or Revoked ESP32 Scan | `POST /scanRfid` | Missing/invalid Bearer token or `active: false` credential | `401 UNAUTHORIZED` |
