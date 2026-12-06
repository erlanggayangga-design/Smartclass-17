import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { handleFirestoreError, OperationType } from '../lib/firestoreError';
import type { HolidayFormInput } from '../lib/mediumAnalytics';
import type { SchoolHoliday } from '../types/domain';

export function subscribeSchoolHolidays(
  onData: (holidays: SchoolHoliday[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  const path = 'holidays';
  const q = query(collection(db, path), orderBy('dateKey', 'desc'), limit(200));

  return onSnapshot(
    q,
    (snapshot) => {
      const items: SchoolHoliday[] = snapshot.docs.map((docSnap) => ({
        id: docSnap.id,
        ...(docSnap.data() as Omit<SchoolHoliday, 'id'>),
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

export async function saveSchoolHoliday(
  input: HolidayFormInput,
  uid: string,
): Promise<void> {
  const dateKey = input.dateKey.trim();
  const path = `holidays/${dateKey}`;
  const ref = doc(db, 'holidays', dateKey);

  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        name: input.name.trim(),
        category: input.category,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        dateKey,
        name: input.name.trim(),
        category: input.category,
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteSchoolHoliday(dateKey: string): Promise<void> {
  const path = `holidays/${dateKey}`;
  try {
    await deleteDoc(doc(db, 'holidays', dateKey));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
