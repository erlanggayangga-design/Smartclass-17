import {
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { FirebaseError } from 'firebase/app';
import { auth, db, googleProvider } from '../lib/firebase';
import { handleFirestoreError, OperationType } from '../lib/firestoreError';
import { isBootstrappedAdminEmail, SCHEMA_LIMITS } from '../lib/validation';
import type { UserProfile, UserRole } from '../types/domain';

export function mapAuthErrorMessage(error: unknown): string {
  if (error instanceof FirebaseError) {
    switch (error.code) {
      case 'auth/invalid-credential':
      case 'auth/wrong-password':
      case 'auth/user-not-found':
        return 'Email atau kata sandi tidak sesuai. Periksa kembali kredensial Anda.';
      case 'auth/invalid-email':
        return 'Format alamat email tidak valid.';
      case 'auth/user-disabled':
        return 'Akun ini telah dinonaktifkan oleh administrator sekolah.';
      case 'auth/too-many-requests':
        return 'Terlalu banyak percobaan masuk. Tunggu beberapa menit sebelum mencoba lagi.';
      case 'auth/operation-not-allowed':
        return 'Metode login Email/Password belum diaktifkan di Firebase Console. Aktifkan di Authentication > Sign-in method atau gunakan Masuk dengan Google.';
      case 'auth/popup-closed-by-user':
        return 'Jendela login Google ditutup sebelum proses selesai.';
      case 'auth/popup-blocked':
        return 'Popup browser diblokir. Izinkan popup untuk melanjutkan login Google.';
      case 'auth/network-request-failed':
        return 'Koneksi jaringan terputus. Periksa koneksi internet Anda dan coba lagi.';
      default:
        return `Gagal masuk (${error.code}). Silakan coba kembali.`;
    }
  }
  return 'Terjadi kendala saat autentikasi. Silakan coba kembali.';
}

export async function loginWithEmail(email: string, password: string): Promise<User> {
  const credential = await signInWithEmailAndPassword(auth, email.trim(), password);
  return credential.user;
}

export async function loginWithGoogle(): Promise<User> {
  const credential = await signInWithPopup(auth, googleProvider);
  return credential.user;
}

export async function logoutSession(): Promise<void> {
  await signOut(auth);
}

export async function checkAdminAuthorization(user: User): Promise<boolean> {
  if (!user.emailVerified) {
    return false;
  }

  if (isBootstrappedAdminEmail(user.email, user.emailVerified)) {
    return true;
  }

  const adminPath = `admins/${user.uid}`;
  try {
    const adminSnap = await getDoc(doc(db, 'admins', user.uid));
    return adminSnap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, adminPath);
  }
}

export async function syncUserProfile(
  user: User,
  isAdmin: boolean,
): Promise<UserProfile | null> {
  const userPath = `users/${user.uid}`;

  try {
    const ref = doc(db, 'users', user.uid);
    const snap = await getDoc(ref);

    if (snap.exists()) {
      return snap.data() as UserProfile;
    }

    if (!user.email || !user.emailVerified) {
      return null;
    }

    const fallbackName = (user.displayName || user.email.split('@')[0] || 'Administrator')
      .trim()
      .slice(0, SCHEMA_LIMITS.displayNameMaxLength);

    const role: UserRole = isAdmin ? 'admin' : 'operator';

    await setDoc(ref, {
      uid: user.uid,
      email: user.email.slice(0, SCHEMA_LIMITS.emailMaxLength),
      displayName: fallbackName,
      role,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const createdSnap = await getDoc(ref);
    return createdSnap.exists() ? (createdSnap.data() as UserProfile) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

export async function updateOwnDisplayName(
  uid: string,
  displayName: string,
): Promise<void> {
  const cleaned = displayName.trim().slice(0, SCHEMA_LIMITS.displayNameMaxLength);
  if (!cleaned) {
    throw new Error('Nama tampilan tidak boleh kosong.');
  }
  const userPath = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: cleaned,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }
}
