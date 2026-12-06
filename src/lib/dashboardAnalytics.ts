import type { AttendanceStatus } from '../types/domain';
import { formatLocalDateKey } from './validation';

export interface AnalyticsStudent {
  id: string;
  classId: string;
  active: boolean;
}

export interface AnalyticsClass {
  id: string;
  name: string;
}

export interface AnalyticsAttendanceItem {
  id: string;
  studentId: string;
  studentName: string;
  nis: string;
  classId: string;
  className: string;
  rfidUid: string;
  deviceId: string;
  deviceName: string;
  dateKey: string;
  status: AttendanceStatus;
  scannedAtMs: number;
  checkOutAtMs?: number | null;
  note?: string;
}

export interface DashboardMetrics {
  totalStudents: number;
  totalClasses: number;
  allClassesCount: number;
  presentCount: number;
  lateCount: number;
  excusedCount: number;
  absentCount: number;
  recordedCount: number;
  attendanceRate: number;
}

export interface AttendanceTrendPoint {
  dateKey: string;
  label: string;
  hadir: number;
  terlambat: number;
  belumHadir: number;
  attendanceRate: number;
}

export interface HourlyScanPoint {
  hourLabel: string;
  hadir: number;
  terlambat: number;
  total: number;
}

const SHORT_MONTHS_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
] as const;

export function parseDateKeyToLocalDate(dateKey: string): Date {
  const [yearStr, monthStr, dayStr] = dateKey.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);
  return new Date(year, month - 1, day, 12, 0, 0, 0);
}

export function formatShortDateLabel(dateKey: string): string {
  const date = parseDateKeyToLocalDate(dateKey);
  const day = String(date.getDate()).padStart(2, '0');
  const monthName = SHORT_MONTHS_ID[date.getMonth()] ?? '';
  return `${day} ${monthName}`;
}

export function getTrailingDateKeys(anchorDateKey: string, days = 7): string[] {
  const safeDays = Math.max(1, Math.min(31, days));
  const anchor = parseDateKeyToLocalDate(anchorDateKey);
  const keys: string[] = [];

  for (let offset = safeDays - 1; offset >= 0; offset -= 1) {
    const cursor = new Date(anchor);
    cursor.setDate(anchor.getDate() - offset);
    keys.push(formatLocalDateKey(cursor));
  }
  return keys;
}

function deduplicateStudentDayScans(
  records: readonly AnalyticsAttendanceItem[],
): AnalyticsAttendanceItem[] {
  const byStudent = new Map<string, AnalyticsAttendanceItem>();
  for (const record of records) {
    const existing = byStudent.get(record.studentId);
    // Keep earliest scan of the day as the official arrival status
    if (!existing || record.scannedAtMs < existing.scannedAtMs) {
      byStudent.set(record.studentId, record);
    }
  }
  return Array.from(byStudent.values());
}

export function computeDashboardMetrics(
  students: readonly AnalyticsStudent[],
  classes: readonly AnalyticsClass[],
  dayAttendance: readonly AnalyticsAttendanceItem[],
  selectedClassId: string,
): DashboardMetrics {
  const isAllClasses = selectedClassId === 'all';

  const scopedStudents = students.filter(
    (s) => s.active && (isAllClasses || s.classId === selectedClassId),
  );
  const scopedAttendance = dayAttendance.filter(
    (a) => isAllClasses || a.classId === selectedClassId,
  );

  const uniqueScans = deduplicateStudentDayScans(scopedAttendance);

  let presentCount = 0;
  let lateCount = 0;
  let excusedCount = 0;
  for (const record of uniqueScans) {
    if (record.status === 'hadir') presentCount += 1;
    else if (record.status === 'terlambat') lateCount += 1;
    else if (record.status === 'izin' || record.status === 'sakit') excusedCount += 1;
  }

  const totalStudents = scopedStudents.length;
  const recordedCount = presentCount + lateCount;
  const absentCount = Math.max(0, totalStudents - recordedCount - excusedCount);
  const attendanceRate =
    totalStudents > 0
      ? Math.min(100, Math.round((recordedCount / totalStudents) * 1000) / 10)
      : 0;

  return {
    totalStudents,
    totalClasses: isAllClasses ? classes.length : classes.some((c) => c.id === selectedClassId) ? 1 : 0,
    allClassesCount: classes.length,
    presentCount,
    lateCount,
    excusedCount,
    absentCount,
    recordedCount,
    attendanceRate,
  };
}

export function buildAttendanceTrendSeries(
  rangeAttendance: readonly AnalyticsAttendanceItem[],
  anchorDateKey: string,
  selectedClassId: string,
  totalScopedStudents: number,
  days = 7,
): AttendanceTrendPoint[] {
  const dateKeys = getTrailingDateKeys(anchorDateKey, days);
  const isAllClasses = selectedClassId === 'all';

  const groupedByDate = new Map<string, AnalyticsAttendanceItem[]>();
  for (const key of dateKeys) {
    groupedByDate.set(key, []);
  }

  for (const record of rangeAttendance) {
    if (!isAllClasses && record.classId !== selectedClassId) continue;
    const bucket = groupedByDate.get(record.dateKey);
    if (bucket) {
      bucket.push(record);
    }
  }

  return dateKeys.map((dateKey) => {
    const uniqueScans = deduplicateStudentDayScans(groupedByDate.get(dateKey) ?? []);
    let hadir = 0;
    let terlambat = 0;
    for (const item of uniqueScans) {
      if (item.status === 'hadir') hadir += 1;
      else if (item.status === 'terlambat') terlambat += 1;
    }
    const recorded = hadir + terlambat;
    const belumHadir = Math.max(0, totalScopedStudents - recorded);
    const attendanceRate =
      totalScopedStudents > 0
        ? Math.min(100, Math.round((recorded / totalScopedStudents) * 1000) / 10)
        : 0;

    return {
      dateKey,
      label: formatShortDateLabel(dateKey),
      hadir,
      terlambat,
      belumHadir,
      attendanceRate,
    };
  });
}

export function buildHourlyScanSeries(
  dayAttendance: readonly AnalyticsAttendanceItem[],
  selectedClassId: string,
): HourlyScanPoint[] {
  const isAllClasses = selectedClassId === 'all';
  const filtered = dayAttendance.filter(
    (a) => isAllClasses || a.classId === selectedClassId,
  );

  const buckets = new Map<number, { hadir: number; terlambat: number }>();
  for (let hour = 6; hour <= 12; hour += 1) {
    buckets.set(hour, { hadir: 0, terlambat: 0 });
  }

  for (const record of filtered) {
    if (!Number.isFinite(record.scannedAtMs) || record.scannedAtMs <= 0) continue;
    const hour = new Date(record.scannedAtMs).getHours();
    const existing = buckets.get(hour) ?? { hadir: 0, terlambat: 0 };
    if (record.status === 'hadir') existing.hadir += 1;
    else if (record.status === 'terlambat') existing.terlambat += 1;
    buckets.set(hour, existing);
  }

  return Array.from(buckets.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([hour, counts]) => ({
      hourLabel: `${String(hour).padStart(2, '0')}:00`,
      hadir: counts.hadir,
      terlambat: counts.terlambat,
      total: counts.hadir + counts.terlambat,
    }));
}

export function getRecentAttendanceActivity(
  dayAttendance: readonly AnalyticsAttendanceItem[],
  selectedClassId: string,
  maxItems = 8,
): AnalyticsAttendanceItem[] {
  const isAllClasses = selectedClassId === 'all';
  return dayAttendance
    .filter((a) => isAllClasses || a.classId === selectedClassId)
    .slice()
    .sort((a, b) => b.scannedAtMs - a.scannedAtMs)
    .slice(0, maxItems);
}

export function formatScanClock(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '--:--:--';
  const date = new Date(ms);
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  const ss = String(date.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

export function formatRelativeLastSeen(
  lastSeenMs: number | null,
  nowMs: number = Date.now(),
): string {
  if (lastSeenMs === null || !Number.isFinite(lastSeenMs) || lastSeenMs <= 0) {
    return 'Belum pernah aktif';
  }
  const diffSec = Math.max(0, Math.floor((nowMs - lastSeenMs) / 1000));
  if (diffSec < 60) return 'Baru saja';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} mnt lalu`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours} jam lalu`;
  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays} hari lalu`;
}
