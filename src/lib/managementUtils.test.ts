import test from 'node:test';
import assert from 'node:assert/strict';
import type { Timestamp } from 'firebase/firestore';
import type { Student } from '../types/domain';
import type { AnalyticsAttendanceItem } from './dashboardAnalytics';
import {
  buildAttendanceCsv,
  buildDailyAttendanceRoster,
  filterAndPaginateStudents,
  isSafePublicHttpsWebhookUrl,
  validateClassForm,
  validateDeviceForm,
  validateReplaceCardInput,
  validateSchoolSettingsForm,
  validateStudentForm,
} from './managementUtils';

const dummyTs = { toMillis: () => 1_700_000_000_000 } as unknown as Timestamp;

const SAMPLE_STUDENTS: Student[] = [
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
    cardStatus: 'lost',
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

test('validateClassForm enforces required fields and YYYY/YYYY academic year', () => {
  const invalid = validateClassForm({
    name: '',
    gradeLevel: '',
    academicYear: '2026',
    homeroomTeacher: '',
  });
  assert.ok(invalid.name);
  assert.ok(invalid.gradeLevel);
  assert.ok(invalid.academicYear);
  assert.ok(invalid.homeroomTeacher);

  const valid = validateClassForm({
    name: 'X IPA 1',
    gradeLevel: 'X',
    academicYear: '2026/2027',
    homeroomTeacher: 'Dra. Sari Wibowo',
  });
  assert.deepEqual(valid, {});
});

test('validateStudentForm checks NIS, name, classId, and hex RFID UID', () => {
  const invalid = validateStudentForm({
    nis: '12',
    fullName: 'A',
    classId: '',
    rfidUid: 'XYZ!',
    cardStatus: 'active',
    active: true,
  });
  assert.ok(invalid.nis);
  assert.ok(invalid.fullName);
  assert.ok(invalid.classId);
  assert.ok(invalid.rfidUid);

  const valid = validateStudentForm({
    nis: '20260015',
    fullName: 'Alya Pratama',
    classId: 'cls-1',
    rfidUid: 'a1:b2:c3:d4',
    cardStatus: 'active',
    active: true,
  });
  assert.deepEqual(valid, {});
});

test('validateDeviceForm & validateSchoolSettingsForm match Firestore rule bounds', () => {
  const badDevice = validateDeviceForm({
    deviceId: 'ab',
    name: 'X',
    location: '',
    firmwareVersion: '',
    status: 'offline',
  });
  assert.ok(badDevice.deviceId);
  assert.ok(badDevice.name);
  assert.ok(badDevice.location);
  assert.ok(badDevice.firmwareVersion);

  const goodDevice = validateDeviceForm({
    deviceId: 'esp32-gate-01',
    name: 'Gerbang Utama',
    location: 'Pintu Masuk Barat',
    firmwareVersion: '1.0.0',
    status: 'online',
  });
  assert.deepEqual(goodDevice, {});

  const badSettings = validateSchoolSettingsForm({
    schoolName: 'A',
    academicYear: '2026',
    checkInTime: '25:99',
    lateThresholdMinutes: 500,
    duplicateScanCooldownSeconds: 3,
    timezone: '',
  });
  assert.ok(badSettings.schoolName);
  assert.ok(badSettings.academicYear);
  assert.ok(badSettings.checkInTime);
  assert.ok(badSettings.lateThresholdMinutes);
  assert.ok(badSettings.duplicateScanCooldownSeconds);
  assert.ok(badSettings.timezone);

  const goodSettings = validateSchoolSettingsForm({
    schoolName: 'SMA Negeri 1 Nusantara',
    academicYear: '2026/2027',
    checkInTime: '07:00',
    lateThresholdMinutes: 15,
    duplicateScanCooldownSeconds: 60,
    timezone: 'Asia/Jakarta',
  });
  assert.deepEqual(goodSettings, {});
});

test('filterAndPaginateStudents filters by search, class, cardStatus, and paginates accurately', () => {
  const bySearch = filterAndPaginateStudents(SAMPLE_STUDENTS, 'deadbeef', 'all', 'all', 1, 10);
  assert.equal(bySearch.totalItems, 1);
  assert.equal(bySearch.items[0].id, 'st-3');

  const byCardStatus = filterAndPaginateStudents(SAMPLE_STUDENTS, '', 'all', 'lost', 1, 10);
  assert.equal(byCardStatus.totalItems, 1);
  assert.equal(byCardStatus.items[0].id, 'st-2');

  const page2 = filterAndPaginateStudents(SAMPLE_STUDENTS, '', 'all', 'all', 2, 2);
  assert.equal(page2.totalPages, 2);
  assert.equal(page2.startIndex, 3);
  assert.equal(page2.endIndex, 3);
  assert.equal(page2.items.length, 1);
});

test('buildDailyAttendanceRoster merges scanned students with unscanned belum_hadir students', () => {
  const scanned: AnalyticsAttendanceItem[] = [
    {
      id: 'att-1',
      studentId: 'st-1',
      studentName: 'Alya Pratama',
      nis: '20260001',
      classId: 'cls-1',
      className: 'X IPA 1',
      rfidUid: 'A1B2C3D4',
      deviceId: 'esp32-gate-01',
      deviceName: 'Gerbang Utama',
      dateKey: '2026-12-05',
      status: 'hadir',
      scannedAtMs: new Date(2026, 11, 5, 6, 52, 10).getTime(),
    },
  ];

  const allClass1 = buildDailyAttendanceRoster(
    SAMPLE_STUDENTS,
    scanned,
    '2026-12-05',
    'cls-1',
    'all',
    '',
  );
  assert.equal(allClass1.length, 2);
  assert.equal(allClass1[0].status, 'hadir');
  assert.equal(allClass1[1].status, 'belum_hadir');
  assert.equal(allClass1[1].studentId, 'st-2');

  const onlyAbsent = buildDailyAttendanceRoster(
    SAMPLE_STUDENTS,
    scanned,
    '2026-12-05',
    'cls-1',
    'belum_hadir',
    '',
  );
  assert.equal(onlyAbsent.length, 1);
  assert.equal(onlyAbsent[0].nis, '20260002');
});

test('buildAttendanceCsv outputs UTF-8 BOM, headers, escaped commas, check-out, note, and formula-safe cells', () => {
  const csv = buildAttendanceCsv([
    {
      rowKey: 'r1',
      recordId: 'att-1',
      studentId: 'st-1',
      nis: '20260001',
      studentName: '=CMD, "Alya"',
      classId: 'cls-1',
      className: 'X IPA 1',
      rfidUid: 'A1B2C3D4',
      deviceName: 'Gerbang Utama',
      dateKey: '2026-12-05',
      status: 'hadir',
      scannedAtMs: new Date(2026, 11, 5, 6, 55, 0).getTime(),
      checkOutAtMs: new Date(2026, 11, 5, 14, 10, 5).getTime(),
      note: 'Pulang tepat waktu',
    },
  ]);

  assert.ok(
    csv.startsWith(
      '\uFEFFTanggal,NIS,Nama Siswa,Kelas,RFID UID,Status,Waktu Masuk,Waktu Pulang,Catatan,Perangkat',
    ),
  );
  assert.ok(csv.includes('"\'=CMD, ""Alya"""'));
  assert.ok(csv.includes('06:55:00'));
  assert.ok(csv.includes('14:10:05'));
  assert.ok(csv.includes('Pulang tepat waktu'));
});

test('validateReplaceCardInput rejects empty, malformed, and identical UIDs', () => {
  assert.ok(validateReplaceCardInput('A1B2C3D4', ''));
  assert.ok(validateReplaceCardInput('A1B2C3D4', 'INVALID-UID'));
  assert.ok(validateReplaceCardInput('A1B2C3D4', 'a1:b2:c3:d4'));
  assert.equal(validateReplaceCardInput('A1B2C3D4', 'e4:f5:a6:b7'), null);
});

test('isSafePublicHttpsWebhookUrl and webhook settings validation block HTTP, localhost, and private IPs', () => {
  assert.equal(isSafePublicHttpsWebhookUrl('https://api.fonnte.com/send'), true);
  assert.equal(isSafePublicHttpsWebhookUrl('http://api.fonnte.com/send'), false);
  assert.equal(isSafePublicHttpsWebhookUrl('https://localhost/hook'), false);
  assert.equal(isSafePublicHttpsWebhookUrl('https://127.0.0.1/hook'), false);
  assert.equal(isSafePublicHttpsWebhookUrl('https://169.254.169.254/latest'), false);
  assert.equal(isSafePublicHttpsWebhookUrl('https://192.168.1.5/hook'), false);
  assert.equal(isSafePublicHttpsWebhookUrl('https://10.0.0.2/hook'), false);

  const missingUrl = validateSchoolSettingsForm({
    schoolName: 'SMA Negeri 1',
    academicYear: '2026/2027',
    checkInTime: '07:00',
    lateThresholdMinutes: 15,
    duplicateScanCooldownSeconds: 60,
    timezone: 'Asia/Jakarta',
    webhookEnabled: true,
    webhookProvider: 'whatsapp',
    webhookUrl: '',
  });
  assert.ok(missingUrl.webhookUrl);

  const telegramOk = validateSchoolSettingsForm({
    schoolName: 'SMA Negeri 1',
    academicYear: '2026/2027',
    checkInTime: '07:00',
    lateThresholdMinutes: 15,
    duplicateScanCooldownSeconds: 60,
    timezone: 'Asia/Jakarta',
    webhookEnabled: true,
    webhookProvider: 'telegram',
    webhookUrl: '',
  });
  assert.deepEqual(telegramOk, {});
});

