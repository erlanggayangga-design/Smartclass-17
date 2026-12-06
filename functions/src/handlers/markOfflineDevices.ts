import { Timestamp } from 'firebase-admin/firestore';
import { getAdminFirestore } from '../lib/firebaseAdmin.js';

const OFFLINE_THRESHOLD_MS = 5 * 60 * 1000;

export async function runMarkOfflineDevices(): Promise<number> {
  const db = getAdminFirestore();
  const nowMs = Date.now();
  const nowTs = Timestamp.fromMillis(nowMs);

  const onlineSnap = await db
    .collection('devices')
    .where('status', '==', 'online')
    .limit(200)
    .get();

  const staleDocs = onlineSnap.docs.filter((docSnap) => {
    const data = docSnap.data() as { lastSeenAt?: Timestamp };
    if (!data.lastSeenAt || typeof data.lastSeenAt.toMillis !== 'function') {
      return true;
    }
    return nowMs - data.lastSeenAt.toMillis() > OFFLINE_THRESHOLD_MS;
  });

  if (staleDocs.length === 0) {
    return 0;
  }

  // Firestore batch supports up to 500 ops; each stale device takes 2 ops (update + log)
  const chunkSize = 200;
  for (let i = 0; i < staleDocs.length; i += chunkSize) {
    const chunk = staleDocs.slice(i, i + chunkSize);
    const batch = db.batch();
    for (const docSnap of chunk) {
      const deviceRef = docSnap.ref;
      const logRef = deviceRef.collection('logs').doc();
      batch.update(deviceRef, {
        status: 'offline',
        updatedAt: nowTs,
      });
      batch.set(logRef, {
        deviceId: docSnap.id,
        eventType: 'status_change',
        message: 'Perangkat ditandai offline otomatis (tidak ada heartbeat > 5 menit).',
        createdAt: nowTs,
      });
    }
    await batch.commit();
  }

  return staleDocs.length;
}
