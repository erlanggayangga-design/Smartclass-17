import { useState } from 'react';
import { ClipboardCheck, RefreshCw } from 'lucide-react';
import { useDashboardRealtime } from '../../hooks/useDashboardRealtime';
import { formatLocalDateKey } from '../../lib/validation';
import { formatShortDateLabel, formatScanClock } from '../../lib/dashboardAnalytics';
import type { AppRouteId } from '../../types/navigation';
import { PageHeader } from '../ui/Surface';
import { Button } from '../ui/Button';
import { ErrorState } from '../ui/FeedbackStates';
import { MetricGridSkeleton, TableRowsSkeleton } from '../ui/Skeleton';
import { DashboardFiltersBar } from '../dashboard/DashboardFiltersBar';
import { DashboardKpiStrip } from '../dashboard/DashboardKpiStrip';
import { AttendanceChartPanel } from '../dashboard/AttendanceChartPanel';
import { RecentActivityFeed } from '../dashboard/RecentActivityFeed';
import { ClassBreakdownAndAlerts } from '../dashboard/ClassBreakdownAndAlerts';
import { DeviceStatusStrip } from '../dashboard/DeviceStatusStrip';

interface DashboardPageProps {
  onNavigate: (route: AppRouteId) => void;
}

export function DashboardPage({ onNavigate }: DashboardPageProps) {
  const [selectedDate, setSelectedDate] = useState<string>(() => formatLocalDateKey());
  const [selectedClassId, setSelectedClassId] = useState<string>('all');

  const {
    loading,
    error,
    classes,
    devices,
    schoolSettings,
    metrics,
    trendSeries,
    hourlySeries,
    recentActivity,
    classBreakdown,
    disciplineAlerts,
    lastUpdatedAt,
    retry,
  } = useDashboardRealtime(selectedDate, selectedClassId);

  const selectedClass =
    selectedClassId === 'all'
      ? null
      : (classes.find((c) => c.id === selectedClassId) ?? null);

  const selectedDateLabel = formatShortDateLabel(selectedDate);

  const headerSubtitle = schoolSettings
    ? `${schoolSettings.schoolName} · Jam masuk ${schoolSettings.checkInTime} (toleransi ${schoolSettings.lateThresholdMinutes} menit)`
    : 'Pantau statistik kehadiran harian, tren mingguan, dan pemindaian RFID secara langsung dari Cloud Firestore.';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard Kehadiran"
        description={headerSubtitle}
        actions={
          <div className="flex items-center gap-2">
            {lastUpdatedAt && (
              <span className="hidden font-mono text-xs text-[#64748B] tabular-nums xl:inline">
                Sinkron {formatScanClock(lastUpdatedAt.getTime())}
              </span>
            )}
            <Button variant="secondary" size="sm" onClick={retry} disabled={loading}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Sinkronkan
            </Button>
            <Button variant="primary" size="sm" onClick={() => onNavigate('attendance')}>
              <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Riwayat Absensi
            </Button>
          </div>
        }
      />

      <DashboardFiltersBar
        selectedDate={selectedDate}
        selectedClassId={selectedClassId}
        classes={classes}
        onDateChange={setSelectedDate}
        onClassChange={setSelectedClassId}
      />

      {error ? (
        <ErrorState
          title="Gagal memuat data dashboard"
          message={error}
          onRetry={retry}
        />
      ) : loading ? (
        <div className="space-y-6">
          <MetricGridSkeleton count={6} />
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <TableRowsSkeleton rows={5} />
            </div>
            <div className="lg:col-span-5">
              <TableRowsSkeleton rows={5} />
            </div>
          </div>
        </div>
      ) : (
        <>
          <DashboardKpiStrip
            metrics={metrics}
            selectedClassName={selectedClass?.name ?? null}
          />

          <div className="grid gap-6 lg:grid-cols-12">
            <div className="min-w-0 lg:col-span-7">
              <AttendanceChartPanel
                trendSeries={trendSeries}
                hourlySeries={hourlySeries}
                selectedDateLabel={selectedDateLabel}
                onNavigate={onNavigate}
              />
            </div>

            <div className="min-w-0 lg:col-span-5">
              <RecentActivityFeed
                items={recentActivity}
                selectedDateLabel={selectedDateLabel}
                onNavigate={onNavigate}
              />
            </div>
          </div>

          <ClassBreakdownAndAlerts
            classBreakdown={classBreakdown}
            disciplineAlerts={disciplineAlerts}
            selectedDateLabel={selectedDateLabel}
            selectedClassId={selectedClassId}
            onSelectClass={setSelectedClassId}
            onNavigate={onNavigate}
          />

          <DeviceStatusStrip devices={devices} onNavigate={onNavigate} />
        </>
      )}
    </div>
  );
}
