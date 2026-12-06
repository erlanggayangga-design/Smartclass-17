import { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  ClipboardCheck,
  Download,
  LogOut,
  Pencil,
  Search,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { subscribeActiveStudents, subscribeClasses } from '../../services/dashboardService';
import { subscribeSchoolHolidays } from '../../services/holidayService';
import {
  deleteAttendanceRecord,
  recordManualCheckOut,
  subscribeAttendanceByDate,
  upsertManualAttendance,
} from '../../services/attendanceService';
import { HOLIDAY_CATEGORY_LABEL } from '../../lib/mediumAnalytics';
import { formatLocalDateKey } from '../../lib/validation';
import {
  formatScanClock,
  type AnalyticsAttendanceItem,
} from '../../lib/dashboardAnalytics';
import {
  buildAttendanceCsv,
  buildDailyAttendanceRoster,
  type AttendanceRosterRow,
} from '../../lib/managementUtils';
import type {
  AttendanceStatus,
  SchoolClass,
  SchoolHoliday,
  Student,
} from '../../types/domain';
import { PageHeader, Surface } from '../ui/Surface';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { EmptyState, ErrorState } from '../ui/FeedbackStates';
import { TableRowsSkeleton } from '../ui/Skeleton';
import { getAttendanceStatusDisplay, StatusText } from '../ui/StatusText';
import { ManualAttendanceModal } from '../attendance/ManualAttendanceModal';
import { MonthlyRecapPanel } from '../attendance/MonthlyRecapPanel';

type AttendanceViewMode = 'daily' | 'monthly';

const STATUS_TABS: Array<{ id: 'all' | AttendanceStatus; label: string }> = [
  { id: 'all', label: 'Semua' },
  { id: 'hadir', label: 'Hadir' },
  { id: 'terlambat', label: 'Terlambat' },
  { id: 'izin', label: 'Izin' },
  { id: 'sakit', label: 'Sakit' },
  { id: 'belum_hadir', label: 'Belum Hadir' },
];

export function AttendancePage() {
  const { authReady, user, isAdmin } = useAuth();
  const { notify } = useToast();

  const [viewMode, setViewMode] = useState<AttendanceViewMode>('daily');

  const todayKey = formatLocalDateKey();
  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [classFilter, setClassFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | AttendanceStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [holidays, setHolidays] = useState<SchoolHoliday[]>([]);
  const [dayRecords, setDayRecords] = useState<AnalyticsAttendanceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);

  const [checkingOutId, setCheckingOutId] = useState<string | null>(null);
  const [manualTarget, setManualTarget] = useState<AttendanceRosterRow | null>(null);
  const [savingManual, setSavingManual] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<AttendanceRosterRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Master classes, active students, and school holidays listeners
  useEffect(() => {
    if (!authReady || !user || !isAdmin) return;

    const handleErr = () => {
      setError('Gagal menyinkronkan data kelas atau siswa dari Cloud Firestore.');
    };

    const unsubClasses = subscribeClasses(setClasses, handleErr);
    const unsubStudents = subscribeActiveStudents(setStudents, handleErr);
    const unsubHolidays = subscribeSchoolHolidays(setHolidays, () => {
      // Non-blocking: holidays list is optional
    });

    return () => {
      unsubClasses();
      unsubStudents();
      unsubHolidays();
    };
  }, [authReady, user, isAdmin, retryToken]);

  const selectedDateHoliday = useMemo(
    () => holidays.find((h) => h.dateKey === selectedDate) ?? null,
    [holidays, selectedDate],
  );

  // Date-scoped attendance listener
  useEffect(() => {
    if (!authReady || !user || !isAdmin) return;
    setLoading(true);
    setError(null);

    const unsub = subscribeAttendanceByDate(
      selectedDate,
      (items) => {
        setDayRecords(items);
        setLoading(false);
      },
      () => {
        setLoading(false);
        setError('Gagal memuat riwayat absensi untuk tanggal yang dipilih.');
      },
    );

    return unsub;
  }, [authReady, user, isAdmin, selectedDate, retryToken]);

  // Unfiltered-by-status roster to display accurate counts on status tabs
  const allStatusRoster = useMemo(
    () =>
      buildDailyAttendanceRoster(
        students,
        dayRecords,
        selectedDate,
        classFilter,
        'all',
        searchQuery,
      ),
    [students, dayRecords, selectedDate, classFilter, searchQuery],
  );

  const filteredRows = useMemo(() => {
    if (statusFilter === 'all') return allStatusRoster;
    return allStatusRoster.filter((row) => row.status === statusFilter);
  }, [allStatusRoster, statusFilter]);

  const statusCounts = useMemo(() => {
    let hadir = 0;
    let terlambat = 0;
    let izin = 0;
    let sakit = 0;
    let belum_hadir = 0;
    for (const row of allStatusRoster) {
      if (row.status === 'hadir') hadir += 1;
      else if (row.status === 'terlambat') terlambat += 1;
      else if (row.status === 'izin') izin += 1;
      else if (row.status === 'sakit') sakit += 1;
      else belum_hadir += 1;
    }
    return {
      all: allStatusRoster.length,
      hadir,
      terlambat,
      izin,
      sakit,
      belum_hadir,
    };
  }, [allStatusRoster]);

  const handleExportCsv = () => {
    if (filteredRows.length === 0) {
      notify({
        tone: 'info',
        title: 'Tidak ada data untuk diekspor',
        description: 'Ubah tanggal atau filter agar ada baris kehadiran yang diekspor.',
      });
      return;
    }

    const csvContent = buildAttendanceCsv(filteredRows);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `absensi-${selectedDate}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    notify({
      tone: 'success',
      title: 'Export CSV berhasil',
      description: `${filteredRows.length} baris kehadiran diunduh ke absensi-${selectedDate}.csv.`,
    });
  };

  const handleQuickCheckOut = async (row: AttendanceRosterRow) => {
    if (!row.recordId) return;
    setCheckingOutId(row.recordId);
    try {
      await recordManualCheckOut(row.recordId);
      notify({
        tone: 'success',
        title: 'Absensi pulang tercatat',
        description: `Waktu pulang ${row.studentName} telah disimpan.`,
      });
    } catch {
      notify({
        tone: 'error',
        title: 'Gagal mencatat pulang',
        description: 'Periksa koneksi internet atau hak akses Firestore Anda.',
      });
    } finally {
      setCheckingOutId(null);
    }
  };

  const handleSaveManualAttendance = async (payload: {
    status: Exclude<AttendanceStatus, 'belum_hadir'>;
    note: string;
    recordCheckOutNow: boolean;
    clearCheckOut: boolean;
  }) => {
    if (!manualTarget) return;
    setSavingManual(true);
    try {
      await upsertManualAttendance({
        recordId: manualTarget.recordId,
        studentId: manualTarget.studentId,
        studentName: manualTarget.studentName,
        nis: manualTarget.nis,
        classId: manualTarget.classId,
        className: manualTarget.className,
        rfidUid: manualTarget.rfidUid,
        dateKey: manualTarget.dateKey,
        status: payload.status,
        note: payload.note,
        recordCheckOutNow: payload.recordCheckOutNow,
        clearCheckOut: payload.clearCheckOut,
      });
      notify({
        tone: 'success',
        title: 'Kehadiran tersimpan',
        description: `Status ${manualTarget.studentName} diperbarui menjadi ${getAttendanceStatusDisplay(payload.status).label}.`,
      });
      setManualTarget(null);
    } catch {
      notify({
        tone: 'error',
        title: 'Gagal menyimpan kehadiran',
        description: 'Periksa koneksi atau izin akses Cloud Firestore Anda.',
      });
    } finally {
      setSavingManual(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget?.recordId) return;
    setDeleting(true);
    try {
      await deleteAttendanceRecord(deleteTarget.recordId);
      notify({
        tone: 'success',
        title: 'Catatan absensi dihapus',
        description: `Catatan absensi ${deleteTarget.studentName} telah dihapus.`,
      });
      setDeleteTarget(null);
    } catch {
      notify({
        tone: 'error',
        title: 'Gagal menghapus catatan',
        description: 'Terjadi kendala saat menghapus data absensi.',
      });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="no-print">
        <PageHeader
          title="Riwayat Kehadiran"
          description="Pantau masuk & pulang RFID, catat status izin atau sakit, serta cetak rekapitulasi bulanan per kelas."
          actions={
            viewMode === 'daily' ? (
              <Button
                variant="primary"
                size="md"
                onClick={handleExportCsv}
                disabled={loading || filteredRows.length === 0}
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Export CSV Harian
              </Button>
            ) : undefined
          }
        />
      </div>

      {/* Mode Switcher: Daily vs Monthly Recap */}
      <div className="no-print flex items-center gap-1 border-b border-[#E2E8F0]">
        <button
          type="button"
          onClick={() => setViewMode('daily')}
          className={[
            'min-h-[42px] border-b-2 px-4 py-2 text-sm font-medium transition-colors cursor-pointer',
            viewMode === 'daily'
              ? 'border-[#1E3A5F] text-[#0F172A]'
              : 'border-transparent text-[#64748B] hover:text-[#0F172A]',
          ].join(' ')}
        >
          Absensi Harian
        </button>
        <button
          type="button"
          onClick={() => setViewMode('monthly')}
          className={[
            'min-h-[42px] border-b-2 px-4 py-2 text-sm font-medium transition-colors cursor-pointer',
            viewMode === 'monthly'
              ? 'border-[#1E3A5F] text-[#0F172A]'
              : 'border-transparent text-[#64748B] hover:text-[#0F172A]',
          ].join(' ')}
        >
          Rekap Bulanan &amp; Cetak
        </button>
      </div>

      {viewMode === 'monthly' ? (
        <MonthlyRecapPanel
          classes={classes}
          students={students}
          holidays={holidays}
        />
      ) : (
        <>
          {selectedDateHoliday && (
            <div className="rounded-lg border border-[#CBD5E1] bg-[#EFF4F9] px-4 py-3 text-xs text-[#1E3A5F]">
              <span className="font-semibold">
                {HOLIDAY_CATEGORY_LABEL[selectedDateHoliday.category]}:
              </span>{' '}
              {selectedDateHoliday.name} ({selectedDateHoliday.dateKey}) — Tanggal ini
              dikecualikan dari hitungan Hari Efektif dan Alpha pada Rekap Bulanan.
            </div>
          )}

          {/* Filter Toolbar */}
          <div className="space-y-4 rounded-lg border border-[#E2E8F0] bg-white p-4">
            <div className="grid gap-3 sm:grid-cols-12">
              <div className="sm:col-span-3">
                <label
                  htmlFor="attendance-date-filter"
                  className="mb-1 flex items-center gap-1.5 text-xs font-medium text-[#475569]"
                >
                  <Calendar className="h-3.5 w-3.5 text-[#64748B]" aria-hidden="true" />
                  Tanggal
                </label>
                <input
                  id="attendance-date-filter"
                  type="date"
                  value={selectedDate}
                  max={todayKey}
                  onChange={(e) => {
                    if (e.target.value) setSelectedDate(e.target.value);
                  }}
                  className="block min-h-[42px] w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 font-mono text-sm text-[#0F172A] tabular-nums hover:border-[#94A3B8] focus:border-[#1E3A5F]"
                />
              </div>

              <div className="sm:col-span-4">
                <label
                  htmlFor="attendance-class-filter"
                  className="mb-1 block text-xs font-medium text-[#475569]"
                >
                  Kelas
                </label>
                <select
                  id="attendance-class-filter"
                  value={classFilter}
                  onChange={(e) => setClassFilter(e.target.value)}
                  className="block min-h-[42px] w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A] hover:border-[#94A3B8] focus:border-[#1E3A5F]"
                >
                  <option value="all">Semua Kelas ({classes.length})</option>
                  {classes.map((cls) => (
                    <option key={cls.id} value={cls.id}>
                      {cls.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-5">
                <label
                  htmlFor="attendance-search"
                  className="mb-1 block text-xs font-medium text-[#475569]"
                >
                  Pencarian
                </label>
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#64748B]"
                    aria-hidden="true"
                  />
                  <input
                    id="attendance-search"
                    type="search"
                    placeholder="Cari nama siswa, NIS, UID, atau catatan..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="block min-h-[42px] w-full rounded-md border border-[#CBD5E1] bg-white py-2 pr-3 pl-9 text-sm text-[#0F172A] placeholder:text-[#94A3B8] hover:border-[#94A3B8] focus:border-[#1E3A5F]"
                  />
                </div>
              </div>
            </div>

            {/* Status Segmented Filter Control */}
            <div
              role="tablist"
              aria-label="Filter status kehadiran"
              className="flex flex-wrap items-center gap-1 rounded-md bg-[#F1F5F9] p-1"
            >
              {STATUS_TABS.map((tab) => {
                const active = statusFilter === tab.id;
                const count = statusCounts[tab.id];
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setStatusFilter(tab.id)}
                    className={[
                      'min-h-[36px] flex-1 rounded px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer sm:flex-initial',
                      active
                        ? 'bg-white text-[#0F172A] shadow-2xs'
                        : 'text-[#475569] hover:text-[#0F172A]',
                    ].join(' ')}
                  >
                    {tab.label}{' '}
                    <span className="ml-1 font-mono text-[11px] text-[#64748B] tabular-nums">
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {error ? (
            <ErrorState
              message={error}
              onRetry={() => setRetryToken((prev) => prev + 1)}
            />
          ) : loading ? (
            <TableRowsSkeleton rows={6} />
          ) : filteredRows.length === 0 ? (
            <EmptyState
              icon={<ClipboardCheck className="h-5 w-5" aria-hidden="true" />}
              title="Tidak ada data kehadiran pada filter ini"
              description="Belum ada catatan pemindaian atau siswa aktif yang sesuai dengan tanggal, kelas, dan status yang dipilih."
              actionLabel={
                statusFilter !== 'all' || classFilter !== 'all' || searchQuery
                  ? 'Reset Filter'
                  : undefined
              }
              onAction={
                statusFilter !== 'all' || classFilter !== 'all' || searchQuery
                  ? () => {
                      setStatusFilter('all');
                      setClassFilter('all');
                      setSearchQuery('');
                    }
                  : undefined
              }
            />
          ) : (
            <Surface padding="none">
              {/* Desktop Table */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-medium text-[#64748B]">
                      <th className="px-5 py-3">Siswa</th>
                      <th className="px-4 py-3">NIS</th>
                      <th className="px-4 py-3">Kelas</th>
                      <th className="px-4 py-3">Masuk</th>
                      <th className="px-4 py-3">Pulang</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-5 py-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {filteredRows.map((row) => {
                      const statusDisplay = getAttendanceStatusDisplay(row.status);
                      const canQuickCheckOut =
                        Boolean(row.recordId) &&
                        (row.status === 'hadir' || row.status === 'terlambat') &&
                        !row.checkOutAtMs;

                      return (
                        <tr
                          key={row.rowKey}
                          className="transition-colors hover:bg-[#F8FAFC]"
                        >
                          <td className="px-5 py-3.5">
                            <p className="font-medium text-[#0F172A]">
                              {row.studentName}
                            </p>
                            <p className="font-mono text-[11px] text-[#64748B] tabular-nums">
                              {row.rfidUid}
                              {row.deviceName !== '-' ? ` · ${row.deviceName}` : ''}
                            </p>
                            {row.note ? (
                              <p className="mt-0.5 text-xs text-[#475569]">
                                Catatan: {row.note}
                              </p>
                            ) : null}
                          </td>
                          <td className="px-4 py-3.5 font-mono text-xs text-[#475569] tabular-nums">
                            {row.nis}
                          </td>
                          <td className="px-4 py-3.5 text-[#0F172A]">
                            {row.className}
                          </td>
                          <td className="px-4 py-3.5 font-mono text-xs text-[#0F172A] tabular-nums">
                            {row.scannedAtMs !== null
                              ? formatScanClock(row.scannedAtMs)
                              : '-'}
                          </td>
                          <td className="px-4 py-3.5 font-mono text-xs text-[#475569] tabular-nums">
                            {row.checkOutAtMs !== null
                              ? formatScanClock(row.checkOutAtMs)
                              : '-'}
                          </td>
                          <td className="px-4 py-3.5">
                            <StatusText
                              tone={statusDisplay.tone}
                              label={statusDisplay.label}
                            />
                          </td>
                          <td className="px-5 py-3.5 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              {canQuickCheckOut && (
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  loading={checkingOutId === row.recordId}
                                  onClick={() => handleQuickCheckOut(row)}
                                >
                                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                                  Pulang
                                </Button>
                              )}
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => setManualTarget(row)}
                              >
                                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                {row.recordId ? 'Edit' : 'Catat'}
                              </Button>
                              {row.recordId && (
                                <button
                                  type="button"
                                  onClick={() => setDeleteTarget(row)}
                                  aria-label={`Hapus catatan absensi ${row.studentName}`}
                                  className="flex h-8 w-8 items-center justify-center rounded-md text-[#475569] transition-colors hover:bg-[#FEF2F2] hover:text-[#B91C1C] cursor-pointer"
                                >
                                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile List */}
              <ul className="divide-y divide-[#E2E8F0] md:hidden">
                {filteredRows.map((row) => {
                  const statusDisplay = getAttendanceStatusDisplay(row.status);
                  const canQuickCheckOut =
                    Boolean(row.recordId) &&
                    (row.status === 'hadir' || row.status === 'terlambat') &&
                    !row.checkOutAtMs;

                  return (
                    <li key={row.rowKey} className="space-y-2.5 px-4 py-3.5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-[#0F172A]">
                            {row.studentName}
                          </p>
                          <p className="mt-0.5 text-xs text-[#64748B]">
                            <span className="font-mono tabular-nums">{row.nis}</span> ·{' '}
                            {row.className}
                          </p>
                        </div>
                        <StatusText
                          tone={statusDisplay.tone}
                          label={statusDisplay.label}
                        />
                      </div>

                      {row.note ? (
                        <p className="text-xs text-[#475569]">Catatan: {row.note}</p>
                      ) : null}

                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#475569]">
                        <span className="font-mono tabular-nums">
                          {row.scannedAtMs !== null
                            ? `Masuk ${formatScanClock(row.scannedAtMs)}${
                                row.checkOutAtMs !== null
                                  ? ` · Pulang ${formatScanClock(row.checkOutAtMs)}`
                                  : ''
                              }`
                            : 'Belum ada catatan'}
                        </span>
                        <div className="flex items-center gap-1.5">
                          {canQuickCheckOut && (
                            <Button
                              variant="secondary"
                              size="sm"
                              loading={checkingOutId === row.recordId}
                              onClick={() => handleQuickCheckOut(row)}
                            >
                              Pulang
                            </Button>
                          )}
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => setManualTarget(row)}
                          >
                            {row.recordId ? 'Edit' : 'Catat'}
                          </Button>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </Surface>
          )}
        </>
      )}

      <ManualAttendanceModal
        open={Boolean(manualTarget)}
        row={manualTarget}
        saving={savingManual}
        onSave={handleSaveManualAttendance}
        onClose={() => setManualTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Hapus catatan absensi ${deleteTarget?.studentName ?? ''}?`}
        description="Penghapusan ini hanya menghapus log absensi pada tanggal terpilih dan tidak mengubah data profil siswa."
        confirmLabel="Hapus Catatan"
        tone="danger"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
