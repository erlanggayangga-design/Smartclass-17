import type { CardStatus, SchoolClass, Student } from '../types/domain';
import {
  isValidNis,
  isValidRfidUid,
  normalizeRfidUid,
  SCHEMA_LIMITS,
} from './validation';

export interface ParsedStudentCsvRow {
  rowNumber: number;
  nis: string;
  fullName: string;
  classNameInput: string;
  resolvedClassId: string | null;
  resolvedClassName: string | null;
  rfidUid: string;
  cardStatus: CardStatus;
  guardianName: string;
  guardianContact: string;
  errors: string[];
  valid: boolean;
}

export interface StudentCsvParseResult {
  delimiter: ',' | ';';
  rows: ParsedStudentCsvRow[];
  validRows: ParsedStudentCsvRow[];
  invalidRows: ParsedStudentCsvRow[];
  fatalError: string | null;
}

function detectDelimiter(headerLine: string): ',' | ';' {
  let commaCount = 0;
  let semicolonCount = 0;
  let inQuotes = false;

  for (let i = 0; i < headerLine.length; i += 1) {
    const ch = headerLine[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (!inQuotes) {
      if (ch === ',') commaCount += 1;
      else if (ch === ';') semicolonCount += 1;
    }
  }

  return semicolonCount > commaCount ? ';' : ',';
}

function parseCsvLine(line: string, delimiter: ',' | ';'): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }

  cells.push(current.trim());
  return cells;
}

function normalizeHeader(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ');
}

function parseCardStatusCell(raw: string): CardStatus | null {
  const normalized = raw.trim().toLowerCase();
  if (!normalized || normalized === 'active' || normalized === 'aktif') {
    return 'active';
  }
  if (normalized === 'lost' || normalized === 'hilang') {
    return 'lost';
  }
  if (
    normalized === 'inactive' ||
    normalized === 'disabled' ||
    normalized === 'nonaktif' ||
    normalized === 'non-aktif'
  ) {
    return 'inactive';
  }
  return null;
}

export function parseStudentImportCsv(
  csvText: string,
  classes: readonly SchoolClass[],
  existingStudents: readonly Student[],
): StudentCsvParseResult {
  const cleaned = csvText.replace(/^\uFEFF/, '');
  const rawLines = cleaned.split(/\r?\n/);

  const nonEmptyLines: Array<{ lineNumber: number; text: string }> = [];
  for (let idx = 0; idx < rawLines.length; idx += 1) {
    if (rawLines[idx].trim().length > 0) {
      nonEmptyLines.push({ lineNumber: idx + 1, text: rawLines[idx] });
    }
  }

  if (nonEmptyLines.length === 0) {
    return {
      delimiter: ',',
      rows: [],
      validRows: [],
      invalidRows: [],
      fatalError: 'File CSV kosong.',
    };
  }

  const delimiter = detectDelimiter(nonEmptyLines[0].text);
  const headerCells = parseCsvLine(nonEmptyLines[0].text, delimiter).map(normalizeHeader);

  const nisIdx = headerCells.findIndex((h) =>
    ['nis', 'nomor induk', 'nomor induk siswa', 'student id'].includes(h),
  );
  const nameIdx = headerCells.findIndex((h) =>
    ['nama', 'nama lengkap', 'nama siswa', 'full name', 'fullname', 'name'].includes(h),
  );
  const classIdx = headerCells.findIndex((h) =>
    ['kelas', 'nama kelas', 'class', 'class name', 'classname'].includes(h),
  );
  const uidIdx = headerCells.findIndex((h) =>
    ['rfid uid', 'rfid', 'uid', 'uid kartu', 'kartu', 'card uid'].includes(h),
  );
  const cardStatusIdx = headerCells.findIndex((h) =>
    ['status kartu', 'card status', 'status'].includes(h),
  );
  const guardianNameIdx = headerCells.findIndex((h) =>
    ['nama wali', 'nama orang tua', 'orang tua', 'wali', 'guardian name', 'guardian'].includes(
      h,
    ),
  );
  const guardianContactIdx = headerCells.findIndex((h) =>
    [
      'kontak wali',
      'kontak orang tua',
      'no wa',
      'wa wali',
      'whatsapp',
      'telepon wali',
      'chat id',
      'telegram',
      'guardian contact',
    ].includes(h),
  );

  if (nisIdx === -1 || nameIdx === -1 || classIdx === -1 || uidIdx === -1) {
    return {
      delimiter,
      rows: [],
      validRows: [],
      invalidRows: [],
      fatalError:
        'Header CSV wajib memuat kolom: NIS, Nama Lengkap, Kelas, dan RFID UID.',
    };
  }

  if (nonEmptyLines.length < 2) {
    return {
      delimiter,
      rows: [],
      validRows: [],
      invalidRows: [],
      fatalError: 'Tidak ada baris data siswa di bawah header CSV.',
    };
  }

  const classByName = new Map<string, SchoolClass>();
  const classById = new Map<string, SchoolClass>();
  for (const cls of classes) {
    classByName.set(cls.name.trim().toLowerCase(), cls);
    classById.set(cls.id, cls);
  }

  const existingNisSet = new Set(existingStudents.map((s) => s.nis.trim().toLowerCase()));
  const existingUidSet = new Set(
    existingStudents.map((s) => normalizeRfidUid(s.rfidUid)),
  );

  const seenNisInFile = new Set<string>();
  const seenUidInFile = new Set<string>();

  const rows: ParsedStudentCsvRow[] = [];

  for (let i = 1; i < nonEmptyLines.length; i += 1) {
    const entry = nonEmptyLines[i];
    const cells = parseCsvLine(entry.text, delimiter);
    const errors: string[] = [];

    const nis = (cells[nisIdx] ?? '').trim();
    const fullName = (cells[nameIdx] ?? '').trim();
    const classNameInput = (cells[classIdx] ?? '').trim();
    const rawUid = (cells[uidIdx] ?? '').trim();
    const rfidUid = normalizeRfidUid(rawUid);
    const rawStatus = cardStatusIdx >= 0 ? (cells[cardStatusIdx] ?? '') : '';
    const parsedCardStatus = parseCardStatusCell(rawStatus);
    const guardianName = guardianNameIdx >= 0 ? (cells[guardianNameIdx] ?? '').trim() : '';
    const guardianContact =
      guardianContactIdx >= 0 ? (cells[guardianContactIdx] ?? '').trim() : '';

    if (!nis) {
      errors.push('NIS kosong');
    } else if (!isValidNis(nis)) {
      errors.push('Format NIS tidak valid (4–24 karakter)');
    } else {
      const nisLower = nis.toLowerCase();
      if (existingNisSet.has(nisLower)) {
        errors.push(`NIS "${nis}" sudah terdaftar`);
      } else if (seenNisInFile.has(nisLower)) {
        errors.push(`NIS "${nis}" duplikat di dalam CSV`);
      }
      seenNisInFile.add(nisLower);
    }

    if (!fullName) {
      errors.push('Nama lengkap kosong');
    } else if (
      fullName.length < SCHEMA_LIMITS.studentNameMinLength ||
      fullName.length > SCHEMA_LIMITS.studentNameMaxLength
    ) {
      errors.push(
        `Nama harus ${SCHEMA_LIMITS.studentNameMinLength}–${SCHEMA_LIMITS.studentNameMaxLength} karakter`,
      );
    }

    const matchedClass =
      classByName.get(classNameInput.toLowerCase()) ??
      classById.get(classNameInput) ??
      null;
    if (!classNameInput) {
      errors.push('Kelas kosong');
    } else if (!matchedClass) {
      errors.push(`Kelas "${classNameInput}" belum terdaftar`);
    }

    if (!rfidUid) {
      errors.push('RFID UID kosong');
    } else if (!isValidRfidUid(rfidUid)) {
      errors.push('RFID UID harus 4–32 digit hex (0-9, A-F)');
    } else {
      if (existingUidSet.has(rfidUid)) {
        errors.push(`RFID UID "${rfidUid}" sudah terpakai`);
      } else if (seenUidInFile.has(rfidUid)) {
        errors.push(`RFID UID "${rfidUid}" duplikat di dalam CSV`);
      }
      seenUidInFile.add(rfidUid);
    }

    if (parsedCardStatus === null) {
      errors.push(`Status kartu "${rawStatus}" tidak dikenal (gunakan: active/lost/inactive)`);
    }

    if (guardianName.length > SCHEMA_LIMITS.guardianNameMaxLength) {
      errors.push(`Nama wali maksimal ${SCHEMA_LIMITS.guardianNameMaxLength} karakter`);
    }

    if (guardianContact.length > SCHEMA_LIMITS.guardianContactMaxLength) {
      errors.push(`Kontak wali maksimal ${SCHEMA_LIMITS.guardianContactMaxLength} karakter`);
    } else if (
      guardianContact &&
      !SCHEMA_LIMITS.guardianContactPattern.test(guardianContact)
    ) {
      errors.push('Kontak wali hanya boleh berisi angka, +, -, atau spasi');
    }

    rows.push({
      rowNumber: entry.lineNumber,
      nis,
      fullName,
      classNameInput,
      resolvedClassId: matchedClass?.id ?? null,
      resolvedClassName: matchedClass?.name ?? null,
      rfidUid,
      cardStatus: parsedCardStatus ?? 'active',
      guardianName,
      guardianContact,
      errors,
      valid: errors.length === 0,
    });
  }

  return {
    delimiter,
    rows,
    validRows: rows.filter((r) => r.valid),
    invalidRows: rows.filter((r) => !r.valid),
    fatalError: null,
  };
}

export function buildStudentImportTemplateCsv(sampleClassName = 'X IPA 1'): string {
  const safeClass = sampleClassName.trim() || 'X IPA 1';
  const lines = [
    'NIS,Nama Lengkap,Kelas,RFID UID,Status Kartu,Nama Wali,Kontak Wali',
    `20260101,Alya Pratama,${safeClass},A1B2C3D4,active,Ibu Sari,6281234567890`,
    `20260102,Budi Santoso,${safeClass},11223344,active,Bapak Hendra,6281298765432`,
  ];
  return `\uFEFF${lines.join('\r\n')}`;
}
