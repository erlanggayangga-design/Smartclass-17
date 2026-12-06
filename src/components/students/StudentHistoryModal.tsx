import { useEffect, useMemo, useState } from 'react';
import { History } from 'lucide-react';
import { fetchStudentAttendanceHistory } from '../../services/attendanceService';
import {
  formatScanClock,
  type AnalyticsAttendanceItem,
} from '../../lib/dashboardAnalytics';
import { computeStudentHistorySummary } from '../../lib/mediumAnalytics';
import { formatLocalDateKey } from '../../lib/validation';
import type { Student } from '../../types/domain';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { EmptyState, ErrorState } from '../ui/FeedbackStates';
import { TableRowsSkeleton } from '../ui/Skeleton';
import { getAttendanceStatusDisplay, StatusText } from '../ui/StatusText';

interface StudentHistoryModalProps {
  open: boolean;
  student: Student | null;
  onClose: () => void;
}

export function StudentHistoryModal({
  open,
  student,
  onClose,
}: StudentHistoryModalProps) {
  const [records, setRecords] = useState<AnalyticsAttendanceItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    if (!open || !student) return;
    let active = true;
    setLoading(true);
    setError(null);

    fetchStudentAttendanceHistory(student.id)
      .then((items) => {
        if (!active) return;
        setRecords(items);
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setLoading(false);
        setError('Gagal memuat riwayat kehadiran siswa dari Cloud Firestore.');
      });

    return () => {
      active = false;
    };
  }, [open, student, reloadToken]);

  const summary = useMemo(
    () => computeStudentHistorySummary(records, 30, formatLocalDateKey()),
    [records],
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={student ? `Riwayat Kehadiran — ${student.fullName}` : 'Riwayat Kehadiran Siswa'}
      description={
        student
          ? `NIS ${student.nis} · ${student.className} · UID ${student.rfidUid} (30 hari terakhir)`
          : undefined
      }
    >
      <div className="space-y-5">
        {/* 30-day Summary Metrics */}
        <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-6">
          <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5">
            <p className="text-[11px] text-[#64748B]">Hadir</p>
            <p className="mt-0.5 font-mono text-base font-semibold text-[#15803D] tabular-nums">
              {summary.hadir}
            </p>
          </div>
          <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5">
            <p className="text-[11px] text-[#64748B]">Terlambat</p>
            <p className="mt-0.5 font-mono text-base font-semibold text-[#B45309] tabular-nums">
              {summary.terlambat}
            </p>
          </div>
          <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5">
            <p className="text-[11px] text-[#64748B]">Izin</p>
            <p className="mt-0.5 font-mono text-base font-semibold text-[#1E3A5F] tabular-nums">
              {summary.izin}
            </p>
          </div>
          <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5">
            <p className="text-[11px] text-[#64748B]">Sakit</p>
            <p className="mt-0.5 font-mono text-base font-semibold text-[#475569] tabular-nums">
              {summary.sakit}
            </p>
          </div>
          <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5">
            <p className="text-[11px] text-[#64748B]">Pulang</p>
            <p className="mt-0.5 font-mono text-base font-semibold text-[#0F172A] tabular-nums">
              {summary.checkOutCount}
            </p>
          </div>
          <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5">
            <p className="text-[11px] text-[#64748B]">Rata Masuk</p>
            <p className="mt-0.5 font-mono text-base font-semibold text-[#0F172A] tabular-nums">
              {summary.averageCheckInTime ?? '--:--'}
            </p>
          </div>
        </div>

        {/* Chronological Records */}
        {error ? (
          <ErrorState
            message={error}
            onRetry={() => setReloadToken((prev) => prev + 1)}
          />
        ) : loading ? (
          <TableRowsSkeleton rows={4} />
        ) : summary.records.length === 0 ? (
          <EmptyState
            icon={<History className="h-5 w-5" aria-hidden="true" />}
            title="Belum ada catatan 30 hari terakhir"
            description="Catatan scan RFID dan input kehadiran manual untuk siswa ini akan tampil di sini."
          />
        ) : (
          <div className="max-h-72 overflow-y-auto rounded-md border border-[#E2E8F0]">
            <ul className="divide-y divide-[#E2E8F0]">
              {summary.records.map((rec) => {
                const display = getAttendanceStatusDisplay(rec.status);
                return (
                  <li
                    key={rec.id}
                    className="flex flex-col gap-1.5 bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 text-xs">
                        <span className="font-mono font-semibold text-[#0F172A] tabular-nums">
                          {rec.dateKey}
                        </span>
                        <span aria-hidden="true" className="text-[#94A3B8]">
                          ·
                        </span>
                        <span className="font-mono text-[#475569] tabular-nums">
                          Masuk {formatScanClock(rec.scannedAtMs)}
                          {rec.checkOutAtMs
                            ? ` · Pulang ${formatScanClock(rec.checkOutAtMs)}`
                            : ''}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-[#64748B]">
                        {rec.deviceName}
                        {rec.note ? ` · Catatan: ${rec.note}` : ''}
                      </p>
                    </div>
                    <StatusText tone={display.tone} label={display.label} />
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        <div className="flex justify-end border-t border-[#E2E8F0] pt-4">
          <Button type="button" variant="secondary" onClick={onClose}>
            Tutup
          </Button>
        </div>
      </div>
    </Modal>
  );
}
