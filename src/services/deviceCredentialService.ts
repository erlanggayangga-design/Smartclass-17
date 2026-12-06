import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { handleFirestoreError, OperationType } from '../lib/firestoreError';
import { createHashedDeviceToken } from '../lib/deviceToken';
import type { DeviceCredential } from '../types/domain';

export function subscribeDeviceCredentials(
  onData: (credentialsByDeviceId: Record<string, DeviceCredential>) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  const path = 'device_credentials';
  const q = query(collection(db, path), limit(100));

  return onSnapshot(
    q,
    (snapshot) => {
      const map: Record<string, DeviceCredential> = {};
      for (const docSnap of snapshot.docs) {
        const data = docSnap.data() as Omit<DeviceCredential, 'id'>;
        map[docSnap.id] = {
          id: docSnap.id,
          ...data,
        };
      }
      onData(map);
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

export async function issueOrRotateDeviceToken(
  deviceId: string,
  actorUid: string,
): Promise<{ rawToken: string; tokenPrefix: string }> {
  const path = `device_credentials/${deviceId}`;
  const ref = doc(db, 'device_credentials', deviceId);

  try {
    const [{ rawToken, tokenHash, tokenPrefix }, existing] = await Promise.all([
      createHashedDeviceToken(),
      getDoc(ref),
    ]);

    if (existing.exists()) {
      await updateDoc(ref, {
        tokenHash,
        tokenPrefix,
        active: true,
        createdBy: actorUid,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        deviceId,
        tokenHash,
        tokenPrefix,
        active: true,
        createdBy: actorUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    return { rawToken, tokenPrefix };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function setDeviceTokenActive(
  deviceId: string,
  active: boolean,
  actorUid: string,
): Promise<void> {
  const path = `device_credentials/${deviceId}`;
  try {
    await updateDoc(doc(db, 'device_credentials', deviceId), {
      active,
      createdBy: actorUid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteDeviceCredential(deviceId: string): Promise<void> {
  const path = `device_credentials/${deviceId}`;
  try {
    await deleteDoc(doc(db, 'device_credentials', deviceId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
