import { useState } from 'react';
import { ShieldAlert, LogOut, RefreshCw } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { Button } from '../ui/Button';

export function UnauthorizedView() {
  const { user, signOutUser, refreshSession, authSyncError } = useAuth();
  const [refreshing, setRefreshing] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshSession();
    } finally {
      setRefreshing(false);
    }
  };

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await signOutUser();
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] px-5 py-10">
      <main className="w-full max-w-lg rounded-lg border border-[#E2E8F0] bg-white p-6 sm:p-8">
        <div className="flex items-start gap-3.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]">
            <ShieldAlert className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg font-semibold text-[#0F172A]">
              Otorisasi Administrator Diperlukan
            </h1>
            <p className="mt-1.5 text-sm leading-relaxed text-[#475569]">
              Akun <span className="font-mono text-xs text-[#0F172A]">{user?.email}</span> telah
              berhasil diautentikasi, namun belum memiliki hak akses administrator pada sistem
              absensi ini.
            </p>
          </div>
        </div>

        {!user?.emailVerified && (
          <p className="mt-4 rounded-md border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2.5 text-xs text-[#92400E]">
            Alamat email akun ini belum terverifikasi. Verifikasi email diperlukan oleh Firestore
            Security Rules sebelum akses administratif diizinkan.
          </p>
        )}

        {authSyncError && (
          <p
            role="alert"
            className="mt-4 break-words rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs leading-relaxed text-[#991B1B]"
          >
            {authSyncError}
          </p>
        )}

        <div className="mt-6 flex flex-col gap-2.5 border-t border-[#E2E8F0] pt-5 sm:flex-row sm:justify-end">
          <Button
            variant="secondary"
            onClick={handleRefresh}
            loading={refreshing}
            disabled={signingOut}
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Periksa Ulang Akses
          </Button>
          <Button
            variant="primary"
            onClick={handleSignOut}
            loading={signingOut}
            disabled={refreshing}
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Keluar
          </Button>
        </div>
      </main>
    </div>
  );
}
