import { useState, type ReactNode } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import type { AppRouteId, NavigationItem } from '../../types/navigation';
import { Sidebar } from './Sidebar';
import { TopHeader } from './TopHeader';
import { MobileBottomNav } from './MobileBottomNav';
import { ConfirmDialog } from '../ui/ConfirmDialog';

interface AppShellProps {
  activeRoute: AppRouteId;
  activeItem: NavigationItem;
  onNavigate: (route: AppRouteId) => void;
  children: ReactNode;
}

export function AppShell({
  activeRoute,
  activeItem,
  onNavigate,
  children,
}: AppShellProps) {
  const { user, profile, connectionState, signOutUser } = useAuth();
  const { notify } = useToast();

  const [logoutDialogOpen, setLogoutDialogOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const userName = profile?.displayName || user?.displayName || 'Administrator';
  const userEmail = profile?.email || user?.email || '';

  const handleConfirmLogout = async () => {
    setLoggingOut(true);
    try {
      await signOutUser();
      setLogoutDialogOpen(false);
      notify({
        tone: 'info',
        title: 'Sesi berakhir',
        description: 'Anda telah keluar dari RFID Attendance System.',
      });
    } catch {
      notify({
        tone: 'error',
        title: 'Gagal keluar',
        description: 'Terjadi kendala saat mengakhiri sesi. Coba kembali.',
      });
    } finally {
      setLoggingOut(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] print:bg-white">
      <div className="no-print">
        <Sidebar
          activeRoute={activeRoute}
          onNavigate={onNavigate}
          userName={userName}
          userEmail={userEmail}
          onRequestLogout={() => setLogoutDialogOpen(true)}
        />
      </div>

      <div className="flex min-h-screen flex-col lg:pl-64 print:pl-0">
        <div className="no-print">
          <TopHeader activeItem={activeItem} connectionState={connectionState} />
        </div>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-6 pb-24 sm:px-6 lg:px-8 lg:pt-8 lg:pb-12 print:max-w-none print:p-0">
          {children}
        </main>
      </div>

      <div className="no-print">
        <MobileBottomNav
          activeRoute={activeRoute}
          onNavigate={onNavigate}
          userName={userName}
          userEmail={userEmail}
          onRequestLogout={() => setLogoutDialogOpen(true)}
        />
      </div>

      <ConfirmDialog
        open={logoutDialogOpen}
        title="Keluar dari akun administrator?"
        description="Sesi lokal Anda pada perangkat ini akan diakhiri dan Anda perlu masuk kembali untuk mengakses data absensi."
        confirmLabel="Ya, Keluar"
        cancelLabel="Batal"
        tone="danger"
        loading={loggingOut}
        onConfirm={handleConfirmLogout}
        onCancel={() => setLogoutDialogOpen(false)}
      />
    </div>
  );
}
