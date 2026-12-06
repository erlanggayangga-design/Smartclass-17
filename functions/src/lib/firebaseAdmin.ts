import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';

let cachedDb: Firestore | null = null;

export function getAdminFirestore(): Firestore {
  if (cachedDb) return cachedDb;

  const app = getApps().length > 0 ? getApp() : initializeApp();
  const databaseId = process.env.FIRESTORE_DATABASE_ID?.trim();

  cachedDb =
    databaseId && databaseId !== '(default)'
      ? getFirestore(app, databaseId)
      : getFirestore(app);

  return cachedDb;
}
