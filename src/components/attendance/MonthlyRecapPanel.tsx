import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, Download, Printer, RefreshCw } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { fetchAttendanceByMonth } from '../../services/attendanceService';
import { fetchSchoolSettings } from '../../services/dashboardService';
import type { AnalyticsAttendanceItem } from '../../lib/dashboardAnalytics';
import {
  buildMonthlyClassRecap,
  buildMonthlyRecapCsv,
} from '../../lib/monthlyRecap';
import { formatLocalDateKey } from '../../lib/validation';
import type {
  SchoolClass,
  SchoolHoliday,
  SchoolSettings,
  Student,
} from '../../types/domain';
import { Surface } from '../ui/Surface';
import { Button } from '../ui/Button';
import { EmptyState, ErrorState } from '../ui/FeedbackStates';
import { TableRowsSkeleton } from '../ui/Skeleton';

interface MonthlyRecapPanelProps {
  classes: SchoolClass[];
  students: Student[];
  holidays?: SchoolHoliday[];
}

export function MonthlyRecapPanel({
  classes,
  students,
  holidays = [],
}: MonthlyRecapPanelProps) {
  const { authReady, user, isAdmin } = useAuth();
  const { notify } = useToast();

  const currentMonthKey = formatLocalDateKey().slice(0, 7);
  const [selectedMonth, setSelectedMonth] = useState(currentMonthKey);
  const [classFilter, setClassFilter] = useState('all');

  const [monthRecords, setMonthRecords] = useState<AnalyticsAttendanceItem[]>([]);
  const [schoolSettings, setSchoolSettings] = useState<SchoolSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    if (!authReady || !user || !isAdmin) return;
    let active = true;
    fetchSchoolSettings()
      .then((settings) => {
        if (active) setSchoolSettings(settings);
      })
      .catch(() => {
        // Non-critical for report rendering
      });
    return () => {
      active = false;
    };
  }, [authReady, user, isAdmin]);

  useEffect(() => {
    if (!authReady || !user || !isAdmin) return;
    let active = true;
    setLoading(true);
    setError(null);

    fetchAttendanceByMonth(selectedMonth)
      .then((records) => {
        if (!active) return;
        setMonthRecords(records);
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setLoading(false);
        setError('Gagal memuat data rekap bulanan dari Cloud Firestore.');
      });

    return () => {
      active = false;
    };
  }, [authReady, user, isAdmin, selectedMonth, reloadToken]);

  const holidayDateKeys = useMemo(
    () => holidays.map((h) => h.dateKey),
    [holidays],
  );

  const summary = useMemo(
    () =>
      buildMonthlyClassRecap(
        students,
        monthRecords,
        selectedMonth,
        classFilter,
        holidayDateKeys,
      ),
    [students, monthRecords, selectedMonth, classFilter, holidayDateKeys],
  );

  const selectedClass = useMemo(
    () => classes.find((c) => c.id === classFilter) ?? null,
    [classes, classFilter],
  );

  const handleExportCsv = () => {
    if (summary.rows.length === 0) {
      notify({
        tone: 'info',
        title: 'Tidak ada data untuk diekspor',
        description: 'Belum ada siswa aktif pada filter kelas ini.',
      });
      return;
    }

    const csv = buildMonthlyRecapCsv(summary);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const classSlug = selectedClass
      ? selectedClass.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')
      : 'semua-kelas';
    const fileName = `rekap-bulanan-${summary.monthKey}-${classSlug}.csv`;

    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    notify({
      tone: 'success',
      title: 'Export rekap bulanan berhasil',
      description: `${summary.rows.length} siswa diekspor ke ${fileName}.`,
    });
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-5">
      {/* Screen-Only Filter & Action Bar */}
      <div className="no-print flex flex-col gap-3 rounded-lg border border-[#E2E8F0] bg-white p-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="grid flex-1 gap-3 sm:grid-cols-2 lg:max-w-xl">
          <div>
            <label
              htmlFor="monthly-recap-month"
              className="mb-1 flex items-center gap-1.5 text-xs font-medium text-[#475569]"
            >
              <CalendarDays className="h-3.5 w-3.5 text-[#64748B]" aria-hidden="true" />
              Bulan Laporan
            </label>
            <input
              id="monthly-recap-month"
              type="month"
              value={selectedMonth}
              max={currentMonthKey}
              onChange={(e) => {
                if (e.target.value) setSelectedMonth(e.target.value);
              }}
              className="block min-h-[42px] w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 font-mono text-sm text-[#0F172A] tabular-nums hover:border-[#94A3B8] focus:border-[#1E3A5F]"
            />
          </div>

          <div>
            <label
              htmlFor="monthly-recap-class"
              className="mb-1 block text-xs font-medium text-[#475569]"
            >
              Filter Kelas
            </label>
            <select
              id="monthly-recap-class"
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="block min-h-[42px] w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A] hover:border-[#94A3B8] focus:border-[#1E3A5F]"
            >
              <option value="all">Semua Kelas ({classes.length})</option>
              {classes.map((cls) => (
                <option key={cls.id} value={cls.id}>
                  {cls.name} — {cls.homeroomTeacher}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="md"
            onClick={() => setReloadToken((prev) => prev + 1)}
            disabled={loading}
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Muat Ulang
          </Button>
          <Button
            variant="secondary"
            size="md"
            onClick={handleExportCsv}
            disabled={loading || summary.rows.length === 0}
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Export CSV Bulanan
          </Button>
          <Button
            variant="primary"
            size="md"
            onClick={handlePrint}
            disabled={loading || summary.rows.length === 0}
          >
            <Printer className="h-4 w-4" aria-hidden="true" />
            Cetak Laporan
          </Button>
        </div>
      </div>

      {/* Print-Only Formal School Header */}
      <div className="print-only border-b-2 border-[#0F172A] pb-3 text-center">
        <p className="text-base font-bold tracking-tight uppercase">
          {schoolSettings?.schoolName || 'SEKOLAH — SISTEM ABSENSI RFID'}
        </p>
        <p className="mt-0.5 text-sm font-semibold">
          LAPORAN REKAPITULASI KEHADIRAN SISWA BULANAN
        </p>
        <div className="mt-2 flex justify-center gap-6 text-xs text-[#334155]">
          <span>Periode: {summary.monthLabel}</span>
          <span>Kelas: {selectedClass ? selectedClass.name : 'Semua Kelas'}</span>
          {selectedClass?.homeroomTeacher ? (
            <span>Wali Kelas: {selectedClass.homeroomTeacher}</span>
          ) : null}
          <span>Hari Efektif: {summary.activeSchoolDays} hari</span>
          {summary.holidayCount > 0 ? (
            <span>Hari Libur: {summary.holidayCount} hari</span>
          ) : null}
        </div>
      </div>

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
        <div className="rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-3">
          <p className="text-[11px] font-medium text-[#64748B]">Hari Efektif</p>
          <p className="mt-1 font-mono text-lg font-semibold text-[#0F172A] tabular-nums">
            {summary.activeSchoolDays}
          </p>
          {summary.holidayCount > 0 && (
            <p className="mt-0.5 text-[11px] text-[#64748B]">
              {summary.holidayCount} libur dikecualikan
            </p>
          )}
        </div>
        <div className="rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-3">
          <p className="text-[11px] font-medium text-[#64748B]">Hadir</p>
          <p className="mt-1 font-mono text-lg font-semibold text-[#15803D] tabular-nums">
            {summary.totalHadir}
          </p>
        </div>
        <div className="rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-3">
          <p className="text-[11px] font-medium text-[#64748B]">Terlambat</p>
          <p className="mt-1 font-mono text-lg font-semibold text-[#B45309] tabular-nums">
            {summary.totalTerlambat}
          </p>
        </div>
        <div className="rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-3">
          <p className="text-[11px] font-medium text-[#64748B]">Izin</p>
          <p className="mt-1 font-mono text-lg font-semibold text-[#1E3A5F] tabular-nums">
            {summary.totalIzin}
          </p>
        </div>
        <div className="rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-3">
          <p className="text-[11px] font-medium text-[#64748B]">Sakit</p>
          <p className="mt-1 font-mono text-lg font-semibold text-[#475569] tabular-nums">
            {summary.totalSakit}
          </p>
        </div>
        <div className="rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-3">
          <p className="text-[11px] font-medium text-[#64748B]">Alpha</p>
          <p className="mt-1 font-mono text-lg font-semibold text-[#B91C1C] tabular-nums">
            {summary.totalAlpha}
          </p>
        </div>
        <div className="col-span-2 rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-3 sm:col-span-2 lg:col-span-1">
          <p className="text-[11px] font-medium text-[#64748B]">Rata-rata Hadir</p>
          <p className="mt-1 font-mono text-lg font-semibold text-[#0F172A] tabular-nums">
            {summary.averageAttendanceRate.toFixed(1)}%
          </p>
        </div>
      </div>

      {error ? (
        <ErrorState
          message={error}
          onRetry={() => setReloadToken((prev) => prev + 1)}
        />
      ) : loading ? (
        <TableRowsSkeleton rows={6} />
      ) : summary.rows.length === 0 ? (
        <EmptyState
          icon={<CalendarDays className="h-5 w-5" aria-hidden="true" />}
          title="Belum ada siswa aktif untuk direkap"
          description="Tambahkan siswa pada kelas terpilih agar rekap bulanan dapat dihitung secara otomatis."
        />
      ) : (
        <Surface padding="none" className="print-clean-surface">
          {/* Desktop & Print Table */}
          <div className="print-table-wrap hidden overflow-x-auto md:block">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-medium text-[#64748B]">
                  <th className="px-4 py-3 text-center">No</th>
                  <th className="px-4 py-3">NIS</th>
                  <th className="px-4 py-3">Nama Siswa</th>
                  <th className="px-4 py-3">Kelas</th>
                  <th className="px-3 py-3 text-right">Hadir</th>
                  <th className="px-3 py-3 text-right">Terlambat</th>
                  <th className="px-3 py-3 text-right">Izin</th>
                  <th className="px-3 py-3 text-right">Sakit</th>
                  <th className="px-3 py-3 text-right">Alpha</th>
                  <th className="px-3 py-3 text-right">Pulang</th>
                  <th className="px-4 py-3 text-right">Kehadiran</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {summary.rows.map((row, idx) => (
                  <tr key={row.studentId} className="hover:bg-[#F8FAFC]">
                    <td className="px-4 py-3 text-center font-mono text-xs text-[#64748B] tabular-nums">
                      {idx + 1}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-[#475569] tabular-nums">
                      {row.nis}
                    </td>
                    <td className="px-4 py-3 font-medium text-[#0F172A]">
                      {row.studentName}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#475569]">
                      {row.className}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-xs font-medium text-[#15803D] tabular-nums">
                      {row.hadir}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-xs font-medium text-[#B45309] tabular-nums">
                      {row.terlambat}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-xs font-medium text-[#1E3A5F] tabular-nums">
                      {row.izin}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-xs text-[#475569] tabular-nums">
                      {row.sakit}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-xs font-medium text-[#B91C1C] tabular-nums">
                      {row.alpha}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-xs text-[#475569] tabular-nums">
                      {row.checkOutCount}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs font-semibold text-[#0F172A] tabular-nums">
                      {row.attendanceRate.toFixed(1)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Screen-Only Compact List */}
          <ul className="no-print divide-y divide-[#E2E8F0] md:hidden">
            {summary.rows.map((row) => (
              <li key={row.studentId} className="space-y-2 px-4 py-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[#0F172A]">
                      {row.studentName}
                    </p>
                    <p className="text-xs text-[#64748B]">
                      <span className="font-mono tabular-nums">{row.nis}</span> ·{' '}
                      {row.className}
                    </p>
                  </div>
                  <span className="font-mono text-sm font-semibold text-[#0F172A] tabular-nums">
                    {row.attendanceRate.toFixed(1)}%
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1 border-t border-[#F1F5F9] pt-2 text-center font-mono text-[11px] tabular-nums">
                  <div>
                    <p className="text-[#64748B]">H</p>
                    <p className="font-semibold text-[#15803D]">{row.hadir}</p>
                  </div>
                  <div>
                    <p className="text-[#64748B]">T</p>
                    <p className="font-semibold text-[#B45309]">{row.terlambat}</p>
                  </div>
                  <div>
                    <p className="text-[#64748B]">I</p>
                    <p className="font-semibold text-[#1E3A5F]">{row.izin}</p>
                  </div>
                  <div>
                    <p className="text-[#64748B]">S</p>
                    <p className="font-semibold text-[#475569]">{row.sakit}</p>
                  </div>
                  <div>
                    <p className="text-[#64748B]">A</p>
                    <p className="font-semibold text-[#B91C1C]">{row.alpha}</p>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </Surface>
      )}

      {/* Print-Only Formal Signature Footer */}
      <div className="print-only mt-8 grid grid-cols-2 gap-8 pt-6 text-xs text-[#0F172A]">
        <div className="text-center">
          <p>Mengetahui,</p>
          <p className="font-semibold">Kepala Sekolah</p>
          <div className="h-16" />
          <p className="mx-auto w-48 border-b border-[#0F172A]" />
        </div>
        <div className="text-center">
          <p>Dicetak pada {formatLocalDateKey()}</p>
          <p className="font-semibold">
            {selectedClass?.homeroomTeacher
              ? `Wali Kelas ${selectedClass.name}`
              : 'Administrator Absensi'}
          </p>
          <div className="h-16" />
          <p className="font-medium">
            {selectedClass?.homeroomTeacher || '___________________________'}
          </p>
        </div>
      </div>
    </div>
  );
}
