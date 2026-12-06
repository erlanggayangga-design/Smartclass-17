import { useEffect, useState, type FormEvent } from 'react';
import { LogOut, Save } from 'lucide-react';
import { formatScanClock } from '../../lib/dashboardAnalytics';
import type { AttendanceRosterRow } from '../../lib/managementUtils';
import type { AttendanceStatus } from '../../types/domain';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';

type EditableAttendanceStatus = Exclude<AttendanceStatus, 'belum_hadir'>;

interface ManualAttendanceModalProps {
  open: boolean;
  row: AttendanceRosterRow | null;
  saving: boolean;
  onSave: (payload: {
    status: EditableAttendanceStatus;
    note: string;
    recordCheckOutNow: boolean;
    clearCheckOut: boolean;
  }) => Promise<void>;
  onClose: () => void;
}

const STATUS_OPTIONS: Array<{
  value: EditableAttendanceStatus;
  label: string;
  hint: string;
}> = [
  { value: 'hadir', label: 'Hadir', hint: 'Masuk tepat waktu' },
  { value: 'terlambat', label: 'Terlambat', hint: 'Masuk lewat batas toleransi' },
  { value: 'izin', label: 'Izin', hint: 'Tidak masuk dengan keterangan resmi' },
  { value: 'sakit', label: 'Sakit', hint: 'Tidak masuk karena alasan kesehatan' },
];

export function ManualAttendanceModal({
  open,
  row,
  saving,
  onSave,
  onClose,
}: ManualAttendanceModalProps) {
  const [status, setStatus] = useState<EditableAttendanceStatus>('izin');
  const [note, setNote] = useState('');
  const [recordCheckOutNow, setRecordCheckOutNow] = useState(false);
  const [clearCheckOut, setClearCheckOut] = useState(false);

  useEffect(() => {
    if (!open || !row) return;
    setStatus(row.status === 'belum_hadir' ? 'izin' : row.status);
    setNote(row.note || '');
    setRecordCheckOutNow(false);
    setClearCheckOut(false);
  }, [open, row]);

  const supportsCheckOut = status === 'hadir' || status === 'terlambat';
  const hasExistingCheckOut = Boolean(row?.checkOutAtMs);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await onSave({
      status,
      note,
      recordCheckOutNow: supportsCheckOut && recordCheckOutNow,
      clearCheckOut: !supportsCheckOut || clearCheckOut,
    });
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      disabled={saving}
      title={row?.recordId ? 'Edit Catatan Kehadiran' : 'Catat Kehadiran Manual'}
      description={
        row
          ? `${row.studentName} · NIS ${row.nis} · ${row.className} (${row.dateKey})`
          : undefined
      }
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Status Selector */}
        <fieldset className="space-y-2">
          <legend className="text-xs font-medium text-[#475569]">
            Status Kehadiran
          </legend>
          <div className="grid grid-cols-2 gap-2">
            {STATUS_OPTIONS.map((opt) => {
              const selected = status === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setStatus(opt.value)}
                  className={[
                    'flex min-h-[58px] flex-col items-start justify-center rounded-md border px-3 py-2 text-left transition-colors cursor-pointer',
                    selected
                      ? 'border-[#1E3A5F] bg-[#EFF4F9] text-[#0F172A]'
                      : 'border-[#CBD5E1] bg-white text-[#475569] hover:border-[#94A3B8]',
                  ].join(' ')}
                >
                  <span className="text-sm font-semibold text-[#0F172A]">
                    {opt.label}
                  </span>
                  <span className="text-[11px] leading-tight text-[#64748B]">
                    {opt.hint}
                  </span>
                </button>
              );
            })}
          </div>
        </fieldset>

        {/* Note */}
        <div>
          <label
            htmlFor="manual-attendance-note"
            className="mb-1.5 block text-xs font-medium text-[#475569]"
          >
            Catatan / Keterangan (Opsional)
          </label>
          <textarea
            id="manual-attendance-note"
            rows={2}
            maxLength={200}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={
              status === 'sakit'
                ? 'Contoh: Surat keterangan dokter / istirahat di rumah'
                : status === 'izin'
                  ? 'Contoh: Izin acara keluarga / dispensasi lomba'
                  : 'Contoh: Kartu tertinggal, dicatat manual oleh piket'
            }
            className="block w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A] placeholder:text-[#94A3B8] hover:border-[#94A3B8] focus:border-[#1E3A5F]"
          />
          <p className="mt-1 text-right font-mono text-[11px] text-[#64748B] tabular-nums">
            {note.length}/200
          </p>
        </div>

        {/* Check-out Section */}
        {supportsCheckOut && (
          <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-[#0F172A]">
                  Absensi Pulang (Check-out)
                </p>
                <p className="mt-0.5 text-xs text-[#64748B]">
                  {hasExistingCheckOut && !clearCheckOut
                    ? `Sudah tercatat pulang pukul ${formatScanClock(row!.checkOutAtMs!)}.`
                    : recordCheckOutNow
                      ? 'Waktu pulang akan dicatat saat Anda menyimpan.'
                      : 'Belum ada catatan waktu pulang.'}
                </p>
              </div>
              {hasExistingCheckOut && !clearCheckOut ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setClearCheckOut(true);
                    setRecordCheckOutNow(false);
                  }}
                >
                  Hapus Pulang
                </Button>
              ) : (
                <Button
                  type="button"
                  variant={recordCheckOutNow ? 'primary' : 'secondary'}
                  size="sm"
                  onClick={() => {
                    setRecordCheckOutNow((prev) => !prev);
                    setClearCheckOut(false);
                  }}
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  {recordCheckOutNow ? 'Batal Pulang' : 'Catat Pulang'}
                </Button>
              )}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#E2E8F0] pt-4">
          <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>
            Batal
          </Button>
          <Button type="submit" variant="primary" loading={saving}>
            <Save className="h-4 w-4" aria-hidden="true" />
            Simpan Kehadiran
          </Button>
        </div>
      </form>
    </Modal>
  );
}
