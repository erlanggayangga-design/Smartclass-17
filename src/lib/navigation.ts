import type { AppRouteId, NavigationItem } from '../types/navigation';

export const NAVIGATION_ITEMS: readonly NavigationItem[] = [
  {
    id: 'dashboard',
    path: '/dashboard',
    label: 'Dashboard',
    shortLabel: 'Ringkasan',
    section: 'operasional',
    description: 'Ringkasan kehadiran harian, statistik kelas, dan aktivitas pemindaian RFID.',
  },
  {
    id: 'attendance',
    path: '/attendance',
    label: 'Kehadiran',
    shortLabel: 'Absensi',
    section: 'operasional',
    description: 'Riwayat absensi siswa berdasarkan tanggal, kelas, status waktu scan, dan ekspor CSV.',
  },
  {
    id: 'students',
    path: '/students',
    label: 'Siswa',
    shortLabel: 'Siswa',
    section: 'master',
    description: 'Direktori siswa, nomor induk (NIS), kelas, dan pemetaan kartu RFID unik.',
  },
  {
    id: 'classes',
    path: '/classes',
    label: 'Kelas',
    shortLabel: 'Kelas',
    section: 'master',
    description: 'Pengelolaan rombongan belajar, wali kelas, dan daftar siswa per kelas.',
  },
  {
    id: 'devices',
    path: '/devices',
    label: 'Perangkat RFID',
    shortLabel: 'Perangkat',
    section: 'sistem',
    description: 'Pemantauan unit ESP32 + RC522, token autentikasi, status konektivitas, dan log aktivitas.',
  },
  {
    id: 'settings',
    path: '/settings',
    label: 'Pengaturan',
    shortLabel: 'Pengaturan',
    section: 'sistem',
    description: 'Konfigurasi identitas sekolah, jam masuk, batas keterlambatan, dan hak akses administrator.',
  },
] as const;

export const MOBILE_PRIMARY_ROUTE_IDS: readonly AppRouteId[] = [
  'dashboard',
  'attendance',
  'students',
];

export const MOBILE_SECONDARY_ROUTE_IDS: readonly AppRouteId[] = [
  'classes',
  'devices',
  'settings',
];

export function resolveRouteFromPath(pathname: string): AppRouteId {
  const normalized = pathname.replace(/\/+$/, '') || '/';
  if (normalized === '/' || normalized === '/dashboard') {
    return 'dashboard';
  }
  const match = NAVIGATION_ITEMS.find((item) => item.path === normalized);
  return match ? match.id : 'dashboard';
}

export function getNavigationItem(routeId: AppRouteId): NavigationItem {
  const found = NAVIGATION_ITEMS.find((item) => item.id === routeId);
  return found ?? NAVIGATION_ITEMS[0];
}
