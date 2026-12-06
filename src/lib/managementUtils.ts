import type {
  AttendanceStatus,
  CardStatus,
  DeviceStatus,
  Student,
  WebhookProvider,
} from '../types/domain';
import type { AnalyticsAttendanceItem } from './dashboardAnalytics';
import { formatScanClock } from './dashboardAnalytics';
import {
  isValidNis,
  isValidRfidUid,
  normalizeRfidUid,
  SCHEMA_LIMITS,
} from './validation';

// ---------------------------------------------------------------------------
// 1. Form Validation Helpers (Synced verbatim with firebase-blueprint.json)
// ---------------------------------------------------------------------------

export interface ClassFormInput {
  name: string;
  gradeLevel: string;
  academicYear: string;
  homeroomTeacher: string;
}

export function validateClassForm(
  input: ClassFormInput,
): Partial<Record<keyof ClassFormInput, string>> {
  const errors: Partial<Record<keyof ClassFormInput, string>> = {};
  const name = input.name.trim();
  const grade = input.gradeLevel.trim();
  const year = input.academicYear.trim();
  const teacher = input.homeroomTeacher.trim();

  if (!name) errors.name = 'Nama kelas wajib diisi.';
  else if (name.length > SCHEMA_LIMITS.classNameMaxLength) {
    errors.name = `Maksimal ${SCHEMA_LIMITS.classNameMaxLength} karakter.`;
  }

  if (!grade) errors.gradeLevel = 'Tingkat kelas wajib diisi.';
  else if (grade.length > SCHEMA_LIMITS.gradeLevelMaxLength) {
    errors.gradeLevel = `Maksimal ${SCHEMA_LIMITS.gradeLevelMaxLength} karakter.`;
  }

  if (!year) errors.academicYear = 'Tahun ajaran wajib diisi.';
  else if (!SCHEMA_LIMITS.academicYearPattern.test(year)) {
    errors.academicYear = 'Gunakan format YYYY/YYYY (contoh: 2026/2027).';
  }

  if (!teacher) errors.homeroomTeacher = 'Nama wali kelas wajib diisi.';
  else if (teacher.length > 80) {
    errors.homeroomTeacher = 'Maksimal 80 karakter.';
  }

  return errors;
}

export interface StudentFormInput {
  nis: string;
  fullName: string;
  classId: string;
  rfidUid: string;
  cardStatus: CardStatus;
  active: boolean;
  guardianName?: string;
  guardianContact?: string;
}

export function validateStudentForm(
  input: StudentFormInput,
): Partial<Record<keyof StudentFormInput, string>> {
  const errors: Partial<Record<keyof StudentFormInput, string>> = {};
  const nis = input.nis.trim();
  const fullName = input.fullName.trim();
  const normalizedUid = normalizeRfidUid(input.rfidUid);
  const guardianName = (input.guardianName ?? '').trim();
  const guardianContact = (input.guardianContact ?? '').trim();

  if (!nis) errors.nis = 'NIS wajib diisi.';
  else if (!isValidNis(nis)) {
    errors.nis = 'NIS harus 4–24 karakter huruf, angka, atau tanda hubung.';
  }

  if (!fullName) errors.fullName = 'Nama lengkap siswa wajib diisi.';
  else if (fullName.length < SCHEMA_LIMITS.studentNameMinLength) {
    errors.fullName = `Minimal ${SCHEMA_LIMITS.studentNameMinLength} karakter.`;
  } else if (fullName.length > SCHEMA_LIMITS.studentNameMaxLength) {
    errors.fullName = `Maksimal ${SCHEMA_LIMITS.studentNameMaxLength} karakter.`;
  }

  if (!input.classId) errors.classId = 'Kelas wajib dipilih.';

  if (!normalizedUid) errors.rfidUid = 'UID kartu RFID wajib diisi.';
  else if (!isValidRfidUid(normalizedUid)) {
    errors.rfidUid = 'UID harus berupa 4–32 digit heksadesimal (0-9, A-F).';
  }

  if (guardianName.length > SCHEMA_LIMITS.guardianNameMaxLength) {
    errors.guardianName = `Maksimal ${SCHEMA_LIMITS.guardianNameMaxLength} karakter.`;
  }

  if (guardianContact.length > SCHEMA_LIMITS.guardianContactMaxLength) {
    errors.guardianContact = `Maksimal ${SCHEMA_LIMITS.guardianContactMaxLength} karakter.`;
  } else if (
    guardianContact &&
    !SCHEMA_LIMITS.guardianContactPattern.test(guardianContact)
  ) {
    errors.guardianContact =
      'Gunakan angka, tanda +, tanda hubung (-), atau spasi (contoh: 6281234567890 atau Chat ID Telegram).';
  }

  return errors;
}

export function validateReplaceCardInput(
  currentRfidUid: string,
  newRfidUidRaw: string,
): string | null {
  const currentNormalized = normalizeRfidUid(currentRfidUid);
  const nextNormalized = normalizeRfidUid(newRfidUidRaw);

  if (!nextNormalized) {
    return 'UID kartu RFID pengganti wajib diisi.';
  }
  if (!isValidRfidUid(nextNormalized)) {
    return 'UID baru harus berupa 4–32 digit heksadesimal (0-9, A-F).';
  }
  if (nextNormalized === currentNormalized) {
    return 'UID kartu pengganti harus berbeda dari UID kartu yang hilang.';
  }
  return null;
}

export function isSafePublicHttpsWebhookUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > SCHEMA_LIMITS.webhookUrlMaxLength) {
    return false;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }

  if (parsed.protocol !== 'https:') return false;
  if (parsed.username || parsed.password) return false;

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || !host.includes('.')) return false;

  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    return false;
  }

  // Block IPv4 loopback, link-local, metadata, and RFC-1918 private ranges
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const octets = ipv4Match.slice(1).map((n) => Number.parseInt(n, 10));
    if (octets.some((n) => n < 0 || n > 255)) return false;
    const [a, b] = octets;
    if (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127)
    ) {
      return false;
    }
  }

  // Block IPv6 loopback/private/link-local literals
  if (host.includes(':')) return false;

  return true;
}

export interface DeviceFormInput {
  deviceId: string;
  name: string;
  location: string;
  firmwareVersion: string;
  status: DeviceStatus;
}

export function normalizeDeviceId(raw: string): string {
  return raw.trim().replace(/\s+/g, '-');
}

export function validateDeviceForm(
  input: DeviceFormInput,
): Partial<Record<keyof DeviceFormInput, string>> {
  const errors: Partial<Record<keyof DeviceFormInput, string>> = {};
  const deviceId = normalizeDeviceId(input.deviceId);
  const name = input.name.trim();
  const location = input.location.trim();
  const fw = input.firmwareVersion.trim();

  if (!deviceId) errors.deviceId = 'Device ID wajib diisi.';
  else if (
    deviceId.length < 3 ||
    deviceId.length > 64 ||
    !SCHEMA_LIMITS.idPattern.test(deviceId)
  ) {
    errors.deviceId =
      'Device ID harus 3–64 karakter (huruf, angka, tanda hubung, atau garis bawah).';
  }

  if (!name) errors.name = 'Nama perangkat wajib diisi.';
  else if (name.length < 2 || name.length > 64) {
    errors.name = 'Nama perangkat harus 2–64 karakter.';
  }

  if (!location) errors.location = 'Lokasi perangkat wajib diisi.';
  else if (location.length < 2 || location.length > 80) {
    errors.location = 'Lokasi perangkat harus 2–80 karakter.';
  }

  if (!fw) errors.firmwareVersion = 'Versi firmware wajib diisi.';
  else if (fw.length > 24) {
    errors.firmwareVersion = 'Versi firmware maksimal 24 karakter.';
  }

  return errors;
}

export interface SchoolSettingsFormInput {
  schoolName: string;
  academicYear: string;
  checkInTime: string;
  checkOutTime?: string;
  lateThresholdMinutes: number;
  duplicateScanCooldownSeconds: number;
  timezone: string;
  webhookEnabled?: boolean;
  webhookProvider?: WebhookProvider;
  webhookUrl?: string;
  webhookNotifyOnCheckIn?: boolean;
  webhookNotifyOnCheckOut?: boolean;
}

export function validateSchoolSettingsForm(
  input: SchoolSettingsFormInput,
): Partial<Record<keyof SchoolSettingsFormInput, string>> {
  const errors: Partial<Record<keyof SchoolSettingsFormInput, string>> = {};
  const schoolName = input.schoolName.trim();
  const academicYear = input.academicYear.trim();
  const checkInTime = input.checkInTime.trim();
  const checkOutTime = (input.checkOutTime ?? '').trim();
  const timezone = input.timezone.trim();
  const webhookProvider = input.webhookProvider ?? 'generic';
  const webhookUrl = (input.webhookUrl ?? '').trim();

  if (!schoolName) errors.schoolName = 'Nama sekolah wajib diisi.';
  else if (schoolName.length < 2 || schoolName.length > 100) {
    errors.schoolName = 'Nama sekolah harus 2–100 karakter.';
  }

  if (!SCHEMA_LIMITS.academicYearPattern.test(academicYear)) {
    errors.academicYear = 'Gunakan format YYYY/YYYY (contoh: 2026/2027).';
  }

  if (!SCHEMA_LIMITS.timeHHMMPattern.test(checkInTime)) {
    errors.checkInTime = 'Gunakan format 24 jam HH:MM (contoh: 07:00).';
  }

  if (checkOutTime && !SCHEMA_LIMITS.timeHHMMPattern.test(checkOutTime)) {
    errors.checkOutTime = 'Gunakan format 24 jam HH:MM (contoh: 14:00).';
  }

  if (
    !Number.isInteger(input.lateThresholdMinutes) ||
    input.lateThresholdMinutes < SCHEMA_LIMITS.lateThresholdMin ||
    input.lateThresholdMinutes > SCHEMA_LIMITS.lateThresholdMax
  ) {
    errors.lateThresholdMinutes = `Batas keterlambatan harus antara ${SCHEMA_LIMITS.lateThresholdMin}–${SCHEMA_LIMITS.lateThresholdMax} menit.`;
  }

  if (
    !Number.isInteger(input.duplicateScanCooldownSeconds) ||
    input.duplicateScanCooldownSeconds < SCHEMA_LIMITS.cooldownMinSeconds ||
    input.duplicateScanCooldownSeconds > SCHEMA_LIMITS.cooldownMaxSeconds
  ) {
    errors.duplicateScanCooldownSeconds = `Jeda duplikasi harus antara ${SCHEMA_LIMITS.cooldownMinSeconds}–${SCHEMA_LIMITS.cooldownMaxSeconds} detik.`;
  }

  if (timezone.length < 3 || timezone.length > 64) {
    errors.timezone = 'Zona waktu tidak valid.';
  }

  if (input.webhookEnabled && webhookProvider !== 'telegram') {
    if (!webhookUrl) {
      errors.webhookUrl =
        'URL Webhook HTTPS wajib diisi saat notifikasi Generic/WhatsApp aktif.';
    } else if (!isSafePublicHttpsWebhookUrl(webhookUrl)) {
      errors.webhookUrl =
        'Gunakan URL publik HTTPS yang valid (bukan localhost atau IP jaringan lokal).';
    }
  } else if (webhookUrl && !isSafePublicHttpsWebhookUrl(webhookUrl)) {
    errors.webhookUrl =
      'Gunakan URL publik HTTPS yang valid (bukan localhost atau IP jaringan lokal).';
  }

  return errors;
}

// ---------------------------------------------------------------------------
// 2. Search, Filter & Deterministic Pagination
// ---------------------------------------------------------------------------

export interface PaginationResult<T> {
  items: T[];
  page: number;
  totalPages: number;
  totalItems: number;
  startIndex: number;
  endIndex: number;
}

export function filterAndPaginateStudents(
  students: readonly Student[],
  searchQuery: string,
  classIdFilter: string,
  cardStatusFilter: 'all' | CardStatus,
  page: number,
  pageSize = 10,
): PaginationResult<Student> {
  const q = searchQuery.trim().toLowerCase();

  const filtered = students.filter((student) => {
    if (classIdFilter !== 'all' && student.classId !== classIdFilter) return false;
    if (cardStatusFilter !== 'all' && student.cardStatus !== cardStatusFilter) {
      return false;
    }
    if (!q) return true;
    return (
      student.fullName.toLowerCase().includes(q) ||
      student.nis.toLowerCase().includes(q) ||
      student.rfidUid.toLowerCase().includes(q) ||
      student.className.toLowerCase().includes(q)
    );
  });

  const safePageSize = Math.max(1, pageSize);
  const totalItems = filtered.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / safePageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const offset = (safePage - 1) * safePageSize;
  const items = filtered.slice(offset, offset + safePageSize);

  return {
    items,
    page: safePage,
    totalPages,
    totalItems,
    startIndex: totalItems === 0 ? 0 : offset + 1,
    endIndex: Math.min(offset + safePageSize, totalItems),
  };
}

// ---------------------------------------------------------------------------
// 3. Attendance Roster Merge (Hadir + Terlambat + Belum Hadir) & CSV Export
// ---------------------------------------------------------------------------

export interface AttendanceRosterRow {
  rowKey: string;
  recordId: string | null;
  studentId: string;
  nis: string;
  studentName: string;
  classId: string;
  className: string;
  rfidUid: string;
  deviceName: string;
  dateKey: string;
  status: AttendanceStatus;
  scannedAtMs: number | null;
  checkOutAtMs: number | null;
  note: string;
}

export function buildDailyAttendanceRoster(
  students: readonly Student[],
  dayRecords: readonly AnalyticsAttendanceItem[],
  dateKey: string,
  classIdFilter: string,
  statusFilter: 'all' | AttendanceStatus,
  searchQuery: string,
): AttendanceRosterRow[] {
  const isAllClasses = classIdFilter === 'all';
  const q = searchQuery.trim().toLowerCase();

  const scannedByStudent = new Map<string, AnalyticsAttendanceItem>();
  for (const record of dayRecords) {
    if (!isAllClasses && record.classId !== classIdFilter) continue;
    const existing = scannedByStudent.get(record.studentId);
    if (!existing || record.scannedAtMs < existing.scannedAtMs) {
      scannedByStudent.set(record.studentId, record);
    }
  }

  const rows: AttendanceRosterRow[] = [];
  const seenStudentIds = new Set<string>();

  // 1. Add all recorded attendance items (hadir, terlambat, izin, sakit)
  for (const record of scannedByStudent.values()) {
    seenStudentIds.add(record.studentId);
    rows.push({
      rowKey: record.id,
      recordId: record.id,
      studentId: record.studentId,
      nis: record.nis,
      studentName: record.studentName,
      classId: record.classId,
      className: record.className,
      rfidUid: record.rfidUid,
      deviceName: record.deviceName,
      dateKey: record.dateKey,
      status: record.status,
      scannedAtMs: record.scannedAtMs,
      checkOutAtMs: record.checkOutAtMs ?? null,
      note: record.note ?? '',
    });
  }

  // 2. Append active students who have no record yet as `belum_hadir`
  for (const student of students) {
    if (!student.active) continue;
    if (!isAllClasses && student.classId !== classIdFilter) continue;
    if (seenStudentIds.has(student.id)) continue;

    rows.push({
      rowKey: `absent-${student.id}`,
      recordId: null,
      studentId: student.id,
      nis: student.nis,
      studentName: student.fullName,
      classId: student.classId,
      className: student.className,
      rfidUid: student.rfidUid,
      deviceName: '-',
      dateKey,
      status: 'belum_hadir',
      scannedAtMs: null,
      checkOutAtMs: null,
      note: '',
    });
  }

  // Filter by status & search query, then sort (recorded newest first, then belum_hadir by name)
  return rows
    .filter((row) => {
      if (statusFilter !== 'all' && row.status !== statusFilter) return false;
      if (!q) return true;
      return (
        row.studentName.toLowerCase().includes(q) ||
        row.nis.toLowerCase().includes(q) ||
        row.className.toLowerCase().includes(q) ||
        row.rfidUid.toLowerCase().includes(q) ||
        row.note.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      if (a.scannedAtMs !== null && b.scannedAtMs !== null) {
        return b.scannedAtMs - a.scannedAtMs;
      }
      if (a.scannedAtMs !== null) return -1;
      if (b.scannedAtMs !== null) return 1;
      return a.studentName.localeCompare(b.studentName, 'id-ID');
    });
}

export function escapeCsvCell(value: string): string {
  // Prevent CSV formula injection while conforming to RFC-4180
  const neutralized = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  if (/[",\n\r]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

export const STATUS_LABEL_MAP: Record<AttendanceStatus, string> = {
  hadir: 'Hadir',
  terlambat: 'Terlambat',
  izin: 'Izin',
  sakit: 'Sakit',
  belum_hadir: 'Belum Hadir',
};

export function buildAttendanceCsv(rows: readonly AttendanceRosterRow[]): string {
  const headers = [
    'Tanggal',
    'NIS',
    'Nama Siswa',
    'Kelas',
    'RFID UID',
    'Status',
    'Waktu Masuk',
    'Waktu Pulang',
    'Catatan',
    'Perangkat',
  ];

  const lines = [headers.map(escapeCsvCell).join(',')];

  for (const row of rows) {
    const checkInLabel = row.scannedAtMs !== null ? formatScanClock(row.scannedAtMs) : '-';
    const checkOutLabel =
      row.checkOutAtMs !== null ? formatScanClock(row.checkOutAtMs) : '-';
    const cells = [
      row.dateKey,
      row.nis,
      row.studentName,
      row.className,
      row.rfidUid,
      STATUS_LABEL_MAP[row.status],
      checkInLabel,
      checkOutLabel,
      row.note || '-',
      row.deviceName,
    ];
    lines.push(cells.map(escapeCsvCell).join(','));
  }

  // Include UTF-8 BOM for clean Excel compatibility
  return `\uFEFF${lines.join('\r\n')}`;
}
