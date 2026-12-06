import { useEffect, useState, type FormEvent } from 'react';
import {
  Activity,
  Check,
  Copy,
  Cpu,
  FileCode2,
  KeyRound,
  Pencil,
  Plus,
  RefreshCw,
  ShieldBan,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { subscribeDevices } from '../../services/dashboardService';
import {
  createDevice,
  deleteDevice,
  subscribeDeviceLogs,
  updateDevice,
  updateDeviceStatus,
} from '../../services/deviceService';
import {
  issueOrRotateDeviceToken,
  setDeviceTokenActive,
  subscribeDeviceCredentials,
} from '../../services/deviceCredentialService';
import { DomainConflictError } from '../../services/studentService';
import {
  formatRelativeLastSeen,
  formatScanClock,
} from '../../lib/dashboardAnalytics';
import {
  validateDeviceForm,
  type DeviceFormInput,
} from '../../lib/managementUtils';
import type {
  DeviceActivityLog,
  DeviceCredential,
  DeviceEventType,
  DeviceStatus,
  RfidDevice,
} from '../../types/domain';
import { PageHeader, Surface } from '../ui/Surface';
import { Button } from '../ui/Button';
import { SelectInput, TextInput } from '../ui/Input';
import { Modal } from '../ui/Modal';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { EmptyState, ErrorState } from '../ui/FeedbackStates';
import { TableRowsSkeleton } from '../ui/Skeleton';
import { StatusText } from '../ui/StatusText';
import { Esp32ProvisioningModal } from '../devices/Esp32ProvisioningModal';

const EMPTY_FORM: DeviceFormInput = {
  deviceId: '',
  name: '',
  location: '',
  firmwareVersion: '1.0.0',
  status: 'offline',
};

const EVENT_TYPE_LABELS: Record<DeviceEventType, string> = {
  scan_accepted: 'Scan Diterima',
  scan_duplicate: 'Scan Duplikat',
  scan_unknown: 'Kartu Tidak Terdaftar',
  heartbeat: 'Heartbeat',
  status_change: 'Perubahan Status',
};

export function DevicesPage() {
  const { authReady, user, isAdmin } = useAuth();
  const { notify } = useToast();

  const [devices, setDevices] = useState<RfidDevice[]>([]);
  const [credentialsByDeviceId, setCredentialsByDeviceId] = useState<
    Record<string, DeviceCredential>
  >({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);

  // Selected device for credential controls & live activity log subcollection
  const [selectedDevice, setSelectedDevice] = useState<RfidDevice | null>(null);
  const [logs, setLogs] = useState<DeviceActivityLog[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);

  // Device token state
  const [tokenBusy, setTokenBusy] = useState(false);
  const [rotateTarget, setRotateTarget] = useState<RfidDevice | null>(null);
  const [revealedToken, setRevealedToken] = useState<{
    deviceId: string;
    deviceName: string;
    rawToken: string;
  } | null>(null);
  const [copiedToken, setCopiedToken] = useState(false);
  const [provisioningModal, setProvisioningModal] = useState<{
    device: RfidDevice;
    rawToken?: string;
  } | null>(null);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingDevice, setEditingDevice] = useState<RfidDevice | null>(null);
  const [form, setForm] = useState<DeviceFormInput>(EMPTY_FORM);
  const [formErrors, setFormErrors] = useState<
    Partial<Record<keyof DeviceFormInput, string>>
  >({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Delete state
  const [deleteTarget, setDeleteTarget] = useState<RfidDevice | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!authReady || !user || !isAdmin) return;
    setLoading(true);
    setError(null);

    const unsubDevices = subscribeDevices(
      (items) => {
        setDevices(items);
        setLoading(false);
        setSelectedDevice((prev) => {
          if (!prev) return items[0] ?? null;
          return items.find((d) => d.id === prev.id) ?? items[0] ?? null;
        });
      },
      () => {
        setLoading(false);
        setError('Gagal memuat daftar perangkat ESP32 dari Cloud Firestore.');
      },
    );

    const unsubCredentials = subscribeDeviceCredentials(
      (credMap) => {
        setCredentialsByDeviceId(credMap);
      },
      () => {
        // Handled non-fatally; device directory remains accessible
      },
    );

    return () => {
      unsubDevices();
      unsubCredentials();
    };
  }, [authReady, user, isAdmin, retryToken]);

  useEffect(() => {
    if (!authReady || !user || !isAdmin || !selectedDevice) {
      setLogs([]);
      return;
    }

    setLogsLoading(true);
    const unsub = subscribeDeviceLogs(
      selectedDevice.id,
      (items) => {
        setLogs(items);
        setLogsLoading(false);
      },
      () => {
        setLogsLoading(false);
      },
    );

    return unsub;
  }, [authReady, user, isAdmin, selectedDevice?.id]);

  const openCreateModal = () => {
    setEditingDevice(null);
    setForm(EMPTY_FORM);
    setFormErrors({});
    setSubmitError(null);
    setModalOpen(true);
  };

  const openEditModal = (device: RfidDevice) => {
    setEditingDevice(device);
    setForm({
      deviceId: device.deviceId,
      name: device.name,
      location: device.location,
      firmwareVersion: device.firmwareVersion,
      status: device.status,
    });
    setFormErrors({});
    setSubmitError(null);
    setModalOpen(true);
  };

  const handleSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitError(null);

    const errors = validateDeviceForm(form);
    setFormErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setSaving(true);
    try {
      if (editingDevice) {
        await updateDevice(editingDevice.id, {
          name: form.name,
          location: form.location,
          firmwareVersion: form.firmwareVersion,
          status: form.status,
        });
        notify({
          tone: 'success',
          title: 'Perangkat diperbarui',
          description: `Konfigurasi ${form.name.trim()} berhasil disimpan.`,
        });
      } else {
        await createDevice(form);
        notify({
          tone: 'success',
          title: 'Perangkat ditambahkan',
          description: `Unit ${form.name.trim()} (${form.deviceId.trim()}) terdaftar di Firestore.`,
        });
      }
      setModalOpen(false);
    } catch (err) {
      if (err instanceof DomainConflictError) {
        setSubmitError(err.message);
      } else {
        setSubmitError('Gagal menyimpan data perangkat ke Cloud Firestore.');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (device: RfidDevice) => {
    const next: DeviceStatus = device.status === 'online' ? 'offline' : 'online';
    try {
      await updateDeviceStatus(device.id, next);
      notify({
        tone: 'info',
        title: `Status ${device.name} diubah`,
        description: `Terminal ditandai ${next === 'online' ? 'Online' : 'Offline'}.`,
      });
    } catch {
      notify({
        tone: 'error',
        title: 'Gagal mengubah status perangkat',
        description: 'Periksa koneksi atau hak akses Firestore Anda.',
      });
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteDevice(deleteTarget.id);
      notify({
        tone: 'success',
        title: 'Perangkat dihapus',
        description: `Terminal ${deleteTarget.name} dan token API terkait telah dihapus.`,
      });
      setDeleteTarget(null);
    } catch {
      notify({
        tone: 'error',
        title: 'Gagal menghapus perangkat',
        description: 'Terjadi kendala saat menghapus dokumen perangkat.',
      });
    } finally {
      setDeleting(false);
    }
  };

  const executeIssueOrRotateToken = async (device: RfidDevice) => {
    if (!user) return;
    setTokenBusy(true);
    try {
      const { rawToken } = await issueOrRotateDeviceToken(device.id, user.uid);
      setCopiedToken(false);
      setRevealedToken({
        deviceId: device.deviceId,
        deviceName: device.name,
        rawToken,
      });
      notify({
        tone: 'success',
        title: 'Token perangkat siap digunakan',
        description: `Hash SHA-256 disimpan di /device_credentials/${device.deviceId}.`,
      });
    } catch {
      notify({
        tone: 'error',
        title: 'Gagal membuat token perangkat',
        description: 'Periksa koneksi internet atau hak akses Firestore Anda.',
      });
    } finally {
      setTokenBusy(false);
      setRotateTarget(null);
    }
  };

  const handleToggleTokenActive = async (
    device: RfidDevice,
    credential: DeviceCredential,
  ) => {
    if (!user) return;
    const nextActive = !credential.active;
    setTokenBusy(true);
    try {
      await setDeviceTokenActive(device.id, nextActive, user.uid);
      notify({
        tone: nextActive ? 'success' : 'info',
        title: nextActive ? 'Token perangkat diaktifkan' : 'Token perangkat dinonaktifkan',
        description: nextActive
          ? `Perangkat ${device.name} kembali diizinkan mengirim data scan ke Cloud Functions.`
          : `Permintaan API dari ${device.name} akan ditolak (401) sampai token diaktifkan kembali.`,
      });
    } catch {
      notify({
        tone: 'error',
        title: 'Gagal memperbarui status token',
        description: 'Terjadi kendala saat memperbarui dokumen kredensial perangkat.',
      });
    } finally {
      setTokenBusy(false);
    }
  };

  const handleCopyRevealedToken = async () => {
    if (!revealedToken) return;
    try {
      await navigator.clipboard.writeText(revealedToken.rawToken);
      setCopiedToken(true);
      notify({
        tone: 'success',
        title: 'Token disalin ke clipboard',
        description: 'Tempel token ke konfigurasi firmware ESP32 Anda.',
      });
    } catch {
      notify({
        tone: 'error',
        title: 'Tidak dapat menyalin otomatis',
        description: 'Silakan blok teks token secara manual untuk menyalinnya.',
      });
    }
  };

  const selectedCredential = selectedDevice
    ? credentialsByDeviceId[selectedDevice.id] ?? null
    : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Perangkat RFID (ESP32)"
        description="Kelola terminal pembaca kartu ESP32 + RC522, token autentikasi Cloud Functions, status konektivitas, dan log aktivitas."
        actions={
          <Button variant="primary" size="md" onClick={openCreateModal}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Daftarkan Perangkat
          </Button>
        }
      />

      {error ? (
        <ErrorState
          message={error}
          onRetry={() => setRetryToken((prev) => prev + 1)}
        />
      ) : loading ? (
        <TableRowsSkeleton rows={4} />
      ) : devices.length === 0 ? (
        <EmptyState
          icon={<Cpu className="h-5 w-5" aria-hidden="true" />}
          title="Belum ada perangkat ESP32 terdaftar"
          description="Tambahkan Device ID terminal ESP32 + RC522 yang akan mengirim data pemindaian kartu ke Cloud Functions."
          actionLabel="Daftarkan Perangkat Pertama"
          onAction={openCreateModal}
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Device Directory */}
          <Surface padding="none" className="lg:col-span-7">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] px-5 py-3.5">
              <h2 className="text-sm font-semibold text-[#0F172A]">
                Daftar Terminal ({devices.length})
              </h2>
              <span className="text-xs text-[#64748B]">
                Pilih perangkat untuk kelola token &amp; log
              </span>
            </div>

            <ul className="divide-y divide-[#E2E8F0]">
              {devices.map((device) => {
                const isSelected = selectedDevice?.id === device.id;
                const cred = credentialsByDeviceId[device.id];
                const lastSeenMs =
                  device.lastSeenAt && typeof device.lastSeenAt.toMillis === 'function'
                    ? device.lastSeenAt.toMillis()
                    : null;

                return (
                  <li
                    key={device.id}
                    className={[
                      'flex flex-col gap-3 px-5 py-4 transition-colors sm:flex-row sm:items-center sm:justify-between',
                      isSelected ? 'bg-[#EFF4F9]/70' : 'hover:bg-[#F8FAFC]',
                    ].join(' ')}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedDevice(device)}
                      className="min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <div className="flex flex-wrap items-baseline gap-x-2">
                        <span className="text-sm font-semibold text-[#0F172A]">
                          {device.name}
                        </span>
                        <span className="font-mono text-xs text-[#64748B]">
                          {device.deviceId}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-[#475569]">
                        {device.location} · Firmware{' '}
                        <span className="font-mono">{device.firmwareVersion}</span>
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono text-[11px] text-[#64748B] tabular-nums">
                        <span>
                          Last seen: {formatRelativeLastSeen(lastSeenMs)}
                          {lastSeenMs ? ` (${formatScanClock(lastSeenMs)})` : ''}
                        </span>
                        <span>
                          {cred
                            ? `Token: ${cred.tokenPrefix}… (${cred.active ? 'Aktif' : 'Nonaktif'})`
                            : 'Token API: Belum dibuat'}
                        </span>
                      </div>
                    </button>

                    <div className="flex shrink-0 items-center justify-between gap-3 sm:justify-end">
                      <button
                        type="button"
                        onClick={() => handleToggleStatus(device)}
                        aria-label={`Ubah status konektivitas ${device.name}`}
                        className="rounded-md px-2 py-1 transition-colors hover:bg-white cursor-pointer"
                      >
                        <StatusText
                          tone={device.status === 'online' ? 'ok' : 'danger'}
                          label={device.status === 'online' ? 'Online' : 'Offline'}
                        />
                      </button>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(device)}
                          aria-label={`Edit perangkat ${device.name}`}
                          className="flex h-9 w-9 items-center justify-center rounded-md text-[#475569] transition-colors hover:bg-white hover:text-[#0F172A] cursor-pointer"
                        >
                          <Pencil className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(device)}
                          aria-label={`Hapus perangkat ${device.name}`}
                          className="flex h-9 w-9 items-center justify-center rounded-md text-[#475569] transition-colors hover:bg-[#FEF2F2] hover:text-[#B91C1C] cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </Surface>

          {/* Right Column: Device API Credentials + Activity Logs */}
          <div className="space-y-6 lg:col-span-5">
            {/* Device API Credential Panel */}
            <Surface padding="none">
              <div className="border-b border-[#E2E8F0] px-5 py-3.5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-[#0F172A]">
                    Autentikasi API Perangkat
                  </h2>
                  {selectedDevice && (
                    <StatusText
                      tone={
                        !selectedCredential
                          ? 'neutral'
                          : selectedCredential.active
                            ? 'ok'
                            : 'danger'
                      }
                      label={
                        !selectedCredential
                          ? 'Belum Ada Token'
                          : selectedCredential.active
                            ? 'Token Aktif'
                            : 'Token Nonaktif'
                      }
                    />
                  )}
                </div>
                <p className="mt-0.5 text-xs text-[#64748B]">
                  ESP32 mengautentikasi ke Cloud Functions dengan Bearer token (hanya hash
                  SHA-256 yang disimpan di Firestore).
                </p>
              </div>

              {selectedDevice ? (
                <div className="space-y-4 px-5 py-4">
                  <dl className="grid grid-cols-1 gap-2.5 text-xs">
                    <div className="flex items-baseline justify-between gap-2">
                      <dt className="text-[#64748B]">Header X-Device-Id</dt>
                      <dd className="font-mono font-medium text-[#0F172A]">
                        {selectedDevice.deviceId}
                      </dd>
                    </div>
                    <div className="flex items-baseline justify-between gap-2">
                      <dt className="text-[#64748B]">Prefix Token</dt>
                      <dd className="font-mono text-[#0F172A]">
                        {selectedCredential
                          ? `${selectedCredential.tokenPrefix}••••••••`
                          : '—'}
                      </dd>
                    </div>
                    <div className="flex items-baseline justify-between gap-2">
                      <dt className="text-[#64748B]">Endpoint Cloud Functions</dt>
                      <dd className="font-mono text-[#475569]">
                        POST /scanRfid · /deviceHeartbeat
                      </dd>
                    </div>
                  </dl>

                  <div className="flex flex-wrap items-center gap-2 border-t border-[#E2E8F0] pt-3.5">
                    {selectedCredential ? (
                      <>
                        <Button
                          variant="primary"
                          size="sm"
                          loading={tokenBusy}
                          onClick={() => setRotateTarget(selectedDevice)}
                        >
                          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                          Rotasi Token
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={tokenBusy}
                          onClick={() =>
                            handleToggleTokenActive(selectedDevice, selectedCredential)
                          }
                        >
                          {selectedCredential.active ? (
                            <>
                              <ShieldBan className="h-3.5 w-3.5" aria-hidden="true" />
                              Nonaktifkan
                            </>
                          ) : (
                            <>
                              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                              Aktifkan
                            </>
                          )}
                        </Button>
                      </>
                    ) : (
                      <Button
                        variant="primary"
                        size="sm"
                        loading={tokenBusy}
                        onClick={() => executeIssueOrRotateToken(selectedDevice)}
                      >
                        <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                        Buat Token API
                      </Button>
                    )}
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() =>
                        setProvisioningModal({ device: selectedDevice })
                      }
                    >
                      <FileCode2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Konfigurasi ESP32
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="px-5 py-6 text-xs text-[#64748B]">
                  Pilih salah satu perangkat untuk mengelola token autentikasi.
                </div>
              )}
            </Surface>

            {/* Device Activity Logs Subcollection */}
            <Surface padding="none">
              <div className="border-b border-[#E2E8F0] px-5 py-3.5">
                <h2 className="text-sm font-semibold text-[#0F172A]">
                  {selectedDevice
                    ? `Aktivitas — ${selectedDevice.name}`
                    : 'Riwayat Aktivitas Perangkat'}
                </h2>
                <p className="mt-0.5 font-mono text-xs text-[#64748B]">
                  {selectedDevice
                    ? `/devices/${selectedDevice.deviceId}/logs`
                    : 'Pilih terminal untuk memantau log realtime'}
                </p>
              </div>

              {logsLoading ? (
                <div className="p-4">
                  <TableRowsSkeleton rows={4} />
                </div>
              ) : logs.length === 0 ? (
                <div className="flex flex-col items-center justify-center px-6 py-10 text-center">
                  <Activity className="h-5 w-5 text-[#64748B]" aria-hidden="true" />
                  <p className="mt-2.5 text-sm font-medium text-[#0F172A]">
                    Belum ada riwayat aktivitas
                  </p>
                  <p className="mt-1 max-w-xs text-xs leading-relaxed text-[#64748B]">
                    Log heartbeat dan pemindaian kartu dari unit ESP32 akan tercatat otomatis
                    di sini begitu perangkat mengirim permintaan ke Cloud Functions.
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-[#E2E8F0]">
                  {logs.map((log) => {
                    const createdMs =
                      log.createdAt && typeof log.createdAt.toMillis === 'function'
                        ? log.createdAt.toMillis()
                        : 0;
                    return (
                      <li key={log.id} className="px-5 py-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#0F172A]">
                            {EVENT_TYPE_LABELS[log.eventType]}
                          </span>
                          <time className="font-mono text-[11px] text-[#64748B] tabular-nums">
                            {formatScanClock(createdMs)}
                          </time>
                        </div>
                        <p className="mt-0.5 text-xs text-[#475569]">{log.message}</p>
                        {log.rfidUid && (
                          <p className="mt-0.5 font-mono text-[11px] text-[#64748B]">
                            UID: {log.rfidUid}
                          </p>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </Surface>
          </div>
        </div>
      )}

      {/* Add / Edit Device Modal */}
      <Modal
        open={modalOpen}
        title={
          editingDevice
            ? `Edit Perangkat — ${editingDevice.name}`
            : 'Daftarkan Perangkat ESP32'
        }
        description="Device ID harus unik dan akan dipakai sebagai identitas perangkat pada endpoint Cloud Functions."
        onClose={() => setModalOpen(false)}
        disabled={saving}
      >
        <form onSubmit={handleSave} noValidate className="space-y-4">
          {submitError && (
            <div
              role="alert"
              className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#991B1B]"
            >
              {submitError}
            </div>
          )}

          <TextInput
            id="device-id"
            label="Device ID"
            placeholder="esp32-gerbang-01"
            hint={
              editingDevice
                ? 'Device ID bersifat tetap setelah pendaftaran.'
                : '3–64 karakter huruf, angka, tanda hubung, atau garis bawah.'
            }
            value={form.deviceId}
            onChange={(e) =>
              setForm((prev) => ({ ...prev, deviceId: e.target.value }))
            }
            error={formErrors.deviceId}
            disabled={Boolean(editingDevice)}
            maxLength={64}
            className="font-mono"
            required
          />

          <TextInput
            id="device-name"
            label="Nama Perangkat"
            placeholder="Contoh: Scanner Gerbang Utama"
            value={form.name}
            onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
            error={formErrors.name}
            maxLength={64}
            required
          />

          <TextInput
            id="device-location"
            label="Lokasi Penempatan"
            placeholder="Contoh: Lobi Gedung A — Pintu Timur"
            value={form.location}
            onChange={(e) =>
              setForm((prev) => ({ ...prev, location: e.target.value }))
            }
            error={formErrors.location}
            maxLength={80}
            required
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <TextInput
              id="device-fw"
              label="Versi Firmware"
              placeholder="1.0.0"
              value={form.firmwareVersion}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, firmwareVersion: e.target.value }))
              }
              error={formErrors.firmwareVersion}
              maxLength={24}
              className="font-mono"
              required
            />
            <SelectInput
              id="device-status"
              label="Status Awal"
              value={form.status}
              onChange={(e) =>
                setForm((prev) => ({
                  ...prev,
                  status: e.target.value as DeviceStatus,
                }))
              }
              required
            >
              <option value="offline">Offline</option>
              <option value="online">Online</option>
            </SelectInput>
          </div>

          <div className="flex flex-col-reverse gap-2 border-t border-[#E2E8F0] pt-4 sm:flex-row sm:justify-end">
            <Button
              variant="secondary"
              onClick={() => setModalOpen(false)}
              disabled={saving}
            >
              Batal
            </Button>
            <Button type="submit" variant="primary" loading={saving}>
              {editingDevice ? 'Simpan Perubahan' : 'Daftarkan Perangkat'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* One-time Plaintext Token Reveal Modal */}
      <Modal
        open={Boolean(revealedToken)}
        title={`Token API — ${revealedToken?.deviceName ?? ''}`}
        description="Salin token ini sekarang dan simpan pada konfigurasi firmware ESP32 Anda. Demi keamanan, token mentah tidak disimpan di database dan hanya tampil satu kali."
        onClose={() => setRevealedToken(null)}
      >
        {revealedToken && (
          <div className="space-y-4">
            <div className="rounded-md border border-[#CBD5E1] bg-[#F8FAFC] p-3.5">
              <p className="text-[11px] font-medium uppercase tracking-wide text-[#64748B]">
                Authorization Bearer Token
              </p>
              <p className="mt-1.5 break-all font-mono text-xs text-[#0F172A] select-all">
                {revealedToken.rawToken}
              </p>
            </div>

            <div className="rounded-md border border-[#E2E8F0] bg-white px-3.5 py-2.5 text-xs text-[#475569]">
              Header wajib pada ESP32:{' '}
              <span className="font-mono text-[#0F172A]">
                X-Device-Id: {revealedToken.deviceId}
              </span>{' '}
              dan{' '}
              <span className="font-mono text-[#0F172A]">
                Authorization: Bearer &lt;token&gt;
              </span>
            </div>

            <div className="flex flex-col-reverse gap-2 border-t border-[#E2E8F0] pt-4 sm:flex-row sm:justify-end">
              <Button variant="secondary" onClick={() => setRevealedToken(null)}>
                Tutup
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  const target =
                    devices.find((d) => d.deviceId === revealedToken.deviceId) ??
                    selectedDevice;
                  if (target) {
                    const tokenToPass = revealedToken.rawToken;
                    setRevealedToken(null);
                    setProvisioningModal({
                      device: target,
                      rawToken: tokenToPass,
                    });
                  }
                }}
              >
                <FileCode2 className="h-4 w-4" aria-hidden="true" />
                Buat secrets.h
              </Button>
              <Button variant="primary" onClick={handleCopyRevealedToken}>
                {copiedToken ? (
                  <>
                    <Check className="h-4 w-4" aria-hidden="true" />
                    Token Disalin
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4" aria-hidden="true" />
                    Salin Token
                  </>
                )}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <Esp32ProvisioningModal
        open={Boolean(provisioningModal)}
        device={provisioningModal?.device ?? null}
        initialRawToken={provisioningModal?.rawToken}
        onClose={() => setProvisioningModal(null)}
      />

      <ConfirmDialog
        open={Boolean(rotateTarget)}
        title={`Rotasi token API untuk ${rotateTarget?.name ?? ''}?`}
        description="Token lama akan langsung tidak berlaku begitu token baru diterbitkan. Pastikan Anda memperbarui token pada firmware ESP32 terkait."
        confirmLabel="Rotasi Token"
        tone="danger"
        loading={tokenBusy}
        onConfirm={() => {
          if (rotateTarget) {
            void executeIssueOrRotateToken(rotateTarget);
          }
        }}
        onCancel={() => setRotateTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Hapus perangkat ${deleteTarget?.name ?? ''}?`}
        description="Perangkat beserta kredensial API miliknya akan dihapus dan tidak lagi dikenali oleh Cloud Functions."
        confirmLabel="Hapus Perangkat"
        tone="danger"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
