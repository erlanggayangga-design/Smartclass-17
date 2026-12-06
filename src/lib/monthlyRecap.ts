import type { Student } from '../types/domain';
import type { AnalyticsAttendanceItem } from './dashboardAnalytics';
import { escapeCsvCell } from './managementUtils';

export interface MonthBounds {
  monthKey: string;
  startDateKey: string;
  endDateKey: string;
  daysInMonth: number;
  label: string;
}

export interface MonthlyStudentRecapRow {
  studentId: string;
  nis: string;
  studentName: string;
  classId: string;
  className: string;
  hadir: number;
  terlambat: number;
  izin: number;
  sakit: number;
  alpha: number;
  checkOutCount: number;
  activeSchoolDays: number;
  attendanceRate: number;
}

export interface MonthlyRecapSummary {
  monthKey: string;
  monthLabel: string;
  activeSchoolDays: number;
  holidayCount: number;
  totalStudents: number;
  totalHadir: number;
  totalTerlambat: number;
  totalIzin: number;
  totalSakit: number;
  totalAlpha: number;
  averageAttendanceRate: number;
  rows: MonthlyStudentRecapRow[];
}

const FULL_MONTHS_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
] as const;

export function getMonthDateBounds(monthKey: string): MonthBounds {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey.trim());
  const now = new Date();
  const year = match ? Number(match[1]) : now.getFullYear();
  const month = match ? Number(match[2]) : now.getMonth() + 1;
  const safeMonth = Math.min(12, Math.max(1, month));
  const normalizedKey = `${year}-${String(safeMonth).padStart(2, '0')}`;
  const daysInMonth = new Date(year, safeMonth, 0).getDate();
  const monthName = FULL_MONTHS_ID[safeMonth - 1] ?? '';

  return {
    monthKey: normalizedKey,
    startDateKey: `${normalizedKey}-01`,
    endDateKey: `${normalizedKey}-${String(daysInMonth).padStart(2, '0')}`,
    daysInMonth,
    label: `${monthName} ${year}`,
  };
}

export function buildMonthlyClassRecap(
  students: readonly Student[],
  monthRecords: readonly AnalyticsAttendanceItem[],
  monthKey: string,
  classIdFilter: string,
  holidayDateKeys: ReadonlySet<string> | readonly string[] = [],
): MonthlyRecapSummary {
  const bounds = getMonthDateBounds(monthKey);
  const isAllClasses = classIdFilter === 'all';
  const monthPrefix = `${bounds.monthKey}-`;

  const holidaySet = new Set<string>();
  for (const key of holidayDateKeys) {
    if (key.startsWith(monthPrefix)) {
      holidaySet.add(key);
    }
  }

  // Distinct active school days across the entire month excluding registered holidays
  const activeDates = new Set<string>();
  const dedupedByStudentDay = new Map<string, AnalyticsAttendanceItem>();

  for (const record of monthRecords) {
    if (!record.dateKey.startsWith(monthPrefix)) continue;
    if (
      !holidaySet.has(record.dateKey) &&
      (record.status === 'hadir' ||
        record.status === 'terlambat' ||
        record.status === 'izin' ||
        record.status === 'sakit')
    ) {
      activeDates.add(record.dateKey);
    }

    if (!isAllClasses && record.classId !== classIdFilter) continue;

    const key = `${record.studentId}__${record.dateKey}`;
    const existing = dedupedByStudentDay.get(key);
    if (!existing || record.scannedAtMs < existing.scannedAtMs) {
      dedupedByStudentDay.set(key, record);
    }
  }

  const activeSchoolDays = activeDates.size;

  // Group deduplicated records per student
  const recordsByStudent = new Map<string, AnalyticsAttendanceItem[]>();
  for (const record of dedupedByStudentDay.values()) {
    const list = recordsByStudent.get(record.studentId) ?? [];
    list.push(record);
    recordsByStudent.set(record.studentId, list);
  }

  const scopedStudents = students
    .filter((s) => s.active && (isAllClasses || s.classId === classIdFilter))
    .slice()
    .sort((a, b) => {
      const classCmp = a.className.localeCompare(b.className, 'id-ID');
      if (classCmp !== 0) return classCmp;
      return a.fullName.localeCompare(b.fullName, 'id-ID');
    });

  let totalHadir = 0;
  let totalTerlambat = 0;
  let totalIzin = 0;
  let totalSakit = 0;
  let totalAlpha = 0;

  const rows: MonthlyStudentRecapRow[] = scopedStudents.map((student) => {
    const studentRecords = recordsByStudent.get(student.id) ?? [];
    let hadir = 0;
    let terlambat = 0;
    let izin = 0;
    let sakit = 0;
    let checkOutCount = 0;

    let accountedNonHolidayDays = 0;

    for (const rec of studentRecords) {
      if (rec.status === 'hadir') hadir += 1;
      else if (rec.status === 'terlambat') terlambat += 1;
      else if (rec.status === 'izin') izin += 1;
      else if (rec.status === 'sakit') sakit += 1;

      if (!holidaySet.has(rec.dateKey)) {
        accountedNonHolidayDays += 1;
      }

      if (rec.checkOutAtMs && rec.checkOutAtMs > 0) {
        checkOutCount += 1;
      }
    }

    const alpha = Math.max(0, activeSchoolDays - accountedNonHolidayDays);
    const attendedDays = hadir + terlambat;
    const attendanceRate =
      activeSchoolDays > 0
        ? Math.min(100, Math.round((attendedDays / activeSchoolDays) * 1000) / 10)
        : 0;

    totalHadir += hadir;
    totalTerlambat += terlambat;
    totalIzin += izin;
    totalSakit += sakit;
    totalAlpha += alpha;

    return {
      studentId: student.id,
      nis: student.nis,
      studentName: student.fullName,
      classId: student.classId,
      className: student.className,
      hadir,
      terlambat,
      izin,
      sakit,
      alpha,
      checkOutCount,
      activeSchoolDays,
      attendanceRate,
    };
  });

  const totalPossible = rows.length * activeSchoolDays;
  const averageAttendanceRate =
    totalPossible > 0
      ? Math.min(
          100,
          Math.round(((totalHadir + totalTerlambat) / totalPossible) * 1000) / 10,
        )
      : 0;

  return {
    monthKey: bounds.monthKey,
    monthLabel: bounds.label,
    activeSchoolDays,
    holidayCount: holidaySet.size,
    totalStudents: rows.length,
    totalHadir,
    totalTerlambat,
    totalIzin,
    totalSakit,
    totalAlpha,
    averageAttendanceRate,
    rows,
  };
}

export function buildMonthlyRecapCsv(summary: MonthlyRecapSummary): string {
  const headers = [
    'Bulan',
    'NIS',
    'Nama Siswa',
    'Kelas',
    'Hadir',
    'Terlambat',
    'Izin',
    'Sakit',
    'Alpha',
    'Pulang Tercatat',
    'Hari Efektif',
    'Kehadiran (%)',
  ];

  const lines = [headers.map(escapeCsvCell).join(',')];

  for (const row of summary.rows) {
    const cells = [
      summary.monthLabel,
      row.nis,
      row.studentName,
      row.className,
      String(row.hadir),
      String(row.terlambat),
      String(row.izin),
      String(row.sakit),
      String(row.alpha),
      String(row.checkOutCount),
      String(row.activeSchoolDays),
      `${row.attendanceRate.toFixed(1)}%`,
    ];
    lines.push(cells.map(escapeCsvCell).join(','));
  }

  return `\uFEFF${lines.join('\r\n')}`;
}
