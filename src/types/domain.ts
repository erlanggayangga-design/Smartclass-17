import type { Timestamp } from 'firebase/firestore';

export type UserRole = 'admin' | 'operator';
export type CardStatus = 'active' | 'inactive' | 'lost';
export type DeviceStatus = 'online' | 'offline';
export type AttendanceStatus =
  | 'hadir'
  | 'terlambat'
  | 'izin'
  | 'sakit'
  | 'belum_hadir';
export type DeviceEventType =
  | 'scan_accepted'
  | 'scan_duplicate'
  | 'scan_unknown'
  | 'heartbeat'
  | 'status_change';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface SchoolClass {
  id: string;
  name: string;
  gradeLevel: string;
  academicYear: string;
  homeroomTeacher: string;
  studentCount: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export type WebhookProvider = 'generic' | 'telegram' | 'whatsapp';

export interface Student {
  id: string;
  nis: string;
  fullName: string;
  classId: string;
  className: string;
  rfidUid: string;
  cardStatus: CardStatus;
  active: boolean;
  guardianName?: string;
  guardianContact?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface RfidCard {
  uid: string;
  studentId: string;
  status: CardStatus;
  issuedAt: Timestamp;
  updatedAt: Timestamp;
}

export interface RfidDevice {
  id: string;
  deviceId: string;
  name: string;
  location: string;
  status: DeviceStatus;
  firmwareVersion: string;
  lastSeenAt: Timestamp;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface DeviceActivityLog {
  id: string;
  deviceId: string;
  eventType: DeviceEventType;
  message: string;
  rfidUid?: string;
  createdAt: Timestamp;
}

export interface AttendanceRecord {
  id: string;
  studentId: string;
  studentName: string;
  nis: string;
  classId: string;
  className: string;
  rfidUid: string;
  deviceId: string;
  deviceName: string;
  dateKey: string;
  status: AttendanceStatus;
  scannedAt: Timestamp;
  checkOutAt?: Timestamp;
  note?: string;
  createdAt: Timestamp;
}

export interface SchoolSettings {
  schoolName: string;
  academicYear: string;
  checkInTime: string;
  checkOutTime?: string;
  lateThresholdMinutes: number;
  duplicateScanCooldownSeconds: number;
  timezone: string;
  webhookEnabled?: boolean;
  webhookProvider?: WebhookProvider;
  webhookUrl?: string;
  webhookNotifyOnCheckIn?: boolean;
  webhookNotifyOnCheckOut?: boolean;
  updatedAt: Timestamp;
  updatedBy: string;
}

export interface DeviceCredential {
  id: string;
  deviceId: string;
  tokenHash: string;
  tokenPrefix: string;
  active: boolean;
  createdBy: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface AdminGrant {
  id: string;
  uid: string;
  email: string;
  grantedBy: string;
  createdAt: Timestamp;
}

export type HolidayCategory = 'nasional' | 'sekolah' | 'ujian';

export interface SchoolHoliday {
  id: string;
  dateKey: string;
  name: string;
  category: HolidayCategory;
  createdBy: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface UnregisteredScan {
  id: string;
  rfidUid: string;
  deviceId: string;
  deviceName: string;
  scanCount: number;
  lastScannedAt: Timestamp;
}

export interface CollectionReadinessSummary {
  students: number;
  classes: number;
  devices: number;
  attendanceToday: number;
  rfidCards: number;
  hasSchoolSettings: boolean;
  schoolName: string | null;
}
