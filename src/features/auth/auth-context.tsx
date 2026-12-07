import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';
import { logoutAccount, restoreAccount, updateAccountProfile, type AuthSession } from './registration-api';
import { readWebSession, saveWebSession } from './web-session';

type Session = (AuthSession & { name: string }) | null;
type RestoreStatus = 'loading' | 'ready' | 'failed';
const Context = createContext<{
  session: Session;
  restoreStatus: RestoreStatus;
  retryRestore: () => void;
  enter: (value: AuthSession) => void;
  logout: () => void;
  changeProfile: (displayName: string, avatarBase64?: string) => Promise<void>;
} | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session>(null);
  const [restoreStatus, setRestoreStatus] = useState<RestoreStatus>(Platform.OS === 'web' ? 'loading' : 'ready');
  const [restoreAttempt, setRestoreAttempt] = useState(0);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const saved = readWebSession();
    const controller = new AbortController();
    const restore = saved ? restoreAccount(saved.token, controller.signal) : Promise.resolve(null);
    void restore.then(value => {
      if (controller.signal.aborted) return;
      if (saved) saveWebSession(value);
      setSession(value ? { ...value, name: value.user.name } : null);
      setRestoreStatus('ready');
    }).catch(() => {
      if (!controller.signal.aborted) setRestoreStatus('failed');
    });
    return () => controller.abort();
  }, [restoreAttempt]);

  useEffect(() => {
    if (!session) return;
    const timer = setTimeout(() => {
      saveWebSession(null);
      setSession(null);
    }, Math.max(0, Date.parse(session.expiresAt) - Date.now()));
    return () => clearTimeout(timer);
  }, [session]);

  function enter(value: AuthSession) {
    saveWebSession(value);
    setSession({ ...value, name: value.user.name });
  }

  function logout() {
    const token = session?.token;
    saveWebSession(null);
    setSession(null);
    if (token) void logoutAccount(token).catch(() => {
      // Local credentials are gone; an unreachable server session expires automatically.
      console.warn('ออกจากเครื่องแล้ว แต่ติดต่อเซิร์ฟเวอร์เพื่อยกเลิกเซสชันไม่ได้');
    });
  }

  async function changeProfile(displayName: string, avatarBase64?: string) {
    const token = session?.token;
    if (!token) throw new Error('เซสชันหมดอายุ กรุณาเข้าสู่ระบบอีกครั้ง');
    const { displayName: name, avatarUrl } = await updateAccountProfile(token, displayName, avatarBase64);
    setSession(current => current?.token === token
      ? { ...current, name, user: { ...current.user, name, avatarUrl: avatarUrl ?? current.user.avatarUrl } }
      : current);
  }

  function retryRestore() {
    setRestoreStatus('loading');
    setRestoreAttempt(attempt => attempt + 1);
  }

  return <Context.Provider value={{ session, restoreStatus, retryRestore, enter, logout, changeProfile }}>{children}</Context.Provider>;
}
export function useAuth() { const value = useContext(Context); if (!value) throw new Error('AuthProvider missing'); return value; }
