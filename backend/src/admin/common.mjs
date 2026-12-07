import { randomUUID } from 'node:crypto';
import { fail, table } from '../community/repository.mjs';

export async function lockAdmin(db, userId) {
  const [[user]] = await db.execute(`SELECT role,email_verified_at FROM ${db.users} WHERE id=? FOR UPDATE`, [userId]);
  if (user?.role !== 'admin' || !user.email_verified_at) fail(403, 'admin_required');
}

export async function auditAdmin(db, actorId, action, type, targetId, before, after) {
  await db.execute(`INSERT INTO ${table(db, 'admin_audit_log')}
    (id,actor_id,action,target_type,target_id,before_state,after_state) VALUES (?,?,?,?,?,?,?)`,
  [randomUUID(), actorId, action, type, String(targetId), JSON.stringify(before), JSON.stringify(after)]);
}
export async function readMemberships(db, userId) {
  const [rows] = await db.execute(`SELECT o.id,o.name,o.kind,m.approved_by,m.approved_at
    FROM ${table(db, 'organization_members')} m JOIN ${table(db, 'organizations')} o ON o.id=m.organization_id
    WHERE m.user_id=? ORDER BY o.name,o.id`, [userId]);
  return rows.map(row => ({ id: row.id, name: row.name, kind: row.kind, approvedBy: String(row.approved_by), approvedAt: new Date(row.approved_at).toISOString() }));
}
export async function userView(db, user) {
  return { id: String(user.id), email: user.email, name: user.display_name, role: user.role,
    verified: !!user.email_verified_at, organizations: await readMemberships(db, user.id) };
}
