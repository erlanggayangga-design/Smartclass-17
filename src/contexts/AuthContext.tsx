import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  auth,
  testFirestoreConnection,
  type FirestoreConnectionState,
} from '../lib/firebase';
import {
  checkAdminAuthorization,
  loginWithEmail,
  loginWithGoogle,
  logoutSession,
  syncUserProfile,
} from '../services/authService';
import type { UserProfile } from '../types/domain';

interface AuthContextValue {
  authReady: boolean;
  user: User | null;
  profile: UserProfile | null;
  isAdmin: boolean;
  connectionState: FirestoreConnectionState;
  authSyncError: string | null;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  refreshSession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function formatAuthSyncError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  if (raw.toLowerCase().includes('client is offline') || raw.toLowerCase().includes('network')) {
    return 'Tidak dapat terhubung ke server Cloud Firestore. Periksa koneksi internet Anda lalu klik "Periksa Ulang Akses".';
  }
  if (raw.toLowerCase().includes('insufficient permissions')) {
    return 'Akses ditolak oleh aturan keamanan Firestore. Pastikan akun Anda terdaftar sebagai administrator terverifikasi.';
  }
  return 'Gagal menyinkronkan profil pengguna dengan Cloud Firestore. Silakan coba kembali.';
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [connectionState, setConnectionState] =
    useState<FirestoreConnectionState>('checking');
  const [authSyncError, setAuthSyncError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const check = () => {
      testFirestoreConnection().then((state) => {
        if (active) setConnectionState(state);
      });
    };
    check();
    window.addEventListener('online', check);
    return () => {
      active = false;
      window.removeEventListener('online', check);
    };
  }, []);

  const hydrateUserRole = useCallback(async (firebaseUser: User | null) => {
    if (!firebaseUser) {
      setProfile(null);
      setIsAdmin(false);
      setAuthSyncError(null);
      return;
    }

    let adminGranted = false;
    try {
      setAuthSyncError(null);
      adminGranted = await checkAdminAuthorization(firebaseUser);
      setIsAdmin(adminGranted);
    } catch (error) {
      setAuthSyncError(formatAuthSyncError(error));
      setIsAdmin(false);
      setProfile(null);
      return;
    }

    try {
      const syncedProfile = await syncUserProfile(firebaseUser, adminGranted);
      setProfile(syncedProfile);
      setConnectionState('connected');
    } catch (error) {
      // Keep verified admin access active if Firestore is transiently unreachable;
      // UI pages still display graceful error/retry states and resync on reconnect.
      setAuthSyncError(formatAuthSyncError(error));
      if (!adminGranted) {
        setProfile(null);
      }
      if (error instanceof Error && error.message.toLowerCase().includes('client is offline')) {
        setConnectionState('offline');
      }
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      await hydrateUserRole(firebaseUser);
      setAuthReady(true);
    });
    return unsubscribe;
  }, [hydrateUserRole]);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    await loginWithEmail(email, password);
  }, []);

  const signInWithGoogle = useCallback(async () => {
    await loginWithGoogle();
  }, []);

  const signOutUser = useCallback(async () => {
    await logoutSession();
  }, []);

  const refreshSession = useCallback(async () => {
    const state = await testFirestoreConnection();
    setConnectionState(state);
    const current = auth.currentUser;
    if (current) {
      await current.reload();
      await hydrateUserRole(auth.currentUser);
    }
  }, [hydrateUserRole]);

  const value = useMemo<AuthContextValue>(
    () => ({
      authReady,
      user,
      profile,
      isAdmin,
      connectionState,
      authSyncError,
      signInWithEmail,
      signInWithGoogle,
      signOutUser,
      refreshSession,
    }),
    [
      authReady,
      user,
      profile,
      isAdmin,
      connectionState,
      authSyncError,
      signInWithEmail,
      signInWithGoogle,
      signOutUser,
      refreshSession,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth harus digunakan di dalam AuthProvider.');
  }
  return ctx;
}
