import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Download, FileSpreadsheet, Upload } from 'lucide-react';
import {
  buildStudentImportTemplateCsv,
  parseStudentImportCsv,
  type StudentCsvParseResult,
} from '../../lib/studentCsvImport';
import {
  importStudentsBatch,
  type BulkImportResult,
} from '../../services/studentService';
import type { SchoolClass, Student } from '../../types/domain';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { StatusText } from '../ui/StatusText';

interface ImportStudentsModalProps {
  open: boolean;
  classes: SchoolClass[];
  existingStudents: Student[];
  onClose: () => void;
  onComplete: (result: BulkImportResult) => void;
}

const MAX_CSV_BYTES = 512 * 1024; // 512 KB

export function ImportStudentsModal({
  open,
  classes,
  existingStudents,
  onClose,
  onComplete,
}: ImportStudentsModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [parseResult, setParseResult] = useState<StudentCsvParseResult | null>(null);
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [importSummary, setImportSummary] = useState<BulkImportResult | null>(null);

  useEffect(() => {
    if (!open) return;
    setFileName(null);
    setFileError(null);
    setParseResult(null);
    setImporting(false);
    setProgress(null);
    setImportSummary(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }, [open]);

  const handleDownloadTemplate = () => {
    const sampleClass = classes[0]?.name ?? 'X IPA 1';
    const csv = buildStudentImportTemplateCsv(sampleClass);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'template-impor-siswa.csv';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    setFileError(null);
    setParseResult(null);
    setImportSummary(null);

    if (!file) {
      setFileName(null);
      return;
    }

    if (file.size > MAX_CSV_BYTES) {
      setFileName(file.name);
      setFileError('Ukuran file maksimal 512 KB.');
      return;
    }

    try {
      const text = await file.text();
      setFileName(file.name);
      const parsed = parseStudentImportCsv(text, classes, existingStudents);
      setParseResult(parsed);
    } catch {
      setFileError('Gagal membaca isi file CSV. Pastikan encoding file adalah UTF-8.');
    }
  };

  const handleRunImport = async () => {
    if (!parseResult || parseResult.validRows.length === 0) return;

    const batchPayload = parseResult.validRows
      .filter((r) => r.resolvedClassId !== null)
      .map((r) => ({
        rowNumber: r.rowNumber,
        nis: r.nis,
        fullName: r.fullName,
        classId: r.resolvedClassId!,
        rfidUid: r.rfidUid,
        cardStatus: r.cardStatus,
        guardianName: r.guardianName,
        guardianContact: r.guardianContact,
      }));

    setImporting(true);
    setProgress({ done: 0, total: batchPayload.length });

    try {
      const result = await importStudentsBatch(batchPayload, (done, total) => {
        setProgress({ done, total });
      });
      setImportSummary(result);
      onComplete(result);
    } finally {
      setImporting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      disabled={importing}
      size="lg"
      title="Impor Siswa Massal (CSV)"
      description="Unggah daftar siswa beserta kelas dan UID kartu RFID. Sistem akan memvalidasi setiap baris sebelum menyimpan ke Cloud Firestore."
    >
      <div className="space-y-5">
        {/* Step 1: Template & File Picker */}
        <div className="flex flex-col gap-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#0F172A]">
              Format Kolom CSV
            </p>
            <p className="mt-0.5 text-xs text-[#64748B]">
              Wajib memuat <span className="font-mono">NIS, Nama Lengkap, Kelas, RFID UID</span>{' '}
              · Opsional: <span className="font-mono">Status Kartu, Nama Wali, Kontak Wali</span>.
            </p>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={handleDownloadTemplate}
            disabled={importing}
            className="shrink-0"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Unduh Template
          </Button>
        </div>

        <div>
          <input
            ref={fileInputRef}
            id="student-csv-file"
            type="file"
            accept=".csv,text/csv"
            disabled={importing}
            onChange={handleFileChange}
            className="sr-only"
          />
          <label
            htmlFor="student-csv-file"
            className={[
              'flex min-h-[96px] flex-col items-center justify-center rounded-lg border border-dashed border-[#CBD5E1] bg-white px-4 py-5 text-center transition-colors',
              importing
                ? 'cursor-not-allowed opacity-60'
                : 'cursor-pointer hover:border-[#1E3A5F] hover:bg-[#F8FAFC]',
            ].join(' ')}
          >
            <FileSpreadsheet className="h-6 w-6 text-[#1E3A5F]" aria-hidden="true" />
            <p className="mt-2 text-sm font-medium text-[#0F172A]">
              {fileName ? fileName : 'Pilih file CSV siswa dari perangkat Anda'}
            </p>
            <p className="mt-0.5 text-xs text-[#64748B]">
              Maksimal 512 KB · Nama kelas harus sama dengan kelas yang sudah terdaftar
            </p>
          </label>
        </div>

        {fileError && (
          <div
            role="alert"
            className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#991B1B]"
          >
            {fileError}
          </div>
        )}

        {parseResult?.fatalError && (
          <div
            role="alert"
            className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#991B1B]"
          >
            {parseResult.fatalError}
          </div>
        )}

        {/* Validation Preview */}
        {parseResult && !parseResult.fatalError && (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-md border border-[#E2E8F0] bg-white px-3 py-2.5">
                <p className="text-[11px] text-[#64748B]">Total Baris</p>
                <p className="mt-0.5 font-mono text-base font-semibold text-[#0F172A] tabular-nums">
                  {parseResult.rows.length}
                </p>
              </div>
              <div className="rounded-md border border-[#E2E8F0] bg-white px-3 py-2.5">
                <p className="text-[11px] text-[#64748B]">Siap Diimpor</p>
                <p className="mt-0.5 font-mono text-base font-semibold text-[#15803D] tabular-nums">
                  {parseResult.validRows.length}
                </p>
              </div>
              <div className="rounded-md border border-[#E2E8F0] bg-white px-3 py-2.5">
                <p className="text-[11px] text-[#64748B]">Perlu Perbaikan</p>
                <p className="mt-0.5 font-mono text-base font-semibold text-[#B91C1C] tabular-nums">
                  {parseResult.invalidRows.length}
                </p>
              </div>
            </div>

            <div className="max-h-60 overflow-auto rounded-md border border-[#E2E8F0]">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="sticky top-0 bg-[#F8FAFC] text-[#64748B]">
                  <tr className="border-b border-[#E2E8F0]">
                    <th className="px-3 py-2 font-mono">Baris</th>
                    <th className="px-3 py-2">NIS</th>
                    <th className="px-3 py-2">Nama</th>
                    <th className="px-3 py-2">Kelas</th>
                    <th className="px-3 py-2">RFID UID</th>
                    <th className="px-3 py-2">Validasi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {parseResult.rows.map((row) => (
                    <tr key={row.rowNumber} className="bg-white">
                      <td className="px-3 py-2 font-mono text-[#64748B] tabular-nums">
                        {row.rowNumber}
                      </td>
                      <td className="px-3 py-2 font-mono text-[#0F172A] tabular-nums">
                        {row.nis || '-'}
                      </td>
                      <td className="px-3 py-2 font-medium text-[#0F172A]">
                        {row.fullName || '-'}
                      </td>
                      <td className="px-3 py-2 text-[#475569]">
                        {row.resolvedClassName ?? (row.classNameInput || '-')}
                      </td>
                      <td className="px-3 py-2 font-mono text-[#0F172A] tabular-nums">
                        {row.rfidUid || '-'}
                      </td>
                      <td className="px-3 py-2">
                        {row.valid ? (
                          <StatusText tone="ok" label="Valid" />
                        ) : (
                          <span className="text-[#B91C1C]">
                            {row.errors.join('; ')}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Live Progress Bar */}
        {importing && progress && (
          <div className="space-y-1.5 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#0F172A]">
                Menyimpan siswa &amp; mendaftarkan kartu RFID...
              </span>
              <span className="font-mono text-[#475569] tabular-nums">
                {progress.done} / {progress.total}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-[#E2E8F0]">
              <div
                className="h-full bg-[#1E3A5F] transition-all"
                style={{
                  width: `${Math.round((progress.done / Math.max(1, progress.total)) * 100)}%`,
                }}
              />
            </div>
          </div>
        )}

        {/* Result Summary */}
        {importSummary && (
          <div className="space-y-2 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 text-xs">
            <p className="font-semibold text-[#0F172A]">
              Impor selesai: {importSummary.importedCount} siswa berhasil ditambahkan
              {importSummary.failedRows.length > 0
                ? `, ${importSummary.failedRows.length} gagal disimpan.`
                : '.'}
            </p>
            {importSummary.failedRows.length > 0 && (
              <ul className="list-disc space-y-0.5 pl-4 text-[#B91C1C]">
                {importSummary.failedRows.map((item) => (
                  <li key={item.rowNumber}>
                    Baris {item.rowNumber} ({item.fullName} / {item.nis}): {item.reason}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* Footer Actions */}
        <div className="flex flex-col-reverse gap-2 border-t border-[#E2E8F0] pt-4 sm:flex-row sm:justify-end">
          <Button
            type="button"
            variant="secondary"
            onClick={onClose}
            disabled={importing}
          >
            {importSummary ? 'Tutup' : 'Batal'}
          </Button>
          {!importSummary && (
            <Button
              type="button"
              variant="primary"
              loading={importing}
              disabled={
                !parseResult ||
                Boolean(parseResult.fatalError) ||
                parseResult.validRows.length === 0
              }
              onClick={handleRunImport}
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              Impor {parseResult?.validRows.length ?? 0} Siswa Valid
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
}
