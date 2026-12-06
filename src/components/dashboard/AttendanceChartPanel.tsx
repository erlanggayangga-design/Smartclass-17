import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3 } from 'lucide-react';
import type {
  AttendanceTrendPoint,
  HourlyScanPoint,
} from '../../lib/dashboardAnalytics';
import type { AppRouteId } from '../../types/navigation';
import { Surface } from '../ui/Surface';
import { Button } from '../ui/Button';

type ChartMode = 'trend' | 'hourly';

interface AttendanceChartPanelProps {
  trendSeries: AttendanceTrendPoint[];
  hourlySeries: HourlyScanPoint[];
  selectedDateLabel: string;
  onNavigate: (route: AppRouteId) => void;
}

interface CustomTooltipPayloadItem {
  name?: string;
  value?: number;
  color?: string;
}

interface CustomTooltipProps {
  active?: boolean;
  label?: string;
  payload?: CustomTooltipPayloadItem[];
}

function ChartTooltip({ active, label, payload }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;

  return (
    <div className="rounded-md border border-[#E2E8F0] bg-white px-3 py-2.5 text-xs text-[#0F172A]">
      <p className="font-semibold text-[#0F172A]">{label}</p>
      <div className="mt-1.5 space-y-1">
        {payload.map((entry) => (
          <div
            key={entry.name}
            className="flex items-center justify-between gap-4 text-[#475569]"
          >
            <span className="flex items-center gap-1.5">
              <span
                className="inline-block h-2 w-2 rounded-[2px]"
                style={{ backgroundColor: entry.color }}
                aria-hidden="true"
              />
              {entry.name}
            </span>
            <span className="font-mono font-semibold text-[#0F172A] tabular-nums">
              {entry.value ?? 0}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function AttendanceChartPanel({
  trendSeries,
  hourlySeries,
  selectedDateLabel,
  onNavigate,
}: AttendanceChartPanelProps) {
  const [mode, setMode] = useState<ChartMode>('trend');

  const hasTrendData = trendSeries.some((d) => d.hadir > 0 || d.terlambat > 0);
  const hasHourlyData = hourlySeries.some((d) => d.total > 0);
  const hasActiveData = mode === 'trend' ? hasTrendData : hasHourlyData;

  return (
    <Surface padding="none">
      <div className="flex flex-col gap-3 border-b border-[#E2E8F0] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-[#0F172A]">
            {mode === 'trend'
              ? 'Grafik Kehadiran 7 Hari Terakhir'
              : `Distribusi Jam Scan — ${selectedDateLabel}`}
          </h2>
          <p className="mt-0.5 text-xs text-[#64748B]">
            {mode === 'trend'
              ? 'Perbandingan jumlah siswa hadir tepat waktu dan terlambat per hari.'
              : 'Sebaran waktu pemindaian kartu RFID sepanjang hari terpilih.'}
          </p>
        </div>

        {/* Interactive Segmented Chart Mode Switcher */}
        <div
          role="tablist"
          aria-label="Mode grafik kehadiran"
          className="inline-flex shrink-0 items-center rounded-md bg-[#F1F5F9] p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'trend'}
            onClick={() => setMode('trend')}
            className={[
              'min-h-[34px] rounded px-3 py-1 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer',
              mode === 'trend'
                ? 'bg-white text-[#0F172A] shadow-2xs'
                : 'text-[#475569] hover:text-[#0F172A]',
            ].join(' ')}
          >
            Tren 7 Hari
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'hourly'}
            onClick={() => setMode('hourly')}
            className={[
              'min-h-[34px] rounded px-3 py-1 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer',
              mode === 'hourly'
                ? 'bg-white text-[#0F172A] shadow-2xs'
                : 'text-[#475569] hover:text-[#0F172A]',
            ].join(' ')}
          >
            Jam Scan
          </button>
        </div>
      </div>

      {/* Inline Legend */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-b border-[#F1F5F9] px-5 py-2.5 text-xs text-[#475569]">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-[2px] bg-[#1E3A5F]" aria-hidden="true" />
          Hadir tepat waktu
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-[2px] bg-[#D97706]" aria-hidden="true" />
          Terlambat
        </span>
      </div>

      <div className="p-5">
        {!hasActiveData ? (
          <div className="flex min-h-[240px] flex-col items-center justify-center rounded-md border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-6 py-8 text-center">
            <BarChart3 className="h-6 w-6 text-[#64748B]" aria-hidden="true" />
            <p className="mt-3 text-sm font-semibold text-[#0F172A]">
              Belum ada data absensi pada rentang ini
            </p>
            <p className="mt-1 max-w-sm text-xs leading-relaxed text-[#64748B]">
              Grafik akan terisi otomatis secara waktu nyata begitu perangkat ESP32 RC522
              mencatat pemindaian kartu siswa ke Cloud Firestore.
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <Button variant="secondary" size="sm" onClick={() => onNavigate('students')}>
                Lihat Data Siswa
              </Button>
              <Button variant="ghost" size="sm" onClick={() => onNavigate('devices')}>
                Periksa Perangkat
              </Button>
            </div>
          </div>
        ) : (
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              {mode === 'trend' ? (
                <BarChart
                  data={trendSeries}
                  margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
                  barGap={4}
                >
                  <CartesianGrid strokeDasharray="2 2" vertical={false} stroke="#E2E8F0" />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: '#64748B', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                    axisLine={{ stroke: '#E2E8F0' }}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: '#64748B', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip content={<ChartTooltip />} cursor={{ fill: '#F1F5F9' }} />
                  <Bar
                    dataKey="hadir"
                    name="Hadir"
                    fill="#1E3A5F"
                    radius={[3, 3, 0, 0]}
                    maxBarSize={28}
                  />
                  <Bar
                    dataKey="terlambat"
                    name="Terlambat"
                    fill="#D97706"
                    radius={[3, 3, 0, 0]}
                    maxBarSize={28}
                  />
                </BarChart>
              ) : (
                <BarChart
                  data={hourlySeries}
                  margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
                  barGap={4}
                >
                  <CartesianGrid strokeDasharray="2 2" vertical={false} stroke="#E2E8F0" />
                  <XAxis
                    dataKey="hourLabel"
                    tick={{ fill: '#64748B', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                    axisLine={{ stroke: '#E2E8F0' }}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: '#64748B', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip content={<ChartTooltip />} cursor={{ fill: '#F1F5F9' }} />
                  <Bar
                    dataKey="hadir"
                    name="Hadir"
                    stackId="scans"
                    fill="#1E3A5F"
                    radius={[0, 0, 0, 0]}
                    maxBarSize={32}
                  />
                  <Bar
                    dataKey="terlambat"
                    name="Terlambat"
                    stackId="scans"
                    fill="#D97706"
                    radius={[3, 3, 0, 0]}
                    maxBarSize={32}
                  />
                </BarChart>
              )}
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </Surface>
  );
}
