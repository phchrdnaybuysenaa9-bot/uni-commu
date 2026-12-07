import { fail, table } from '../community/repository.mjs';
import { isId } from '../community/validation.mjs';
import { auditAdmin, readMemberships, userView } from './common.mjs';
import { reauthenticateAdmin } from './administrators.mjs';
import { CLUB_ID } from '../community/campus.mjs';

const roles = ['student', 'department', 'admin'];
const same = (left, right) => [...left].sort().join(',') === [...right].sort().join(',');
const validIds = value => Array.isArray(value) && value.length <= 30 && value.every(isId) && new Set(value).size === value.length;

// One form saves role and memberships in one transaction, including admin demotion.
export async function replacePermissions(db, actor, userId, input) {
  if (!roles.includes(input.role) || !roles.includes(input.expectedRole) || !validIds(input.organizationIds) || !validIds(input.expectedOrganizationIds))
    fail(400, 'invalid_permissions');
  if (input.role === 'student' && input.organizationIds.length || input.role === 'department' && input.organizationIds.some(id=>id!==CLUB_ID))
    fail(400, 'invalid_permissions');
  // The caller chooses a role; the server determines its central club membership.
  input={...input,organizationIds:input.role==='department'?[CLUB_ID]:input.organizationIds};
  const credential = input.role === 'admin' || input.expectedRole === 'admin'
    ? await reauthenticateAdmin(db, actor, input.password) : undefined;
  return db.transaction(async tx => {
    const [accounts] = await tx.execute(`SELECT id,email,display_name,role,email_verified_at,password_hash FROM ${tx.users}
      WHERE role='admin' OR id=? ORDER BY id FOR UPDATE`, [userId]);
    const admin = accounts.find(account => String(account.id) === String(actor.id));
    if (admin?.role !== 'admin' || !admin.email_verified_at) fail(403, 'admin_required');
    if (credential && admin.password_hash !== credential) fail(401, 'admin_reauthentication_failed');
    const user = accounts.find(account => String(account.id) === String(userId));
    if (!user) fail(404, 'account_not_found');
    if (!user.email_verified_at) fail(409, 'account_not_verified');
    const before = await readMemberships(tx, userId);
    const beforeIds = before.map(org => org.id);
    if (user.role !== input.expectedRole || !same(beforeIds, input.expectedOrganizationIds)) fail(409, 'permissions_conflict');
    if ((user.role === 'admin' || input.role === 'admin') && !credential) fail(400, 'admin_reauthentication_required');
    if (input.role === 'admin' && !same(input.organizationIds, beforeIds)) fail(400, 'invalid_permissions');
    const changed = user.role !== input.role || !same(input.organizationIds, beforeIds);
    if (!changed) return userView(tx, user);
    if (user.role === 'admin' && input.role !== 'admin') {
      if (accounts.filter(account => account.role === 'admin').length <= 1) fail(409, 'last_admin_required');
      if (String(user.id) === String(actor.id)) fail(403, 'admin_self_change_forbidden');
    }
    if (input.role === 'department') {
      const [organizations] = await tx.execute(`SELECT o.id,o.kind,
        (SELECT COUNT(*) FROM ${table(tx, 'organization_faculties')} f WHERE f.organization_id=o.id) AS scope_count
        FROM ${table(tx, 'organizations')} o WHERE o.id IN (${input.organizationIds.map(() => '?').join(',')})`, input.organizationIds);
      if (organizations.length !== input.organizationIds.length) fail(400, 'invalid_memberships');
      if (organizations.some(org => org.kind === 'student_club' && Number(org.scope_count) === 0)) fail(409, 'organization_scope_required');
    }
    for (const id of beforeIds.filter(id => !input.organizationIds.includes(id)))
      await tx.execute(`DELETE FROM ${table(tx, 'organization_members')} WHERE user_id=? AND organization_id=?`, [userId, id]);
    for (const id of input.organizationIds.filter(id => !beforeIds.includes(id)))
      await tx.execute(`INSERT INTO ${table(tx, 'organization_members')} (organization_id,user_id,approved_by) VALUES (?,?,?)`, [id, userId, actor.id]);
    await tx.execute(`UPDATE ${tx.users} SET role=? WHERE id=?`, [input.role, userId]);
    await tx.execute(`DELETE FROM ${tx.sessions} WHERE user_id=?`, [userId]);
    await auditAdmin(tx, actor.id, 'permissions.replace', 'user', userId,
      { role:user.role,organizationIds:beforeIds }, { role:input.role,organizationIds:input.organizationIds });
    return userView(tx, {...user,role:input.role});
  });
}
