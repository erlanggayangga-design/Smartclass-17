import { Calendar, Filter, RotateCcw } from 'lucide-react';
import type { SchoolClass } from '../../types/domain';
import { formatLocalDateKey } from '../../lib/validation';
import { Button } from '../ui/Button';

interface DashboardFiltersBarProps {
  selectedDate: string;
  selectedClassId: string;
  classes: SchoolClass[];
  onDateChange: (dateKey: string) => void;
  onClassChange: (classId: string) => void;
}

export function DashboardFiltersBar({
  selectedDate,
  selectedClassId,
  classes,
  onDateChange,
  onClassChange,
}: DashboardFiltersBarProps) {
  const todayKey = formatLocalDateKey();
  const isDefaultFilter = selectedDate === todayKey && selectedClassId === 'all';

  return (
    <div
      aria-label="Filter dashboard"
      className="flex flex-col gap-3 rounded-lg border border-[#E2E8F0] bg-white p-4 sm:flex-row sm:items-end sm:justify-between"
    >
      <div className="grid flex-1 gap-3 sm:grid-cols-2 lg:max-w-xl">
        {/* Date Filter */}
        <div className="space-y-1">
          <label
            htmlFor="dashboard-date-filter"
            className="flex items-center gap-1.5 text-xs font-medium text-[#475569]"
          >
            <Calendar className="h-3.5 w-3.5 text-[#64748B]" aria-hidden="true" />
            Tanggal Absensi
          </label>
          <input
            id="dashboard-date-filter"
            type="date"
            value={selectedDate}
            max={todayKey}
            onChange={(e) => {
              if (e.target.value) onDateChange(e.target.value);
            }}
            className="block min-h-[42px] w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 font-mono text-sm text-[#0F172A] tabular-nums transition-colors hover:border-[#94A3B8] focus:border-[#1E3A5F]"
          />
        </div>

        {/* Class Filter */}
        <div className="space-y-1">
          <label
            htmlFor="dashboard-class-filter"
            className="flex items-center gap-1.5 text-xs font-medium text-[#475569]"
          >
            <Filter className="h-3.5 w-3.5 text-[#64748B]" aria-hidden="true" />
            Filter Kelas
          </label>
          <select
            id="dashboard-class-filter"
            value={selectedClassId}
            onChange={(e) => onClassChange(e.target.value)}
            className="block min-h-[42px] w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A] transition-colors hover:border-[#94A3B8] focus:border-[#1E3A5F]"
          >
            <option value="all">Semua Kelas ({classes.length})</option>
            {classes.map((cls) => (
              <option key={cls.id} value={cls.id}>
                {cls.name} — Tingkat {cls.gradeLevel}
              </option>
            ))}
          </select>
        </div>
      </div>

      {!isDefaultFilter && (
        <div className="flex shrink-0 items-center">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              onDateChange(todayKey);
              onClassChange('all');
            }}
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Reset ke Hari Ini
          </Button>
        </div>
      )}
    </div>
  );
}
