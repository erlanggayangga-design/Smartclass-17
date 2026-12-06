import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import { firebaseConfig } from '../../lib/firebase';
import {
  buildCloudFunctionUrls,
  ESP32_FEEDBACK_PATTERNS,
  ESP32_RC522_PINOUT,
  generateEsp32SecretsHeader,
  isValidHttpsEndpoint,
} from '../../lib/esp32Provisioning';
import { useToast } from '../../contexts/ToastContext';
import type { RfidDevice } from '../../types/domain';
import { Modal } from '../ui/Modal';
import { TextInput } from '../ui/Input';
import { Button } from '../ui/Button';

interface Esp32ProvisioningModalProps {
  open: boolean;
  device: RfidDevice | null;
  initialRawToken?: string;
  onClose: () => void;
}

type ModalTab = 'config' | 'wiring';

export function Esp32ProvisioningModal({
  open,
  device,
  initialRawToken = '',
  onClose,
}: Esp32ProvisioningModalProps) {
  const { notify } = useToast();
  const defaultUrls = useMemo(
    () => buildCloudFunctionUrls(firebaseConfig.projectId),
    [],
  );

  const [activeTab, setActiveTab] = useState<ModalTab>('config');
  const [wifiSsid, setWifiSsid] = useState('');
  const [wifiPassword, setWifiPassword] = useState('');
  const [deviceToken, setDeviceToken] = useState(initialRawToken);
  const [scanRfidUrl, setScanRfidUrl] = useState(defaultUrls.scanRfidUrl);
  const [heartbeatUrl, setHeartbeatUrl] = useState(defaultUrls.heartbeatUrl);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    setActiveTab('config');
    setDeviceToken(initialRawToken);
    setScanRfidUrl(defaultUrls.scanRfidUrl);
    setHeartbeatUrl(defaultUrls.heartbeatUrl);
    setCopied(false);
  }, [open, device?.id, initialRawToken, defaultUrls.scanRfidUrl, defaultUrls.heartbeatUrl]);

  const scanUrlError = !isValidHttpsEndpoint(scanRfidUrl)
    ? 'Endpoint wajib menggunakan HTTPS yang valid.'
    : undefined;
  const heartbeatUrlError = !isValidHttpsEndpoint(heartbeatUrl)
    ? 'Endpoint wajib menggunakan HTTPS yang valid.'
    : undefined;
  const endpointsValid = !scanUrlError && !heartbeatUrlError;

  const secretsContent = useMemo(() => {
    if (!device) return '';
    return generateEsp32SecretsHeader({
      wifiSsid,
      wifiPassword,
      deviceId: device.deviceId,
      deviceToken,
      firmwareVersion: device.firmwareVersion,
      scanRfidUrl,
      heartbeatUrl,
    });
  }, [
    device,
    wifiSsid,
    wifiPassword,
    deviceToken,
    scanRfidUrl,
    heartbeatUrl,
  ]);

  const handleCopy = async () => {
    if (!endpointsValid) return;
    try {
      await navigator.clipboard.writeText(secretsContent);
      setCopied(true);
      notify({
        tone: 'success',
        title: 'Isi secrets.h disalin',
        description: 'Simpan ke folder firmware/esp32_rfid_attendance/secrets.h.',
      });
    } catch {
      notify({
        tone: 'error',
        title: 'Gagal menyalin otomatis',
        description: 'Gunakan tombol Unduh secrets.h atau blok teks secara manual.',
      });
    }
  };

  const handleDownload = () => {
    if (!endpointsValid || !device) return;
    const blob = new Blob([secretsContent], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'secrets.h';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);

    notify({
      tone: 'success',
      title: 'File secrets.h diunduh',
      description: `Letakkan file ini bersama esp32_rfid_attendance.ino untuk ${device.deviceId}.`,
    });
  };

  return (
    <Modal
      open={open && Boolean(device)}
      size="lg"
      title={device ? `Konfigurasi Firmware ESP32 — ${device.name}` : 'Konfigurasi ESP32'}
      description="Hasilkan file secrets.h secara lokal di browser (kata sandi WiFi dan token tidak dikirim atau disimpan ke database)."
      onClose={onClose}
    >
      {device && (
        <div className="space-y-5">
          {/* Sub-navigation Tabs */}
          <div
            role="tablist"
            aria-label="Tab konfigurasi ESP32"
            className="flex border-b border-[#E2E8F0]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'config'}
              onClick={() => setActiveTab('config')}
              className={[
                '-mb-px border-b-2 px-4 py-2.5 text-xs font-semibold transition-colors cursor-pointer',
                activeTab === 'config'
                  ? 'border-[#1E3A5F] text-[#1E3A5F]'
                  : 'border-transparent text-[#64748B] hover:text-[#0F172A]',
              ].join(' ')}
            >
              Generator secrets.h
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'wiring'}
              onClick={() => setActiveTab('wiring')}
              className={[
                '-mb-px border-b-2 px-4 py-2.5 text-xs font-semibold transition-colors cursor-pointer',
                activeTab === 'wiring'
                  ? 'border-[#1E3A5F] text-[#1E3A5F]'
                  : 'border-transparent text-[#64748B] hover:text-[#0F172A]',
              ].join(' ')}
            >
              Wiring RC522 &amp; Feedback LED
            </button>
          </div>

          {activeTab === 'config' ? (
            <div className="space-y-4">
              <div className="grid gap-3.5 sm:grid-cols-2">
                <TextInput
                  id="esp32-wifi-ssid"
                  label="SSID WiFi (2.4 GHz)"
                  placeholder="Contoh: WiFi-Sekolah-2.4G"
                  value={wifiSsid}
                  onChange={(e) => {
                    setWifiSsid(e.target.value);
                    setCopied(false);
                  }}
                  maxLength={64}
                />
                <TextInput
                  id="esp32-wifi-pass"
                  label="Kata Sandi WiFi"
                  type="password"
                  placeholder="Hanya dipakai untuk membentuk file"
                  value={wifiPassword}
                  onChange={(e) => {
                    setWifiPassword(e.target.value);
                    setCopied(false);
                  }}
                  maxLength={128}
                />
              </div>

              <TextInput
                id="esp32-device-token"
                label="Token API Perangkat (Bearer)"
                placeholder="Tempel token rfid_dev_... yang baru dibuat"
                hint="Jika kosong, placeholder akan disisipkan agar dapat Anda lengkapi di Arduino IDE."
                value={deviceToken}
                onChange={(e) => {
                  setDeviceToken(e.target.value);
                  setCopied(false);
                }}
                className="font-mono"
                maxLength={128}
              />

              <div className="grid gap-3.5 sm:grid-cols-2">
                <TextInput
                  id="esp32-scan-url"
                  label="Endpoint scanRfid (HTTPS)"
                  value={scanRfidUrl}
                  onChange={(e) => {
                    setScanRfidUrl(e.target.value);
                    setCopied(false);
                  }}
                  error={scanUrlError}
                  className="font-mono text-xs"
                />
                <TextInput
                  id="esp32-heartbeat-url"
                  label="Endpoint deviceHeartbeat (HTTPS)"
                  value={heartbeatUrl}
                  onChange={(e) => {
                    setHeartbeatUrl(e.target.value);
                    setCopied(false);
                  }}
                  error={heartbeatUrlError}
                  className="font-mono text-xs"
                />
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-xs font-medium text-[#334155]">
                    Pratinjau <span className="font-mono">firmware/esp32_rfid_attendance/secrets.h</span>
                  </span>
                  <span className="font-mono text-[11px] text-[#64748B]">
                    TLS: GTS Root R1 CA
                  </span>
                </div>
                <pre className="max-h-56 overflow-x-auto overflow-y-auto rounded-md border border-[#E2E8F0] bg-[#0F172A] p-3.5 font-mono text-[11px] leading-relaxed text-[#E2E8F0]">
                  {secretsContent}
                </pre>
              </div>

              <div className="flex flex-col-reverse gap-2 border-t border-[#E2E8F0] pt-4 sm:flex-row sm:justify-end">
                <Button variant="secondary" onClick={onClose}>
                  Tutup
                </Button>
                <Button
                  variant="secondary"
                  disabled={!endpointsValid}
                  onClick={handleCopy}
                >
                  {copied ? (
                    <>
                      <Check className="h-4 w-4" aria-hidden="true" />
                      Tersalin
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4" aria-hidden="true" />
                      Salin secrets.h
                    </>
                  )}
                </Button>
                <Button
                  variant="primary"
                  disabled={!endpointsValid}
                  onClick={handleDownload}
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  Unduh secrets.h
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="rounded-md border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2.5 text-xs text-[#92400E]">
                <strong>Perhatian Daya:</strong> Sambungkan modul RC522 hanya ke pin{' '}
                <span className="font-mono font-semibold">3V3</span> ESP32 (jangan pernah ke
                5V). Library yang dibutuhkan: <span className="font-mono">MFRC522</span> dan{' '}
                <span className="font-mono">ArduinoJson v7</span>.
              </div>

              <div>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#475569]">
                  Pemetaan Pin ESP32 DevKit v1 ↔ RC522 &amp; Indikator
                </h3>
                <div className="overflow-x-auto rounded-md border border-[#E2E8F0]">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="bg-[#F8FAFC] text-[#475569]">
                      <tr className="border-b border-[#E2E8F0]">
                        <th className="px-3 py-2 font-semibold">Komponen / Pin</th>
                        <th className="px-3 py-2 font-semibold">Pin ESP32</th>
                        <th className="px-3 py-2 font-semibold">Keterangan</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0]">
                      {ESP32_RC522_PINOUT.map((row) => (
                        <tr key={row.modulePin}>
                          <td className="px-3 py-2 font-mono text-[#0F172A]">
                            {row.modulePin}
                          </td>
                          <td className="px-3 py-2 font-mono font-semibold text-[#1E3A5F]">
                            {row.esp32Pin}
                          </td>
                          <td className="px-3 py-2 text-[#475569]">
                            {row.purpose}
                            {row.warning ? (
                              <span className="ml-1.5 font-medium text-[#B45309]">
                                ({row.warning})
                              </span>
                            ) : null}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#475569]">
                  Pola Feedback LED &amp; Buzzer
                </h3>
                <div className="overflow-x-auto rounded-md border border-[#E2E8F0]">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="bg-[#F8FAFC] text-[#475569]">
                      <tr className="border-b border-[#E2E8F0]">
                        <th className="px-3 py-2 font-semibold">Kondisi</th>
                        <th className="px-3 py-2 font-semibold">Respons Server</th>
                        <th className="px-3 py-2 font-semibold">LED</th>
                        <th className="px-3 py-2 font-semibold">Buzzer</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0]">
                      {ESP32_FEEDBACK_PATTERNS.map((item) => (
                        <tr key={item.event}>
                          <td className="px-3 py-2 font-medium text-[#0F172A]">
                            {item.event}
                          </td>
                          <td className="px-3 py-2 font-mono text-[11px] text-[#475569]">
                            {item.httpCode}
                          </td>
                          <td className="px-3 py-2 text-[#475569]">{item.led}</td>
                          <td className="px-3 py-2 text-[#475569]">{item.buzzer}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="flex justify-end border-t border-[#E2E8F0] pt-4">
                <Button variant="secondary" onClick={onClose}>
                  Tutup
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
