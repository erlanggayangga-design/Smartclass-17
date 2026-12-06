import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { LogOut, Save, ShieldCheck, ShieldOff, Users } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { updateOwnDisplayName } from '../../services/authService';
import { loadSchoolSettings, saveSchoolSettings } from '../../services/settingsService';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  grantAdminAccess,
  revokeAdminAccess,
  subscribeAdminGrants,
  subscribeUserProfiles,
} from '../../services/adminService';
import {
  validateSchoolSettingsForm,
  type SchoolSettingsFormInput,
} from '../../lib/managementUtils';
import { SCHEMA_LIMITS } from '../../lib/validation';
import type { AdminGrant, UserProfile } from '../../types/domain';
import { PageHeader, Surface } from '../ui/Surface';
import { Button } from '../ui/Button';
import { SelectInput, TextInput } from '../ui/Input';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { TableRowsSkeleton } from '../ui/Skeleton';
import { EmptyState, ErrorState } from '../ui/FeedbackStates';
import { StatusText } from '../ui/StatusText';
import { HolidayCalendarSection } from '../settings/HolidayCalendarSection';
import { WebhookSettingsSection } from '../settings/WebhookSettingsSection';

const DEFAULT_SETTINGS: SchoolSettingsFormInput = {
  schoolName: '',
  academicYear: '2026/2027',
  checkInTime: '07:00',
  checkOutTime: '14:00',
  lateThresholdMinutes: 15,
  duplicateScanCooldownSeconds: 60,
  timezone: 'Asia/Jakarta',
  webhookEnabled: false,
  webhookProvider: 'whatsapp',
  webhookUrl: '',
  webhookNotifyOnCheckIn: true,
  webhookNotifyOnCheckOut: true,
};

type RoleActionTarget = {
  user: UserProfile;
  action: 'grant' | 'revoke';
};

export function SettingsPage() {
  const { authReady, user, profile, isAdmin, refreshSession, signOutUser } = useAuth();
  const { notify } = useToast();

  // School settings state
  const [schoolForm, setSchoolForm] =
    useState<SchoolSettingsFormInput>(DEFAULT_SETTINGS);
  const [schoolErrors, setSchoolErrors] = useState<
    Partial<Record<keyof SchoolSettingsFormInput, string>>
  >({});
  const [loadingSchool, setLoadingSchool] = useState(true);
  const [schoolLoadError, setSchoolLoadError] = useState<string | null>(null);
  const [savingSchool, setSavingSchool] = useState(false);

  // Account settings state
  const [displayName, setDisplayName] = useState(
    profile?.displayName || user?.displayName || '',
  );
  const [nameError, setNameError] = useState<string | undefined>();
  const [savingAccount, setSavingAccount] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  // Admin RBAC state
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [adminGrants, setAdminGrants] = useState<AdminGrant[]>([]);
  const [rbacLoading, setRbacLoading] = useState(true);
  const [rbacError, setRbacError] = useState<string | null>(null);
  const [rbacRetryToken, setRbacRetryToken] = useState(0);
  const [roleTarget, setRoleTarget] = useState<RoleActionTarget | null>(null);
  const [updatingRole, setUpdatingRole] = useState(false);

  const fetchSettings = async () => {
    setLoadingSchool(true);
    setSchoolLoadError(null);
    try {
      const existing = await loadSchoolSettings();
      if (existing) {
        setSchoolForm({
          schoolName: existing.schoolName,
          academicYear: existing.academicYear,
          checkInTime: existing.checkInTime,
          checkOutTime: existing.checkOutTime ?? '14:00',
          lateThresholdMinutes: existing.lateThresholdMinutes,
          duplicateScanCooldownSeconds: existing.duplicateScanCooldownSeconds,
          timezone: existing.timezone,
          webhookEnabled: Boolean(existing.webhookEnabled),
          webhookProvider: existing.webhookProvider ?? 'whatsapp',
          webhookUrl: existing.webhookUrl ?? '',
          webhookNotifyOnCheckIn: existing.webhookNotifyOnCheckIn ?? true,
          webhookNotifyOnCheckOut: existing.webhookNotifyOnCheckOut ?? true,
        });
      }
    } catch {
      setSchoolLoadError('Gagal memuat pengaturan sekolah dari Cloud Firestore.');
    } finally {
      setLoadingSchool(false);
    }
  };

  useEffect(() => {
    void fetchSettings();
  }, []);

  useEffect(() => {
    setDisplayName(profile?.displayName || user?.displayName || '');
  }, [profile?.displayName, user?.displayName]);

  useEffect(() => {
    if (!authReady || !user || !isAdmin) return;
    setRbacLoading(true);
    setRbacError(null);

    let usersLoaded = false;
    let adminsLoaded = false;

    const markReady = () => {
      if (usersLoaded && adminsLoaded) {
        setRbacLoading(false);
      }
    };

    const unsubUsers = subscribeUserProfiles(
      (list) => {
        setUsers(list);
        usersLoaded = true;
        markReady();
      },
      () => {
        setRbacLoading(false);
        setRbacError('Gagal memuat daftar akun pengguna dari Cloud Firestore.');
      },
    );

    const unsubAdmins = subscribeAdminGrants(
      (list) => {
        setAdminGrants(list);
        adminsLoaded = true;
        markReady();
      },
      () => {
        setRbacLoading(false);
        setRbacError('Gagal memuat daftar hak akses administrator.');
      },
    );

    return () => {
      unsubUsers();
      unsubAdmins();
    };
  }, [authReady, user, isAdmin, rbacRetryToken]);

  const adminUidSet = useMemo(
    () => new Set(adminGrants.map((grant) => grant.uid)),
    [adminGrants],
  );

  const handleSaveSchool = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!user) return;

    const errors = validateSchoolSettingsForm(schoolForm);
    setSchoolErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setSavingSchool(true);
    try {
      await saveSchoolSettings(schoolForm, user.uid);
      notify({
        tone: 'success',
        title: 'Pengaturan sekolah disimpan',
        description:
          'Jam masuk, jam pulang, batas keterlambatan, dan jeda duplikasi kartu telah diperbarui.',
      });
    } catch {
      notify({
        tone: 'error',
        title: 'Gagal menyimpan pengaturan',
        description: 'Periksa koneksi internet atau hak akses Firestore Anda.',
      });
    } finally {
      setSavingSchool(false);
    }
  };

  const handleSaveAccount = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!user) return;

    const trimmed = displayName.trim();
    if (!trimmed) {
      setNameError('Nama tampilan wajib diisi.');
      return;
    }
    if (trimmed.length > SCHEMA_LIMITS.displayNameMaxLength) {
      setNameError(`Maksimal ${SCHEMA_LIMITS.displayNameMaxLength} karakter.`);
      return;
    }

    setNameError(undefined);
    setSavingAccount(true);
    try {
      await updateOwnDisplayName(user.uid, trimmed);
      await refreshSession();
      notify({
        tone: 'success',
        title: 'Profil akun diperbarui',
        description: 'Perubahan nama administrator berhasil disimpan.',
      });
    } catch {
      notify({
        tone: 'error',
        title: 'Gagal memperbarui profil',
        description: 'Terjadi kesalahan saat menyimpan data profil.',
      });
    } finally {
      setSavingAccount(false);
    }
  };

  const handleConfirmRoleChange = async () => {
    if (!roleTarget || !user) return;
    setUpdatingRole(true);
    try {
      if (roleTarget.action === 'grant') {
        await grantAdminAccess(roleTarget.user, user.uid);
        notify({
          tone: 'success',
          title: 'Hak administrator diberikan',
          description: `${roleTarget.user.email} sekarang dapat mengakses dan mengelola sistem absensi.`,
        });
      } else {
        await revokeAdminAccess(roleTarget.user.uid, user.uid);
        notify({
          tone: 'info',
          title: 'Hak administrator dicabut',
          description: `${roleTarget.user.email} dikembalikan menjadi peran Operator.`,
        });
      }
      setRoleTarget(null);
    } catch {
      notify({
        tone: 'error',
        title: 'Gagal memperbarui hak akses',
        description: 'Pastikan aturan keamanan Firestore dan sesi admin Anda aktif.',
      });
    } finally {
      setUpdatingRole(false);
    }
  };

  const handleConfirmLogout = async () => {
    setLoggingOut(true);
    try {
      await signOutUser();
      setLogoutOpen(false);
    } finally {
      setLoggingOut(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pengaturan Sistem"
        description="Atur identitas sekolah, kebijakan jam masuk dan keterlambatan, profil akun, serta hak akses administrator."
      />

      <div className="grid gap-6 lg:grid-cols-12">
        {/* School & Attendance Policy Settings */}
        <Surface className="lg:col-span-7">
          <div className="border-b border-[#E2E8F0] pb-4">
            <h2 className="text-base font-semibold text-[#0F172A]">
              Kebijakan Sekolah &amp; Absensi
            </h2>
            <p className="mt-0.5 text-xs text-[#64748B]">
              Acuan utama perhitungan status hadir/terlambat dan proteksi pemindaian ganda
              pada dokumen <span className="font-mono">/settings/school</span>.
            </p>
          </div>

          {schoolLoadError ? (
            <div className="mt-5">
              <ErrorState message={schoolLoadError} onRetry={fetchSettings} />
            </div>
          ) : loadingSchool ? (
            <div className="mt-5">
              <TableRowsSkeleton rows={4} />
            </div>
          ) : (
            <form onSubmit={handleSaveSchool} noValidate className="mt-5 space-y-4">
              <TextInput
                id="settings-school-name"
                label="Nama Sekolah"
                placeholder="Contoh: SMA Negeri 1 Nusantara"
                value={schoolForm.schoolName}
                onChange={(e) =>
                  setSchoolForm((prev) => ({ ...prev, schoolName: e.target.value }))
                }
                error={schoolErrors.schoolName}
                maxLength={100}
                required
              />

              <div className="grid gap-4 sm:grid-cols-2">
                <TextInput
                  id="settings-academic-year"
                  label="Tahun Ajaran Aktif"
                  placeholder="2026/2027"
                  value={schoolForm.academicYear}
                  onChange={(e) =>
                    setSchoolForm((prev) => ({
                      ...prev,
                      academicYear: e.target.value,
                    }))
                  }
                  error={schoolErrors.academicYear}
                  maxLength={16}
                  className="font-mono"
                  required
                />

                <SelectInput
                  id="settings-timezone"
                  label="Zona Waktu"
                  value={schoolForm.timezone}
                  onChange={(e) =>
                    setSchoolForm((prev) => ({ ...prev, timezone: e.target.value }))
                  }
                  error={schoolErrors.timezone}
                  required
                >
                  <option value="Asia/Jakarta">WIB — Asia/Jakarta (UTC+7)</option>
                  <option value="Asia/Makassar">WITA — Asia/Makassar (UTC+8)</option>
                  <option value="Asia/Jayapura">WIT — Asia/Jayapura (UTC+9)</option>
                </SelectInput>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <TextInput
                  id="settings-checkin-time"
                  label="Jam Masuk"
                  type="time"
                  value={schoolForm.checkInTime}
                  onChange={(e) =>
                    setSchoolForm((prev) => ({
                      ...prev,
                      checkInTime: e.target.value,
                    }))
                  }
                  error={schoolErrors.checkInTime}
                  className="font-mono tabular-nums"
                  required
                />

                <TextInput
                  id="settings-checkout-time"
                  label="Jam Pulang (Check-out)"
                  type="time"
                  value={schoolForm.checkOutTime ?? '14:00'}
                  onChange={(e) =>
                    setSchoolForm((prev) => ({
                      ...prev,
                      checkOutTime: e.target.value,
                    }))
                  }
                  error={schoolErrors.checkOutTime}
                  hint="Tap RFID kedua pada/setelah jam ini dicatat sebagai waktu pulang."
                  className="font-mono tabular-nums"
                  required
                />

                <TextInput
                  id="settings-late-threshold"
                  label="Batas Terlambat (Menit)"
                  type="number"
                  min={0}
                  max={180}
                  value={String(schoolForm.lateThresholdMinutes)}
                  onChange={(e) =>
                    setSchoolForm((prev) => ({
                      ...prev,
                      lateThresholdMinutes: Number.parseInt(e.target.value || '0', 10),
                    }))
                  }
                  error={schoolErrors.lateThresholdMinutes}
                  className="font-mono tabular-nums"
                  required
                />

                <TextInput
                  id="settings-cooldown"
                  label="Jeda Scan Ganda (Detik)"
                  type="number"
                  min={10}
                  max={3600}
                  value={String(schoolForm.duplicateScanCooldownSeconds)}
                  onChange={(e) =>
                    setSchoolForm((prev) => ({
                      ...prev,
                      duplicateScanCooldownSeconds: Number.parseInt(
                        e.target.value || '0',
                        10,
                      ),
                    }))
                  }
                  error={schoolErrors.duplicateScanCooldownSeconds}
                  className="font-mono tabular-nums"
                  required
                />
              </div>

              <div className="border-t border-[#E2E8F0] pt-4">
                <Button type="submit" variant="primary" loading={savingSchool}>
                  <Save className="h-4 w-4" aria-hidden="true" />
                  Simpan Pengaturan Sekolah
                </Button>
              </div>
            </form>
          )}
        </Surface>

        {/* Account Settings */}
        <Surface className="lg:col-span-5">
          <div className="border-b border-[#E2E8F0] pb-4">
            <h2 className="text-base font-semibold text-[#0F172A]">
              Pengaturan Akun
            </h2>
            <p className="mt-0.5 text-xs text-[#64748B]">
              Identitas operator dan sesi Firebase Authentication aktif.
            </p>
          </div>

          <form onSubmit={handleSaveAccount} noValidate className="mt-5 space-y-4">
            <TextInput
              id="account-email"
              label="Email Administrator"
              value={profile?.email || user?.email || ''}
              disabled
              hint="Peran akun: Administrator terverifikasi."
            />

            <TextInput
              id="account-display-name"
              label="Nama Tampilan"
              value={displayName}
              onChange={(e) => {
                setDisplayName(e.target.value);
                if (nameError) setNameError(undefined);
              }}
              error={nameError}
              maxLength={SCHEMA_LIMITS.displayNameMaxLength}
              required
            />

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] pt-4">
              <Button type="submit" variant="primary" loading={savingAccount}>
                <Save className="h-4 w-4" aria-hidden="true" />
                Simpan Profil
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => setLogoutOpen(true)}
                className="text-[#B91C1C] hover:bg-[#FEF2F2] hover:text-[#B91C1C]"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                Keluar
              </Button>
            </div>
          </form>
        </Surface>
      </div>

      {/* Parent Attendance Webhook Notifications */}
      <WebhookSettingsSection
        form={schoolForm}
        errors={schoolErrors}
        saving={savingSchool}
        disabled={loadingSchool || Boolean(schoolLoadError)}
        onChange={(patch) =>
          setSchoolForm((prev) => ({
            ...prev,
            ...patch,
          }))
        }
        onSubmit={handleSaveSchool}
      />

      {/* School Holiday Calendar */}
      <HolidayCalendarSection />

      {/* Admin RBAC Management */}
      <Surface padding="none">
        <div className="border-b border-[#E2E8F0] px-5 py-4">
          <h2 className="text-base font-semibold text-[#0F172A]">
            Manajemen Akses Administrator (RBAC)
          </h2>
          <p className="mt-0.5 text-xs text-[#64748B]">
            Kelola akun yang diizinkan mengakses dashboard dan mengubah data Firestore melalui
            koleksi <span className="font-mono">/admins</span>. Akun baru otomatis terdaftar sebagai
            Operator sampai disetujui oleh Administrator.
          </p>
        </div>

        {rbacError ? (
          <div className="p-5">
            <ErrorState
              message={rbacError}
              onRetry={() => setRbacRetryToken((prev) => prev + 1)}
            />
          </div>
        ) : rbacLoading ? (
          <div className="p-5">
            <TableRowsSkeleton rows={3} />
          </div>
        ) : users.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<Users className="h-5 w-5" aria-hidden="true" />}
              title="Belum ada profil pengguna terdaftar"
              description="Profil pengguna akan muncul otomatis di sini setelah staf masuk menggunakan Firebase Authentication."
            />
          </div>
        ) : (
          <ul className="divide-y divide-[#E2E8F0]">
            {users.map((entry) => {
              const isPrimaryAdmin =
                entry.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL;
              const isSelf = entry.uid === user?.uid;
              const hasAdminRole = isPrimaryAdmin || adminUidSet.has(entry.uid);

              return (
                <li
                  key={entry.uid}
                  className="flex flex-col gap-3 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-baseline gap-x-2">
                      <span className="text-sm font-semibold text-[#0F172A]">
                        {entry.displayName}
                      </span>
                      {isSelf && (
                        <span className="text-xs font-medium text-[#1E3A5F]">
                          (Anda)
                        </span>
                      )}
                      {isPrimaryAdmin && (
                        <span className="font-mono text-[11px] text-[#64748B]">
                          · Admin Utama
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 truncate font-mono text-xs text-[#64748B]">
                      {entry.email}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center justify-between gap-4 sm:justify-end">
                    <StatusText
                      tone={hasAdminRole ? 'ok' : 'neutral'}
                      label={hasAdminRole ? 'Administrator' : 'Operator'}
                    />

                    {isPrimaryAdmin || isSelf ? (
                      <span className="text-xs text-[#64748B]">
                        {isPrimaryAdmin ? 'Terlindungi' : 'Sesi aktif'}
                      </span>
                    ) : hasAdminRole ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() =>
                          setRoleTarget({ user: entry, action: 'revoke' })
                        }
                      >
                        <ShieldOff className="h-3.5 w-3.5" aria-hidden="true" />
                        Cabut Admin
                      </Button>
                    ) : (
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() =>
                          setRoleTarget({ user: entry, action: 'grant' })
                        }
                      >
                        <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        Jadikan Admin
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Surface>

      <ConfirmDialog
        open={Boolean(roleTarget)}
        title={
          roleTarget?.action === 'grant'
            ? `Berikan akses administrator ke ${roleTarget.user.displayName}?`
            : `Cabut akses administrator dari ${roleTarget?.user.displayName ?? ''}?`
        }
        description={
          roleTarget?.action === 'grant'
            ? `Akun ${roleTarget.user.email} akan memperoleh izin penuh untuk mengelola siswa, kelas, perangkat ESP32, dan pengaturan sekolah.`
            : `Akun ${roleTarget?.user.email ?? ''} tidak lagi dapat membuka dashboard administrasi atau mengubah data absensi.`
        }
        confirmLabel={
          roleTarget?.action === 'grant' ? 'Berikan Akses Admin' : 'Cabut Akses Admin'
        }
        tone={roleTarget?.action === 'grant' ? 'primary' : 'danger'}
        loading={updatingRole}
        onConfirm={handleConfirmRoleChange}
        onCancel={() => setRoleTarget(null)}
      />

      <ConfirmDialog
        open={logoutOpen}
        title="Keluar dari akun administrator?"
        description="Sesi Anda akan diakhiri dan Anda perlu masuk kembali untuk mengakses data sekolah."
        confirmLabel="Ya, Keluar"
        tone="danger"
        loading={loggingOut}
        onConfirm={handleConfirmLogout}
        onCancel={() => setLogoutOpen(false)}
      />
    </div>
  );
}
