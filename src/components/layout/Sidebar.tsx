import {
  LayoutDashboard,
  ClipboardCheck,
  Users,
  School,
  Cpu,
  Settings,
  LogOut,
  Radio,
} from 'lucide-react';
import { NAVIGATION_ITEMS } from '../../lib/navigation';
import type { AppRouteId } from '../../types/navigation';

const ROUTE_ICONS: Record<AppRouteId, typeof LayoutDashboard> = {
  dashboard: LayoutDashboard,
  attendance: ClipboardCheck,
  students: Users,
  classes: School,
  devices: Cpu,
  settings: Settings,
};

const SECTION_LABELS: Record<'operasional' | 'master' | 'sistem', string> = {
  operasional: 'Operasional',
  master: 'Data Master',
  sistem: 'Sistem',
};

interface SidebarProps {
  activeRoute: AppRouteId;
  onNavigate: (route: AppRouteId) => void;
  userName: string;
  userEmail: string;
  onRequestLogout: () => void;
}

export function Sidebar({
  activeRoute,
  onNavigate,
  userName,
  userEmail,
  onRequestLogout,
}: SidebarProps) {
  const sections: Array<'operasional' | 'master' | 'sistem'> = [
    'operasional',
    'master',
    'sistem',
  ];

  return (
    <aside
      aria-label="Navigasi utama"
      className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:flex lg:w-64 lg:flex-col lg:border-r lg:border-[#E2E8F0] lg:bg-white"
    >
      {/* Brand Lockup */}
      <div className="flex h-14 shrink-0 items-center gap-2.5 border-b border-[#E2E8F0] px-5">
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#1E3A5F] text-white">
          <Radio className="h-3.5 w-3.5" aria-hidden="true" />
        </div>
        <span className="truncate text-sm font-semibold tracking-tight text-[#0F172A]">
          RFID Attendance
        </span>
      </div>

      {/* Navigation Sections */}
      <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-5">
        {sections.map((section) => {
          const items = NAVIGATION_ITEMS.filter((item) => item.section === section);
          return (
            <div key={section}>
              <p className="px-2.5 text-xs font-medium text-[#64748B]">
                {SECTION_LABELS[section]}
              </p>
              <ul className="mt-1.5 space-y-0.5">
                {items.map((item) => {
                  const Icon = ROUTE_ICONS[item.id];
                  const isActive = activeRoute === item.id;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => onNavigate(item.id)}
                        aria-current={isActive ? 'page' : undefined}
                        className={[
                          'flex min-h-[40px] w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm transition-colors duration-150 cursor-pointer whitespace-nowrap',
                          isActive
                            ? 'bg-[#EFF4F9] font-semibold text-[#1E3A5F]'
                            : 'font-medium text-[#475569] hover:bg-[#F8FAFC] hover:text-[#0F172A]',
                        ].join(' ')}
                      >
                        <Icon
                          className={`h-4 w-4 shrink-0 ${
                            isActive ? 'text-[#1E3A5F]' : 'text-[#64748B]'
                          }`}
                          aria-hidden="true"
                        />
                        <span className="truncate">{item.label}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>

      {/* Account Footer */}
      <div className="shrink-0 border-t border-[#E2E8F0] p-3">
        <div className="px-2.5 py-1.5">
          <p className="truncate text-xs font-semibold text-[#0F172A]">{userName}</p>
          <p className="truncate font-mono text-[11px] text-[#64748B]">{userEmail}</p>
        </div>
        <button
          type="button"
          onClick={onRequestLogout}
          className="mt-1 flex min-h-[38px] w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs font-medium text-[#475569] transition-colors hover:bg-[#FEF2F2] hover:text-[#B91C1C] cursor-pointer"
        >
          <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Keluar dari Akun</span>
        </button>
      </div>
    </aside>
  );
}
