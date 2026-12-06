import test from 'node:test';
import assert from 'node:assert/strict';
import type { Timestamp } from 'firebase/firestore';
import type { SchoolClass, Student } from '../types/domain';
import type { AnalyticsAttendanceItem } from './dashboardAnalytics';
import {
  buildClassBreakdown,
  buildDisciplineAlerts,
  computeStudentHistorySummary,
  validateHolidayForm,
} from './mediumAnalytics';

const dummyTs = { toMillis: () => 1_700_000_000_000 } as unknown as Timestamp;

const CLASSES: SchoolClass[] = [
  {
    id: 'cls-1',
    name: 'X IPA 1',
    gradeLevel: 'X',
    academicYear: '2026/2027',
    homeroomTeacher: 'Dra. Sari',
    studentCount: 2,
    createdAt: dummyTs,
    updatedAt: dummyTs,
  },
  {
    id: 'cls-2',
    name: 'XI IPS 1',
    gradeLevel: 'XI',
    academicYear: '2026/2027',
    homeroomTeacher: 'Budi H.',
    studentCount: 1,
    createdAt: dummyTs,
    updatedAt: dummyTs,
  },
];

const STUDENTS: Student[] = [
  {
    id: 'st-1',
    nis: '20260001',
    fullName: 'Alya Pratama',
    classId: 'cls-1',
    className: 'X IPA 1',
    rfidUid: 'A1B2C3D4',
    cardStatus: 'active',
    active: true,
    createdAt: dummyTs,
    updatedAt: dummyTs,
  },
  {
    id: 'st-2',
    nis: '20260002',
    fullName: 'Budi Santoso',
    classId: 'cls-1',
    className: 'X IPA 1',
    rfidUid: '11223344',
    cardStatus: 'active',
    active: true,
    createdAt: dummyTs,
    updatedAt: dummyTs,
  },
  {
    id: 'st-3',
    nis: '20260003',
    fullName: 'Citra Dewi',
    classId: 'cls-2',
    className: 'XI IPS 1',
    rfidUid: 'DEADBEEF',
    cardStatus: 'active',
    active: true,
    createdAt: dummyTs,
    updatedAt: dummyTs,
  },
];

test('validateHolidayForm validates YYYY-MM-DD, name bounds, and category', () => {
  const invalid = validateHolidayForm({
    dateKey: '05-12-2026',
    name: 'A',
    category: 'nasional',
  });
  assert.ok(invalid.dateKey);
  assert.ok(invalid.name);

  const valid = validateHolidayForm({
    dateKey: '2026-12-25',
    name: 'Hari Raya Natal',
    category: 'nasional',
  });
  assert.deepEqual(valid, {});
});

test('buildClassBreakdown calculates per-class attendance rates accurately', () => {
  const dayAttendance: AnalyticsAttendanceItem[] = [
    {
      id: 'a1',
      studentId: 'st-1',
      studentName: 'Alya Pratama',
      nis: '20260001',
      classId: 'cls-1',
      className: 'X IPA 1',
      rfidUid: 'A1B2C3D4',
      deviceId: 'esp32-01',
      deviceName: 'Gerbang',
      dateKey: '2026-12-05',
      status: 'hadir',
      scannedAtMs: new Date(2026, 11, 5, 6, 50).getTime(),
    },
    {
      id: 'a2',
      studentId: 'st-2',
      studentName: 'Budi Santoso',
      nis: '20260002',
      classId: 'cls-1',
      className: 'X IPA 1',
      rfidUid: '11223344',
      deviceId: 'manual-admin',
      deviceName: 'Input Admin',
      dateKey: '2026-12-05',
      status: 'izin',
      scannedAtMs: new Date(2026, 11, 5, 7, 0).getTime(),
    },
  ];

  const rows = buildClassBreakdown(CLASSES, STUDENTS, dayAttendance);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].className, 'X IPA 1');
  assert.equal(rows[0].presentCount, 1);
  assert.equal(rows[0].excusedCount, 1);
  assert.equal(rows[0].absentCount, 0);
  assert.equal(rows[0].attendanceRate, 50);

  assert.equal(rows[1].className, 'XI IPS 1');
  assert.equal(rows[1].absentCount, 1);
  assert.equal(rows[1].attendanceRate, 0);
});

test('buildDisciplineAlerts flags repeated lates and absences while respecting holidays', () => {
  const rangeAttendance: AnalyticsAttendanceItem[] = [
    // Day 1: st-1 hadir, st-2 terlambat
    {
      id: 'r1',
      studentId: 'st-1',
      studentName: 'Alya Pratama',
      nis: '20260001',
      classId: 'cls-1',
      className: 'X IPA 1',
      rfidUid: 'A1B2C3D4',
      deviceId: 'esp32-01',
      deviceName: 'Gerbang',
      dateKey: '2026-12-01',
      status: 'hadir',
      scannedAtMs: new Date(2026, 11, 1, 6, 55).getTime(),
    },
    {
      id: 'r2',
      studentId: 'st-2',
      studentName: 'Budi Santoso',
      nis: '20260002',
      classId: 'cls-1',
      className: 'X IPA 1',
      rfidUid: '11223344',
      deviceId: 'esp32-01',
      deviceName: 'Gerbang',
      dateKey: '2026-12-01',
      status: 'terlambat',
      scannedAtMs: new Date(2026, 11, 1, 7, 25).getTime(),
    },
    // Day 2: st-1 hadir, st-2 terlambat
    {
      id: 'r3',
      studentId: 'st-1',
      studentName: 'Alya Pratama',
      nis: '20260001',
      classId: 'cls-1',
      className: 'X IPA 1',
      rfidUid: 'A1B2C3D4',
      deviceId: 'esp32-01',
      deviceName: 'Gerbang',
      dateKey: '2026-12-02',
      status: 'hadir',
      scannedAtMs: new Date(2026, 11, 2, 6, 55).getTime(),
    },
    {
      id: 'r4',
      studentId: 'st-2',
      studentName: 'Budi Santoso',
      nis: '20260002',
      classId: 'cls-1',
      className: 'X IPA 1',
      rfidUid: '11223344',
      deviceId: 'esp32-01',
      deviceName: 'Gerbang',
      dateKey: '2026-12-02',
      status: 'terlambat',
      scannedAtMs: new Date(2026, 11, 2, 7, 30).getTime(),
    },
    // Day 3 (Holiday): should not inflate absence count for st-3
    {
      id: 'r5',
      studentId: 'st-1',
      studentName: 'Alya Pratama',
      nis: '20260001',
      classId: 'cls-1',
      className: 'X IPA 1',
      rfidUid: 'A1B2C3D4',
      deviceId: 'esp32-01',
      deviceName: 'Gerbang',
      dateKey: '2026-12-03',
      status: 'hadir',
      scannedAtMs: new Date(2026, 11, 3, 6, 50).getTime(),
    },
  ];

  const alerts = buildDisciplineAlerts(STUDENTS, rangeAttendance, 'all', ['2026-12-03']);
  assert.equal(alerts.length, 2);
  // st-3 had 2 absences on 2 active days; st-2 had 2 lates
  const citra = alerts.find((a) => a.studentId === 'st-3');
  assert.ok(citra);
  assert.equal(citra.absentCount, 2);
  assert.equal(citra.activeDays, 2);

  const budi = alerts.find((a) => a.studentId === 'st-2');
  assert.ok(budi);
  assert.equal(budi.lateCount, 2);
});

test('computeStudentHistorySummary aggregates 30-day counts and average check-in HH:MM', () => {
  const historyRecords: AnalyticsAttendanceItem[] = [
    {
      id: 'h1',
      studentId: 'st-1',
      studentName: 'Alya Pratama',
      nis: '20260001',
      classId: 'cls-1',
      className: 'X IPA 1',
      rfidUid: 'A1B2C3D4',
      deviceId: 'esp32-01',
      deviceName: 'Gerbang',
      dateKey: '2026-12-04',
      status: 'hadir',
      scannedAtMs: new Date(2026, 11, 4, 6, 50).getTime(),
      checkOutAtMs: new Date(2026, 11, 4, 14, 5).getTime(),
    },
    {
      id: 'h2',
      studentId: 'st-1',
      studentName: 'Alya Pratama',
      nis: '20260001',
      classId: 'cls-1',
      className: 'X IPA 1',
      rfidUid: 'A1B2C3D4',
      deviceId: 'esp32-01',
      deviceName: 'Gerbang',
      dateKey: '2026-12-05',
      status: 'terlambat',
      scannedAtMs: new Date(2026, 11, 5, 7, 10).getTime(),
    },
    {
      id: 'h3',
      studentId: 'st-1',
      studentName: 'Alya Pratama',
      nis: '20260001',
      classId: 'cls-1',
      className: 'X IPA 1',
      rfidUid: 'A1B2C3D4',
      deviceId: 'manual-admin',
      deviceName: 'Input Admin',
      dateKey: '2026-12-03',
      status: 'sakit',
      scannedAtMs: new Date(2026, 11, 3, 7, 0).getTime(),
    },
  ];

  const summary = computeStudentHistorySummary(historyRecords, 30, '2026-12-05');
  assert.equal(summary.totalRecords, 3);
  assert.equal(summary.hadir, 1);
  assert.equal(summary.terlambat, 1);
  assert.equal(summary.sakit, 1);
  assert.equal(summary.checkOutCount, 1);
  assert.equal(summary.averageCheckInTime, '07:00');
  assert.equal(summary.records[0].dateKey, '2026-12-05');
});
