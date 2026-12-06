import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { handleFirestoreError, OperationType } from '../lib/firestoreError';
import type { ClassFormInput } from '../lib/managementUtils';
import type { Student } from '../types/domain';

export async function createClass(input: ClassFormInput): Promise<string> {
  const ref = doc(collection(db, 'classes'));
  const path = `classes/${ref.id}`;
  try {
    await setDoc(ref, {
      name: input.name.trim(),
      gradeLevel: input.gradeLevel.trim(),
      academicYear: input.academicYear.trim(),
      homeroomTeacher: input.homeroomTeacher.trim(),
      studentCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateClass(
  classId: string,
  input: ClassFormInput,
): Promise<void> {
  const path = `classes/${classId}`;
  try {
    await updateDoc(doc(db, 'classes', classId), {
      name: input.name.trim(),
      gradeLevel: input.gradeLevel.trim(),
      academicYear: input.academicYear.trim(),
      homeroomTeacher: input.homeroomTeacher.trim(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteClass(classId: string): Promise<void> {
  const path = `classes/${classId}`;
  try {
    await deleteDoc(doc(db, 'classes', classId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeStudentsByClass(
  classId: string,
  onData: (students: Student[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  const path = 'students';
  const q = query(
    collection(db, path),
    where('classId', '==', classId),
    limit(200),
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs
        .map((docSnap) => ({
          id: docSnap.id,
          ...(docSnap.data() as Omit<Student, 'id'>),
        }))
        .sort((a, b) => a.fullName.localeCompare(b.fullName, 'id-ID'));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}
