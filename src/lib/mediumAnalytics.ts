import type { HolidayCategory, SchoolClass, Student } from '../types/domain';
import {
  getTrailingDateKeys,
  type AnalyticsAttendanceItem,
} from './dashboardAnalytics';

export const HOLIDAY_CATEGORY_LABEL: Record<HolidayCategory, string> = {
  nasional: 'Libur Nasional',
  sekolah: 'Libur Sekolah',
  ujian: 'Hari Ujian / Khusus',
};

export interface HolidayFormInput {
  dateKey: string;
  name: string;
  category: HolidayCategory;
}

export function validateHolidayForm(
  input: HolidayFormInput,
): Partial<Record<keyof HolidayFormInput, string>> {
  const errors: Partial<Record<keyof HolidayFormInput, string>> = {};
  const dateKey = input.dateKey.trim();
  const name = input.name.trim();

  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
    errors.dateKey = 'Tanggal wajib diisi (format YYYY-MM-DD).';
  }
  if (!name) {
    errors.name = 'Nama hari libur wajib diisi.';
  } else if (name.length < 2 || name.length > 80) {
    errors.name = 'Nama hari libur harus 2–80 karakter.';
  }
  if (!['nasional', 'sekolah', 'ujian'].includes(input.category)) {
    errors.category = 'Kategori hari libur tidak valid.';
  }

  return errors;
}

export interface ClassBreakdownRow {
  classId: string;
  className: string;
  homeroomTeacher: string;
  totalStudents: number;
  presentCount: number;
  lateCount: number;
  excusedCount: number;
  absentCount: number;
  attendanceRate: number;
}

export function buildClassBreakdown(
  classes: readonly SchoolClass[],
  students: readonly Student[],
  dayAttendance: readonly AnalyticsAttendanceItem[],
): ClassBreakdownRow[] {
  const activeByClass = new Map<string, number>();
  for (const st of students) {
    if (!st.active) continue;
    activeByClass.set(st.classId, (activeByClass.get(st.classId) ?? 0) + 1);
  }

  // Deduplicate earliest scan per student on that day
  const dedupedByStudent = new Map<string, AnalyticsAttendanceItem>();
  for (const rec of dayAttendance) {
    const existing = dedupedByStudent.get(rec.studentId);
    if (!existing || rec.scannedAtMs < existing.scannedAtMs) {
      dedupedByStudent.set(rec.studentId, rec);
    }
  }

  const statsByClass = new Map<
    string,
    { present: number; late: number; excused: number }
  >();
  for (const rec of dedupedByStudent.values()) {
    const entry = statsByClass.get(rec.classId) ?? {
      present: 0,
      late: 0,
      excused: 0,
    };
    if (rec.status === 'hadir') entry.present += 1;
    else if (rec.status === 'terlambat') entry.late += 1;
    else if (rec.status === 'izin' || rec.status === 'sakit') entry.excused += 1;
    statsByClass.set(rec.classId, entry);
  }

  return classes
    .map((cls) => {
      const totalStudents = activeByClass.get(cls.id) ?? 0;
      const stats = statsByClass.get(cls.id) ?? {
        present: 0,
        late: 0,
        excused: 0,
      };
      const attended = stats.present + stats.late;
      const absentCount = Math.max(
        0,
        totalStudents - attended - stats.excused,
      );
      const attendanceRate =
        totalStudents > 0
          ? Math.min(100, Math.round((attended / totalStudents) * 1000) / 10)
          : 0;

      return {
        classId: cls.id,
        className: cls.name,
        homeroomTeacher: cls.homeroomTeacher,
        totalStudents,
        presentCount: stats.present,
        lateCount: stats.late,
        excusedCount: stats.excused,
        absentCount,
        attendanceRate,
      };
    })
    .sort((a, b) => a.className.localeCompare(b.className, 'id-ID'));
}

export interface DisciplineAlertRow {
  studentId: string;
  nis: string;
  studentName: string;
  className: string;
  lateCount: number;
  absentCount: number;
  activeDays: number;
  severity: 'high' | 'medium';
  reason: string;
}

export function buildDisciplineAlerts(
  students: readonly Student[],
  rangeAttendance: readonly AnalyticsAttendanceItem[],
  selectedClassId: string,
  holidayDateKeys: ReadonlySet<string> | readonly string[] = [],
  maxItems = 8,
): DisciplineAlertRow[] {
  const isAllClasses = selectedClassId === 'all';
  const holidaySet = new Set(holidayDateKeys);

  const activeDates = new Set<string>();
  const studentDayMap = new Map<string, AnalyticsAttendanceItem>();

  for (const rec of rangeAttendance) {
    if (
      !holidaySet.has(rec.dateKey) &&
      (rec.status === 'hadir' ||
        rec.status === 'terlambat' ||
        rec.status === 'izin' ||
        rec.status === 'sakit')
    ) {
      activeDates.add(rec.dateKey);
    }

    if (!isAllClasses && rec.classId !== selectedClassId) continue;
    const key = `${rec.studentId}__${rec.dateKey}`;
    const existing = studentDayMap.get(key);
    if (!existing || rec.scannedAtMs < existing.scannedAtMs) {
      studentDayMap.set(key, rec);
    }
  }

  const activeDays = activeDates.size;
  if (activeDays === 0) return [];

  const recordsByStudent = new Map<string, AnalyticsAttendanceItem[]>();
  for (const rec of studentDayMap.values()) {
    const list = recordsByStudent.get(rec.studentId) ?? [];
    list.push(rec);
    recordsByStudent.set(rec.studentId, list);
  }

  const alerts: DisciplineAlertRow[] = [];

  for (const student of students) {
    if (!student.active) continue;
    if (!isAllClasses && student.classId !== selectedClassId) continue;

    const studentRecs = recordsByStudent.get(student.id) ?? [];
    let lateCount = 0;
    let accountedNonHolidayDays = 0;

    for (const rec of studentRecs) {
      if (rec.status === 'terlambat') lateCount += 1;
      if (!holidaySet.has(rec.dateKey)) {
        accountedNonHolidayDays += 1;
      }
    }

    const absentCount = Math.max(0, activeDays - accountedNonHolidayDays);
    const shouldFlag =
      lateCount >= 2 || (activeDays >= 2 && absentCount >= 2);
    if (!shouldFlag) continue;

    const severity: 'high' | 'medium' =
      absentCount >= 3 || lateCount >= 3 ? 'high' : 'medium';

    const reasons: string[] = [];
    if (absentCount >= 2) reasons.push(`${absentCount}x tanpa keterangan`);
    if (lateCount >= 2) reasons.push(`${lateCount}x terlambat`);

    alerts.push({
      studentId: student.id,
      nis: student.nis,
      studentName: student.fullName,
      className: student.className,
      lateCount,
      absentCount,
      activeDays,
      severity,
      reason: reasons.join(' · '),
    });
  }

  return alerts
    .sort((a, b) => {
      if (a.severity !== b.severity) return a.severity === 'high' ? -1 : 1;
      const scoreA = a.absentCount * 2 + a.lateCount;
      const scoreB = b.absentCount * 2 + b.lateCount;
      if (scoreB !== scoreA) return scoreB - scoreA;
      return a.studentName.localeCompare(b.studentName, 'id-ID');
    })
    .slice(0, maxItems);
}

export interface StudentHistorySummary {
  totalRecords: number;
  hadir: number;
  terlambat: number;
  izin: number;
  sakit: number;
  checkOutCount: number;
  averageCheckInTime: string | null;
  records: AnalyticsAttendanceItem[];
}

export function computeStudentHistorySummary(
  records: readonly AnalyticsAttendanceItem[],
  days = 30,
  anchorDateKey?: string,
): StudentHistorySummary {
  const validKeys = anchorDateKey
    ? new Set(getTrailingDateKeys(anchorDateKey, days))
    : null;

  const filtered = records
    .filter((r) => (validKeys ? validKeys.has(r.dateKey) : true))
    .slice()
    .sort((a, b) => {
      if (a.dateKey !== b.dateKey) return b.dateKey.localeCompare(a.dateKey);
      return b.scannedAtMs - a.scannedAtMs;
    });

  let hadir = 0;
  let terlambat = 0;
  let izin = 0;
  let sakit = 0;
  let checkOutCount = 0;
  let totalArrivalMinutes = 0;
  let arrivalSamples = 0;

  for (const rec of filtered) {
    if (rec.status === 'hadir') hadir += 1;
    else if (rec.status === 'terlambat') terlambat += 1;
    else if (rec.status === 'izin') izin += 1;
    else if (rec.status === 'sakit') sakit += 1;

    if (rec.checkOutAtMs && rec.checkOutAtMs > 0) {
      checkOutCount += 1;
    }

    if (
      (rec.status === 'hadir' || rec.status === 'terlambat') &&
      Number.isFinite(rec.scannedAtMs) &&
      rec.scannedAtMs > 0
    ) {
      const dt = new Date(rec.scannedAtMs);
      totalArrivalMinutes += dt.getHours() * 60 + dt.getMinutes();
      arrivalSamples += 1;
    }
  }

  let averageCheckInTime: string | null = null;
  if (arrivalSamples > 0) {
    const avgMin = Math.round(totalArrivalMinutes / arrivalSamples);
    const hh = String(Math.floor(avgMin / 60)).padStart(2, '0');
    const mm = String(avgMin % 60).padStart(2, '0');
    averageCheckInTime = `${hh}:${mm}`;
  }

  return {
    totalRecords: filtered.length,
    hadir,
    terlambat,
    izin,
    sakit,
    checkOutCount,
    averageCheckInTime,
    records: filtered,
  };
}
