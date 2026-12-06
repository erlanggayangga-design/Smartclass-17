import type { Request, Response } from 'express';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import {
  DEFAULT_SCHOOL_POLICY,
  evaluateAttendanceStatus,
  evaluateCooldown,
  getSchoolDateAndTime,
  isEligibleForCheckOut,
  resolveEffectiveScanDate,
  type SchoolPolicy,
} from '../lib/attendanceEngine.js';
import {
  extractBearerToken,
  normalizeAndValidateRfidUid,
  validateDeviceId,
  verifyDeviceTokenHash,
} from '../lib/deviceAuth.js';
import { getAdminFirestore } from '../lib/firebaseAdmin.js';
import {
  dispatchParentWebhookNotification,
  type WebhookConfig,
  type WebhookProvider,
} from '../lib/webhookNotifier.js';

interface ScanRequestBody {
  rfidUid?: unknown;
  uid?: unknown;
  deviceId?: unknown;
  offlineBuffered?: unknown;
  scannedAtEpoch?: unknown;
}

export async function handleScanRfid(req: Request, res: Response): Promise<void> {
  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, code: 'METHOD_NOT_ALLOWED', message: 'Gunakan metode POST.' });
    return;
  }

  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as ScanRequestBody;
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

  const rfidUid = normalizeAndValidateRfidUid(body.rfidUid ?? body.uid);
  if (!rfidUid) {
    res.status(400).json({
      ok: false,
      code: 'INVALID_RFID_UID',
      message: 'Format UID kartu RFID tidak valid (gunakan 4-32 karakter heksadesimal).',
    });
    return;
  }

  const db = getAdminFirestore();
  const now = new Date();
  const nowTs = Timestamp.fromDate(now);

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

    const deviceData = deviceSnap.data() as { name?: string };
    const deviceName = deviceData.name || deviceId;

    const [cardSnap, settingsSnap] = await Promise.all([
      db.collection('rfid_cards').doc(rfidUid).get(),
      db.collection('settings').doc('school').get(),
    ]);

    const settingsRaw = settingsSnap.exists
      ? (settingsSnap.data() as Partial<SchoolPolicy> & {
          schoolName?: string;
          webhookEnabled?: boolean;
          webhookProvider?: WebhookProvider;
          webhookUrl?: string;
          webhookNotifyOnCheckIn?: boolean;
          webhookNotifyOnCheckOut?: boolean;
        })
      : {};
    const policy: SchoolPolicy = {
      checkInTime: settingsRaw.checkInTime ?? DEFAULT_SCHOOL_POLICY.checkInTime,
      checkOutTime: settingsRaw.checkOutTime ?? DEFAULT_SCHOOL_POLICY.checkOutTime,
      lateThresholdMinutes:
        typeof settingsRaw.lateThresholdMinutes === 'number'
          ? settingsRaw.lateThresholdMinutes
          : DEFAULT_SCHOOL_POLICY.lateThresholdMinutes,
      duplicateScanCooldownSeconds:
        typeof settingsRaw.duplicateScanCooldownSeconds === 'number'
          ? settingsRaw.duplicateScanCooldownSeconds
          : DEFAULT_SCHOOL_POLICY.duplicateScanCooldownSeconds,
      timezone: settingsRaw.timezone ?? DEFAULT_SCHOOL_POLICY.timezone,
    };
    const schoolName =
      typeof settingsRaw.schoolName === 'string' && settingsRaw.schoolName.trim()
        ? settingsRaw.schoolName.trim()
        : 'Sekolah';
    const webhookConfig: WebhookConfig = {
      enabled: settingsRaw.webhookEnabled === true,
      provider:
        settingsRaw.webhookProvider === 'telegram' ||
        settingsRaw.webhookProvider === 'whatsapp' ||
        settingsRaw.webhookProvider === 'generic'
          ? settingsRaw.webhookProvider
          : 'generic',
      webhookUrl: typeof settingsRaw.webhookUrl === 'string' ? settingsRaw.webhookUrl : '',
      notifyOnCheckIn: settingsRaw.webhookNotifyOnCheckIn !== false,
      notifyOnCheckOut: settingsRaw.webhookNotifyOnCheckOut !== false,
    };

    if (!cardSnap.exists) {
      await Promise.all([
        recordDeviceEvent(db, deviceId, nowTs, {
          eventType: 'scan_unknown',
          message: `Kartu RFID tidak terdaftar (${rfidUid}).`,
          rfidUid,
        }),
        recordUnregisteredScan(db, rfidUid, deviceId, deviceName, nowTs),
      ]);
      res.status(404).json({
        ok: false,
        code: 'CARD_NOT_FOUND',
        message: 'Kartu RFID belum terdaftar di sistem.',
        rfidUid,
      });
      return;
    }

    const cardData = cardSnap.data() as { studentId?: string; status?: string };
    if (cardData.status !== 'active' || !cardData.studentId) {
      await recordDeviceEvent(db, deviceId, nowTs, {
        eventType: 'scan_unknown',
        message: `Kartu RFID berstatus ${cardData.status ?? 'nonaktif'}.`,
        rfidUid,
      });
      res.status(403).json({
        ok: false,
        code: 'CARD_INACTIVE',
        message: 'Kartu RFID tidak aktif atau ditandai hilang.',
        rfidUid,
      });
      return;
    }

    const studentSnap = await db.collection('students').doc(cardData.studentId).get();
    if (!studentSnap.exists) {
      await recordDeviceEvent(db, deviceId, nowTs, {
        eventType: 'scan_unknown',
        message: `Data siswa untuk kartu ${rfidUid} tidak ditemukan.`,
        rfidUid,
      });
      res.status(404).json({
        ok: false,
        code: 'STUDENT_NOT_FOUND',
        message: 'Siswa pemilik kartu tidak ditemukan.',
      });
      return;
    }

    const student = studentSnap.data() as {
      nis: string;
      fullName: string;
      classId: string;
      className: string;
      active: boolean;
      guardianName?: string;
      guardianContact?: string;
    };

    if (!student.active) {
      await recordDeviceEvent(db, deviceId, nowTs, {
        eventType: 'scan_unknown',
        message: `Siswa ${student.fullName} berstatus nonaktif.`,
        rfidUid,
      });
      res.status(403).json({
        ok: false,
        code: 'STUDENT_INACTIVE',
        message: 'Akun siswa berstatus tidak aktif.',
      });
      return;
    }

    const offlineBuffered = body.offlineBuffered === true;
    const { effectiveDate, usedBufferedTimestamp } = resolveEffectiveScanDate(
      now,
      body.scannedAtEpoch,
      offlineBuffered,
    );
    const effectiveTs = Timestamp.fromDate(effectiveDate);
    const { dateKey, timeHHMM } = getSchoolDateAndTime(effectiveDate, policy.timezone);

    // Dual equality query uses Firestore automatic single-field index merge
    const todayAttendanceSnap = await db
      .collection('attendance')
      .where('studentId', '==', studentSnap.id)
      .where('dateKey', '==', dateKey)
      .limit(10)
      .get();

    let latestActivityMs: number | null = null;
    let existingDocRef: FirebaseFirestore.DocumentReference | null = null;
    let existingDailyStatus: string | null = null;
    let existingHasCheckOut = false;

    for (const docSnap of todayAttendanceSnap.docs) {
      const row = docSnap.data() as {
        scannedAt?: Timestamp;
        checkOutAt?: Timestamp;
        status?: string;
      };
      const scannedMs =
        row.scannedAt && typeof row.scannedAt.toMillis === 'function'
          ? row.scannedAt.toMillis()
          : 0;
      const checkOutMs =
        row.checkOutAt && typeof row.checkOutAt.toMillis === 'function'
          ? row.checkOutAt.toMillis()
          : 0;
      const activityMs = Math.max(scannedMs, checkOutMs);

      if (latestActivityMs === null || activityMs > latestActivityMs) {
        latestActivityMs = activityMs;
        existingDocRef = docSnap.ref;
        existingDailyStatus = row.status ?? null;
        existingHasCheckOut = checkOutMs > 0;
      }
    }

    const cooldown = evaluateCooldown(
      latestActivityMs,
      effectiveDate.getTime(),
      policy.duplicateScanCooldownSeconds,
    );

    if (cooldown.blocked) {
      await recordDeviceEvent(db, deviceId, nowTs, {
        eventType: 'scan_duplicate',
        message: `Scan ganda dicegah untuk ${student.fullName} (tunggu ${cooldown.remainingSeconds} dtk).`,
        rfidUid,
      });
      res.status(409).json({
        ok: false,
        code: 'DUPLICATE_SCAN',
        message: `Kartu baru saja dipindai. Coba lagi dalam ${cooldown.remainingSeconds} detik.`,
        remainingSeconds: cooldown.remainingSeconds,
        studentName: student.fullName,
        className: student.className,
      });
      return;
    }

    if (existingDailyStatus === 'hadir' || existingDailyStatus === 'terlambat') {
      if (
        existingDocRef &&
        !existingHasCheckOut &&
        isEligibleForCheckOut(timeHHMM, policy.checkOutTime)
      ) {
        const deviceRef = db.collection('devices').doc(deviceId);
        const logRef = deviceRef.collection('logs').doc();
        const batch = db.batch();
        batch.update(existingDocRef, { checkOutAt: effectiveTs });
        batch.update(deviceRef, {
          status: 'online',
          lastSeenAt: nowTs,
          updatedAt: nowTs,
        });
        batch.set(logRef, {
          deviceId,
          eventType: 'scan_accepted',
          message: `${student.fullName} (${student.className}) tercatat pulang pukul ${timeHHMM}${offlineBuffered ? ' [sync offline]' : ''}.`.slice(
            0,
            200,
          ),
          rfidUid,
          createdAt: nowTs,
        });
        await batch.commit();

        const webhookOutcome = await dispatchParentWebhookNotification(webhookConfig, {
          event: 'check_out',
          schoolName,
          studentId: studentSnap.id,
          studentName: student.fullName,
          nis: student.nis,
          className: student.className,
          guardianName: student.guardianName,
          guardianContact: student.guardianContact,
          status: existingDailyStatus,
          dateKey,
          timeHHMM,
          deviceName,
          offlineBuffered,
        });

        res.status(200).json({
          ok: true,
          code: 'CHECKOUT_RECORDED',
          message: `${student.fullName} tercatat pulang pukul ${timeHHMM}.`,
          status: existingDailyStatus,
          studentName: student.fullName,
          className: student.className,
          dateKey,
          time: timeHHMM,
          offlineBuffered,
          usedBufferedTimestamp,
          webhookDispatched: webhookOutcome.dispatched,
        });
        return;
      }

      await recordDeviceEvent(db, deviceId, nowTs, {
        eventType: 'scan_duplicate',
        message: `${student.fullName} sudah tercatat ${existingDailyStatus} hari ini.`,
        rfidUid,
      });
      res.status(200).json({
        ok: true,
        code: 'ALREADY_RECORDED',
        message: `${student.fullName} sudah tercatat absen hari ini.`,
        status: existingDailyStatus,
        studentName: student.fullName,
        className: student.className,
        dateKey,
      });
      return;
    }

    const attendanceStatus = evaluateAttendanceStatus(
      timeHHMM,
      policy.checkInTime,
      policy.lateThresholdMinutes,
    );

    const attendanceRef = db.collection('attendance').doc();
    const deviceRef = db.collection('devices').doc(deviceId);
    const logRef = deviceRef.collection('logs').doc();

    const batch = db.batch();
    batch.set(attendanceRef, {
      studentId: studentSnap.id,
      studentName: student.fullName,
      nis: student.nis,
      classId: student.classId,
      className: student.className,
      rfidUid,
      deviceId,
      deviceName,
      dateKey,
      status: attendanceStatus,
      scannedAt: effectiveTs,
      createdAt: nowTs,
    });
    batch.update(deviceRef, {
      status: 'online',
      lastSeenAt: nowTs,
      updatedAt: nowTs,
    });
    batch.set(logRef, {
      deviceId,
      eventType: 'scan_accepted',
      message: `${student.fullName} (${student.className}) tercatat ${attendanceStatus} pukul ${timeHHMM}${offlineBuffered ? ' [sync offline]' : ''}.`.slice(
        0,
        200,
      ),
      rfidUid,
      createdAt: nowTs,
    });
    await batch.commit();

    const webhookOutcome = await dispatchParentWebhookNotification(webhookConfig, {
      event: 'check_in',
      schoolName,
      studentId: studentSnap.id,
      studentName: student.fullName,
      nis: student.nis,
      className: student.className,
      guardianName: student.guardianName,
      guardianContact: student.guardianContact,
      status: attendanceStatus,
      dateKey,
      timeHHMM,
      deviceName,
      offlineBuffered,
    });

    res.status(201).json({
      ok: true,
      code: 'ATTENDANCE_RECORDED',
      attendanceId: attendanceRef.id,
      status: attendanceStatus,
      studentName: student.fullName,
      nis: student.nis,
      className: student.className,
      dateKey,
      time: timeHHMM,
      offlineBuffered,
      usedBufferedTimestamp,
      webhookDispatched: webhookOutcome.dispatched,
    });
  } catch (error) {
    console.error('scanRfid internal error:', error);
    res.status(500).json({
      ok: false,
      code: 'INTERNAL_ERROR',
      message: 'Terjadi kesalahan internal saat memproses pemindaian RFID.',
    });
  }
}

async function recordDeviceEvent(
  db: ReturnType<typeof getAdminFirestore>,
  deviceId: string,
  nowTs: Timestamp,
  event: {
    eventType: 'scan_unknown' | 'scan_duplicate';
    message: string;
    rfidUid?: string;
  },
): Promise<void> {
  const deviceRef = db.collection('devices').doc(deviceId);
  const logRef = deviceRef.collection('logs').doc();
  const batch = db.batch();
  batch.update(deviceRef, {
    status: 'online',
    lastSeenAt: nowTs,
    updatedAt: nowTs,
  });
  batch.set(logRef, {
    deviceId,
    eventType: event.eventType,
    message: event.message.slice(0, 200),
    ...(event.rfidUid ? { rfidUid: event.rfidUid } : {}),
    createdAt: nowTs,
  });
  await batch.commit();
}

async function recordUnregisteredScan(
  db: ReturnType<typeof getAdminFirestore>,
  rfidUid: string,
  deviceId: string,
  deviceName: string,
  nowTs: Timestamp,
): Promise<void> {
  await db
    .collection('unregistered_scans')
    .doc(rfidUid)
    .set(
      {
        rfidUid,
        deviceId,
        deviceName: deviceName.slice(0, 64),
        scanCount: FieldValue.increment(1),
        lastScannedAt: nowTs,
      },
      { merge: true },
    );
}
