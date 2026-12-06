import { useEffect, useState, type FormEvent } from 'react';
import { Pencil, Plus, School, Trash2, Users } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { subscribeClasses } from '../../services/dashboardService';
import {
  createClass,
  deleteClass,
  subscribeStudentsByClass,
  updateClass,
} from '../../services/classService';
import { validateClassForm, type ClassFormInput } from '../../lib/managementUtils';
import type { SchoolClass, Student } from '../../types/domain';
import { PageHeader, Surface } from '../ui/Surface';
import { Button } from '../ui/Button';
import { TextInput } from '../ui/Input';
import { Modal } from '../ui/Modal';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { EmptyState, ErrorState } from '../ui/FeedbackStates';
import { TableRowsSkeleton } from '../ui/Skeleton';
import { StatusText } from '../ui/StatusText';

const EMPTY_FORM: ClassFormInput = {
  name: '',
  gradeLevel: '',
  academicYear: '2026/2027',
  homeroomTeacher: '',
};

export function ClassesPage() {
  const { authReady, user, isAdmin } = useAuth();
  const { notify } = useToast();

  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);

  // Selected class for live student roster inspection
  const [selectedClass, setSelectedClass] = useState<SchoolClass | null>(null);
  const [rosterStudents, setRosterStudents] = useState<Student[]>([]);
  const [rosterLoading, setRosterLoading] = useState(false);

  // Add/Edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingClass, setEditingClass] = useState<SchoolClass | null>(null);
  const [form, setForm] = useState<ClassFormInput>(EMPTY_FORM);
  const [formErrors, setFormErrors] = useState<
    Partial<Record<keyof ClassFormInput, string>>
  >({});
  const [saving, setSaving] = useState(false);

  // Delete confirmation state
  const [deleteTarget, setDeleteTarget] = useState<SchoolClass | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!authReady || !user || !isAdmin) return;
    setLoading(true);
    setError(null);

    const unsub = subscribeClasses(
      (items) => {
        setClasses(items);
        setLoading(false);
        setSelectedClass((prev) => {
          if (!prev) return items[0] ?? null;
          return items.find((c) => c.id === prev.id) ?? items[0] ?? null;
        });
      },
      () => {
        setLoading(false);
        setError('Gagal memuat daftar kelas dari Cloud Firestore.');
      },
    );

    return unsub;
  }, [authReady, user, isAdmin, retryToken]);

  useEffect(() => {
    if (!authReady || !user || !isAdmin || !selectedClass) {
      setRosterStudents([]);
      return;
    }

    setRosterLoading(true);
    const unsub = subscribeStudentsByClass(
      selectedClass.id,
      (items) => {
        setRosterStudents(items);
        setRosterLoading(false);
      },
      () => {
        setRosterLoading(false);
      },
    );

    return unsub;
  }, [authReady, user, isAdmin, selectedClass?.id]);

  const openCreateModal = () => {
    setEditingClass(null);
    setForm(EMPTY_FORM);
    setFormErrors({});
    setModalOpen(true);
  };

  const openEditModal = (cls: SchoolClass) => {
    setEditingClass(cls);
    setForm({
      name: cls.name,
      gradeLevel: cls.gradeLevel,
      academicYear: cls.academicYear,
      homeroomTeacher: cls.homeroomTeacher,
    });
    setFormErrors({});
    setModalOpen(true);
  };

  const handleSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const errors = validateClassForm(form);
    setFormErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setSaving(true);
    try {
      if (editingClass) {
        await updateClass(editingClass.id, form);
        notify({
          tone: 'success',
          title: 'Kelas diperbarui',
          description: `Perubahan pada kelas ${form.name.trim()} berhasil disimpan.`,
        });
      } else {
        await createClass(form);
        notify({
          tone: 'success',
          title: 'Kelas ditambahkan',
          description: `Kelas ${form.name.trim()} telah terdaftar di Firestore.`,
        });
      }
      setModalOpen(false);
    } catch {
      notify({
        tone: 'error',
        title: 'Gagal menyimpan kelas',
        description: 'Periksa koneksi atau hak akses Firestore Anda.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    if (deleteTarget.studentCount > 0) {
      notify({
        tone: 'error',
        title: 'Kelas masih memiliki siswa aktif',
        description:
          'Pindahkan atau hapus siswa di kelas ini terlebih dahulu sebelum menghapus kelas.',
      });
      setDeleteTarget(null);
      return;
    }

    setDeleting(true);
    try {
      await deleteClass(deleteTarget.id);
      notify({
        tone: 'success',
        title: 'Kelas dihapus',
        description: `Kelas ${deleteTarget.name} telah dihapus.`,
      });
      setDeleteTarget(null);
    } catch {
      notify({
        tone: 'error',
        title: 'Gagal menghapus kelas',
        description: 'Terjadi kesalahan saat menghapus dokumen kelas.',
      });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Manajemen Kelas"
        description="Kelola rombongan belajar, wali kelas, dan pantau daftar siswa terdaftar pada setiap kelas."
        actions={
          <Button variant="primary" size="md" onClick={openCreateModal}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Tambah Kelas
          </Button>
        }
      />

      {error ? (
        <ErrorState
          message={error}
          onRetry={() => setRetryToken((prev) => prev + 1)}
        />
      ) : loading ? (
        <TableRowsSkeleton rows={5} />
      ) : classes.length === 0 ? (
        <EmptyState
          icon={<School className="h-5 w-5" aria-hidden="true" />}
          title="Belum ada kelas terdaftar"
          description="Buat minimal satu kelas terlebih dahulu sebelum menambahkan data siswa dan kartu RFID."
          actionLabel="Tambah Kelas Pertama"
          onAction={openCreateModal}
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left: Classes List */}
          <Surface padding="none" className="lg:col-span-7">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] px-5 py-3.5">
              <h2 className="text-sm font-semibold text-[#0F172A]">
                Daftar Kelas ({classes.length})
              </h2>
              <span className="text-xs text-[#64748B]">
                Pilih kelas untuk melihat daftar siswa
              </span>
            </div>

            <ul className="divide-y divide-[#E2E8F0]">
              {classes.map((cls) => {
                const isSelected = selectedClass?.id === cls.id;
                return (
                  <li
                    key={cls.id}
                    className={[
                      'flex flex-col gap-3 px-5 py-4 transition-colors sm:flex-row sm:items-center sm:justify-between',
                      isSelected ? 'bg-[#EFF4F9]/70' : 'hover:bg-[#F8FAFC]',
                    ].join(' ')}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedClass(cls)}
                      className="min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <div className="flex items-baseline gap-2">
                        <span className="text-sm font-semibold text-[#0F172A]">
                          {cls.name}
                        </span>
                        <span className="text-xs text-[#64748B]">
                          Tingkat {cls.gradeLevel} · {cls.academicYear}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-[#475569]">
                        Wali kelas: {cls.homeroomTeacher}
                      </p>
                    </button>

                    <div className="flex shrink-0 items-center justify-between gap-4 sm:justify-end">
                      <span className="font-mono text-xs font-medium text-[#0F172A] tabular-nums">
                        {cls.studentCount} siswa
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(cls)}
                          aria-label={`Edit kelas ${cls.name}`}
                          className="flex h-9 w-9 items-center justify-center rounded-md text-[#475569] transition-colors hover:bg-white hover:text-[#0F172A] cursor-pointer"
                        >
                          <Pencil className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(cls)}
                          aria-label={`Hapus kelas ${cls.name}`}
                          className="flex h-9 w-9 items-center justify-center rounded-md text-[#475569] transition-colors hover:bg-[#FEF2F2] hover:text-[#B91C1C] cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </Surface>

          {/* Right: Selected Class Student Roster */}
          <Surface padding="none" className="lg:col-span-5">
            <div className="border-b border-[#E2E8F0] px-5 py-3.5">
              <h2 className="text-sm font-semibold text-[#0F172A]">
                {selectedClass
                  ? `Siswa Kelas ${selectedClass.name}`
                  : 'Daftar Siswa Kelas'}
              </h2>
              <p className="mt-0.5 text-xs text-[#64748B]">
                {selectedClass
                  ? `Wali kelas ${selectedClass.homeroomTeacher} · ${rosterStudents.length} siswa tercatat`
                  : 'Pilih kelas di sebelah kiri untuk meninjau daftar siswa.'}
              </p>
            </div>

            {rosterLoading ? (
              <div className="p-4">
                <TableRowsSkeleton rows={4} />
              </div>
            ) : rosterStudents.length === 0 ? (
              <div className="flex flex-col items-center justify-center px-6 py-10 text-center">
                <Users className="h-5 w-5 text-[#64748B]" aria-hidden="true" />
                <p className="mt-2.5 text-sm font-medium text-[#0F172A]">
                  Belum ada siswa di kelas ini
                </p>
                <p className="mt-1 max-w-xs text-xs text-[#64748B]">
                  Tambahkan siswa melalui halaman Manajemen Siswa dan pilih kelas ini.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-[#E2E8F0]">
                {rosterStudents.map((student) => (
                  <li
                    key={student.id}
                    className="flex items-center justify-between gap-3 px-5 py-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-[#0F172A]">
                        {student.fullName}
                      </p>
                      <p className="mt-0.5 font-mono text-xs text-[#64748B] tabular-nums">
                        {student.nis} · {student.rfidUid}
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
                  </li>
                ))}
              </ul>
            )}
          </Surface>
        </div>
      )}

      {/* Add / Edit Class Modal */}
      <Modal
        open={modalOpen}
        title={editingClass ? `Edit Kelas ${editingClass.name}` : 'Tambah Kelas Baru'}
        description="Data kelas akan digunakan sebagai acuan pengelompokan siswa dan filter kehadiran."
        onClose={() => setModalOpen(false)}
        disabled={saving}
      >
        <form onSubmit={handleSave} noValidate className="space-y-4">
          <TextInput
            id="class-name"
            label="Nama Kelas"
            placeholder="Contoh: X IPA 1 atau XII RPL 2"
            value={form.name}
            onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
            error={formErrors.name}
            maxLength={40}
            required
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <TextInput
              id="class-grade"
              label="Tingkat"
              placeholder="Contoh: X, XI, XII"
              value={form.gradeLevel}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, gradeLevel: e.target.value }))
              }
              error={formErrors.gradeLevel}
              maxLength={20}
              required
            />
            <TextInput
              id="class-year"
              label="Tahun Ajaran"
              placeholder="2026/2027"
              value={form.academicYear}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, academicYear: e.target.value }))
              }
              error={formErrors.academicYear}
              maxLength={16}
              required
            />
          </div>

          <TextInput
            id="class-teacher"
            label="Wali Kelas"
            placeholder="Nama lengkap wali kelas"
            value={form.homeroomTeacher}
            onChange={(e) =>
              setForm((prev) => ({ ...prev, homeroomTeacher: e.target.value }))
            }
            error={formErrors.homeroomTeacher}
            maxLength={80}
            required
          />

          <div className="flex flex-col-reverse gap-2 border-t border-[#E2E8F0] pt-4 sm:flex-row sm:justify-end">
            <Button
              variant="secondary"
              onClick={() => setModalOpen(false)}
              disabled={saving}
            >
              Batal
            </Button>
            <Button type="submit" variant="primary" loading={saving}>
              {editingClass ? 'Simpan Perubahan' : 'Simpan Kelas'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Class Confirmation */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Hapus kelas ${deleteTarget?.name ?? ''}?`}
        description="Tindakan ini akan menghapus data kelas secara permanen dari Cloud Firestore. Pastikan tidak ada siswa aktif di kelas ini."
        confirmLabel="Hapus Kelas"
        tone="danger"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
