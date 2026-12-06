import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractBearerToken,
  hashDeviceToken,
  normalizeAndValidateRfidUid,
  validateDeviceId,
  verifyDeviceTokenHash,
} from './deviceAuth';
import {
  evaluateAttendanceStatus,
  evaluateCooldown,
  getSchoolDateAndTime,
  isEligibleForCheckOut,
  resolveEffectiveScanDate,
} from './attendanceEngine';
import {
  buildWebhookRequest,
  isSafeWebhookUrl,
  signWebhookPayload,
} from './webhookNotifier';

test('hashDeviceToken and verifyDeviceTokenHash perform constant-time SHA-256 verification', () => {
  const token = 'rfid_dev_0123456789abcdef0123456789abcdef';
  const digest = hashDeviceToken(token);
  assert.equal(digest.length, 64);
  assert.match(digest, /^[0-9a-f]{64}$/);
  assert.equal(verifyDeviceTokenHash(token, digest), true);
  assert.equal(verifyDeviceTokenHash(token + 'x', digest), false);
  assert.equal(verifyDeviceTokenHash(token, 'not-a-sha256-hash'), false);
});

test('extractBearerToken parses valid Authorization Bearer headers and rejects malformed values', () => {
  assert.equal(
    extractBearerToken('Bearer rfid_dev_1234567890abcdef'),
    'rfid_dev_1234567890abcdef',
  );
  assert.equal(extractBearerToken('Basic abcdef1234567890'), null);
  assert.equal(extractBearerToken('Bearer short'), null);
  assert.equal(extractBearerToken(undefined), null);
});

test('validateDeviceId and normalizeAndValidateRfidUid reject injection payloads', () => {
  assert.equal(validateDeviceId('esp32-gerbang-01'), 'esp32-gerbang-01');
  assert.equal(validateDeviceId('../etc/passwd'), null);
  assert.equal(validateDeviceId('ab'), null);

  assert.equal(normalizeAndValidateRfidUid('a1:b2:c3:d4'), 'A1B2C3D4');
  assert.equal(normalizeAndValidateRfidUid('invalid-uid!'), null);
});

test('getSchoolDateAndTime resolves accurate local school calendar date and HH:MM', () => {
  // 2026-12-05T00:15:00Z is 07:15 in Asia/Jakarta (UTC+7)
  const utcDate = new Date('2026-12-05T00:15:00.000Z');
  const wib = getSchoolDateAndTime(utcDate, 'Asia/Jakarta');
  assert.equal(wib.dateKey, '2026-12-05');
  assert.equal(wib.timeHHMM, '07:15');

  const wita = getSchoolDateAndTime(utcDate, 'Asia/Makassar');
  assert.equal(wita.timeHHMM, '08:15');
});

test('evaluateAttendanceStatus, isEligibleForCheckOut, and evaluateCooldown enforce school policy', () => {
  assert.equal(evaluateAttendanceStatus('07:00', '07:00', 15), 'hadir');
  assert.equal(evaluateAttendanceStatus('07:15', '07:00', 15), 'hadir');
  assert.equal(evaluateAttendanceStatus('07:16', '07:00', 15), 'terlambat');

  assert.equal(isEligibleForCheckOut('13:59', '14:00'), false);
  assert.equal(isEligibleForCheckOut('14:00', '14:00'), true);
  assert.equal(isEligibleForCheckOut('15:30', '14:00'), true);

  const now = 1_700_000_050_000;
  const blocked = evaluateCooldown(now - 20_000, now, 60);
  assert.equal(blocked.blocked, true);
  assert.equal(blocked.remainingSeconds, 40);

  const allowed = evaluateCooldown(now - 61_000, now, 60);
  assert.equal(allowed.blocked, false);
  assert.equal(allowed.remainingSeconds, 0);
});

test('resolveEffectiveScanDate accepts bounded offline timestamps and rejects future/ancient/uninitialized epochs', () => {
  const serverNow = new Date('2026-12-05T02:00:00.000Z');
  const tenMinutesAgoEpoch = Math.floor((serverNow.getTime() - 10 * 60 * 1000) / 1000);

  const accepted = resolveEffectiveScanDate(serverNow, tenMinutesAgoEpoch, true);
  assert.equal(accepted.usedBufferedTimestamp, true);
  assert.equal(accepted.effectiveDate.getTime(), tenMinutesAgoEpoch * 1000);

  // Ignored when offlineBuffered is false
  const nonOffline = resolveEffectiveScanDate(serverNow, tenMinutesAgoEpoch, false);
  assert.equal(nonOffline.usedBufferedTimestamp, false);
  assert.equal(nonOffline.effectiveDate.getTime(), serverNow.getTime());

  // Uninitialized ESP32 RTC epoch (0 or 1970) falls back to server time
  const uninitialized = resolveEffectiveScanDate(serverNow, 0, true);
  assert.equal(uninitialized.usedBufferedTimestamp, false);

  // Future spoofing (> 2 min ahead) falls back to server time
  const futureEpoch = Math.floor((serverNow.getTime() + 10 * 60 * 1000) / 1000);
  const futureRejected = resolveEffectiveScanDate(serverNow, futureEpoch, true);
  assert.equal(futureRejected.usedBufferedTimestamp, false);

  // Older than 72 hours falls back to server time
  const staleEpoch = Math.floor((serverNow.getTime() - 80 * 3600 * 1000) / 1000);
  const staleRejected = resolveEffectiveScanDate(serverNow, staleEpoch, true);
  assert.equal(staleRejected.usedBufferedTimestamp, false);
});

test('webhookNotifier enforces SSRF URL rules and builds signed payloads for Telegram, WhatsApp, and Generic channels', () => {
  assert.equal(isSafeWebhookUrl('https://hook.sekolah.sch.id/notify'), true);
  assert.equal(isSafeWebhookUrl('http://hook.sekolah.sch.id/notify'), false);
  assert.equal(isSafeWebhookUrl('https://169.254.169.254/computeMetadata'), false);
  assert.equal(isSafeWebhookUrl('https://127.0.0.1:8080/hook'), false);
  assert.equal(isSafeWebhookUrl('https://10.1.2.3/hook'), false);

  const samplePayload = {
    event: 'check_in' as const,
    schoolName: 'SMA Negeri 1',
    studentId: 'st-1',
    studentName: 'Alya Pratama',
    nis: '20260001',
    className: 'X IPA 1',
    guardianName: 'Ibu Sari',
    guardianContact: '+62 81234567890',
    status: 'hadir' as const,
    dateKey: '2026-12-05',
    timeHHMM: '06:55',
    deviceName: 'Gerbang Utama',
    offlineBuffered: true,
  };

  // Telegram mode uses fixed api.telegram.org endpoint with server token
  const tgReq = buildWebhookRequest(
    {
      enabled: true,
      provider: 'telegram',
      webhookUrl: '',
      notifyOnCheckIn: true,
      notifyOnCheckOut: true,
    },
    samplePayload,
    { telegramBotToken: '123456:TEST_TOKEN' },
  );
  assert.ok(tgReq);
  assert.ok(tgReq.url.startsWith('https://api.telegram.org/bot'));
  const tgBody = JSON.parse(tgReq.body);
  assert.equal(tgBody.chat_id, '6281234567890');
  assert.match(tgBody.text, /HADIR/);
  assert.match(tgBody.text, /buffer offline/);

  // WhatsApp gateway attaches Bearer API key and HMAC-SHA256 signature
  const waReq = buildWebhookRequest(
    {
      enabled: true,
      provider: 'whatsapp',
      webhookUrl: 'https://api.fonnte.com/send',
      notifyOnCheckIn: true,
      notifyOnCheckOut: true,
    },
    samplePayload,
    { webhookApiKey: 'test-key', webhookSigningSecret: 'test-secret' },
  );
  assert.ok(waReq);
  assert.equal(waReq.headers.Authorization, 'Bearer test-key');
  assert.equal(
    waReq.headers['X-Attendance-Signature'],
    signWebhookPayload(waReq.body, 'test-secret'),
  );

  // Blocked if URL is private IP even when enabled
  const blockedReq = buildWebhookRequest(
    {
      enabled: true,
      provider: 'generic',
      webhookUrl: 'https://192.168.1.10/webhook',
      notifyOnCheckIn: true,
      notifyOnCheckOut: true,
    },
    samplePayload,
    {},
  );
  assert.equal(blockedReq, null);
});

