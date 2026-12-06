import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { handleFirestoreError, OperationType } from '../lib/firestoreError';
import { normalizeRfidUid } from '../lib/validation';
import type { UnregisteredScan } from '../types/domain';

export function subscribeUnregisteredScans(
  onData: (scans: UnregisteredScan[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  const path = 'unregistered_scans';
  const q = query(
    collection(db, path),
    orderBy('lastScannedAt', 'desc'),
    limit(20),
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: UnregisteredScan[] = snapshot.docs.map((docSnap) => ({
        id: docSnap.id,
        ...(docSnap.data() as Omit<UnregisteredScan, 'id'>),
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

export async function dismissUnregisteredScan(cardUid: string): Promise<void> {
  const normalized = normalizeRfidUid(cardUid);
  if (!normalized) return;
  const path = `unregistered_scans/${normalized}`;
  try {
    await deleteDoc(doc(db, 'unregistered_scans', normalized));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
