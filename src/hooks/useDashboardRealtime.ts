import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import {
  fetchSchoolSettings,
  subscribeActiveStudents,
  subscribeAttendanceRange,
  subscribeClasses,
  subscribeDevices,
} from '../services/dashboardService';
import { subscribeSchoolHolidays } from '../services/holidayService';
import {
  buildAttendanceTrendSeries,
  buildHourlyScanSeries,
  computeDashboardMetrics,
  getRecentAttendanceActivity,
  getTrailingDateKeys,
  type AnalyticsAttendanceItem,
  type AttendanceTrendPoint,
  type DashboardMetrics,
  type HourlyScanPoint,
} from '../lib/dashboardAnalytics';
import {
  buildClassBreakdown,
  buildDisciplineAlerts,
  type ClassBreakdownRow,
  type DisciplineAlertRow,
} from '../lib/mediumAnalytics';
import type {
  RfidDevice,
  SchoolClass,
  SchoolHoliday,
  SchoolSettings,
  Student,
} from '../types/domain';

export interface DashboardRealtimeState {
  loading: boolean;
  error: string | null;
  classes: SchoolClass[];
  devices: RfidDevice[];
  schoolSettings: SchoolSettings | null;
  metrics: DashboardMetrics;
  trendSeries: AttendanceTrendPoint[];
  hourlySeries: HourlyScanPoint[];
  recentActivity: AnalyticsAttendanceItem[];
  classBreakdown: ClassBreakdownRow[];
  disciplineAlerts: DisciplineAlertRow[];
  lastUpdatedAt: Date | null;
  retry: () => void;
}

export function useDashboardRealtime(
  selectedDate: string,
  selectedClassId: string,
): DashboardRealtimeState {
  const { authReady, user, isAdmin } = useAuth();
  const uid = user?.uid ?? null;

  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [devices, setDevices] = useState<RfidDevice[]>([]);
  const [holidays, setHolidays] = useState<SchoolHoliday[]>([]);
  const [rangeAttendance, setRangeAttendance] = useState<AnalyticsAttendanceItem[]>([]);
  const [schoolSettings, setSchoolSettings] = useState<SchoolSettings | null>(null);

  const [classesReady, setClassesReady] = useState(false);
  const [studentsReady, setStudentsReady] = useState(false);
  const [devicesReady, setDevicesReady] = useState(false);
  const [attendanceReady, setAttendanceReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<Date | null>(null);
  const [retryToken, setRetryToken] = useState(0);

  const retry = useCallback(() => {
    setError(null);
    setRetryToken((prev) => prev + 1);
  }, []);

  // Load school settings once on auth ready / retry
  useEffect(() => {
    if (!authReady || !uid || !isAdmin) return;
    let active = true;
    fetchSchoolSettings()
      .then((settings) => {
        if (active) setSchoolSettings(settings);
      })
      .catch(() => {
        // Non-blocking: school settings may not be created yet
      });
    return () => {
      active = false;
    };
  }, [authReady, uid, isAdmin, retryToken]);

  // Core master listeners: classes, active students, and RFID devices
  useEffect(() => {
    if (!authReady || !uid || !isAdmin) return;

    setClassesReady(false);
    setStudentsReady(false);
    setDevicesReady(false);
    setError(null);

    const handleSubError = (err: Error) => {
      setError(
        err.message.includes('Missing or insufficient permissions')
          ? 'Akses ditolak oleh Firestore Security Rules. Pastikan akun Anda memiliki hak administrator.'
          : 'Gagal menyinkronkan data realtime dari Cloud Firestore. Periksa koneksi Anda lalu muat ulang.',
      );
    };

    const unsubClasses = subscribeClasses(
      (data) => {
        setClasses(data);
        setClassesReady(true);
        setLastUpdatedAt(new Date());
      },
      handleSubError,
    );

    const unsubStudents = subscribeActiveStudents(
      (data) => {
        setStudents(data);
        setStudentsReady(true);
        setLastUpdatedAt(new Date());
      },
      handleSubError,
    );

    const unsubDevices = subscribeDevices(
      (data) => {
        setDevices(data);
        setDevicesReady(true);
        setLastUpdatedAt(new Date());
      },
      handleSubError,
    );

    const unsubHolidays = subscribeSchoolHolidays(setHolidays, () => {
      // Non-blocking: holidays are optional
    });

    return () => {
      unsubClasses();
      unsubStudents();
      unsubDevices();
      unsubHolidays();
    };
  }, [authReady, uid, isAdmin, retryToken]);

  // Realtime attendance listener scoped strictly to the 7-day window ending at selectedDate
  useEffect(() => {
    if (!authReady || !uid || !isAdmin) return;

    setAttendanceReady(false);
    const trailingKeys = getTrailingDateKeys(selectedDate, 7);
    const startDateKey = trailingKeys[0];

    const unsubAttendance = subscribeAttendanceRange(
      startDateKey,
      selectedDate,
      (data) => {
        setRangeAttendance(data);
        setAttendanceReady(true);
        setLastUpdatedAt(new Date());
      },
      (err) => {
        setAttendanceReady(true);
        setError(
          err.message.includes('Missing or insufficient permissions')
            ? 'Akses riwayat absensi ditolak oleh Firestore Security Rules.'
            : 'Gagal menyinkronkan aktivitas absensi dari Cloud Firestore.',
        );
      },
    );

    return () => {
      unsubAttendance();
    };
  }, [authReady, uid, isAdmin, selectedDate, retryToken]);

  const dayAttendance = useMemo(
    () => rangeAttendance.filter((item) => item.dateKey === selectedDate),
    [rangeAttendance, selectedDate],
  );

  const metrics = useMemo(
    () => computeDashboardMetrics(students, classes, dayAttendance, selectedClassId),
    [students, classes, dayAttendance, selectedClassId],
  );

  const trendSeries = useMemo(
    () =>
      buildAttendanceTrendSeries(
        rangeAttendance,
        selectedDate,
        selectedClassId,
        metrics.totalStudents,
        7,
      ),
    [rangeAttendance, selectedDate, selectedClassId, metrics.totalStudents],
  );

  const hourlySeries = useMemo(
    () => buildHourlyScanSeries(dayAttendance, selectedClassId),
    [dayAttendance, selectedClassId],
  );

  const recentActivity = useMemo(
    () => getRecentAttendanceActivity(dayAttendance, selectedClassId, 10),
    [dayAttendance, selectedClassId],
  );

  const classBreakdown = useMemo(
    () => buildClassBreakdown(classes, students, dayAttendance),
    [classes, students, dayAttendance],
  );

  const holidayDateKeys = useMemo(
    () => holidays.map((h) => h.dateKey),
    [holidays],
  );

  const disciplineAlerts = useMemo(
    () =>
      buildDisciplineAlerts(
        students,
        rangeAttendance,
        selectedClassId,
        holidayDateKeys,
        8,
      ),
    [students, rangeAttendance, selectedClassId, holidayDateKeys],
  );

  const loading = !(classesReady && studentsReady && devicesReady && attendanceReady) && !error;

  return {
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
  };
}
