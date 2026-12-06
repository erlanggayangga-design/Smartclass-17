import type { FormEvent } from 'react';
import { Bell, Save } from 'lucide-react';
import type { SchoolSettingsFormInput } from '../../lib/managementUtils';
import type { WebhookProvider } from '../../types/domain';
import { Surface } from '../ui/Surface';
import { SelectInput, TextInput } from '../ui/Input';
import { Button } from '../ui/Button';
import { StatusText } from '../ui/StatusText';

interface WebhookSettingsSectionProps {
  form: SchoolSettingsFormInput;
  errors: Partial<Record<keyof SchoolSettingsFormInput, string>>;
  saving: boolean;
  disabled: boolean;
  onChange: (patch: Partial<SchoolSettingsFormInput>) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}

export function WebhookSettingsSection({
  form,
  errors,
  saving,
  disabled,
  onChange,
  onSubmit,
}: WebhookSettingsSectionProps) {
  const provider: WebhookProvider = form.webhookProvider ?? 'generic';
  const enabled = Boolean(form.webhookEnabled);

  return (
    <Surface>
      <div className="flex flex-col gap-2 border-b border-[#E2E8F0] pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-[#1E3A5F]" aria-hidden="true" />
            <h2 className="text-base font-semibold text-[#0F172A]">
              Notifikasi Orang Tua (Webhook)
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-[#64748B]">
            Kirim notifikasi otomatis dari Cloud Functions setiap kali siswa men-tap kartu RFID
            di gerbang masuk atau pulang.
          </p>
        </div>
        <StatusText
          tone={enabled ? 'ok' : 'neutral'}
          label={enabled ? 'Notifikasi Aktif' : 'Nonaktif'}
        />
      </div>

      <form onSubmit={onSubmit} noValidate className="mt-5 space-y-4">
        <label className="flex min-h-[42px] items-center gap-2.5 text-sm font-medium text-[#0F172A] cursor-pointer">
          <input
            type="checkbox"
            checked={enabled}
            disabled={disabled}
            onChange={(e) => onChange({ webhookEnabled: e.target.checked })}
            className="h-4 w-4 rounded border-[#CBD5E1] accent-[#1E3A5F]"
          />
          <span>Aktifkan pengiriman notifikasi absensi otomatis ke orang tua</span>
        </label>

        <div className="grid gap-4 sm:grid-cols-12">
          <div className="sm:col-span-4">
            <SelectInput
              id="settings-webhook-provider"
              label="Kanal / Format Payload"
              value={provider}
              disabled={disabled}
              onChange={(e) =>
                onChange({ webhookProvider: e.target.value as WebhookProvider })
              }
            >
              <option value="whatsapp">WhatsApp Gateway (Fonnte / Wablas / n8n)</option>
              <option value="telegram">Telegram Bot API</option>
              <option value="generic">Webhook JSON Kustom</option>
            </SelectInput>
          </div>

          <div className="sm:col-span-8">
            <TextInput
              id="settings-webhook-url"
              label={
                provider === 'telegram'
                  ? 'URL Endpoint (Otomatis ke api.telegram.org)'
                  : 'URL Endpoint Webhook (Wajib HTTPS)'
              }
              type="url"
              placeholder={
                provider === 'telegram'
                  ? 'Tidak perlu diisi — server memakai TELEGRAM_BOT_TOKEN'
                  : provider === 'whatsapp'
                    ? 'https://api.fonnte.com/send atau URL gateway WA Anda'
                    : 'https://hook.sekolah.sch.id/attendance'
              }
              value={provider === 'telegram' ? '' : (form.webhookUrl ?? '')}
              disabled={disabled || provider === 'telegram'}
              onChange={(e) => onChange({ webhookUrl: e.target.value })}
              error={errors.webhookUrl}
              maxLength={256}
              hint={
                provider === 'telegram'
                  ? 'Isi Chat ID Telegram pada kolom Kontak Notifikasi di profil masing-masing siswa.'
                  : 'Hanya menerima endpoint publik HTTPS. Alamat lokal/privat otomatis ditolak.'
              }
              className="font-mono text-xs"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-6 pt-1">
          <label className="flex min-h-[40px] items-center gap-2.5 text-sm text-[#0F172A] cursor-pointer">
            <input
              type="checkbox"
              checked={form.webhookNotifyOnCheckIn ?? true}
              disabled={disabled}
              onChange={(e) => onChange({ webhookNotifyOnCheckIn: e.target.checked })}
              className="h-4 w-4 rounded border-[#CBD5E1] accent-[#1E3A5F]"
            />
            <span>Kirim saat tap masuk (Hadir / Terlambat)</span>
          </label>
          <label className="flex min-h-[40px] items-center gap-2.5 text-sm text-[#0F172A] cursor-pointer">
            <input
              type="checkbox"
              checked={form.webhookNotifyOnCheckOut ?? true}
              disabled={disabled}
              onChange={(e) => onChange({ webhookNotifyOnCheckOut: e.target.checked })}
              className="h-4 w-4 rounded border-[#CBD5E1] accent-[#1E3A5F]"
            />
            <span>Kirim saat tap pulang (Check-out)</span>
          </label>
        </div>

        <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-3 text-xs text-[#475569]">
          <p className="font-semibold text-[#0F172A]">Keamanan Token &amp; Rahasia Server</p>
          <p className="mt-1 leading-relaxed">
            Demi keamanan, token API tidak disimpan di browser maupun Firestore. Atur variabel{' '}
            <span className="font-mono text-[#0F172A]">TELEGRAM_BOT_TOKEN</span>,{' '}
            <span className="font-mono text-[#0F172A]">WEBHOOK_API_KEY</span>, atau{' '}
            <span className="font-mono text-[#0F172A]">WEBHOOK_SIGNING_SECRET</span> di{' '}
            <span className="font-mono text-[#0F172A]">functions/.env</span> sebelum deploy Cloud
            Functions.
          </p>
        </div>

        <div className="border-t border-[#E2E8F0] pt-4">
          <Button type="submit" variant="primary" loading={saving} disabled={disabled}>
            <Save className="h-4 w-4" aria-hidden="true" />
            Simpan Pengaturan Notifikasi
          </Button>
        </div>
      </form>
    </Surface>
  );
}
