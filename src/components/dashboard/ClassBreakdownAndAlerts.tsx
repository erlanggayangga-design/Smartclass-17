import { ArrowRight, CheckCircle2 } from 'lucide-react';
import type {
  ClassBreakdownRow,
  DisciplineAlertRow,
} from '../../lib/mediumAnalytics';
import type { AppRouteId } from '../../types/navigation';
import { Surface } from '../ui/Surface';
import { Button } from '../ui/Button';
import { StatusText } from '../ui/StatusText';

interface ClassBreakdownAndAlertsProps {
  classBreakdown: ClassBreakdownRow[];
  disciplineAlerts: DisciplineAlertRow[];
  selectedDateLabel: string;
  selectedClassId: string;
  onSelectClass: (classId: string) => void;
  onNavigate: (route: AppRouteId) => void;
}

export function ClassBreakdownAndAlerts({
  classBreakdown,
  disciplineAlerts,
  selectedDateLabel,
  selectedClassId,
  onSelectClass,
  onNavigate,
}: ClassBreakdownAndAlertsProps) {
  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Per-Class Daily Breakdown */}
      <Surface padding="none" className="min-w-0 lg:col-span-7">
        <div className="flex items-center justify-between gap-3 border-b border-[#E2E8F0] px-5 py-4">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-[#0F172A]">
              Ringkasan Kehadiran Per Kelas
            </h2>
            <p className="mt-0.5 text-xs text-[#64748B]">
              Distribusi siswa per kelas pada {selectedDateLabel} · Klik baris untuk memfilter dashboard
            </p>
          </div>
          {selectedClassId !== 'all' && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onSelectClass('all')}
            >
              Semua Kelas
            </Button>
          )}
        </div>

        {classBreakdown.length === 0 ? (
          <div className="px-5 py-8 text-center text-xs text-[#64748B]">
            Belum ada data kelas terdaftar.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] font-medium text-[#64748B]">
                  <th className="px-5 py-2.5">Kelas</th>
                  <th className="px-3 py-2.5 text-right">Hadir</th>
                  <th className="px-3 py-2.5 text-right">Telat</th>
                  <th className="px-3 py-2.5 text-right">Izin/Sakit</th>
                  <th className="px-3 py-2.5 text-right">Belum</th>
                  <th className="px-5 py-2.5 text-right">Tingkat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {classBreakdown.map((row) => {
                  const isSelected = selectedClassId === row.classId;
                  return (
                    <tr
                      key={row.classId}
                      onClick={() =>
                        onSelectClass(isSelected ? 'all' : row.classId)
                      }
                      className={[
                        'cursor-pointer transition-colors',
                        isSelected ? 'bg-[#EFF4F9]' : 'hover:bg-[#F8FAFC]',
                      ].join(' ')}
                    >
                      <td className="px-5 py-3">
                        <p className="font-medium text-[#0F172A]">
                          {row.className}
                        </p>
                        <p className="text-[11px] text-[#64748B]">
                          {row.homeroomTeacher} · {row.totalStudents} siswa
                        </p>
                      </td>
                      <td className="px-3 py-3 text-right font-mono font-medium text-[#15803D] tabular-nums">
                        {row.presentCount}
                      </td>
                      <td className="px-3 py-3 text-right font-mono font-medium text-[#B45309] tabular-nums">
                        {row.lateCount}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-[#1E3A5F] tabular-nums">
                        {row.excusedCount}
                      </td>
                      <td className="px-3 py-3 text-right font-mono font-medium text-[#B91C1C] tabular-nums">
                        {row.absentCount}
                      </td>
                      <td className="px-5 py-3 text-right font-mono font-semibold text-[#0F172A] tabular-nums">
                        {row.attendanceRate.toFixed(1)}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Surface>

      {/* Early Warning Discipline Alerts */}
      <Surface padding="none" className="min-w-0 lg:col-span-5">
        <div className="flex items-center justify-between gap-3 border-b border-[#E2E8F0] px-5 py-4">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-[#0F172A]">
              Peringatan Dini Disiplin
            </h2>
            <p className="mt-0.5 text-xs text-[#64748B]">
              Siswa terlambat atau tanpa keterangan ≥2x dalam 7 hari terakhir
            </p>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onNavigate('attendance')}
          >
            Tindak Lanjut
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        </div>

        {disciplineAlerts.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-10 text-center">
            <CheckCircle2 className="h-5 w-5 text-[#15803D]" aria-hidden="true" />
            <p className="mt-2.5 text-sm font-medium text-[#0F172A]">
              Tidak ada peringatan disiplin
            </p>
            <p className="mt-1 max-w-xs text-xs leading-relaxed text-[#64748B]">
              Belum ada siswa dengan keterlambatan atau ketidakhadiran berulang pada rentang 7 hari terakhir.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-[#E2E8F0]">
            {disciplineAlerts.map((alert) => (
              <li
                key={alert.studentId}
                className="flex flex-col gap-1.5 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-[#0F172A]">
                    {alert.studentName}
                  </p>
                  <p className="mt-0.5 text-xs text-[#64748B]">
                    <span className="font-mono tabular-nums">{alert.nis}</span> ·{' '}
                    {alert.className}
                  </p>
                </div>
                <div className="shrink-0 sm:text-right">
                  <StatusText
                    tone={alert.severity === 'high' ? 'danger' : 'warn'}
                    label={alert.reason}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </Surface>
    </div>
  );
}
