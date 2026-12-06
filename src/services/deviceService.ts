import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { handleFirestoreError, OperationType } from '../lib/firestoreError';
import { normalizeDeviceId, type DeviceFormInput } from '../lib/managementUtils';
import { DomainConflictError } from './studentService';
import type { DeviceActivityLog, DeviceStatus } from '../types/domain';

export async function createDevice(input: DeviceFormInput): Promise<string> {
  const deviceId = normalizeDeviceId(input.deviceId);
  const ref = doc(db, 'devices', deviceId);
  const path = `devices/${deviceId}`;

  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      throw new DomainConflictError(`Device ID "${deviceId}" sudah terdaftar.`);
    }

    await setDoc(ref, {
      deviceId,
      name: input.name.trim(),
      location: input.location.trim(),
      status: input.status,
      firmwareVersion: input.firmwareVersion.trim(),
      lastSeenAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return deviceId;
  } catch (error) {
    if (error instanceof DomainConflictError) {
      throw error;
    }
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateDevice(
  deviceId: string,
  input: Omit<DeviceFormInput, 'deviceId'>,
): Promise<void> {
  const path = `devices/${deviceId}`;
  try {
    await updateDoc(doc(db, 'devices', deviceId), {
      name: input.name.trim(),
      location: input.location.trim(),
      status: input.status,
      firmwareVersion: input.firmwareVersion.trim(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateDeviceStatus(
  deviceId: string,
  status: DeviceStatus,
): Promise<void> {
  const path = `devices/${deviceId}`;
  try {
    await updateDoc(doc(db, 'devices', deviceId), {
      status,
      lastSeenAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteDevice(deviceId: string): Promise<void> {
  const path = `devices/${deviceId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'devices', deviceId));
    batch.delete(doc(db, 'device_credentials', deviceId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeDeviceLogs(
  deviceId: string,
  onData: (logs: DeviceActivityLog[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  const path = `devices/${deviceId}/logs`;
  const q = query(
    collection(db, 'devices', deviceId, 'logs'),
    orderBy('createdAt', 'desc'),
    limit(30),
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: DeviceActivityLog[] = snapshot.docs.map((docSnap) => ({
        id: docSnap.id,
        ...(docSnap.data() as Omit<DeviceActivityLog, 'id'>),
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
