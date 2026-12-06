import type { Request, Response } from 'express';
import { Timestamp } from 'firebase-admin/firestore';
import {
  extractBearerToken,
  validateDeviceId,
  verifyDeviceTokenHash,
} from '../lib/deviceAuth.js';
import { getAdminFirestore } from '../lib/firebaseAdmin.js';

interface HeartbeatRequestBody {
  deviceId?: unknown;
  firmwareVersion?: unknown;
}

const FIRMWARE_REGEX = /^[0-9A-Za-z._-]{1,24}$/;

export async function handleDeviceHeartbeat(
  req: Request,
  res: Response,
): Promise<void> {
  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, code: 'METHOD_NOT_ALLOWED', message: 'Gunakan metode POST.' });
    return;
  }

  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as HeartbeatRequestBody;
  const deviceId = validateDeviceId(req.header('x-device-id') ?? body.deviceId);
  const bearerToken = extractBearerToken(req.header('authorization'));

  if (!deviceId || !bearerToken) {
    res.status(401).json({
      ok: false,
      code: 'UNAUTHORIZED',
      message: 'Header X-Device-Id dan Authorization Bearer token wajib disertakan.',
    });
    return;
  }

  const rawFw = typeof body.firmwareVersion === 'string' ? body.firmwareVersion.trim() : '';
  const validFw = rawFw && FIRMWARE_REGEX.test(rawFw) ? rawFw : null;

  const db = getAdminFirestore();
  const nowTs = Timestamp.now();

  try {
    const [credSnap, deviceSnap] = await Promise.all([
      db.collection('device_credentials').doc(deviceId).get(),
      db.collection('devices').doc(deviceId).get(),
    ]);

    if (!credSnap.exists || !deviceSnap.exists) {
      res.status(401).json({
        ok: false,
        code: 'UNAUTHORIZED',
        message: 'Perangkat atau kredensial tidak valid.',
      });
      return;
    }

    const credData = credSnap.data() as { tokenHash?: string; active?: boolean };
    if (
      credData.active !== true ||
      typeof credData.tokenHash !== 'string' ||
      !verifyDeviceTokenHash(bearerToken, credData.tokenHash)
    ) {
      res.status(401).json({
        ok: false,
        code: 'UNAUTHORIZED',
        message: 'Token perangkat tidak valid atau telah dinonaktifkan.',
      });
      return;
    }

    const deviceRef = db.collection('devices').doc(deviceId);
    const logRef = deviceRef.collection('logs').doc();
    const updatePayload: Record<string, unknown> = {
      status: 'online',
      lastSeenAt: nowTs,
      updatedAt: nowTs,
    };
    if (validFw) {
      updatePayload.firmwareVersion = validFw;
    }

    const batch = db.batch();
    batch.update(deviceRef, updatePayload);
    batch.set(logRef, {
      deviceId,
      eventType: 'heartbeat',
      message: validFw
        ? `Heartbeat diterima (firmware v${validFw}).`
        : 'Heartbeat diterima dari perangkat ESP32.',
      createdAt: nowTs,
    });
    await batch.commit();

    res.status(200).json({
      ok: true,
      code: 'HEARTBEAT_OK',
      deviceId,
      serverTime: nowTs.toDate().toISOString(),
    });
  } catch (error) {
    console.error('deviceHeartbeat internal error:', error);
    res.status(500).json({
      ok: false,
      code: 'INTERNAL_ERROR',
      message: 'Terjadi kesalahan internal saat memproses heartbeat perangkat.',
    });
  }
}
