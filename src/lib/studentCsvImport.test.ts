import test from 'node:test';
import assert from 'node:assert/strict';
import type { Timestamp } from 'firebase/firestore';
import type { SchoolClass, Student } from '../types/domain';
import {
  buildStudentImportTemplateCsv,
  parseStudentImportCsv,
} from './studentCsvImport';

const dummyTs = { toMillis: () => 1_700_000_000_000 } as unknown as Timestamp;

const CLASSES: SchoolClass[] = [
  {
    id: 'cls-1',
    name: 'X IPA 1',
    gradeLevel: 'X',
    academicYear: '2026/2027',
    homeroomTeacher: 'Dra. Sari',
    studentCount: 1,
    createdAt: dummyTs,
    updatedAt: dummyTs,
  },
];

const EXISTING_STUDENTS: Student[] = [
  {
    id: 'st-existing',
    nis: '20260001',
    fullName: 'Siswa Lama',
    classId: 'cls-1',
    className: 'X IPA 1',
    rfidUid: 'DEADBEEF',
    cardStatus: 'active',
    active: true,
    createdAt: dummyTs,
    updatedAt: dummyTs,
  },
];

test('parseStudentImportCsv supports comma and semicolon delimiters, BOM, and detects duplicates/invalid fields', () => {
  const semicolonCsv = [
    '\uFEFFNIS;Nama Lengkap;Kelas;RFID UID;Status Kartu',
    '20260010;Alya Pratama;x ipa 1;a1:b2:c3:d4;aktif',
    '20260001;Duplikat NIS Lama;X IPA 1;11223344;active',
    '20260011;Duplikat UID Lama;X IPA 1;deadbeef;active',
    '20260012;Kelas Salah;XII Bahasa;55667788;active',
    '20260010;Duplikat NIS File;X IPA 1;99887766;active',
  ].join('\r\n');

  const result = parseStudentImportCsv(semicolonCsv, CLASSES, EXISTING_STUDENTS);

  assert.equal(result.fatalError, null);
  assert.equal(result.delimiter, ';');
  assert.equal(result.rows.length, 5);
  assert.equal(result.validRows.length, 1);
  assert.equal(result.invalidRows.length, 4);

  const valid = result.validRows[0];
  assert.equal(valid.nis, '20260010');
  assert.equal(valid.resolvedClassId, 'cls-1');
  assert.equal(valid.rfidUid, 'A1B2C3D4');
  assert.equal(valid.cardStatus, 'active');

  assert.ok(result.invalidRows[0].errors.some((e) => e.includes('sudah terdaftar')));
  assert.ok(result.invalidRows[1].errors.some((e) => e.includes('sudah terpakai')));
  assert.ok(result.invalidRows[2].errors.some((e) => e.includes('belum terdaftar')));
  assert.ok(result.invalidRows[3].errors.some((e) => e.includes('duplikat di dalam CSV')));
});

test('buildStudentImportTemplateCsv produces valid importable rows with guardian fields', () => {
  const template = buildStudentImportTemplateCsv('X IPA 1');
  const parsed = parseStudentImportCsv(template, CLASSES, []);
  assert.equal(parsed.fatalError, null);
  assert.equal(parsed.validRows.length, 2);
  assert.equal(parsed.invalidRows.length, 0);
  assert.equal(parsed.validRows[0].guardianName, 'Ibu Sari');
  assert.equal(parsed.validRows[0].guardianContact, '6281234567890');

  const invalidGuardianCsv = [
    'NIS,Nama Lengkap,Kelas,RFID UID,Kontak Wali',
    '20260099,Dina Putri,X IPA 1,ABCD1234,wa:invalid@text',
  ].join('\n');
  const badParsed = parseStudentImportCsv(invalidGuardianCsv, CLASSES, []);
  assert.equal(badParsed.validRows.length, 0);
  assert.equal(badParsed.invalidRows.length, 1);
  assert.ok(badParsed.invalidRows[0].errors.some((e) => e.includes('Kontak wali')));
});

