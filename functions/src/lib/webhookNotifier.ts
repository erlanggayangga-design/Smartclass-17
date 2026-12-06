import { createHmac } from 'node:crypto';

export type WebhookProvider = 'generic' | 'telegram' | 'whatsapp';
export type NotificationEventType = 'check_in' | 'check_out';

export interface WebhookConfig {
  enabled: boolean;
  provider: WebhookProvider;
  webhookUrl: string;
  notifyOnCheckIn: boolean;
  notifyOnCheckOut: boolean;
}

export interface AttendanceNotificationPayload {
  event: NotificationEventType;
  schoolName: string;
  studentId: string;
  studentName: string;
  nis: string;
  className: string;
  guardianName?: string;
  guardianContact?: string;
  status: 'hadir' | 'terlambat';
  dateKey: string;
  timeHHMM: string;
  deviceName: string;
  offlineBuffered?: boolean;
}

export interface WebhookServerEnv {
  telegramBotToken?: string;
  webhookApiKey?: string;
  webhookSigningSecret?: string;
}

export interface BuiltWebhookRequest {
  url: string;
  headers: Record<string, string>;
  body: string;
}

export function isSafeWebhookUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 256) return false;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }

  if (parsed.protocol !== 'https:') return false;
  if (parsed.username || parsed.password) return false;

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || !host.includes('.')) return false;

  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    return false;
  }

  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const octets = ipv4Match.slice(1).map((n) => Number.parseInt(n, 10));
    if (octets.some((n) => n < 0 || n > 255)) return false;
    const [a, b] = octets;
    if (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127)
    ) {
      return false;
    }
  }

  if (host.includes(':')) return false;

  return true;
}

export function normalizeGuardianContact(raw: string | undefined): string {
  return (raw ?? '').replace(/[\s+]/g, '').trim();
}

export function signWebhookPayload(body: string, secret: string): string {
  return `sha256=${createHmac('sha256', secret).update(body, 'utf8').digest('hex')}`;
}

export function buildAttendanceNotificationMessage(
  payload: AttendanceNotificationPayload,
): string {
  const school = payload.schoolName.trim() || 'Sekolah';
  const greeting = payload.guardianName?.trim()
    ? `Yth. ${payload.guardianName.trim()},\n`
    : '';
  const syncSuffix = payload.offlineBuffered
    ? ' (disinkronkan dari buffer offline)'
    : '';

  if (payload.event === 'check_out') {
    return (
      `${greeting}[${school}] ${payload.studentName} (${payload.className}, NIS ${payload.nis}) ` +
      `telah tap PULANG pukul ${payload.timeHHMM} pada ${payload.dateKey} di ${payload.deviceName}${syncSuffix}.`
    );
  }

  const statusLabel = payload.status === 'terlambat' ? 'TERLAMBAT' : 'HADIR';
  return (
    `${greeting}[${school}] ${payload.studentName} (${payload.className}, NIS ${payload.nis}) ` +
    `tercatat ${statusLabel} pukul ${payload.timeHHMM} pada ${payload.dateKey} di ${payload.deviceName}${syncSuffix}.`
  );
}

export function buildWebhookRequest(
  config: WebhookConfig,
  payload: AttendanceNotificationPayload,
  env: WebhookServerEnv,
): BuiltWebhookRequest | null {
  if (!config.enabled) return null;
  if (payload.event === 'check_in' && !config.notifyOnCheckIn) return null;
  if (payload.event === 'check_out' && !config.notifyOnCheckOut) return null;

  const message = buildAttendanceNotificationMessage(payload);
  const contact = normalizeGuardianContact(payload.guardianContact);

  if (config.provider === 'telegram') {
    const botToken = (env.telegramBotToken ?? '').trim();
    if (!botToken || !contact) return null;

    const url = `https://api.telegram.org/bot${encodeURIComponent(botToken)}/sendMessage`;
    const body = JSON.stringify({
      chat_id: contact,
      text: message,
      disable_web_page_preview: true,
    });
    return {
      url,
      headers: {
        'Content-Type': 'application/json',
      },
      body,
    };
  }

  if (!isSafeWebhookUrl(config.webhookUrl)) {
    return null;
  }

  if (config.provider === 'whatsapp' && !contact) {
    return null;
  }

  const structuredBody =
    config.provider === 'whatsapp'
      ? {
          target: contact,
          phone: contact,
          message,
          event: payload.event,
          schoolName: payload.schoolName,
          student: {
            id: payload.studentId,
            nis: payload.nis,
            name: payload.studentName,
            className: payload.className,
            guardianName: payload.guardianName ?? '',
            guardianContact: contact,
          },
          attendance: {
            status: payload.status,
            dateKey: payload.dateKey,
            time: payload.timeHHMM,
            deviceName: payload.deviceName,
            offlineBuffered: Boolean(payload.offlineBuffered),
          },
        }
      : {
          event: payload.event,
          schoolName: payload.schoolName,
          message,
          student: {
            id: payload.studentId,
            nis: payload.nis,
            name: payload.studentName,
            className: payload.className,
            guardianName: payload.guardianName ?? '',
            guardianContact: contact,
          },
          attendance: {
            status: payload.status,
            dateKey: payload.dateKey,
            time: payload.timeHHMM,
            deviceName: payload.deviceName,
            offlineBuffered: Boolean(payload.offlineBuffered),
          },
          sentAt: new Date().toISOString(),
        };

  const body = JSON.stringify(structuredBody);
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'User-Agent': 'RFID-Attendance-Webhook/1.0',
  };

  const apiKey = (env.webhookApiKey ?? '').trim();
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  const secret = (env.webhookSigningSecret ?? '').trim();
  if (secret) {
    headers['X-Attendance-Signature'] = signWebhookPayload(body, secret);
  }

  return {
    url: config.webhookUrl.trim(),
    headers,
    body,
  };
}

export async function dispatchParentWebhookNotification(
  config: WebhookConfig,
  payload: AttendanceNotificationPayload,
): Promise<{ dispatched: boolean; statusCode?: number }> {
  const built = buildWebhookRequest(config, payload, {
    telegramBotToken: process.env.TELEGRAM_BOT_TOKEN,
    webhookApiKey: process.env.WEBHOOK_API_KEY,
    webhookSigningSecret: process.env.WEBHOOK_SIGNING_SECRET,
  });

  if (!built) {
    return { dispatched: false };
  }

  try {
    const response = await fetch(built.url, {
      method: 'POST',
      headers: built.headers,
      body: built.body,
      redirect: 'error',
      signal: AbortSignal.timeout(4500),
    });
    if (!response.ok) {
      console.warn(
        `[webhookNotifier] Delivery returned HTTP ${response.status} (${config.provider})`,
      );
    }
    return { dispatched: response.ok, statusCode: response.status };
  } catch (error) {
    console.warn('[webhookNotifier] Failed to deliver parent notification:', error);
    return { dispatched: false };
  }
}
