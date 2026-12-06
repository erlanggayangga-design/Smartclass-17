import { ArrowRight, Radio } from 'lucide-react';
import {
  formatScanClock,
  type AnalyticsAttendanceItem,
} from '../../lib/dashboardAnalytics';
import type { AppRouteId } from '../../types/navigation';
import { Surface } from '../ui/Surface';
import { getAttendanceStatusDisplay, StatusText } from '../ui/StatusText';
import { Button } from '../ui/Button';

interface RecentActivityFeedProps {
  items: AnalyticsAttendanceItem[];
  selectedDateLabel: string;
  onNavigate: (route: AppRouteId) => void;
}

export function RecentActivityFeed({
  items,
  selectedDateLabel,
  onNavigate,
}: RecentActivityFeedProps) {
  return (
    <Surface padding="none">
      <div className="flex items-center justify-between gap-3 border-b border-[#E2E8F0] px-5 py-4">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-[#0F172A]">
            Aktivitas Absensi Terbaru
          </h2>
          <p className="mt-0.5 text-xs text-[#64748B]">
            Pembaruan langsung untuk {selectedDateLabel}
          </p>
        </div>
        <Button variant="ghost" size="sm" onClick={() => onNavigate('attendance')}>
          Riwayat
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Button>
      </div>

      {items.length === 0 ? (
        <div className="flex flex-col items-center justify-center px-6 py-10 text-center">
          <Radio className="h-5 w-5 text-[#64748B]" aria-hidden="true" />
          <p className="mt-2.5 text-sm font-medium text-[#0F172A]">
            Belum ada pemindaian RFID
          </p>
          <p className="mt-1 max-w-xs text-xs leading-relaxed text-[#64748B]">
            Aktivitas kartu siswa yang dipindai pada tanggal ini akan muncul secara otomatis
            tanpa perlu memuat ulang halaman.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-[#E2E8F0]">
          {items.map((item) => {
            const statusDisplay = getAttendanceStatusDisplay(item.status);
            return (
              <li
                key={item.id}
                className="flex flex-col gap-2 px-5 py-3.5 transition-colors hover:bg-[#F8FAFC] sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-[#0F172A]">
                    {item.studentName}
                  </p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-[#64748B]">
                    <span className="font-mono tabular-nums">{item.nis}</span>
                    <span aria-hidden="true">·</span>
                    <span>{item.className}</span>
                    <span aria-hidden="true">·</span>
                    <span className="truncate">{item.deviceName}</span>
                  </p>
                </div>

                <div className="flex shrink-0 items-center justify-between gap-4 sm:justify-end">
                  <div className="text-right font-mono text-xs text-[#475569] tabular-nums">
                    <time>{formatScanClock(item.scannedAtMs)}</time>
                    {item.checkOutAtMs ? (
                      <span className="ml-1.5 text-[#64748B]">
                        → {formatScanClock(item.checkOutAtMs)}
                      </span>
                    ) : null}
                  </div>
                  <StatusText
                    tone={statusDisplay.tone}
                    label={statusDisplay.label}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Surface>
  );
}
