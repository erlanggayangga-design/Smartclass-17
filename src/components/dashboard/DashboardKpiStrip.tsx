import type { DashboardMetrics } from '../../lib/dashboardAnalytics';

interface DashboardKpiStripProps {
  metrics: DashboardMetrics;
  selectedClassName: string | null;
}

export function DashboardKpiStrip({
  metrics,
  selectedClassName,
}: DashboardKpiStripProps) {
  const rateFormatted = metrics.attendanceRate.toFixed(1);

  return (
    <section
      aria-label="Statistik kehadiran harian"
      className="grid grid-cols-2 divide-x divide-y divide-[#E2E8F0] rounded-lg border border-[#E2E8F0] bg-white sm:grid-cols-3 lg:grid-cols-6 lg:divide-y-0"
    >
      {/* 1. Total Siswa */}
      <div className="p-4 sm:p-5">
        <p className="text-xs font-medium text-[#64748B]">Total Siswa</p>
        <p className="mt-2 font-mono text-2xl font-semibold tracking-tight text-[#0F172A] tabular-nums">
          {metrics.totalStudents}
        </p>
        <p className="mt-1 truncate text-xs text-[#64748B]">
          {selectedClassName ? `Kelas ${selectedClassName}` : 'Siswa aktif'}
        </p>
      </div>

      {/* 2. Total Kelas */}
      <div className="p-4 sm:p-5">
        <p className="text-xs font-medium text-[#64748B]">Total Kelas</p>
        <p className="mt-2 font-mono text-2xl font-semibold tracking-tight text-[#0F172A] tabular-nums">
          {metrics.totalClasses}
        </p>
        <p className="mt-1 truncate text-xs text-[#64748B]">
          {selectedClassName ? `dari ${metrics.allClassesCount} kelas` : 'Rombongan belajar'}
        </p>
      </div>

      {/* 3. Hadir */}
      <div className="p-4 sm:p-5">
        <p className="text-xs font-medium text-[#64748B]">Hadir</p>
        <p className="mt-2 font-mono text-2xl font-semibold tracking-tight text-[#15803D] tabular-nums">
          {metrics.presentCount}
        </p>
        <p className="mt-1 text-xs text-[#64748B]">Tepat waktu</p>
      </div>

      {/* 4. Terlambat */}
      <div className="p-4 sm:p-5">
        <p className="text-xs font-medium text-[#64748B]">Terlambat</p>
        <p className="mt-2 font-mono text-2xl font-semibold tracking-tight text-[#B45309] tabular-nums">
          {metrics.lateCount}
        </p>
        <p className="mt-1 text-xs text-[#64748B]">Melewati batas</p>
      </div>

      {/* 5. Belum Hadir */}
      <div className="p-4 sm:p-5">
        <p className="text-xs font-medium text-[#64748B]">Belum Hadir</p>
        <p
          className={`mt-2 font-mono text-2xl font-semibold tracking-tight tabular-nums ${
            metrics.absentCount > 0 ? 'text-[#B91C1C]' : 'text-[#0F172A]'
          }`}
        >
          {metrics.absentCount}
        </p>
        <p className="mt-1 text-xs text-[#64748B]">Belum memindai</p>
      </div>

      {/* 6. Attendance Rate */}
      <div className="p-4 sm:p-5">
        <p className="text-xs font-medium text-[#64748B]">Tingkat Kehadiran</p>
        <p className="mt-2 font-mono text-2xl font-semibold tracking-tight text-[#1E3A5F] tabular-nums">
          {rateFormatted}%
        </p>
        <div
          className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#E2E8F0]"
          role="progressbar"
          aria-valuenow={Math.round(metrics.attendanceRate)}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Persentase tingkat kehadiran"
        >
          <div
            className="h-full rounded-full bg-[#1E3A5F] transition-[width] duration-200"
            style={{ width: `${Math.min(100, Math.max(0, metrics.attendanceRate))}%` }}
          />
        </div>
      </div>
    </section>
  );
}
