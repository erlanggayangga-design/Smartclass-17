import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  CreditCard,
  History,
  Pencil,
  Plus,
  Radio,
  Search,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { subscribeClasses } from '../../services/dashboardService';
import {
  createStudentWithCard,
  deleteStudentWithCard,
  DomainConflictError,
  subscribeAllStudents,
  updateStudentWithCard,
} from '../../services/studentService';
import {
  dismissUnregisteredScan,
  subscribeUnregisteredScans,
} from '../../services/unregisteredScanService';
import {
  filterAndPaginateStudents,
  validateStudentForm,
  type StudentFormInput,
} from '../../lib/managementUtils';
import { formatRelativeLastSeen } from '../../lib/dashboardAnalytics';
import { normalizeRfidUid } from '../../lib/validation';
import type {
  CardStatus,
  SchoolClass,
  Student,
  UnregisteredScan,
} from '../../types/domain';
import type { AppRouteId } from '../../types/navigation';
import { PageHeader, Surface } from '../ui/Surface';
import { Button } from '../ui/Button';
import { SelectInput, TextInput } from '../ui/Input';
import { Modal } from '../ui/Modal';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { EmptyState, ErrorState } from '../ui/FeedbackStates';
import { TableRowsSkeleton } from '../ui/Skeleton';
import { StatusText } from '../ui/StatusText';
import { ImportStudentsModal } from '../students/ImportStudentsModal';
import { StudentHistoryModal } from '../students/StudentHistoryModal';
import { ReplaceCardModal } from '../students/ReplaceCardModal';

interface StudentsPageProps {
  onNavigate: (route: AppRouteId) => void;
}

const PAGE_SIZE = 10;

export function StudentsPage({ onNavigate }: StudentsPageProps) {
  const { authReady, user, isAdmin } = useAuth();
  const { notify } = useToast();

  const [students, setStudents] = useState<Student[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);

  // Search, filter & pagination
  const [searchQuery, setSearchQuery] = useState('');
  const [classFilter, setClassFilter] = useState('all');
  const [cardStatusFilter, setCardStatusFilter] = useState<'all' | CardStatus>('all');
  const [page, setPage] = useState(1);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [form, setForm] = useState<StudentFormInput>({
    nis: '',
    fullName: '',
    classId: '',
    rfidUid: '',
    cardStatus: 'active',
    active: true,
    guardianName: '',
    guardianContact: '',
  });
  const [formErrors, setFormErrors] = useState<
    Partial<Record<keyof StudentFormInput, string>>
  >({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Delete state
  const [deleteTarget, setDeleteTarget] = useState<Student | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Bulk CSV import state
  const [importModalOpen, setImportModalOpen] = useState(false);

  // Tap-to-Enroll live unregistered scans, history & lost-card replacement state
  const [unregisteredScans, setUnregisteredScans] = useState<UnregisteredScan[]>([]);
  const [historyStudent, setHistoryStudent] = useState<Student | null>(null);
  const [replaceCardStudent, setReplaceCardStudent] = useState<Student | null>(null);

  useEffect(() => {
    if (!authReady || !user || !isAdmin) return;
    setLoading(true);
    setError(null);

    let studentsLoaded = false;
    let classesLoaded = false;

    const markReady = () => {
      if (studentsLoaded && classesLoaded) setLoading(false);
    };

    const handleErr = () => {
      setLoading(false);
      setError('Gagal memuat daftar siswa dan kelas dari Cloud Firestore.');
    };

    const unsubStudents = subscribeAllStudents((items) => {
      setStudents(items);
      studentsLoaded = true;
      markReady();
    }, handleErr);

    const unsubClasses = subscribeClasses((items) => {
      setClasses(items);
      classesLoaded = true;
      markReady();
    }, handleErr);

    const unsubUnregistered = subscribeUnregisteredScans(setUnregisteredScans, () => {
      // Non-blocking live feed
    });

    return () => {
      unsubStudents();
      unsubClasses();
      unsubUnregistered();
    };
  }, [authReady, user, isAdmin, retryToken]);

  // Reset pagination when filters change
  useEffect(() => {
    setPage(1);
  }, [searchQuery, classFilter, cardStatusFilter]);

  const paginated = useMemo(
    () =>
      filterAndPaginateStudents(
        students,
        searchQuery,
        classFilter,
        cardStatusFilter,
        page,
        PAGE_SIZE,
      ),
    [students, searchQuery, classFilter, cardStatusFilter, page],
  );

  const openCreateModal = (prefillUid = '') => {
    setEditingStudent(null);
    setSubmitError(null);
    setFormErrors({});
    setForm({
      nis: '',
      fullName: '',
      classId: classes[0]?.id ?? '',
      rfidUid: prefillUid,
      cardStatus: 'active',
      active: true,
      guardianName: '',
      guardianContact: '',
    });
    setModalOpen(true);
  };

  const handleDismissScan = async (uid: string) => {
    try {
      await dismissUnregisteredScan(uid);
    } catch {
      notify({
        tone: 'error',
        title: 'Gagal mengabaikan kartu',
        description: 'Periksa koneksi internet Anda lalu coba kembali.',
      });
    }
  };

  const openEditModal = (student: Student) => {
    setEditingStudent(student);
    setSubmitError(null);
    setFormErrors({});
    setForm({
      nis: student.nis,
      fullName: student.fullName,
      classId: student.classId,
      rfidUid: student.rfidUid,
      cardStatus: student.cardStatus,
      active: student.active,
      guardianName: student.guardianName ?? '',
      guardianContact: student.guardianContact ?? '',
    });
    setModalOpen(true);
  };

  const handleSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitError(null);

    const errors = validateStudentForm(form);
    setFormErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setSaving(true);
    try {
      if (editingStudent) {
        await updateStudentWithCard(editingStudent.id, form);
        notify({
          tone: 'success',
          title: 'Data siswa diperbarui',
          description: `${form.fullName.trim()} dan kartu RFID ${normalizeRfidUid(form.rfidUid)} berhasil diperbarui.`,
        });
      } else {
        await createStudentWithCard(form);
        notify({
          tone: 'success',
          title: 'Siswa ditambahkan',
          description: `${form.fullName.trim()} berhasil didaftarkan dengan UID ${normalizeRfidUid(form.rfidUid)}.`,
        });
      }
      setModalOpen(false);
    } catch (err) {
      if (err instanceof DomainConflictError) {
        setSubmitError(err.message);
      } else {
        setSubmitError(
          'Gagal menyimpan data siswa ke Firestore. Periksa koneksi atau validitas data.',
        );
      }
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteStudentWithCard(deleteTarget.id);
      notify({
        tone: 'success',
        title: 'Siswa dihapus',
        description: `${deleteTarget.fullName} dan keterkaitan kartu ${deleteTarget.rfidUid} telah dihapus.`,
      });
      setDeleteTarget(null);
    } catch {
      notify({
        tone: 'error',
        title: 'Gagal menghapus siswa',
        description: 'Terjadi kendala saat menghapus dokumen dari Firestore.',
      });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Manajemen Siswa"
        description="Kelola data siswa, NIS, penempatan kelas, dan pemetaan UID kartu RFID 13.56 MHz yang unik."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="md"
              onClick={() => setImportModalOpen(true)}
              disabled={classes.length === 0}
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              Impor CSV
            </Button>
            <Button
              variant="primary"
              size="md"
              onClick={() => openCreateModal()}
              disabled={classes.length === 0}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Tambah Siswa
            </Button>
          </div>
        }
      />

      {error ? (
        <ErrorState
          message={error}
          onRetry={() => setRetryToken((prev) => prev + 1)}
        />
      ) : loading ? (
        <TableRowsSkeleton rows={6} />
      ) : classes.length === 0 ? (
        <EmptyState
          icon={<Users className="h-5 w-5" aria-hidden="true" />}
          title="Tambahkan kelas terlebih dahulu"
          description="Setiap siswa harus terhubung ke sebuah kelas yang valid. Buat daftar kelas sebelum mendaftarkan siswa."
          actionLabel="Buka Manajemen Kelas"
          onAction={() => onNavigate('classes')}
        />
      ) : (
        <>
          {/* Tap-to-Enroll Live Queue (Unregistered Cards tapped on ESP32) */}
          {unregisteredScans.length > 0 && (
            <Surface padding="none">
              <div className="flex items-center justify-between gap-3 border-b border-[#E2E8F0] bg-[#EFF4F9] px-4 py-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#1E3A5F]">
                  <Radio className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    Mode Tap-to-Enroll: {unregisteredScans.length} kartu RFID belum terdaftar
                    terdeteksi
                  </span>
                </div>
              </div>
              <ul className="divide-y divide-[#E2E8F0]">
                {unregisteredScans.slice(0, 5).map((scan) => {
                  const lastMs =
                    scan.lastScannedAt && typeof scan.lastScannedAt.toMillis === 'function'
                      ? scan.lastScannedAt.toMillis()
                      : null;
                  return (
                    <li
                      key={scan.rfidUid}
                      className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <p className="font-mono text-sm font-semibold text-[#0F172A] tabular-nums">
                          {scan.rfidUid}
                        </p>
                        <p className="text-xs text-[#64748B]">
                          {scan.deviceName} · {formatRelativeLastSeen(lastMs)} ·{' '}
                          <span className="font-mono tabular-nums">{scan.scanCount}x</span> tap
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={() => openCreateModal(scan.rfidUid)}
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          Daftarkan Siswa
                        </Button>
                        <button
                          type="button"
                          onClick={() => handleDismissScan(scan.rfidUid)}
                          aria-label={`Abaikan kartu ${scan.rfidUid}`}
                          className="flex h-8 w-8 items-center justify-center rounded-md text-[#64748B] transition-colors hover:bg-[#F1F5F9] hover:text-[#0F172A] cursor-pointer"
                        >
                          <X className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </Surface>
          )}

          {/* Filter & Search Toolbar */}
          <div className="grid gap-3 rounded-lg border border-[#E2E8F0] bg-white p-4 sm:grid-cols-12">
            <div className="relative sm:col-span-6">
              <label htmlFor="student-search" className="sr-only">
                Cari siswa berdasarkan nama, NIS, atau RFID UID
              </label>
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#64748B]"
                aria-hidden="true"
              />
              <input
                id="student-search"
                type="search"
                placeholder="Cari nama siswa, NIS, atau RFID UID..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="block min-h-[42px] w-full rounded-md border border-[#CBD5E1] bg-white py-2 pr-3 pl-9 text-sm text-[#0F172A] placeholder:text-[#94A3B8] hover:border-[#94A3B8] focus:border-[#1E3A5F]"
              />
            </div>

            <div className="sm:col-span-3">
              <label htmlFor="student-class-filter" className="sr-only">
                Filter berdasarkan kelas
              </label>
              <select
                id="student-class-filter"
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                className="block min-h-[42px] w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A] hover:border-[#94A3B8] focus:border-[#1E3A5F]"
              >
                <option value="all">Semua Kelas</option>
                {classes.map((cls) => (
                  <option key={cls.id} value={cls.id}>
                    {cls.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-3">
              <label htmlFor="student-card-filter" className="sr-only">
                Filter status kartu RFID
              </label>
              <select
                id="student-card-filter"
                value={cardStatusFilter}
                onChange={(e) =>
                  setCardStatusFilter(e.target.value as 'all' | CardStatus)
                }
                className="block min-h-[42px] w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A] hover:border-[#94A3B8] focus:border-[#1E3A5F]"
              >
                <option value="all">Semua Status Kartu</option>
                <option value="active">Kartu Aktif</option>
                <option value="inactive">Kartu Nonaktif</option>
                <option value="lost">Kartu Hilang</option>
              </select>
            </div>
          </div>

          {students.length === 0 ? (
            <EmptyState
              icon={<Users className="h-5 w-5" aria-hidden="true" />}
              title="Belum ada data siswa"
              description="Daftarkan siswa beserta UID kartu RFID mereka agar perangkat ESP32 dapat mencatat kehadiran."
              actionLabel="Tambah Siswa Pertama"
              onAction={() => openCreateModal()}
            />
          ) : paginated.totalItems === 0 ? (
            <EmptyState
              title="Tidak ada siswa yang cocok"
              description="Ubah kata kunci pencarian atau setel ulang filter kelas dan status kartu."
              actionLabel="Reset Filter"
              onAction={() => {
                setSearchQuery('');
                setClassFilter('all');
                setCardStatusFilter('all');
              }}
            />
          ) : (
            <Surface padding="none">
              {/* Desktop Data Table */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-medium text-[#64748B]">
                      <th className="px-5 py-3">Siswa</th>
                      <th className="px-4 py-3">NIS</th>
                      <th className="px-4 py-3">Kelas</th>
                      <th className="px-4 py-3">RFID UID</th>
                      <th className="px-4 py-3">Status Kartu</th>
                      <th className="px-5 py-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {paginated.items.map((student) => (
                      <tr
                        key={student.id}
                        className="transition-colors hover:bg-[#F8FAFC]"
                      >
                        <td className="px-5 py-3.5">
                          <p className="font-medium text-[#0F172A]">
                            {student.fullName}
                          </p>
                          {(student.guardianName || student.guardianContact || !student.active) && (
                            <p className="mt-0.5 text-xs text-[#64748B]">
                              {[
                                !student.active ? 'Nonaktif' : null,
                                student.guardianName || null,
                                student.guardianContact || null,
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3.5 font-mono text-xs text-[#475569] tabular-nums">
                          {student.nis}
                        </td>
                        <td className="px-4 py-3.5 text-[#0F172A]">
                          {student.className}
                        </td>
                        <td className="px-4 py-3.5 font-mono text-xs text-[#0F172A] tabular-nums">
                          {student.rfidUid}
                        </td>
                        <td className="px-4 py-3.5">
                          <StatusText
                            tone={
                              student.cardStatus === 'active'
                                ? 'ok'
                                : student.cardStatus === 'lost'
                                  ? 'danger'
                                  : 'neutral'
                            }
                            label={
                              student.cardStatus === 'active'
                                ? 'Aktif'
                                : student.cardStatus === 'lost'
                                  ? 'Hilang'
                                  : 'Nonaktif'
                            }
                          />
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setReplaceCardStudent(student)}
                              title="Ganti kartu RFID hilang"
                              aria-label={`Ganti kartu hilang ${student.fullName}`}
                              className="flex h-9 w-9 items-center justify-center rounded-md text-[#475569] transition-colors hover:bg-[#FFFBEB] hover:text-[#B45309] cursor-pointer"
                            >
                              <CreditCard className="h-4 w-4" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setHistoryStudent(student)}
                              title="Riwayat kehadiran 30 hari"
                              aria-label={`Lihat riwayat kehadiran ${student.fullName}`}
                              className="flex h-9 w-9 items-center justify-center rounded-md text-[#475569] transition-colors hover:bg-[#F1F5F9] hover:text-[#1E3A5F] cursor-pointer"
                            >
                              <History className="h-4 w-4" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditModal(student)}
                              title="Edit data siswa"
                              aria-label={`Edit siswa ${student.fullName}`}
                              className="flex h-9 w-9 items-center justify-center rounded-md text-[#475569] transition-colors hover:bg-[#F1F5F9] hover:text-[#0F172A] cursor-pointer"
                            >
                              <Pencil className="h-4 w-4" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(student)}
                              title="Hapus siswa"
                              aria-label={`Hapus siswa ${student.fullName}`}
                              className="flex h-9 w-9 items-center justify-center rounded-md text-[#475569] transition-colors hover:bg-[#FEF2F2] hover:text-[#B91C1C] cursor-pointer"
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile Card-Free List Rows */}
              <ul className="divide-y divide-[#E2E8F0] md:hidden">
                {paginated.items.map((student) => (
                  <li key={student.id} className="space-y-2 px-4 py-3.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[#0F172A]">
                          {student.fullName}
                        </p>
                        <p className="mt-0.5 text-xs text-[#64748B]">
                          <span className="font-mono tabular-nums">{student.nis}</span> ·{' '}
                          {student.className}
                        </p>
                      </div>
                      <StatusText
                        tone={
                          student.cardStatus === 'active'
                            ? 'ok'
                            : student.cardStatus === 'lost'
                              ? 'danger'
                              : 'neutral'
                        }
                        label={
                          student.cardStatus === 'active'
                            ? 'Aktif'
                            : student.cardStatus === 'lost'
                              ? 'Hilang'
                              : 'Nonaktif'
                        }
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <span className="font-mono text-xs text-[#475569] tabular-nums">
                        UID: {student.rfidUid}
                      </span>
                      <div className="flex flex-wrap items-center gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setReplaceCardStudent(student)}
                        >
                          Ganti Kartu
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setHistoryStudent(student)}
                        >
                          Riwayat
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => openEditModal(student)}
                        >
                          Edit
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setDeleteTarget(student)}
                          className="text-[#B91C1C] hover:bg-[#FEF2F2] hover:text-[#B91C1C]"
                        >
                          Hapus
                        </Button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>

              {/* Pagination Footer */}
              <div className="flex flex-col gap-3 border-t border-[#E2E8F0] px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                <p className="font-mono text-xs text-[#64748B] tabular-nums">
                  Menampilkan {paginated.startIndex}–{paginated.endIndex} dari{' '}
                  {paginated.totalItems} siswa
                </p>
                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={paginated.page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                    Sebelumnya
                  </Button>
                  <span className="px-2 font-mono text-xs text-[#475569] tabular-nums">
                    {paginated.page} / {paginated.totalPages}
                  </span>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={paginated.page >= paginated.totalPages}
                    onClick={() =>
                      setPage((p) => Math.min(paginated.totalPages, p + 1))
                    }
                  >
                    Berikutnya
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            </Surface>
          )}
        </>
      )}

      {/* Add / Edit Student Modal */}
      <Modal
        open={modalOpen}
        title={
          editingStudent
            ? `Edit Siswa — ${editingStudent.fullName}`
            : 'Tambah Siswa Baru'
        }
        description="UID kartu RFID dinormalisasi ke heksadesimal huruf besar dan dicek keunikannya secara atomik."
        onClose={() => setModalOpen(false)}
        disabled={saving}
      >
        <form onSubmit={handleSave} noValidate className="space-y-4">
          {submitError && (
            <div
              role="alert"
              className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#991B1B]"
            >
              {submitError}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <TextInput
              id="student-nis"
              label="NIS"
              placeholder="20260001"
              value={form.nis}
              onChange={(e) => setForm((prev) => ({ ...prev, nis: e.target.value }))}
              error={formErrors.nis}
              maxLength={24}
              className="font-mono"
              required
            />
            <SelectInput
              id="student-class"
              label="Kelas"
              value={form.classId}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, classId: e.target.value }))
              }
              error={formErrors.classId}
              required
            >
              <option value="">Pilih kelas</option>
              {classes.map((cls) => (
                <option key={cls.id} value={cls.id}>
                  {cls.name} — Tingkat {cls.gradeLevel}
                </option>
              ))}
            </SelectInput>
          </div>

          <TextInput
            id="student-fullname"
            label="Nama Lengkap Siswa"
            placeholder="Nama lengkap sesuai daftar hadir"
            value={form.fullName}
            onChange={(e) =>
              setForm((prev) => ({ ...prev, fullName: e.target.value }))
            }
            error={formErrors.fullName}
            maxLength={100}
            required
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <TextInput
              id="student-rfid"
              label="RFID UID (13.56 MHz)"
              placeholder="Contoh: A1B2C3D4"
              hint="Format heksadesimal (spasi/titik dua otomatis dihapus)."
              value={form.rfidUid}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, rfidUid: e.target.value }))
              }
              error={formErrors.rfidUid}
              maxLength={36}
              className="font-mono uppercase"
              required
            />

            <SelectInput
              id="student-card-status"
              label="Status Kartu"
              value={form.cardStatus}
              onChange={(e) =>
                setForm((prev) => ({
                  ...prev,
                  cardStatus: e.target.value as CardStatus,
                }))
              }
              required
            >
              <option value="active">Aktif</option>
              <option value="inactive">Nonaktif</option>
              <option value="lost">Hilang</option>
            </SelectInput>
          </div>

          {unregisteredScans.length > 0 && (
            <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              <p className="text-xs font-medium text-[#475569]">
                Gunakan UID dari Tap RFID Terbaru:
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {unregisteredScans.slice(0, 4).map((scan) => (
                  <button
                    key={scan.rfidUid}
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({ ...prev, rfidUid: scan.rfidUid }))
                    }
                    className="min-h-[32px] rounded border border-[#CBD5E1] bg-white px-2.5 py-1 font-mono text-xs text-[#0F172A] transition-colors hover:border-[#1E3A5F] hover:bg-[#EFF4F9] cursor-pointer"
                  >
                    {scan.rfidUid}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="grid gap-4 border-t border-[#E2E8F0] pt-4 sm:grid-cols-2">
            <TextInput
              id="student-guardian-name"
              label="Nama Orang Tua / Wali (Opsional)"
              placeholder="Contoh: Ibu Sari / Bapak Hendra"
              value={form.guardianName ?? ''}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, guardianName: e.target.value }))
              }
              error={formErrors.guardianName}
              maxLength={80}
            />
            <TextInput
              id="student-guardian-contact"
              label="Kontak Notifikasi (WA / Chat ID)"
              placeholder="6281234567890 atau Chat ID Telegram"
              hint="Tujuan notifikasi otomatis saat siswa tap RFID."
              value={form.guardianContact ?? ''}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, guardianContact: e.target.value }))
              }
              error={formErrors.guardianContact}
              maxLength={40}
              className="font-mono"
            />
          </div>

          <label className="flex min-h-[40px] items-center gap-2.5 text-sm text-[#0F172A] cursor-pointer">
            <input
              type="checkbox"
              checked={form.active}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, active: e.target.checked }))
              }
              className="h-4 w-4 rounded border-[#CBD5E1] accent-[#1E3A5F]"
            />
            <span>Siswa terdaftar aktif pada tahun ajaran berjalan</span>
          </label>

          <div className="flex flex-col-reverse gap-2 border-t border-[#E2E8F0] pt-4 sm:flex-row sm:justify-end">
            <Button
              variant="secondary"
              onClick={() => setModalOpen(false)}
              disabled={saving}
            >
              Batal
            </Button>
            <Button type="submit" variant="primary" loading={saving}>
              {editingStudent ? 'Simpan Perubahan' : 'Simpan Siswa'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Bulk CSV Import Modal */}
      <ImportStudentsModal
        open={importModalOpen}
        classes={classes}
        existingStudents={students}
        onClose={() => setImportModalOpen(false)}
        onComplete={(result) => {
          if (result.importedCount > 0) {
            notify({
              tone: 'success',
              title: 'Impor siswa selesai',
              description: `${result.importedCount} siswa berhasil didaftarkan ke Cloud Firestore.`,
            });
          }
        }}
      />

      {/* Lost RFID Card Replacement Modal */}
      <ReplaceCardModal
        open={Boolean(replaceCardStudent)}
        student={replaceCardStudent}
        unregisteredScans={unregisteredScans}
        onClose={() => setReplaceCardStudent(null)}
        onReplaced={({ studentName, oldUid, newUid }) => {
          notify({
            tone: 'success',
            title: 'Kartu RFID berhasil diganti',
            description: `Kartu lama ${oldUid} diblokir (Hilang). ${studentName} kini aktif menggunakan UID ${newUid}.`,
          });
        }}
      />

      {/* Student 30-Day Attendance History Modal */}
      <StudentHistoryModal
        open={Boolean(historyStudent)}
        student={historyStudent}
        onClose={() => setHistoryStudent(null)}
      />

      {/* Delete Student Confirmation */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Hapus data ${deleteTarget?.fullName ?? ''}?`}
        description={`Data siswa beserta registrasi kartu RFID ${deleteTarget?.rfidUid ?? ''} akan dihapus secara permanen dari Cloud Firestore.`}
        confirmLabel="Hapus Siswa"
        tone="danger"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
