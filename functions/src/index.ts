import { onRequest } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { handleDeviceHeartbeat } from './handlers/deviceHeartbeat.js';
import { runMarkOfflineDevices } from './handlers/markOfflineDevices.js';
import { handleScanRfid } from './handlers/scanRfid.js';

const REGION = 'asia-southeast1';

export const scanRfid = onRequest(
  {
    region: REGION,
    cors: false,
    maxInstances: 10,
    timeoutSeconds: 15,
  },
  handleScanRfid,
);

export const deviceHeartbeat = onRequest(
  {
    region: REGION,
    cors: false,
    maxInstances: 10,
    timeoutSeconds: 10,
  },
  handleDeviceHeartbeat,
);

export const markOfflineDevices = onSchedule(
  {
    region: REGION,
    schedule: 'every 5 minutes',
    timeZone: 'Asia/Jakarta',
  },
  async () => {
    await runMarkOfflineDevices();
  },
);
