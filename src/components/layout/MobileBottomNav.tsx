import { useEffect, useState } from 'react';
import {
  LayoutDashboard,
  ClipboardCheck,
  Users,
  MoreHorizontal,
  School,
  Cpu,
  Settings,
  LogOut,
  X,
} from 'lucide-react';
import {
  getNavigationItem,
  MOBILE_PRIMARY_ROUTE_IDS,
  MOBILE_SECONDARY_ROUTE_IDS,
} from '../../lib/navigation';
import type { AppRouteId } from '../../types/navigation';

const ROUTE_ICONS: Record<AppRouteId, typeof LayoutDashboard> = {
  dashboard: LayoutDashboard,
  attendance: ClipboardCheck,
  students: Users,
  classes: School,
  devices: Cpu,
  settings: Settings,
};

interface MobileBottomNavProps {
  activeRoute: AppRouteId;
  onNavigate: (route: AppRouteId) => void;
  userName: string;
  userEmail: string;
  onRequestLogout: () => void;
}

export function MobileBottomNav({
  activeRoute,
  onNavigate,
  userName,
  userEmail,
  onRequestLogout,
}: MobileBottomNavProps) {
  const [sheetOpen, setSheetOpen] = useState(false);

  const isSecondaryActive = MOBILE_SECONDARY_ROUTE_IDS.includes(activeRoute);

  useEffect(() => {
    if (!sheetOpen) return;
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSheetOpen(false);
    };
    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [sheetOpen]);

  const handleSelectRoute = (route: AppRouteId) => {
    setSheetOpen(false);
    onNavigate(route);
  };

  return (
    <>
      {/* Fixed Bottom Navigation Bar — 60px height (+ 52px header = 112px / 844px = 13.2% < 15% cap) */}
      <nav
        aria-label="Navigasi seluler"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-[#E2E8F0] bg-white pb-safe lg:hidden"
      >
        <div className="grid h-[60px] grid-cols-4">
          {MOBILE_PRIMARY_ROUTE_IDS.map((routeId) => {
            const item = getNavigationItem(routeId);
            const Icon = ROUTE_ICONS[routeId];
            const isActive = activeRoute === routeId;

            return (
              <button
                key={routeId}
                type="button"
                onClick={() => handleSelectRoute(routeId)}
                aria-current={isActive ? 'page' : undefined}
                className={[
                  'flex min-h-[48px] flex-col items-center justify-center gap-1 text-[11px] transition-colors cursor-pointer',
                  isActive
                    ? 'font-semibold text-[#1E3A5F]'
                    : 'font-medium text-[#64748B] active:text-[#0F172A]',
                ].join(' ')}
              >
                <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.shortLabel}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setSheetOpen((prev) => !prev)}
            aria-expanded={sheetOpen}
            aria-controls="mobile-more-sheet"
            className={[
              'flex min-h-[48px] flex-col items-center justify-center gap-1 text-[11px] transition-colors cursor-pointer',
              sheetOpen || isSecondaryActive
                ? 'font-semibold text-[#1E3A5F]'
                : 'font-medium text-[#64748B] active:text-[#0F172A]',
            ].join(' ')}
          >
            <MoreHorizontal className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>Lainnya</span>
          </button>
        </div>
      </nav>

      {/* Mobile Bottom Action Sheet for Secondary Routes & Account */}
      {sheetOpen && (
        <div
          id="mobile-more-sheet"
          role="dialog"
          aria-modal="true"
          aria-label="Menu lainnya"
          className="fixed inset-0 z-40 flex items-end bg-[#0F172A]/45 lg:hidden"
          onClick={() => setSheetOpen(false)}
        >
          <div
            className="w-full rounded-t-2xl border-t border-[#E2E8F0] bg-white px-5 pt-3 pb-6 pb-safe"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              aria-hidden="true"
              className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#CBD5E1]"
            />

            <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-[#0F172A]">{userName}</p>
                <p className="truncate font-mono text-xs text-[#64748B]">{userEmail}</p>
              </div>
              <button
                type="button"
                onClick={() => setSheetOpen(false)}
                aria-label="Tutup menu lainnya"
                className="flex h-11 w-11 items-center justify-center rounded-md text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0F172A]"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <ul className="mt-2 divide-y divide-[#F1F5F9]">
              {MOBILE_SECONDARY_ROUTE_IDS.map((routeId) => {
                const item = getNavigationItem(routeId);
                const Icon = ROUTE_ICONS[routeId];
                const isActive = activeRoute === routeId;

                return (
                  <li key={routeId}>
                    <button
                      type="button"
                      onClick={() => handleSelectRoute(routeId)}
                      aria-current={isActive ? 'page' : undefined}
                      className={[
                        'flex min-h-[52px] w-full items-center gap-3 px-2 py-3 text-left text-sm transition-colors cursor-pointer',
                        isActive ? 'font-semibold text-[#1E3A5F]' : 'font-medium text-[#0F172A]',
                      ].join(' ')}
                    >
                      <Icon
                        className={`h-5 w-5 shrink-0 ${
                          isActive ? 'text-[#1E3A5F]' : 'text-[#64748B]'
                        }`}
                        aria-hidden="true"
                      />
                      <span className="flex-1">{item.label}</span>
                    </button>
                  </li>
                );
              })}
            </ul>

            <div className="mt-3 border-t border-[#E2E8F0] pt-3">
              <button
                type="button"
                onClick={() => {
                  setSheetOpen(false);
                  onRequestLogout();
                }}
                className="flex min-h-[48px] w-full items-center gap-3 rounded-md px-2 text-left text-sm font-medium text-[#B91C1C] active:bg-[#FEF2F2] cursor-pointer"
              >
                <LogOut className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span>Keluar dari Akun</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
