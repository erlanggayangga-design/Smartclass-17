import { CheckCircle2, AlertCircle, Clock, FileText, MinusCircle } from 'lucide-react';
import type { AttendanceStatus } from '../../types/domain';

export type SemanticTone = 'ok' | 'warn' | 'danger' | 'info' | 'neutral';

interface StatusTextProps {
  tone: SemanticTone;
  label: string;
}

const TONE_MAP: Record<SemanticTone, { textClass: string; Icon: typeof CheckCircle2 }> = {
  ok: { textClass: 'text-[#15803D]', Icon: CheckCircle2 },
  warn: { textClass: 'text-[#B45309]', Icon: Clock },
  danger: { textClass: 'text-[#B91C1C]', Icon: AlertCircle },
  info: { textClass: 'text-[#1E3A5F]', Icon: FileText },
  neutral: { textClass: 'text-[#475569]', Icon: MinusCircle },
};

export function getAttendanceStatusDisplay(status: AttendanceStatus): {
  tone: SemanticTone;
  label: string;
} {
  switch (status) {
    case 'hadir':
      return { tone: 'ok', label: 'Hadir' };
    case 'terlambat':
      return { tone: 'warn', label: 'Terlambat' };
    case 'izin':
      return { tone: 'info', label: 'Izin' };
    case 'sakit':
      return { tone: 'neutral', label: 'Sakit' };
    case 'belum_hadir':
    default:
      return { tone: 'danger', label: 'Belum Hadir' };
  }
}

// Zero-pill semantic status indicator: icon + explicit text label, never a capsule badge
export function StatusText({ tone, label }: StatusTextProps) {
  const { textClass, Icon } = TONE_MAP[tone];
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${textClass}`}>
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}
