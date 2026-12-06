export type ServerAttendanceStatus = 'hadir' | 'terlambat';

export interface SchoolPolicy {
  checkInTime: string;
  checkOutTime: string;
  lateThresholdMinutes: number;
  duplicateScanCooldownSeconds: number;
  timezone: string;
}

export const DEFAULT_SCHOOL_POLICY: SchoolPolicy = {
  checkInTime: '07:00',
  checkOutTime: '14:00',
  lateThresholdMinutes: 15,
  duplicateScanCooldownSeconds: 60,
  timezone: 'Asia/Jakarta',
};

const TIME_HHMM_REGEX = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;

export function getSchoolDateAndTime(
  now: Date,
  timezone: string = DEFAULT_SCHOOL_POLICY.timezone,
): { dateKey: string; timeHHMM: string } {
  const safeTz = isValidTimeZone(timezone)
    ? timezone
    : DEFAULT_SCHOOL_POLICY.timezone;

  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: safeTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

  const parts = formatter.formatToParts(now);
  const pick = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? '00';

  const year = pick('year');
  const month = pick('month');
  const day = pick('day');
  const rawHour = pick('hour');
  const hour = rawHour === '24' ? '00' : rawHour;
  const minute = pick('minute');

  return {
    dateKey: `${year}-${month}-${day}`,
    timeHHMM: `${hour}:${minute}`,
  };
}

function isValidTimeZone(tz: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function evaluateAttendanceStatus(
  scanTimeHHMM: string,
  checkInTimeHHMM: string,
  lateThresholdMinutes: number,
): ServerAttendanceStatus {
  const safeCheckIn = TIME_HHMM_REGEX.test(checkInTimeHHMM)
    ? checkInTimeHHMM
    : DEFAULT_SCHOOL_POLICY.checkInTime;

  const [scanH, scanM] = scanTimeHHMM.split(':').map(Number);
  const [startH, startM] = safeCheckIn.split(':').map(Number);
  const scanMinutes = scanH * 60 + scanM;
  const deadlineMinutes = startH * 60 + startM + Math.max(0, lateThresholdMinutes);

  return scanMinutes <= deadlineMinutes ? 'hadir' : 'terlambat';
}

export function isEligibleForCheckOut(
  scanTimeHHMM: string,
  checkOutTimeHHMM: string,
): boolean {
  if (!TIME_HHMM_REGEX.test(scanTimeHHMM)) return false;
  const safeCheckOut = TIME_HHMM_REGEX.test(checkOutTimeHHMM)
    ? checkOutTimeHHMM
    : DEFAULT_SCHOOL_POLICY.checkOutTime;

  const [scanH, scanM] = scanTimeHHMM.split(':').map(Number);
  const [outH, outM] = safeCheckOut.split(':').map(Number);
  return scanH * 60 + scanM >= outH * 60 + outM;
}

export function evaluateCooldown(
  lastScanMs: number | null,
  nowMs: number,
  cooldownSeconds: number,
): { blocked: boolean; remainingSeconds: number } {
  if (lastScanMs === null || !Number.isFinite(lastScanMs)) {
    return { blocked: false, remainingSeconds: 0 };
  }
  const safeCooldownSec = Math.max(10, cooldownSeconds);
  const elapsedMs = nowMs - lastScanMs;
  const cooldownMs = safeCooldownSec * 1000;

  if (elapsedMs >= 0 && elapsedMs < cooldownMs) {
    return {
      blocked: true,
      remainingSeconds: Math.ceil((cooldownMs - elapsedMs) / 1000),
    };
  }
  return { blocked: false, remainingSeconds: 0 };
}

const MAX_OFFLINE_AGE_MS = 72 * 60 * 60 * 1000; // 72 hours max outage buffer
const MAX_FUTURE_SKEW_MS = 2 * 60 * 1000; // 2 minutes clock skew tolerance
const MIN_VALID_EPOCH_SEC = 1_700_000_000; // Nov 2023 sanity floor (rejects uninitialized RTC)

export function resolveEffectiveScanDate(
  serverNow: Date,
  scannedAtEpochRaw: unknown,
  offlineBuffered: boolean,
): { effectiveDate: Date; usedBufferedTimestamp: boolean } {
  if (!offlineBuffered || typeof scannedAtEpochRaw !== 'number' || !Number.isFinite(scannedAtEpochRaw)) {
    return { effectiveDate: serverNow, usedBufferedTimestamp: false };
  }

  const epochSec = Math.floor(scannedAtEpochRaw);
  if (epochSec < MIN_VALID_EPOCH_SEC) {
    return { effectiveDate: serverNow, usedBufferedTimestamp: false };
  }

  const candidateMs = epochSec * 1000;
  const nowMs = serverNow.getTime();
  if (candidateMs > nowMs + MAX_FUTURE_SKEW_MS || nowMs - candidateMs > MAX_OFFLINE_AGE_MS) {
    return { effectiveDate: serverNow, usedBufferedTimestamp: false };
  }

  return {
    effectiveDate: new Date(candidateMs),
    usedBufferedTimestamp: true,
  };
}

