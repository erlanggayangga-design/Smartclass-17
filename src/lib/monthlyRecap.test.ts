import test from 'node:test';
import assert from 'node:assert/strict';
import type { Timestamp } from 'firebase/firestore';
import type { Student } from '../types/domain';
import type { AnalyticsAttendanceItem } from './dashboardAnalytics';
import {
  buildMonthlyClassRecap,
  buildMonthlyRecapCsv,
  getMonthDateBounds,
} from './monthlyRecap';

const dummyTs = { toMillis: () => 1_700_000_000_000 } as unknown as Timestamp;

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
];

const RECORDS: AnalyticsAttendanceItem[] = [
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
    scannedAtMs: new Date(2026, 11, 1, 6, 50, 0).getTime(),
    checkOutAtMs: new Date(2026, 11, 1, 14, 5, 0).getTime(),
  },
  {
    id: 'r2',
    studentId: 'st-1',
    studentName: 'Alya Pratama',
    nis: '20260001',
    classId: 'cls-1',
    className: 'X IPA 1',
    rfidUid: 'A1B2C3D4',
    deviceId: 'esp32-01',
    deviceName: 'Gerbang',
    dateKey: '2026-12-02',
    status: 'terlambat',
    scannedAtMs: new Date(2026, 11, 2, 7, 20, 0).getTime(),
  },
  {
    id: 'r3',
    studentId: 'st-2',
    studentName: 'Budi Santoso',
    nis: '20260002',
    classId: 'cls-1',
    className: 'X IPA 1',
    rfidUid: '11223344',
    deviceId: 'manual-admin',
    deviceName: 'Input Admin',
    dateKey: '2026-12-01',
    status: 'sakit',
    scannedAtMs: new Date(2026, 11, 1, 7, 0, 0).getTime(),
    note: 'Surat dokter',
  },
  {
    id: 'r4',
    studentId: 'st-1',
    studentName: 'Alya Pratama',
    nis: '20260001',
    classId: 'cls-1',
    className: 'X IPA 1',
    rfidUid: 'A1B2C3D4',
    deviceId: 'manual-admin',
    deviceName: 'Input Admin',
    dateKey: '2026-12-03',
    status: 'izin',
    scannedAtMs: new Date(2026, 11, 3, 7, 0, 0).getTime(),
  },
];

test('getMonthDateBounds calculates exact end-of-month for leap and standard months', () => {
  const febLeap = getMonthDateBounds('2024-02');
  assert.equal(febLeap.startDateKey, '2024-02-01');
  assert.equal(febLeap.endDateKey, '2024-02-29');
  assert.equal(febLeap.label, 'Februari 2024');

  const dec = getMonthDateBounds('2026-12');
  assert.equal(dec.endDateKey, '2026-12-31');
  assert.equal(dec.label, 'Desember 2026');
});

test('buildMonthlyClassRecap computes active school days, izin/sakit/alpha, check-outs, and CSV', () => {
  const recap = buildMonthlyClassRecap(STUDENTS, RECORDS, '2026-12', 'cls-1');

  assert.equal(recap.activeSchoolDays, 3);
  assert.equal(recap.totalStudents, 2);

  const alya = recap.rows.find((r) => r.studentId === 'st-1');
  assert.ok(alya);
  assert.equal(alya.hadir, 1);
  assert.equal(alya.terlambat, 1);
  assert.equal(alya.izin, 1);
  assert.equal(alya.sakit, 0);
  assert.equal(alya.alpha, 0);
  assert.equal(alya.checkOutCount, 1);
  assert.equal(alya.attendanceRate, 66.7);

  const budi = recap.rows.find((r) => r.studentId === 'st-2');
  assert.ok(budi);
  assert.equal(budi.sakit, 1);
  assert.equal(budi.alpha, 2);
  assert.equal(budi.attendanceRate, 0);

  const csv = buildMonthlyRecapCsv(recap);
  assert.ok(
    csv.startsWith(
      '\uFEFFBulan,NIS,Nama Siswa,Kelas,Hadir,Terlambat,Izin,Sakit,Alpha,Pulang Tercatat,Hari Efektif,Kehadiran (%)',
    ),
  );
  assert.ok(csv.includes('Alya Pratama'));
  assert.ok(csv.includes('66.7%'));

  // With 2026-12-03 registered as a holiday, activeSchoolDays drops to 2 and Budi's alpha drops to 1
  const recapWithHoliday = buildMonthlyClassRecap(
    STUDENTS,
    RECORDS,
    '2026-12',
    'cls-1',
    ['2026-12-03', '2026-12-25'],
  );
  assert.equal(recapWithHoliday.activeSchoolDays, 2);
  assert.equal(recapWithHoliday.holidayCount, 2);
  const budiWithHoliday = recapWithHoliday.rows.find((r) => r.studentId === 'st-2');
  assert.equal(budiWithHoliday?.alpha, 1);
});
