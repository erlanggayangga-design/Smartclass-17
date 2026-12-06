export type AppRouteId =
  | 'dashboard'
  | 'students'
  | 'attendance'
  | 'devices'
  | 'classes'
  | 'settings';

export interface NavigationItem {
  id: AppRouteId;
  path: string;
  label: string;
  shortLabel: string;
  section: 'operasional' | 'master' | 'sistem';
  description: string;
}
