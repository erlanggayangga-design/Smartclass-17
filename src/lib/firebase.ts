import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  browserLocalPersistence,
  setPersistence,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

function createFirestoreInstance(): Firestore {
  try {
    // Force long-polling (CI=1) so buffering proxies, school firewalls, mobile carriers,
    // and embedded preview iframes never stall streaming WebChannel connections.
    return initializeFirestore(
      app,
      { experimentalForceLongPolling: true },
      firebaseConfig.firestoreDatabaseId,
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

// CRITICAL: Pass firebaseConfig.firestoreDatabaseId so Firestore connects to the provisioned DB
export const db = createFirestoreInstance();
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

// Configure local persistence cleanly
setPersistence(auth, browserLocalPersistence).catch((err) => {
  console.error('Failed to configure Firebase Auth persistence:', err);
});

export type FirestoreConnectionState = 'checking' | 'connected' | 'offline';

export async function testFirestoreConnection(): Promise<FirestoreConnectionState> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return 'connected';
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return 'offline';
    }
    // Permission denied or not-found from server confirms the Firestore endpoint is reachable
    return 'connected';
  }
}

export { app, firebaseConfig };
