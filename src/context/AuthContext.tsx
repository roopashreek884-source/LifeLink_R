import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import { auth, logOut, signInWithGoogle } from '../lib/firebase.ts';
import { api } from '../services/api.ts';
import type { AppUser, DonorProfile, SeekerProfile } from '../types/lifelink.ts';

interface AuthContextValue {
  firebaseUser: FirebaseUser | null;
  user: AppUser | null;
  donorProfile: DonorProfile | null;
  seekerProfile: SeekerProfile | null;
  unreadNotifications: number;
  loading: boolean;
  authError: string | null;
  signIn: () => Promise<AppUser | null>;
  signOutUser: () => Promise<void>;
  refreshSession: () => Promise<void>;
  setUnreadNotifications: (count: number) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [user, setUser] = useState<AppUser | null>(null);
  const [donorProfile, setDonorProfile] = useState<DonorProfile | null>(null);
  const [seekerProfile, setSeekerProfile] = useState<SeekerProfile | null>(null);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const syncWithServer = useCallback(async (fbUser: FirebaseUser | null): Promise<AppUser | null> => {
    if (!fbUser) {
      setUser(null);
      setDonorProfile(null);
      setSeekerProfile(null);
      setUnreadNotifications(0);
      setAuthError(null);
      return null;
    }

    try {
      const token = await fbUser.getIdToken();
      const { data } = await api.post(
        '/auth/sync',
        {},
        { headers: { Authorization: `Bearer ${token}` } },
      );
      setUser(data.user);
      setDonorProfile(data.donorProfile ?? null);
      setSeekerProfile(data.seekerProfile ?? null);
      setUnreadNotifications(data.unreadNotifications ?? 0);
      setAuthError(null);
      return data.user as AppUser;
    } catch (err: unknown) {
      const message =
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ??
        'Unable to verify your account with the server.';
      setAuthError(message);
      setUser(null);
      return null;
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      setFirebaseUser(fbUser);
      await syncWithServer(fbUser);
      setLoading(false);
    });
    return () => unsubscribe();
  }, [syncWithServer]);

  const signIn = useCallback(async (): Promise<AppUser | null> => {
    setAuthError(null);
    const credential = await signInWithGoogle();
    setFirebaseUser(credential.user);
    return syncWithServer(credential.user);
  }, [syncWithServer]);

  const signOutUser = useCallback(async () => {
    await logOut();
    setFirebaseUser(null);
    setUser(null);
    setDonorProfile(null);
    setSeekerProfile(null);
    setUnreadNotifications(0);
    setAuthError(null);
  }, []);

  const refreshSession = useCallback(async () => {
    if (!auth.currentUser) return;
    try {
      const { data } = await api.get('/auth/me');
      setUser(data.user);
      setDonorProfile(data.donorProfile ?? null);
      setSeekerProfile(data.seekerProfile ?? null);
      setUnreadNotifications(data.unreadNotifications ?? 0);
    } catch {
      // Silently ignore background refresh failures
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        user,
        donorProfile,
        seekerProfile,
        unreadNotifications,
        loading,
        authError,
        signIn,
        signOutUser,
        refreshSession,
        setUnreadNotifications,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider.');
  }
  return ctx;
}
