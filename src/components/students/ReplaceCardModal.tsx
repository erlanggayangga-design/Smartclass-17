import { useEffect, useState, type FormEvent } from 'react';
import { CreditCard, Radio } from 'lucide-react';
import {
  DomainConflictError,
  replaceLostStudentCard,
} from '../../services/studentService';
import { validateReplaceCardInput } from '../../lib/managementUtils';
import { normalizeRfidUid } from '../../lib/validation';
import type { Student, UnregisteredScan } from '../../types/domain';
import { Modal } from '../ui/Modal';
import { TextInput } from '../ui/Input';
import { Button } from '../ui/Button';

interface ReplaceCardModalProps {
  open: boolean;
  student: Student | null;
  unregisteredScans: UnregisteredScan[];
  onClose: () => void;
  onReplaced: (result: { studentName: string; oldUid: string; newUid: string }) => void;
}

export function ReplaceCardModal({
  open,
  student,
  unregisteredScans,
  onClose,
  onReplaced,
}: ReplaceCardModalProps) {
  const [newUid, setNewUid] = useState('');
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setNewUid('');
    setFieldError(undefined);
    setSubmitError(null);
    setSaving(false);
  }, [open, student?.id]);

  if (!student) return null;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitError(null);

    const validationError = validateReplaceCardInput(student.rfidUid, newUid);
    if (validationError) {
      setFieldError(validationError);
      return;
    }

    setFieldError(undefined);
    setSaving(true);
    try {
      const result = await replaceLostStudentCard(student.id, newUid);
      onReplaced({
        studentName: student.fullName,
        oldUid: result.oldUid,
        newUid: result.newUid,
      });
      onClose();
    } catch (err) {
      if (err instanceof DomainConflictError) {
        setSubmitError(err.message);
      } else {
        setSubmitError(
          'Gagal mengganti kartu RFID di Firestore. Periksa koneksi atau coba kembali.',
        );
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      disabled={saving}
      title="Ganti Kartu RFID Hilang"
      description="Blokir UID kartu lama secara permanen dan pasangkan UID pengganti baru tanpa menghapus riwayat absensi siswa."
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {submitError && (
          <div
            role="alert"
            className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#991B1B]"
          >
            {submitError}
          </div>
        )}

        <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 text-xs">
          <p className="font-semibold text-[#0F172A]">{student.fullName}</p>
          <p className="mt-0.5 text-[#64748B]">
            <span className="font-mono tabular-nums">{student.nis}</span> · {student.className}
          </p>
          <div className="mt-2.5 flex items-center justify-between border-t border-[#E2E8F0] pt-2.5">
            <span className="text-[#64748B]">Kartu Lama (akan diblokir):</span>
            <span className="font-mono font-semibold text-[#B91C1C] tabular-nums">
              {student.rfidUid}
            </span>
          </div>
        </div>

        <TextInput
          id="replace-card-new-uid"
          label="UID Kartu RFID Pengganti"
          placeholder="Tap kartu baru di ESP32 atau ketik UID (mis. E4F5A6B7)"
          hint="Kartu lama otomatis berstatus Hilang (ditolak mesin RFID). Riwayat kehadiran siswa tetap utuh."
          value={newUid}
          onChange={(e) => {
            setNewUid(e.target.value);
            if (fieldError) setFieldError(undefined);
          }}
          error={fieldError}
          maxLength={36}
          className="font-mono uppercase"
          required
        />

        {unregisteredScans.length > 0 && (
          <div className="rounded-md border border-[#E2E8F0] bg-[#EFF4F9] p-3">
            <div className="flex items-center gap-1.5 text-xs font-medium text-[#1E3A5F]">
              <Radio className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Tap-to-Enroll — Pilih kartu baru yang baru saja di-tap:</span>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {unregisteredScans.slice(0, 5).map((scan) => {
                const isSelected = normalizeRfidUid(newUid) === scan.rfidUid;
                return (
                  <button
                    key={scan.rfidUid}
                    type="button"
                    onClick={() => {
                      setNewUid(scan.rfidUid);
                      setFieldError(undefined);
                    }}
                    className={[
                      'min-h-[34px] rounded border px-2.5 py-1 font-mono text-xs transition-colors cursor-pointer',
                      isSelected
                        ? 'border-[#1E3A5F] bg-[#1E3A5F] text-white'
                        : 'border-[#CBD5E1] bg-white text-[#0F172A] hover:border-[#1E3A5F]',
                    ].join(' ')}
                  >
                    {scan.rfidUid}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="flex flex-col-reverse gap-2 border-t border-[#E2E8F0] pt-4 sm:flex-row sm:justify-end">
          <Button
            type="button"
            variant="secondary"
            onClick={onClose}
            disabled={saving}
          >
            Batal
          </Button>
          <Button type="submit" variant="primary" loading={saving}>
            <CreditCard className="h-4 w-4" aria-hidden="true" />
            Blokir Lama &amp; Aktifkan Kartu Baru
          </Button>
        </div>
      </form>
    </Modal>
  );
}
