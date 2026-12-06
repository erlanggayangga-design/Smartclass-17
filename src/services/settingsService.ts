import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { handleFirestoreError, OperationType } from '../lib/firestoreError';
import type { SchoolSettingsFormInput } from '../lib/managementUtils';
import type { SchoolSettings } from '../types/domain';

const SETTINGS_DOC_PATH = 'settings/school';

export async function loadSchoolSettings(): Promise<SchoolSettings | null> {
  try {
    const snap = await getDoc(doc(db, 'settings', 'school'));
    return snap.exists() ? (snap.data() as SchoolSettings) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, SETTINGS_DOC_PATH);
  }
}

export async function saveSchoolSettings(
  input: SchoolSettingsFormInput,
  updatedByUid: string,
): Promise<void> {
  const ref = doc(db, 'settings', 'school');
  const payload = {
    schoolName: input.schoolName.trim(),
    academicYear: input.academicYear.trim(),
    checkInTime: input.checkInTime.trim(),
    checkOutTime: (input.checkOutTime ?? '14:00').trim() || '14:00',
    lateThresholdMinutes: input.lateThresholdMinutes,
    duplicateScanCooldownSeconds: input.duplicateScanCooldownSeconds,
    timezone: input.timezone.trim(),
    webhookEnabled: Boolean(input.webhookEnabled),
    webhookProvider: input.webhookProvider ?? 'generic',
    webhookUrl: (input.webhookUrl ?? '').trim(),
    webhookNotifyOnCheckIn: input.webhookNotifyOnCheckIn ?? true,
    webhookNotifyOnCheckOut: input.webhookNotifyOnCheckOut ?? true,
    updatedAt: serverTimestamp(),
    updatedBy: updatedByUid,
  };

  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, SETTINGS_DOC_PATH);
  }
}
