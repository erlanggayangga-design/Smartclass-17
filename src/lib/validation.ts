import type { AttendanceStatus } from '../types/domain';

// Synced verbatim with firebase-blueprint.json & firestore.rules
export const SCHEMA_LIMITS = {
  idMaxLength: 128,
  idPattern: /^[a-zA-Z0-9_-]+$/,
  emailMinLength: 3,
  emailMaxLength: 160,
  emailPattern: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
  displayNameMaxLength: 80,
  classNameMaxLength: 40,
  gradeLevelMaxLength: 20,
  academicYearPattern: /^[0-9]{4}\/[0-9]{4}$/,
  nisMinLength: 4,
  nisMaxLength: 24,
  nisPattern: /^[0-9A-Za-z-]+$/,
  studentNameMinLength: 2,
  studentNameMaxLength: 100,
  guardianNameMaxLength: 80,
  guardianContactMaxLength: 40,
  guardianContactPattern: /^[0-9+\-\s]*$/,
  webhookUrlMaxLength: 256,
  rfidUidMinLength: 4,
  rfidUidMaxLength: 32,
  rfidUidPattern: /^[0-9A-F]{4,32}$/,
  timeHHMMPattern: /^([01][0-9]|2[0-3]):[0-5][0-9]$/,
  dateKeyPattern: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
  lateThresholdMin: 0,
  lateThresholdMax: 180,
  cooldownMinSeconds: 10,
  cooldownMaxSeconds: 3600,
} as const;

export const BOOTSTRAPPED_ADMIN_EMAIL = 'muhtaaza@gmail.com';

export interface LoginValidationErrors {
  email?: string;
  password?: string;
}

export function validateLoginForm(email: string, password: string): LoginValidationErrors {
  const errors: LoginValidationErrors = {};
  const trimmedEmail = email.trim();

  if (!trimmedEmail) {
    errors.email = 'Alamat email wajib diisi.';
  } else if (
    trimmedEmail.length < SCHEMA_LIMITS.emailMinLength ||
    trimmedEmail.length > SCHEMA_LIMITS.emailMaxLength ||
    !SCHEMA_LIMITS.emailPattern.test(trimmedEmail)
  ) {
    errors.email = 'Format alamat email tidak valid.';
  }

  if (!password) {
    errors.password = 'Kata sandi wajib diisi.';
  } else if (password.length < 6) {
    errors.password = 'Kata sandi minimal 6 karakter.';
  }

  return errors;
}

export function normalizeRfidUid(rawUid: string): string {
  return rawUid.replace(/[\s:-]/g, '').toUpperCase();
}

export function isValidRfidUid(rawUid: string): boolean {
  const normalized = normalizeRfidUid(rawUid);
  return (
    normalized.length >= SCHEMA_LIMITS.rfidUidMinLength &&
    normalized.length <= SCHEMA_LIMITS.rfidUidMaxLength &&
    SCHEMA_LIMITS.rfidUidPattern.test(normalized)
  );
}

export function isValidNis(nis: string): boolean {
  const trimmed = nis.trim();
  return (
    trimmed.length >= SCHEMA_LIMITS.nisMinLength &&
    trimmed.length <= SCHEMA_LIMITS.nisMaxLength &&
    SCHEMA_LIMITS.nisPattern.test(trimmed)
  );
}

export function formatLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function computeAttendanceStatus(
  scanTimeHHMM: string,
  checkInTimeHHMM: string,
  lateThresholdMinutes: number,
): AttendanceStatus {
  if (
    !SCHEMA_LIMITS.timeHHMMPattern.test(scanTimeHHMM) ||
    !SCHEMA_LIMITS.timeHHMMPattern.test(checkInTimeHHMM)
  ) {
    throw new Error('Format waktu harus HH:MM (24 jam).');
  }

  const [scanH, scanM] = scanTimeHHMM.split(':').map(Number);
  const [startH, startM] = checkInTimeHHMM.split(':').map(Number);

  const scanMinutes = scanH * 60 + scanM;
  const deadlineMinutes = startH * 60 + startM + Math.max(0, lateThresholdMinutes);

  return scanMinutes <= deadlineMinutes ? 'hadir' : 'terlambat';
}

export function isWithinDuplicateCooldown(
  lastScanTimestampMs: number | null,
  currentScanTimestampMs: number,
  cooldownSeconds: number,
): boolean {
  if (lastScanTimestampMs === null) return false;
  const elapsedMs = currentScanTimestampMs - lastScanTimestampMs;
  return elapsedMs >= 0 && elapsedMs < cooldownSeconds * 1000;
}

export function isBootstrappedAdminEmail(
  email: string | null | undefined,
  emailVerified: boolean | undefined,
): boolean {
  if (!email || !emailVerified) return false;
  return email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL;
}
