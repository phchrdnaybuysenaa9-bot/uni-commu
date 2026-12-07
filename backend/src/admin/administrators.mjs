import { verifyPassword } from '../auth/login.mjs';
import { fail } from '../community/repository.mjs';
import { auditAdmin, readMemberships, userView } from './common.mjs';

export function createAdminReauthentication({ now = Date.now } = {}) {
  const failures = new Map();
  let active = 0;
  return async function reauthenticate(db, actor, password) {
    if (typeof password !== 'string' || !password || password.length > 512 || [...password.normalize('NFC')].length > 128)
      fail(400, 'admin_reauthentication_required');
    for (const [key, entry] of failures) if (entry.until <= now()) failures.delete(key);
    const key = String(actor.id), entry = failures.get(key);
    if (entry?.count >= 5 || (!entry && failures.size >= 10000)) fail(429, 'admin_change_rate_limited');
    if (active >= 4) fail(503, 'admin_change_busy');
    failures.set(key, { count: (entry?.count ?? 0) + 1, until: entry?.until ?? now() + 15 * 60 * 1000 });
    active++;
    try {
      const [[user]] = await db.execute(`SELECT role,password_hash,email_verified_at FROM ${db.users} WHERE id=?`, [actor.id]);
      if (user?.role !== 'admin' || !user.email_verified_at) fail(403, 'admin_required');
      if (!await verifyPassword(password, user.password_hash)) fail(401, 'admin_reauthentication_failed');
      failures.delete(key);
      return user.password_hash;
    } finally { active--; }
  };
}
export const reauthenticateAdmin = createAdminReauthentication();

export async function changeAdministrator(db, actor, userId, input) {
  if (typeof input.enabled !== 'boolean' || !['student', 'department', 'admin'].includes(input.expectedRole))
    fail(400, 'invalid_admin_change');
  const credential = await reauthenticateAdmin(db, actor, input.password);
  return db.transaction(async tx => {
    // All administrator changes take the same ordered locks. Concurrent revokes
    // cannot both decide there is another administrator left.
    const [accounts] = await tx.execute(`SELECT id,email,display_name,role,email_verified_at,password_hash FROM ${tx.users}
      WHERE role='admin' OR id=? ORDER BY id FOR UPDATE`, [userId]);
    const admin = accounts.find(account => String(account.id) === String(actor.id));
    if (admin?.role !== 'admin' || !admin.email_verified_at) fail(403, 'admin_required');
    if (admin.password_hash !== credential) fail(401, 'admin_reauthentication_failed');
    const user = accounts.find(account => String(account.id) === String(userId));
    if (!user) fail(404, 'account_not_found');
    if (!user.email_verified_at) fail(409, 'account_not_verified');
    if (user.role !== input.expectedRole) fail(409, 'admin_role_conflict');
    const currentlyAdmin = user.role === 'admin';
    if (currentlyAdmin === input.enabled) return userView(tx, user);
    if (!input.enabled) {
      if (accounts.filter(account => account.role === 'admin').length <= 1) fail(409, 'last_admin_required');
      if (String(user.id) === String(actor.id)) fail(403, 'admin_self_change_forbidden');
    }
    const memberships = await readMemberships(tx, userId);
    const role = input.enabled ? 'admin' : memberships.length ? 'department' : 'student';
    await tx.execute(`UPDATE ${tx.users} SET role=? WHERE id=?`, [role, userId]);
    await tx.execute(`DELETE FROM ${tx.sessions} WHERE user_id=?`, [userId]);
    await auditAdmin(tx, actor.id, input.enabled ? 'administrator.grant' : 'administrator.revoke', 'user', userId,
      { role: user.role }, { role });
    return userView(tx, { ...user, role });
  });
}
