import { randomUUID } from 'node:crypto';
import { readJson } from '../http/read-json.mjs';
import { sanitizeImage } from '../community/storage.mjs';
import { currentSession } from './session.mjs';

let activeAvatarUpdates = 0;

export function normalizeDisplayName(value) {
  const name = typeof value === 'string' ? value.trim() : '';
  return name && [...name].length <= 100 && !name.includes('\0') ? name : null;
}

const expiredSession = { status: 401, body: { error: 'session_expired' } };

export async function updateProfile(request, db, storage) {
  const session = await currentSession(request, db);
  if (session.status !== 200) return session;

  const result = await readJson(request, 7_100_000);
  if (result.status) return result;
  const { input } = result;
  const displayName = normalizeDisplayName(input?.displayName);
  if (!displayName || Object.keys(input).some(field => field !== 'displayName' && field !== 'avatarBase64')) {
    return { status: 400, body: { error: 'invalid_display_name' } };
  }
  const userId = session.body.user.id;
  if (Object.hasOwn(input, 'avatarBase64')) {
    return updateAvatar(db, storage, userId, displayName, input.avatarBase64);
  }

  try {
    const [updated] = await db.execute(
      `UPDATE ${db.users} SET display_name=? WHERE id=? AND email_verified_at IS NOT NULL`,
      [displayName, userId],
    );
    if (!updated.affectedRows) return expiredSession;
    return { status: 200, body: { displayName } };
  } catch (error) {
    console.error('Profile update failed:', error.code ?? error.name);
    return { status: 503, body: { error: 'profile_unavailable' } };
  }
}

async function updateAvatar(db, storage, userId, displayName, base64) {
  if (!storage?.ready) return { status: 503, body: { error: 'media_not_configured' } };
  if (activeAvatarUpdates >= 2) return { status: 429, body: { error: 'upload_busy' } };
  activeAvatarUpdates++;
  let path;
  try {
    const image = await sanitizeImage(base64, { avatar: true });
    path = `avatars/${userId}/${randomUUID()}.webp`;
    await storage.upload(path, image.data);
    const avatarUrl = await storage.avatarUrl(path);
    if (!avatarUrl) throw new Error('Avatar signing failed');

    const previous = await db.transaction(async tx => {
      const [[user]] = await tx.execute(
        `SELECT avatar_object_path FROM ${tx.users} WHERE id=? AND email_verified_at IS NOT NULL FOR UPDATE`,
        [userId],
      );
      if (!user) return null;
      await tx.execute(`UPDATE ${tx.users} SET display_name=?, avatar_object_path=? WHERE id=?`, [displayName, path, userId]);
      return user;
    });
    if (!previous) {
      void storage.remove(path).catch(() => {});
      return expiredSession;
    }
    if (previous.avatar_object_path) void storage.remove(previous.avatar_object_path).catch(() => {});
    return { status: 200, body: { displayName, avatarUrl } };
  } catch (error) {
    // Confirm the new file was not attached before deleting it after a failed write.
    if (path) {
      const failedPath = path;
      void db.execute(`SELECT id FROM ${db.users} WHERE id=? AND avatar_object_path=?`, [userId, failedPath])
        .then(([users]) => users.length ? undefined : storage.remove(failedPath))
        .catch(() => {});
    }
    return { status: error.status ?? 503, body: { error: error.publicError ?? 'media_unavailable' } };
  } finally {
    activeAvatarUpdates--;
  }
}
