import { useEffect, useState, type FormEvent } from 'react';
import { CalendarOff, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import {
  deleteSchoolHoliday,
  saveSchoolHoliday,
  subscribeSchoolHolidays,
} from '../../services/holidayService';
import {
  HOLIDAY_CATEGORY_LABEL,
  validateHolidayForm,
  type HolidayFormInput,
} from '../../lib/mediumAnalytics';
import { formatLocalDateKey } from '../../lib/validation';
import type { HolidayCategory, SchoolHoliday } from '../../types/domain';
import { Surface } from '../ui/Surface';
import { Button } from '../ui/Button';
import { SelectInput, TextInput } from '../ui/Input';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { EmptyState, ErrorState } from '../ui/FeedbackStates';
import { TableRowsSkeleton } from '../ui/Skeleton';

export function HolidayCalendarSection() {
  const { authReady, user, isAdmin } = useAuth();
  const { notify } = useToast();

  const [holidays, setHolidays] = useState<SchoolHoliday[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);

  const [form, setForm] = useState<HolidayFormInput>({
    dateKey: formatLocalDateKey(),
    name: '',
    category: 'nasional',
  });
  const [formErrors, setFormErrors] = useState<
    Partial<Record<keyof HolidayFormInput, string>>
  >({});
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<SchoolHoliday | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!authReady || !user || !isAdmin) return;
    setLoading(true);
    setError(null);

    const unsub = subscribeSchoolHolidays(
      (list) => {
        setHolidays(list);
        setLoading(false);
      },
      () => {
        setLoading(false);
        setError('Gagal memuat kalender hari libur dari Cloud Firestore.');
      },
    );

    return unsub;
  }, [authReady, user, isAdmin, retryToken]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!user) return;

    const errors = validateHolidayForm(form);
    setFormErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setSaving(true);
    try {
      await saveSchoolHoliday(form, user.uid);
      notify({
        tone: 'success',
        title: 'Hari libur disimpan',
        description: `${form.name.trim()} (${form.dateKey}) akan dikecualikan dari hitungan Alpha bulanan.`,
      });
      setForm((prev) => ({ ...prev, name: '' }));
      setFormErrors({});
    } catch {
      notify({
        tone: 'error',
        title: 'Gagal menyimpan hari libur',
        description: 'Periksa koneksi internet atau hak akses Cloud Firestore Anda.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteSchoolHoliday(deleteTarget.dateKey);
      notify({
        tone: 'info',
        title: 'Hari libur dihapus',
        description: `${deleteTarget.name} (${deleteTarget.dateKey}) dihapus dari kalender sekolah.`,
      });
      setDeleteTarget(null);
    } catch {
      notify({
        tone: 'error',
        title: 'Gagal menghapus hari libur',
        description: 'Terjadi kendala saat menghapus dokumen dari Firestore.',
      });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Surface padding="none">
      <div className="border-b border-[#E2E8F0] px-5 py-4">
        <h2 className="text-base font-semibold text-[#0F172A]">
          Kalender Hari Libur Sekolah
        </h2>
        <p className="mt-0.5 text-xs text-[#64748B]">
          Tanggal libur nasional, cuti bersama, atau hari khusus yang terdaftar di sini otomatis
          dikecualikan dari perhitungan Hari Efektif dan Alpha pada Rekap Bulanan serta Peringatan
          Dini.
        </p>
      </div>

      {/* Add Holiday Inline Form */}
      <form
        onSubmit={handleSubmit}
        noValidate
        className="grid gap-3 border-b border-[#E2E8F0] bg-[#F8FAFC] p-5 sm:grid-cols-12 sm:items-end"
      >
        <div className="sm:col-span-3">
          <TextInput
            id="holiday-date"
            label="Tanggal"
            type="date"
            value={form.dateKey}
            onChange={(e) =>
              setForm((prev) => ({ ...prev, dateKey: e.target.value }))
            }
            error={formErrors.dateKey}
            className="font-mono tabular-nums"
            required
          />
        </div>

        <div className="sm:col-span-4">
          <TextInput
            id="holiday-name"
            label="Keterangan Hari Libur"
            placeholder="Contoh: Libur Semester Ganjil"
            value={form.name}
            onChange={(e) =>
              setForm((prev) => ({ ...prev, name: e.target.value }))
            }
            error={formErrors.name}
            maxLength={80}
            required
          />
        </div>

        <div className="sm:col-span-3">
          <SelectInput
            id="holiday-category"
            label="Kategori"
            value={form.category}
            onChange={(e) =>
              setForm((prev) => ({
                ...prev,
                category: e.target.value as HolidayCategory,
              }))
            }
            error={formErrors.category}
          >
            <option value="nasional">Libur Nasional</option>
            <option value="sekolah">Libur Sekolah</option>
            <option value="ujian">Hari Ujian / Khusus</option>
          </SelectInput>
        </div>

        <div className="sm:col-span-2">
          <Button type="submit" variant="primary" loading={saving} className="w-full">
            <Plus className="h-4 w-4" aria-hidden="true" />
            Tambah
          </Button>
        </div>
      </form>

      {/* Holidays List */}
      {error ? (
        <div className="p-5">
          <ErrorState
            message={error}
            onRetry={() => setRetryToken((prev) => prev + 1)}
          />
        </div>
      ) : loading ? (
        <div className="p-5">
          <TableRowsSkeleton rows={3} />
        </div>
      ) : holidays.length === 0 ? (
        <div className="p-6">
          <EmptyState
            icon={<CalendarOff className="h-5 w-5" aria-hidden="true" />}
            title="Belum ada hari libur terdaftar"
            description="Tambahkan tanggal merah atau libur sekolah agar siswa tidak dihitung Alpha pada hari libur."
          />
        </div>
      ) : (
        <ul className="divide-y divide-[#E2E8F0]">
          {holidays.map((item) => (
            <li
              key={item.dateKey}
              className="flex flex-col gap-2 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <p className="text-sm font-medium text-[#0F172A]">{item.name}</p>
                <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-[#64748B]">
                  <span className="font-mono tabular-nums">{item.dateKey}</span>
                  <span aria-hidden="true">·</span>
                  <span>{HOLIDAY_CATEGORY_LABEL[item.category]}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDeleteTarget(item)}
                aria-label={`Hapus hari libur ${item.name} tanggal ${item.dateKey}`}
                className="flex h-9 w-9 shrink-0 items-center justify-center self-end rounded-md text-[#475569] transition-colors hover:bg-[#FEF2F2] hover:text-[#B91C1C] cursor-pointer sm:self-center"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Hapus hari libur ${deleteTarget?.name ?? ''}?`}
        description={`Tanggal ${deleteTarget?.dateKey ?? ''} tidak lagi dikecualikan sebagai hari libur pada rekap kehadiran bulanan.`}
        confirmLabel="Hapus Hari Libur"
        tone="danger"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </Surface>
  );
}
