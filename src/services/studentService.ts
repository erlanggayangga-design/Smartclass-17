import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { handleFirestoreError, OperationType } from '../lib/firestoreError';
import { normalizeRfidUid } from '../lib/validation';
import type { StudentFormInput } from '../lib/managementUtils';
import type { RfidCard, SchoolClass, Student } from '../types/domain';

export class DomainConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DomainConflictError';
  }
}

export function subscribeAllStudents(
  onData: (students: Student[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  const path = 'students';
  const q = query(collection(db, path), orderBy('fullName', 'asc'), limit(500));

  return onSnapshot(
    q,
    (snapshot) => {
      const items: Student[] = snapshot.docs.map((docSnap) => ({
        id: docSnap.id,
        ...(docSnap.data() as Omit<Student, 'id'>),
      }));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export async function createStudentWithCard(
  input: StudentFormInput,
): Promise<string> {
  const normalizedUid = normalizeRfidUid(input.rfidUid);
  const studentRef = doc(collection(db, 'students'));
  const studentId = studentRef.id;
  const classRef = doc(db, 'classes', input.classId);
  const cardRef = doc(db, 'rfid_cards', normalizedUid);

  try {
    await runTransaction(db, async (tx) => {
      const [classSnap, cardSnap] = await Promise.all([
        tx.get(classRef),
        tx.get(cardRef),
      ]);

      if (!classSnap.exists()) {
        throw new DomainConflictError('Kelas yang dipilih tidak ditemukan.');
      }

      if (cardSnap.exists()) {
        const existingCard = cardSnap.data() as RfidCard;
        if (existingCard.status === 'active') {
          throw new DomainConflictError(
            `UID RFID ${normalizedUid} sudah terdaftar pada siswa aktif lain.`,
          );
        }
      }

      const classData = classSnap.data() as Omit<SchoolClass, 'id'>;

      const guardianName = (input.guardianName ?? '').trim();
      const guardianContact = (input.guardianContact ?? '').trim();

      tx.set(studentRef, {
        nis: input.nis.trim(),
        fullName: input.fullName.trim(),
        classId: input.classId,
        className: classData.name,
        rfidUid: normalizedUid,
        cardStatus: input.cardStatus,
        active: input.active,
        guardianName,
        guardianContact,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (cardSnap.exists()) {
        tx.update(cardRef, {
          studentId,
          status: input.cardStatus,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(cardRef, {
          uid: normalizedUid,
          studentId,
          status: input.cardStatus,
          issuedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      if (input.active) {
        tx.update(classRef, {
          studentCount: (classData.studentCount ?? 0) + 1,
          updatedAt: serverTimestamp(),
        });
      }
    });

    // Clean up Tap-to-Enroll queue entry if this UID was previously tapped as unknown
    deleteDoc(doc(db, 'unregistered_scans', normalizedUid)).catch(() => {
      // Non-critical cleanup if doc does not exist
    });

    return studentId;
  } catch (error) {
    if (error instanceof DomainConflictError) {
      throw error;
    }
    handleFirestoreError(error, OperationType.CREATE, `students/${studentId}`);
  }
}

export async function updateStudentWithCard(
  studentId: string,
  input: StudentFormInput,
): Promise<void> {
  const newUid = normalizeRfidUid(input.rfidUid);
  const studentRef = doc(db, 'students', studentId);

  try {
    await runTransaction(db, async (tx) => {
      const studentSnap = await tx.get(studentRef);
      if (!studentSnap.exists()) {
        throw new DomainConflictError('Data siswa tidak ditemukan.');
      }

      const prev = studentSnap.data() as Omit<Student, 'id'>;
      const oldUid = prev.rfidUid;
      const uidChanged = oldUid !== newUid;
      const classChanged = prev.classId !== input.classId;

      const newClassRef = doc(db, 'classes', input.classId);
      const oldClassRef = doc(db, 'classes', prev.classId);
      const newCardRef = doc(db, 'rfid_cards', newUid);
      const oldCardRef = doc(db, 'rfid_cards', oldUid);

      const newClassSnap = await tx.get(newClassRef);
      const oldClassSnap = classChanged ? await tx.get(oldClassRef) : newClassSnap;
      const newCardSnap = await tx.get(newCardRef);
      const oldCardSnap = uidChanged ? await tx.get(oldCardRef) : newCardSnap;

      if (!newClassSnap.exists()) {
        throw new DomainConflictError('Kelas yang dipilih tidak ditemukan.');
      }

      if (uidChanged && newCardSnap.exists()) {
        const cardData = newCardSnap.data() as RfidCard;
        if (cardData.studentId !== studentId && cardData.status === 'active') {
          throw new DomainConflictError(
            `UID RFID ${newUid} sudah digunakan oleh siswa aktif lain.`,
          );
        }
      }

      const newClassData = newClassSnap.data() as Omit<SchoolClass, 'id'>;

      const guardianName = (input.guardianName ?? '').trim();
      const guardianContact = (input.guardianContact ?? '').trim();

      tx.update(studentRef, {
        nis: input.nis.trim(),
        fullName: input.fullName.trim(),
        classId: input.classId,
        className: newClassData.name,
        rfidUid: newUid,
        cardStatus: input.cardStatus,
        active: input.active,
        guardianName,
        guardianContact,
        updatedAt: serverTimestamp(),
      });

      if (uidChanged) {
        if (oldCardSnap.exists() && (oldCardSnap.data() as RfidCard).studentId === studentId) {
          tx.delete(oldCardRef);
        }
        if (newCardSnap.exists()) {
          tx.update(newCardRef, {
            studentId,
            status: input.cardStatus,
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.set(newCardRef, {
            uid: newUid,
            studentId,
            status: input.cardStatus,
            issuedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } else if (oldCardSnap.exists()) {
        tx.update(oldCardRef, {
          studentId,
          status: input.cardStatus,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(oldCardRef, {
          uid: newUid,
          studentId,
          status: input.cardStatus,
          issuedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      // Maintain accurate cached studentCount on classes
      if (classChanged) {
        if (prev.active && oldClassSnap.exists()) {
          const oldClassData = oldClassSnap.data() as Omit<SchoolClass, 'id'>;
          tx.update(oldClassRef, {
            studentCount: Math.max(0, (oldClassData.studentCount ?? 1) - 1),
            updatedAt: serverTimestamp(),
          });
        }
        if (input.active) {
          tx.update(newClassRef, {
            studentCount: (newClassData.studentCount ?? 0) + 1,
            updatedAt: serverTimestamp(),
          });
        }
      } else if (prev.active !== input.active) {
        const delta = input.active ? 1 : -1;
        tx.update(newClassRef, {
          studentCount: Math.max(0, (newClassData.studentCount ?? 0) + delta),
          updatedAt: serverTimestamp(),
        });
      }
    });

    deleteDoc(doc(db, 'unregistered_scans', newUid)).catch(() => {
      // Non-critical cleanup if doc does not exist
    });
  } catch (error) {
    if (error instanceof DomainConflictError) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `students/${studentId}`);
  }
}

export async function deleteStudentWithCard(studentId: string): Promise<void> {
  const studentRef = doc(db, 'students', studentId);

  try {
    await runTransaction(db, async (tx) => {
      const studentSnap = await tx.get(studentRef);
      if (!studentSnap.exists()) return;

      const student = studentSnap.data() as Omit<Student, 'id'>;
      const classRef = doc(db, 'classes', student.classId);
      const cardRef = doc(db, 'rfid_cards', student.rfidUid);

      const [classSnap, cardSnap] = await Promise.all([
        tx.get(classRef),
        tx.get(cardRef),
      ]);

      tx.delete(studentRef);

      if (cardSnap.exists() && (cardSnap.data() as RfidCard).studentId === studentId) {
        tx.delete(cardRef);
      }

      if (student.active && classSnap.exists()) {
        const classData = classSnap.data() as Omit<SchoolClass, 'id'>;
        tx.update(classRef, {
          studentCount: Math.max(0, (classData.studentCount ?? 1) - 1),
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `students/${studentId}`);
  }
}

export async function replaceLostStudentCard(
  studentId: string,
  newRfidUidRaw: string,
): Promise<{ oldUid: string; newUid: string }> {
  const newUid = normalizeRfidUid(newRfidUidRaw);
  const studentRef = doc(db, 'students', studentId);
  let oldUid = '';

  try {
    await runTransaction(db, async (tx) => {
      const studentSnap = await tx.get(studentRef);
      if (!studentSnap.exists()) {
        throw new DomainConflictError('Data siswa tidak ditemukan.');
      }

      const student = studentSnap.data() as Omit<Student, 'id'>;
      oldUid = normalizeRfidUid(student.rfidUid);

      if (oldUid === newUid) {
        throw new DomainConflictError(
          'UID kartu pengganti tidak boleh sama dengan UID kartu yang hilang.',
        );
      }

      const oldCardRef = doc(db, 'rfid_cards', oldUid);
      const newCardRef = doc(db, 'rfid_cards', newUid);

      const [oldCardSnap, newCardSnap] = await Promise.all([
        tx.get(oldCardRef),
        tx.get(newCardRef),
      ]);

      if (newCardSnap.exists()) {
        const existingNewCard = newCardSnap.data() as RfidCard;
        if (existingNewCard.status === 'active') {
          throw new DomainConflictError(
            `UID RFID ${newUid} sudah terdaftar aktif pada siswa lain.`,
          );
        }
        if (existingNewCard.status === 'lost') {
          throw new DomainConflictError(
            `UID RFID ${newUid} berstatus hilang (diblokir) dan tidak dapat digunakan kembali.`,
          );
        }
      }

      // 1. Permanently mark old card as lost (blacklisted) so it cannot be tapped or re-enrolled
      if (oldCardSnap.exists()) {
        tx.update(oldCardRef, {
          studentId,
          status: 'lost',
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(oldCardRef, {
          uid: oldUid,
          studentId,
          status: 'lost',
          issuedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      // 2. Register replacement card as active
      if (newCardSnap.exists()) {
        tx.update(newCardRef, {
          studentId,
          status: 'active',
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(newCardRef, {
          uid: newUid,
          studentId,
          status: 'active',
          issuedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      // 3. Switch student to the active replacement card (attendance history stays linked via studentId)
      tx.update(studentRef, {
        rfidUid: newUid,
        cardStatus: 'active',
        updatedAt: serverTimestamp(),
      });
    });

    // Clean up Tap-to-Enroll queue entry if replacement card was tapped at ESP32
    deleteDoc(doc(db, 'unregistered_scans', newUid)).catch(() => {
      // Non-critical cleanup if doc does not exist
    });

    return { oldUid, newUid };
  } catch (error) {
    if (error instanceof DomainConflictError) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `students/${studentId}`);
  }
}

export interface BulkImportRowInput {
  rowNumber: number;
  nis: string;
  fullName: string;
  classId: string;
  rfidUid: string;
  cardStatus: StudentFormInput['cardStatus'];
  guardianName?: string;
  guardianContact?: string;
}

export interface BulkImportResult {
  importedCount: number;
  failedRows: Array<{ rowNumber: number; nis: string; fullName: string; reason: string }>;
}

export async function importStudentsBatch(
  rows: readonly BulkImportRowInput[],
  onProgress?: (completed: number, total: number) => void,
): Promise<BulkImportResult> {
  let importedCount = 0;
  const failedRows: BulkImportResult['failedRows'] = [];
  const total = rows.length;

  for (let i = 0; i < total; i += 1) {
    const row = rows[i];
    try {
      await createStudentWithCard({
        nis: row.nis,
        fullName: row.fullName,
        classId: row.classId,
        rfidUid: row.rfidUid,
        cardStatus: row.cardStatus,
        active: true,
        guardianName: row.guardianName,
        guardianContact: row.guardianContact,
      });
      importedCount += 1;
    } catch (err) {
      const reason =
        err instanceof DomainConflictError
          ? err.message
          : 'Gagal menyimpan ke Cloud Firestore.';
      failedRows.push({
        rowNumber: row.rowNumber,
        nis: row.nis,
        fullName: row.fullName,
        reason,
      });
    }
    onProgress?.(i + 1, total);
  }

  return { importedCount, failedRows };
}

