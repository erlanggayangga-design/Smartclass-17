import { Radio } from 'lucide-react';
import type { NavigationItem } from '../../types/navigation';
import type { FirestoreConnectionState } from '../../lib/firebase';
import { StatusText } from '../ui/StatusText';

interface TopHeaderProps {
  activeItem: NavigationItem;
  connectionState: FirestoreConnectionState;
}

export function TopHeader({ activeItem, connectionState }: TopHeaderProps) {
  const formattedDate = new Intl.DateTimeFormat('id-ID', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date());

  return (
    <header className="sticky top-0 z-20 flex h-[52px] items-center justify-between gap-4 border-b border-[#E2E8F0] bg-white px-4 sm:px-6 lg:h-14 lg:px-8">
      {/* Left: Mobile Brand + Contextual Breadcrumb */}
      <div className="flex min-w-0 items-center gap-2.5">
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#1E3A5F] text-white lg:hidden">
          <Radio className="h-3.5 w-3.5" aria-hidden="true" />
        </div>
        <div className="flex min-w-0 items-center gap-2 text-sm">
          <span className="hidden text-[#64748B] lg:inline">RFID Attendance</span>
          <span className="hidden text-[#CBD5E1] lg:inline" aria-hidden="true">
            /
          </span>
          <span className="truncate font-semibold text-[#0F172A]">{activeItem.label}</span>
        </div>
      </div>

      {/* Right: Quiet Local Date & Real Firestore Connection Status */}
      <div className="flex shrink-0 items-center gap-4">
        <time className="hidden font-mono text-xs text-[#64748B] tabular-nums sm:inline">
          {formattedDate}
        </time>
        <StatusText
          tone={
            connectionState === 'connected'
              ? 'ok'
              : connectionState === 'offline'
                ? 'danger'
                : 'neutral'
          }
          label={
            connectionState === 'connected'
              ? 'Firestore terhubung'
              : connectionState === 'offline'
                ? 'Offline'
                : 'Memeriksa koneksi'
          }
        />
      </div>
    </header>
  );
}
