import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { handleFirestoreError, OperationType } from '../lib/firestoreError';
import type { AdminGrant, UserProfile } from '../types/domain';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'muhtaaza@gmail.com';

export function subscribeAdminGrants(
  onData: (grants: AdminGrant[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  const path = 'admins';
  const q = query(collection(db, path), limit(100));

  return onSnapshot(
    q,
    (snapshot) => {
      const grants: AdminGrant[] = snapshot.docs.map((docSnap) => ({
        id: docSnap.id,
        ...(docSnap.data() as Omit<AdminGrant, 'id'>),
      }));
      onData(grants);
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

export function subscribeUserProfiles(
  onData: (users: UserProfile[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  const path = 'users';
  const q = query(collection(db, path), limit(100));

  return onSnapshot(
    q,
    (snapshot) => {
      const users: UserProfile[] = snapshot.docs
        .map((docSnap) => docSnap.data() as UserProfile)
        .sort((a, b) => a.email.localeCompare(b.email, 'id'));
      onData(users);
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

export async function grantAdminAccess(
  targetUser: Pick<UserProfile, 'uid' | 'email'>,
  actorUid: string,
): Promise<void> {
  const path = `admins/${targetUser.uid}`;
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'admins', targetUser.uid), {
      uid: targetUser.uid,
      email: targetUser.email,
      grantedBy: actorUid,
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, 'users', targetUser.uid), {
      role: 'admin',
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function revokeAdminAccess(
  targetUid: string,
  actorUid: string,
): Promise<void> {
  if (targetUid === actorUid) {
    throw new Error('Anda tidak dapat mencabut hak administrator akun Anda sendiri.');
  }

  const path = `admins/${targetUid}`;
  try {
    const userRef = doc(db, 'users', targetUid);
    const userSnap = await getDoc(userRef);

    const batch = writeBatch(db);
    batch.delete(doc(db, 'admins', targetUid));
    if (userSnap.exists()) {
      batch.update(userRef, {
        role: 'operator',
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
