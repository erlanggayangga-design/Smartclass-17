import { lazy, Suspense } from 'react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ToastProvider } from './contexts/ToastContext';
import { useAppRoute } from './hooks/useAppRoute';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { Skeleton, TableRowsSkeleton } from './components/ui/Skeleton';
import { LoginView } from './components/auth/LoginView';
import { UnauthorizedView } from './components/auth/UnauthorizedView';
import { AppShell } from './components/layout/AppShell';

const DashboardPage = lazy(() =>
  import('./components/pages/DashboardPage').then((m) => ({ default: m.DashboardPage })),
);
const StudentsPage = lazy(() =>
  import('./components/pages/StudentsPage').then((m) => ({ default: m.StudentsPage })),
);
const AttendancePage = lazy(() =>
  import('./components/pages/AttendancePage').then((m) => ({ default: m.AttendancePage })),
);
const DevicesPage = lazy(() =>
  import('./components/pages/DevicesPage').then((m) => ({ default: m.DevicesPage })),
);
const ClassesPage = lazy(() =>
  import('./components/pages/ClassesPage').then((m) => ({ default: m.ClassesPage })),
);
const SettingsPage = lazy(() =>
  import('./components/pages/SettingsPage').then((m) => ({ default: m.SettingsPage })),
);

function RouteLoadingFallback() {
  return (
    <div aria-label="Memuat halaman" className="space-y-6">
      <div className="space-y-2 border-b border-[#E2E8F0] pb-5">
        <Skeleton className="h-6 w-52" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>
      <TableRowsSkeleton rows={5} />
    </div>
  );
}

function AppContent() {
  const { authReady, user, isAdmin } = useAuth();
  const { routeId, activeItem, navigate } = useAppRoute();

  if (!authReady) {
    return (
      <div
        aria-label="Memuat sesi autentikasi"
        className="flex min-h-screen items-center justify-center bg-[#F8FAFC] p-6"
      >
        <div className="w-full max-w-md space-y-4 rounded-lg border border-[#E2E8F0] bg-white p-6">
          <Skeleton className="h-5 w-44" />
          <Skeleton className="h-3.5 w-64" />
          <div className="space-y-3 pt-2">
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-11 w-full" />
          </div>
        </div>
      </div>
    );
  }

  // Protected Route Gate: Unauthenticated visitors cannot access dashboard
  if (!user) {
    return <LoginView />;
  }

  // Admin Authorization Gate: Verified admin role required for school operations
  if (!isAdmin) {
    return <UnauthorizedView />;
  }

  const renderPage = () => {
    switch (routeId) {
      case 'dashboard':
        return <DashboardPage onNavigate={navigate} />;
      case 'students':
        return <StudentsPage onNavigate={navigate} />;
      case 'attendance':
        return <AttendancePage />;
      case 'devices':
        return <DevicesPage />;
      case 'classes':
        return <ClassesPage />;
      case 'settings':
        return <SettingsPage />;
    }
  };

  return (
    <AppShell activeRoute={routeId} activeItem={activeItem} onNavigate={navigate}>
      <Suspense fallback={<RouteLoadingFallback />}>{renderPage()}</Suspense>
    </AppShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <AuthProvider>
          <AppContent />
        </AuthProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}
