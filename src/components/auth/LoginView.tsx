import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ChevronDown,
  Eye,
  EyeOff,
  Radio,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { mapAuthErrorMessage } from '../../services/authService';
import { validateLoginForm, type LoginValidationErrors } from '../../lib/validation';
import { Button } from '../ui/Button';
import { TextInput } from '../ui/Input';

export function LoginView() {
  const { signInWithEmail, signInWithGoogle, connectionState } = useAuth();
  const { notify } = useToast();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<LoginValidationErrors>({});
  const [authError, setAuthError] = useState<string | null>(null);
  const [submittingEmail, setSubmittingEmail] = useState(false);
  const [submittingGoogle, setSubmittingGoogle] = useState(false);
  const [showSetupGuide, setShowSetupGuide] = useState(false);

  const isBusy = submittingEmail || submittingGoogle;

  const handleEmailSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setAuthError(null);

    const errors = validateLoginForm(email, password);
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      return;
    }

    setSubmittingEmail(true);
    try {
      await signInWithEmail(email, password);
      notify({
        tone: 'success',
        title: 'Berhasil masuk',
        description: 'Sesi administrator telah diaktifkan.',
      });
    } catch (error) {
      setAuthError(mapAuthErrorMessage(error));
    } finally {
      setSubmittingEmail(false);
    }
  };

  const handleGoogleLogin = async () => {
    setAuthError(null);
    setSubmittingGoogle(true);
    try {
      await signInWithGoogle();
      notify({
        tone: 'success',
        title: 'Berhasil masuk',
        description: 'Terautentikasi melalui akun Google.',
      });
    } catch (error) {
      setAuthError(mapAuthErrorMessage(error));
    } finally {
      setSubmittingGoogle(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] lg:grid lg:grid-cols-12">
      {/* Left Institutional Panel — Desktop */}
      <aside className="hidden lg:col-span-5 lg:flex lg:flex-col lg:justify-between lg:border-r lg:border-[#1E293B] lg:bg-[#0F172A] lg:p-12 lg:text-[#F8FAFC]">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-md border border-white/15 bg-white/10 text-white">
              <Radio className="h-4 w-4" aria-hidden="true" />
            </div>
            <span className="text-sm font-semibold tracking-[0.01em] text-white">
              RFID Attendance System
            </span>
          </div>

          <div className="mt-14 max-w-md">
            <p className="text-3xl font-semibold leading-snug tracking-[0.005em] text-white">
              Administrasi kehadiran sekolah berbasis ESP32 dan Cloud Firestore.
            </p>
            <p className="mt-4 text-sm leading-relaxed text-[#CBD5E1]">
              Dirancang untuk pencatatan kartu RFID 13.56 MHz yang akurat, pemantauan perangkat
              secara waktu nyata, dan rekapitulasi kehadiran harian tanpa pencatatan manual.
            </p>
          </div>

          <dl className="mt-12 divide-y divide-white/10 border-y border-white/10">
            <div className="py-4">
              <dt className="text-xs font-semibold tracking-[0.01em] text-white">
                01. Autentikasi &amp; Kontrol Akses
              </dt>
              <dd className="mt-1 text-xs leading-relaxed text-[#94A3B8]">
                Akses panel dilindungi Firebase Authentication serta aturan keamanan Firestore
                berbasis peran administrator.
              </dd>
            </div>
            <div className="py-4">
              <dt className="text-xs font-semibold tracking-[0.01em] text-white">
                02. Integrasi Hardware ESP32 + RC522
              </dt>
              <dd className="mt-1 text-xs leading-relaxed text-[#94A3B8]">
                Validasi UID kartu unik per siswa dengan perlindungan pemindaian ganda di sisi
                server.
              </dd>
            </div>
            <div className="py-4">
              <dt className="text-xs font-semibold tracking-[0.01em] text-white">
                03. Operasional Desktop &amp; Ponsel Android
              </dt>
              <dd className="mt-1 text-xs leading-relaxed text-[#94A3B8]">
                Navigasi responsif untuk staf tata usaha, wali kelas, dan operator perangkat di
                lapangan.
              </dd>
            </div>
          </dl>
        </div>

        <footer className="text-xs text-[#94A3B8]">
          <span>Sistem Administrasi Kehadiran Sekolah</span>
        </footer>
      </aside>

      {/* Right Authentication Column — Mobile-first primary focal point */}
      <main className="flex min-h-screen flex-col justify-center px-5 py-10 sm:px-8 lg:col-span-7 lg:px-16">
        <div className="mx-auto w-full max-w-md">
          {/* Mobile Brand Header */}
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <div className="flex h-8 w-8 items-center justify-center rounded-md bg-[#1E3A5F] text-white">
              <Radio className="h-4 w-4" aria-hidden="true" />
            </div>
            <span className="text-base font-semibold tracking-tight text-[#0F172A]">
              RFID Attendance System
            </span>
          </div>

          <div className="rounded-lg border border-[#E2E8F0] bg-white p-6 sm:p-8">
            <div className="border-b border-[#E2E8F0] pb-5">
              <h1 className="text-xl font-semibold tracking-tight text-[#0F172A]">
                Masuk ke Panel Administrasi
              </h1>
              <p className="mt-1 text-sm text-[#475569]">
                Gunakan akun administrator sekolah yang terdaftar untuk mengakses data absensi.
              </p>
            </div>

            {authError && (
              <div
                role="alert"
                className="mt-5 flex items-start gap-2.5 rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-3 text-xs leading-relaxed text-[#991B1B]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#B91C1C]" aria-hidden="true" />
                <span>{authError}</span>
              </div>
            )}

            <form onSubmit={handleEmailSubmit} noValidate className="mt-5 space-y-4">
              <TextInput
                id="login-email"
                name="email"
                type="email"
                autoComplete="email"
                inputMode="email"
                label="Email Administrator"
                placeholder="admin@sekolah.sch.id"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (fieldErrors.email) {
                    setFieldErrors((prev) => ({ ...prev, email: undefined }));
                  }
                }}
                error={fieldErrors.email}
                disabled={isBusy}
                required
              />

              <TextInput
                id="login-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                label="Kata Sandi"
                placeholder="Masukkan kata sandi"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (fieldErrors.password) {
                    setFieldErrors((prev) => ({ ...prev, password: undefined }));
                  }
                }}
                error={fieldErrors.password}
                disabled={isBusy}
                required
                rightAdornment={
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                    className="flex h-10 w-10 items-center justify-center rounded-md text-[#64748B] transition-colors hover:text-[#0F172A]"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                }
              />

              <Button
                type="submit"
                variant="primary"
                size="lg"
                fullWidth
                loading={submittingEmail}
                disabled={isBusy}
              >
                Masuk dengan Email
              </Button>
            </form>

            <div className="my-5 flex items-center gap-3">
              <div className="h-px flex-1 bg-[#E2E8F0]" />
              <span className="text-xs text-[#64748B]">atau</span>
              <div className="h-px flex-1 bg-[#E2E8F0]" />
            </div>

            <Button
              type="button"
              variant="secondary"
              size="lg"
              fullWidth
              loading={submittingGoogle}
              disabled={isBusy}
              onClick={handleGoogleLogin}
            >
              <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.44a5.5 5.5 0 0 1-2.39 3.61v3h3.87c2.26-2.08 3.57-5.15 3.57-8.64Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.96-1.07 7.95-2.91l-3.87-3c-1.07.72-2.45 1.15-4.08 1.15-3.14 0-5.8-2.12-6.75-4.97H1.25v3.1A12 12 0 0 0 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.25 14.27a7.2 7.2 0 0 1 0-4.54V6.63H1.25a12 12 0 0 0 0 10.74l4-3.1Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.76c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.23 0 12 0 7.31 0 3.25 2.69 1.25 6.63l4 3.1C6.2 6.88 8.86 4.76 12 4.76Z"
                />
              </svg>
              Masuk dengan Google
            </Button>

            {/* Setup Guidance Disclosure for Firebase Email/Password Provider */}
            <div className="mt-6 border-t border-[#E2E8F0] pt-4">
              <button
                type="button"
                aria-expanded={showSetupGuide}
                onClick={() => setShowSetupGuide((prev) => !prev)}
                className="flex min-h-[38px] w-full items-center justify-between text-left text-xs font-medium text-[#475569] transition-colors hover:text-[#0F172A]"
              >
                <span>Aktivasi login Email/Password di Firebase Console</span>
                <ChevronDown
                  className={`h-4 w-4 shrink-0 transition-transform duration-150 ${
                    showSetupGuide ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>
              {showSetupGuide && (
                <ol className="mt-2.5 list-decimal space-y-1.5 pl-4 text-xs leading-relaxed text-[#475569]">
                  <li>
                    Buka Firebase Console pada proyek Anda, lalu masuk ke menu{' '}
                    <span className="font-medium text-[#0F172A]">Authentication</span>.
                  </li>
                  <li>
                    Pilih tab <span className="font-medium text-[#0F172A]">Sign-in method</span>{' '}
                    dan aktifkan penyedia{' '}
                    <span className="font-medium text-[#0F172A]">Email/Password</span>.
                  </li>
                  <li>
                    Tambahkan akun administrator pada tab{' '}
                    <span className="font-medium text-[#0F172A]">Users</span> atau gunakan{' '}
                    <span className="font-medium text-[#0F172A]">Masuk dengan Google</span> yang
                    sudah aktif secara bawaan.
                  </li>
                </ol>
              )}
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between px-1 text-xs text-[#64748B]">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-[#475569]" aria-hidden="true" />
              Akses dilindungi rute terproteksi
            </span>
            {connectionState === 'offline' && (
              <span className="font-medium text-[#B91C1C]">Koneksi Firestore offline</span>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
