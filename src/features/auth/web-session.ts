import { Platform } from 'react-native';
import { apiUrl, type AuthSession } from './registration-api';

type SavedSession = Pick<AuthSession, 'token' | 'expiresAt'>;
const key = `unicommu.session.v1:${apiUrl?.replace(/\/$/, '')}`;

export function saveWebSession(session: SavedSession | null) {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  try {
    if (session) {
      const { token, expiresAt } = session;
      window.sessionStorage.setItem(key, JSON.stringify({ token, expiresAt }));
    } else {
      window.sessionStorage.removeItem(key);
    }
  } catch {
    // Browsers can block storage. The active in-memory session still works.
  }
}

export function readWebSession(): SavedSession | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  try {
    const saved = window.sessionStorage.getItem(key);
    if (!saved) return null;
    const session: Partial<SavedSession> | null = JSON.parse(saved);
    if (typeof session?.token === 'string' && /^[A-Za-z0-9_-]{43}$/.test(session.token) &&
        typeof session.expiresAt === 'string' && Date.parse(session.expiresAt) > Date.now()) {
      return { token: session.token, expiresAt: session.expiresAt };
    }
  } catch {
    // A blocked storage area or invalid entry cannot restore a session.
  }
  saveWebSession(null);
  return null;
}
