import { ArrowRight, Cpu } from 'lucide-react';
import type { RfidDevice } from '../../types/domain';
import type { AppRouteId } from '../../types/navigation';
import { formatRelativeLastSeen } from '../../lib/dashboardAnalytics';
import { Surface } from '../ui/Surface';
import { StatusText } from '../ui/StatusText';
import { Button } from '../ui/Button';

interface DeviceStatusStripProps {
  devices: RfidDevice[];
  onNavigate: (route: AppRouteId) => void;
}

export function DeviceStatusStrip({ devices, onNavigate }: DeviceStatusStripProps) {
  const onlineCount = devices.filter((d) => d.status === 'online').length;

  return (
    <Surface padding="none">
      <div className="flex items-center justify-between gap-3 border-b border-[#E2E8F0] px-5 py-4">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-[#0F172A]">Status Perangkat ESP32</h2>
          <p className="mt-0.5 text-xs text-[#64748B] tabular-nums">
            {onlineCount} dari {devices.length} terminal online
          </p>
        </div>
        <Button variant="ghost" size="sm" onClick={() => onNavigate('devices')}>
          Kelola
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Button>
      </div>

      {devices.length === 0 ? (
        <div className="flex flex-col items-center justify-center px-6 py-8 text-center">
          <Cpu className="h-5 w-5 text-[#64748B]" aria-hidden="true" />
          <p className="mt-2.5 text-sm font-medium text-[#0F172A]">
            Belum ada perangkat terdaftar
          </p>
          <p className="mt-1 max-w-xs text-xs leading-relaxed text-[#64748B]">
            Daftarkan unit ESP32 + RC522 agar status konektivitas dan pemindaian kartu terpantau
            secara langsung.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-[#E2E8F0]">
          {devices.map((device) => {
            const lastSeenMs =
              device.lastSeenAt && typeof device.lastSeenAt.toMillis === 'function'
                ? device.lastSeenAt.toMillis()
                : null;

            return (
              <li
                key={device.id}
                className="flex items-center justify-between gap-3 px-5 py-3.5"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-[#0F172A]">
                    {device.name}
                  </p>
                  <p className="mt-0.5 truncate text-xs text-[#64748B]">
                    {device.location} ·{' '}
                    <span className="font-mono tabular-nums">
                      {formatRelativeLastSeen(lastSeenMs)}
                    </span>
                  </p>
                </div>
                <StatusText
                  tone={device.status === 'online' ? 'ok' : 'danger'}
                  label={device.status === 'online' ? 'Online' : 'Offline'}
                />
              </li>
            );
          })}
        </ul>
      )}
    </Surface>
  );
}
