import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAttendanceTrendSeries,
  buildHourlyScanSeries,
  computeDashboardMetrics,
  formatRelativeLastSeen,
  formatScanClock,
  getRecentAttendanceActivity,
  getTrailingDateKeys,
  type AnalyticsAttendanceItem,
  type AnalyticsClass,
  type AnalyticsStudent,
} from './dashboardAnalytics';

const CLASSES: AnalyticsClass[] = [
  { id: 'cls-10a', name: 'X IPA 1' },
  { id: 'cls-10b', name: 'X IPA 2' },
];

const STUDENTS: AnalyticsStudent[] = [
  { id: 's1', classId: 'cls-10a', active: true },
  { id: 's2', classId: 'cls-10a', active: true },
  { id: 's3', classId: 'cls-10a', active: false }, // inactive student excluded
  { id: 's4', classId: 'cls-10b', active: true },
  { id: 's5', classId: 'cls-10b', active: true },
];

const mkAttendance = (
  id: string,
  studentId: string,
  classId: string,
  dateKey: string,
  status: 'hadir' | 'terlambat',
  hour: number,
  minute: number,
): AnalyticsAttendanceItem => ({
  id,
  studentId,
  studentName: `Siswa ${studentId}`,
  nis: `202600${studentId}`,
  classId,
  className: classId === 'cls-10a' ? 'X IPA 1' : 'X IPA 2',
  rfidUid: 'A1B2C3D4',
  deviceId: 'esp32-gate-1',
  deviceName: 'Gerbang Utama',
  dateKey,
  status,
  scannedAtMs: new Date(2026, 11, 5, hour, minute, 0).getTime(),
});

test('getTrailingDateKeys generates ordered 7-day range ending on anchor date', () => {
  const keys = getTrailingDateKeys('2026-12-05', 7);
  assert.equal(keys.length, 7);
  assert.equal(keys[0], '2026-11-29');
  assert.equal(keys[6], '2026-12-05');
});

test('computeDashboardMetrics computes totals, deduplicates student scans, and filters by class', () => {
  const dayAttendance: AnalyticsAttendanceItem[] = [
    mkAttendance('a1', 's1', 'cls-10a', '2026-12-05', 'hadir', 6, 45),
    // Duplicate scan later for s1 should not inflate count
    mkAttendance('a1-dup', 's1', 'cls-10a', '2026-12-05', 'terlambat', 7, 25),
    mkAttendance('a2', 's4', 'cls-10b', '2026-12-05', 'terlambat', 7, 20),
  ];

  const allMetrics = computeDashboardMetrics(STUDENTS, CLASSES, dayAttendance, 'all');
  assert.equal(allMetrics.totalStudents, 4);
  assert.equal(allMetrics.totalClasses, 2);
  assert.equal(allMetrics.presentCount, 1);
  assert.equal(allMetrics.lateCount, 1);
  assert.equal(allMetrics.absentCount, 2);
  assert.equal(allMetrics.attendanceRate, 50);

  const class10a = computeDashboardMetrics(STUDENTS, CLASSES, dayAttendance, 'cls-10a');
  assert.equal(class10a.totalStudents, 2);
  assert.equal(class10a.totalClasses, 1);
  assert.equal(class10a.presentCount, 1);
  assert.equal(class10a.lateCount, 0);
  assert.equal(class10a.absentCount, 1);
  assert.equal(class10a.attendanceRate, 50);
});

test('computeDashboardMetrics handles empty datasets without NaN or negative absent count', () => {
  const empty = computeDashboardMetrics([], [], [], 'all');
  assert.equal(empty.totalStudents, 0);
  assert.equal(empty.absentCount, 0);
  assert.equal(empty.attendanceRate, 0);
});

test('buildAttendanceTrendSeries fills all 7 days with zero defaults and class filtering', () => {
  const records: AnalyticsAttendanceItem[] = [
    mkAttendance('a1', 's1', 'cls-10a', '2026-12-04', 'hadir', 6, 50),
    mkAttendance('a2', 's2', 'cls-10a', '2026-12-05', 'terlambat', 7, 20),
    mkAttendance('a3', 's4', 'cls-10b', '2026-12-05', 'hadir', 6, 55),
  ];

  const series = buildAttendanceTrendSeries(records, '2026-12-05', 'cls-10a', 2, 7);
  assert.equal(series.length, 7);
  assert.equal(series[5].dateKey, '2026-12-04');
  assert.equal(series[5].hadir, 1);
  assert.equal(series[5].terlambat, 0);
  assert.equal(series[5].belumHadir, 1);
  assert.equal(series[6].dateKey, '2026-12-05');
  assert.equal(series[6].hadir, 0);
  assert.equal(series[6].terlambat, 1);
  assert.equal(series[0].hadir, 0);
});

test('buildHourlyScanSeries groups scans by local hour', () => {
  const records: AnalyticsAttendanceItem[] = [
    mkAttendance('a1', 's1', 'cls-10a', '2026-12-05', 'hadir', 6, 40),
    mkAttendance('a2', 's2', 'cls-10a', '2026-12-05', 'hadir', 6, 55),
    mkAttendance('a3', 's4', 'cls-10b', '2026-12-05', 'terlambat', 7, 20),
  ];

  const hourly = buildHourlyScanSeries(records, 'all');
  const h06 = hourly.find((h) => h.hourLabel === '06:00');
  const h07 = hourly.find((h) => h.hourLabel === '07:00');
  assert.equal(h06?.hadir, 2);
  assert.equal(h06?.total, 2);
  assert.equal(h07?.terlambat, 1);
});

test('getRecentAttendanceActivity sorts newest scans first and respects maxItems', () => {
  const records: AnalyticsAttendanceItem[] = [
    mkAttendance('a1', 's1', 'cls-10a', '2026-12-05', 'hadir', 6, 30),
    mkAttendance('a2', 's2', 'cls-10a', '2026-12-05', 'terlambat', 7, 25),
    mkAttendance('a3', 's4', 'cls-10b', '2026-12-05', 'hadir', 6, 50),
  ];

  const recent = getRecentAttendanceActivity(records, 'all', 2);
  assert.equal(recent.length, 2);
  assert.equal(recent[0].id, 'a2');
  assert.equal(recent[1].id, 'a3');
});

test('time formatters handle valid timestamps and null/edge values cleanly', () => {
  const sampleMs = new Date(2026, 11, 5, 7, 5, 9).getTime();
  assert.equal(formatScanClock(sampleMs), '07:05:09');
  assert.equal(formatScanClock(0), '--:--:--');

  const now = 1_700_000_000_000;
  assert.equal(formatRelativeLastSeen(null, now), 'Belum pernah aktif');
  assert.equal(formatRelativeLastSeen(now - 20_000, now), 'Baru saja');
  assert.equal(formatRelativeLastSeen(now - 5 * 60_000, now), '5 mnt lalu');
  assert.equal(formatRelativeLastSeen(now - 3 * 3600_000, now), '3 jam lalu');
  assert.equal(formatRelativeLastSeen(now - 2 * 86400_000, now), '2 hari lalu');
});
