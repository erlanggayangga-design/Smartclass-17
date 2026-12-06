import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { handleFirestoreError, OperationType } from '../lib/firestoreError';
import type {
  AttendanceRecord,
  RfidDevice,
  SchoolClass,
  SchoolSettings,
  Student,
} from '../types/domain';
import type { AnalyticsAttendanceItem } from '../lib/dashboardAnalytics';

function timestampToMs(ts: Timestamp | undefined | null): number {
  if (!ts || typeof ts.toMillis !== 'function') return 0;
  return ts.toMillis();
}

export function subscribeClasses(
  onData: (classes: SchoolClass[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  const path = 'classes';
  const q = query(collection(db, path), orderBy('name', 'asc'), limit(100));

  return onSnapshot(
    q,
    (snapshot) => {
      const items: SchoolClass[] = snapshot.docs.map((docSnap) => ({
        id: docSnap.id,
        ...(docSnap.data() as Omit<SchoolClass, 'id'>),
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

export function subscribeActiveStudents(
  onData: (students: Student[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  const path = 'students';
  const q = query(
    collection(db, path),
    where('active', '==', true),
    limit(500),
  );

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

export function subscribeDevices(
  onData: (devices: RfidDevice[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  const path = 'devices';
  const q = query(collection(db, path), orderBy('name', 'asc'), limit(50));

  return onSnapshot(
    q,
    (snapshot) => {
      const items: RfidDevice[] = snapshot.docs.map((docSnap) => ({
        id: docSnap.id,
        ...(docSnap.data() as Omit<RfidDevice, 'id'>),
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

export function subscribeAttendanceRange(
  startDateKey: string,
  endDateKey: string,
  onData: (items: AnalyticsAttendanceItem[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  const path = 'attendance';
  // Single-field range + orderBy on dateKey uses Firestore's automatic single-field index
  const q = query(
    collection(db, path),
    where('dateKey', '>=', startDateKey),
    where('dateKey', '<=', endDateKey),
    orderBy('dateKey', 'desc'),
    limit(1000),
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: AnalyticsAttendanceItem[] = snapshot.docs.map((docSnap) => {
        const data = docSnap.data() as Omit<AttendanceRecord, 'id'>;
        return {
          id: docSnap.id,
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
          scannedAtMs: timestampToMs(data.scannedAt),
          checkOutAtMs: data.checkOutAt ? timestampToMs(data.checkOutAt) : null,
          note: data.note ?? '',
        };
      });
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

export async function fetchSchoolSettings(): Promise<SchoolSettings | null> {
  const path = 'settings/school';
  try {
    const snap = await getDoc(doc(db, 'settings', 'school'));
    return snap.exists() ? (snap.data() as SchoolSettings) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}
