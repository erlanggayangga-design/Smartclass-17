import {
  addDoc,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { handleFirestoreError, OperationType } from '../lib/firestoreError';
import type { AnalyticsAttendanceItem } from '../lib/dashboardAnalytics';
import { getMonthDateBounds } from '../lib/monthlyRecap';
import type { AttendanceRecord, AttendanceStatus } from '../types/domain';

function tsToMs(ts: Timestamp | undefined | null): number {
  if (!ts || typeof ts.toMillis !== 'function') return 0;
  return ts.toMillis();
}

function mapAttendanceDoc(
  id: string,
  data: Omit<AttendanceRecord, 'id'>,
): AnalyticsAttendanceItem {
  return {
    id,
    studentId: data.studentId,
    studentName: data.studentName,
    nis: data.nis,
    classId: data.classId,
    className: data.className,
    rfidUid: data.rfidUid,
    deviceId: data.deviceId,
    deviceName: data.deviceName,
    dateKey: data.dateKey,
    status: data.status,
    scannedAtMs: tsToMs(data.scannedAt),
    checkOutAtMs: data.checkOutAt ? tsToMs(data.checkOutAt) : null,
    note: data.note ?? '',
  };
}

export function subscribeAttendanceByDate(
  dateKey: string,
  onData: (items: AnalyticsAttendanceItem[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  const path = 'attendance';
  const q = query(
    collection(db, path),
    where('dateKey', '==', dateKey),
    limit(500),
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((docSnap) =>
        mapAttendanceDoc(docSnap.id, docSnap.data() as Omit<AttendanceRecord, 'id'>),
      );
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

export async function fetchAttendanceByMonth(
  monthKey: string,
): Promise<AnalyticsAttendanceItem[]> {
  const path = 'attendance';
  const bounds = getMonthDateBounds(monthKey);
  try {
    const q = query(
      collection(db, path),
      where('dateKey', '>=', bounds.startDateKey),
      where('dateKey', '<=', bounds.endDateKey),
      orderBy('dateKey', 'asc'),
      limit(5000),
    );
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) =>
      mapAttendanceDoc(docSnap.id, docSnap.data() as Omit<AttendanceRecord, 'id'>),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchStudentAttendanceHistory(
  studentId: string,
): Promise<AnalyticsAttendanceItem[]> {
  const path = 'attendance';
  try {
    // Single-field equality filter on studentId uses automatic index (no composite index required)
    const q = query(
      collection(db, path),
      where('studentId', '==', studentId),
      limit(120),
    );
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) =>
      mapAttendanceDoc(docSnap.id, docSnap.data() as Omit<AttendanceRecord, 'id'>),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export interface UpsertManualAttendanceInput {
  recordId: string | null;
  studentId: string;
  studentName: string;
  nis: string;
  classId: string;
  className: string;
  rfidUid: string;
  dateKey: string;
  status: Exclude<AttendanceStatus, 'belum_hadir'>;
  note: string;
  recordCheckOutNow?: boolean;
  clearCheckOut?: boolean;
}

export async function upsertManualAttendance(
  input: UpsertManualAttendanceInput,
): Promise<void> {
  const trimmedNote = input.note.trim().slice(0, 200);

  if (input.recordId) {
    const path = `attendance/${input.recordId}`;
    const updates: Record<string, unknown> = {
      status: input.status,
      note: trimmedNote,
    };

    if (input.clearCheckOut || input.status === 'izin' || input.status === 'sakit') {
      updates.checkOutAt = deleteField();
    } else if (input.recordCheckOutNow) {
      updates.checkOutAt = serverTimestamp();
    }

    try {
      await updateDoc(doc(db, 'attendance', input.recordId), updates);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
    return;
  }

  const path = 'attendance';
  const payload: Record<string, unknown> = {
    studentId: input.studentId,
    studentName: input.studentName,
    nis: input.nis,
    classId: input.classId,
    className: input.className,
    rfidUid: input.rfidUid,
    deviceId: 'manual-admin',
    deviceName: 'Input Admin',
    dateKey: input.dateKey,
    status: input.status,
    scannedAt: Timestamp.now(),
    createdAt: serverTimestamp(),
  };

  if (trimmedNote) {
    payload.note = trimmedNote;
  }
  if (
    input.recordCheckOutNow &&
    (input.status === 'hadir' || input.status === 'terlambat')
  ) {
    payload.checkOutAt = Timestamp.now();
  }

  try {
    await addDoc(collection(db, path), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function recordManualCheckOut(recordId: string): Promise<void> {
  const path = `attendance/${recordId}`;
  try {
    await updateDoc(doc(db, 'attendance', recordId), {
      checkOutAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateAttendanceStatus(
  recordId: string,
  status: AttendanceStatus,
): Promise<void> {
  const path = `attendance/${recordId}`;
  try {
    await updateDoc(doc(db, 'attendance', recordId), {
      status,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteAttendanceRecord(recordId: string): Promise<void> {
  const path = `attendance/${recordId}`;
  try {
    await deleteDoc(doc(db, 'attendance', recordId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
