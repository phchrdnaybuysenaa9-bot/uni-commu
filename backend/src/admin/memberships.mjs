import { normalizeUniversityEmail } from '../auth/university-email.mjs';
import { readJson } from '../http/read-json.mjs';
import { fail, table } from '../community/repository.mjs';
import { isId } from '../community/validation.mjs';
import { auditAdmin, lockAdmin, readMemberships, userView } from './common.mjs';
import { changeAdministrator } from './administrators.mjs';
import { replacePermissions } from './permissions.mjs';
import { campusCatalog,CLUB_ID } from '../community/campus.mjs';
import { readRoleMembers } from './member-list.mjs';
import { readPostReports, setPostReportReviewed } from './post-reports.mjs';

const ok = (body, status = 200) => ({ status, body });
const sameIds = (left, right) => [...left].sort().join(',') === [...right].sort().join(',');
function ids(value) {
  if (!Array.isArray(value) || value.length > 30 || !value.every(isId) || new Set(value).size !== value.length)
    fail(400, 'invalid_memberships');
  return value;
}
async function inputOf(request, allowed) {
  const parsed = await readJson(request, 8000);
  if (parsed.status) fail(parsed.status, parsed.body?.error ?? 'invalid_input');
  if (!parsed.input || typeof parsed.input !== 'object' || Array.isArray(parsed.input) || Object.keys(parsed.input).some(key => !allowed.includes(key)))
    fail(400, 'invalid_input');
  return parsed.input;
}
export async function readAdminCatalog(db) {
  const {faculties}=await campusCatalog(db);
  const [organizations] = await db.execute(`SELECT id,name,kind FROM ${table(db, 'organizations')} WHERE id=?`, [CLUB_ID]);
  const [links] = await db.execute(`SELECT organization_id,faculty_id FROM ${table(db, 'organization_faculties')}`, []);
  return { faculties, organizations: organizations.map(org => ({ ...org, facultyIds: links.filter(link => link.organization_id === org.id && faculties.some(faculty => faculty.id === link.faculty_id)).map(link => link.faculty_id) })) };
}
export async function replaceMemberships(db, actor, userId, selected, expected) {
  const organizationIds = ids(selected), expectedIds = ids(expected);
  return db.transaction(async tx => {
    await lockAdmin(tx, actor.id);
    const [[user]] = await tx.execute(`SELECT id,email,display_name,role,email_verified_at FROM ${tx.users} WHERE id=? FOR UPDATE`, [userId]);
    if (!user) fail(404, 'account_not_found');
    if (user.role === 'admin') fail(403, 'admin_account_protected');
    if (!user.email_verified_at) fail(409, 'account_not_verified');
    const before = await readMemberships(tx, userId);
    if (!sameIds(before.map(org => org.id), expectedIds)) fail(409, 'membership_conflict');
    const catalog = await readAdminCatalog(tx);
    if (organizationIds.some(id => !catalog.organizations.some(org => org.id === id))) fail(400, 'invalid_memberships');
    const affected = catalog.organizations.filter(org => organizationIds.includes(org.id));
    if (affected.some(org => org.kind === 'student_club' && !org.facultyIds.length)) fail(409, 'organization_scope_required');
    const nextRole = organizationIds.length ? 'department' : 'student';
    if (sameIds(organizationIds, expectedIds) && user.role === nextRole) return userView(tx, user);
    for (const org of before.filter(org => !organizationIds.includes(org.id)))
      await tx.execute(`DELETE FROM ${table(tx, 'organization_members')} WHERE user_id=? AND organization_id=?`, [userId, org.id]);
    for (const id of organizationIds.filter(id => !expectedIds.includes(id)))
      await tx.execute(`INSERT INTO ${table(tx, 'organization_members')} (organization_id,user_id,approved_by) VALUES (?,?,?)`, [id, userId, actor.id]);
    await tx.execute(`UPDATE ${tx.users} SET role=? WHERE id=?`, [nextRole, userId]);
    await tx.execute(`DELETE FROM ${tx.sessions} WHERE user_id=?`, [userId]);
    await auditAdmin(tx, actor.id, 'memberships.replace', 'user', userId,
      { role: user.role, organizationIds: expectedIds }, { role: nextRole, organizationIds });
    return userView(tx, { ...user, role: nextRole });
  });
}
export async function handleAdminRequest(request, db, actor, url) {
  if (actor.role !== 'admin') fail(403, 'admin_required');
  const path = url.pathname.split('/').filter(Boolean).slice(2);
  if (request.method === 'GET' && path.length === 1 && path[0] === 'reports') return ok(await readPostReports(db, url.searchParams));
  if (request.method === 'PUT' && path.length === 2 && path[0] === 'reports' && isId(path[1])) {
    const input = await inputOf(request, ['reviewed']);
    return ok(await setPostReportReviewed(db, actor.id, path[1], input.reviewed));
  }
  if (request.method==='GET'&&path.length===1&&path[0]==='members')return ok(await readRoleMembers(db,url.searchParams));
  if (request.method === 'GET' && path.length === 1 && path[0] === 'catalog') return ok(await readAdminCatalog(db));
  if (request.method === 'GET' && path.length === 1 && path[0] === 'users') {
    const email = normalizeUniversityEmail(url.searchParams.get('email'));
    if (!email) fail(400, 'university_email_required');
    const [[user]] = await db.execute(`SELECT id,email,display_name,role,email_verified_at FROM ${db.users} WHERE email=?`, [email]);
    if (!user) fail(404, 'account_not_found');
    return ok({ user: await userView(db, user) });
  }
  if (request.method === 'PUT' && path.length === 3 && path[0] === 'users' && /^[1-9]\d{0,18}$/.test(path[1]) && path[2] === 'memberships') {
    const input = await inputOf(request, ['organizationIds', 'expectedOrganizationIds']);
    return ok({ user: await replaceMemberships(db, actor, path[1], input.organizationIds, input.expectedOrganizationIds) });
  }
  if (request.method === 'PUT' && path.length === 3 && path[0] === 'users' && /^[1-9]\d{0,18}$/.test(path[1]) && path[2] === 'administrator') {
    const input = await inputOf(request, ['enabled', 'expectedRole', 'password']);
    return ok({ user: await changeAdministrator(db, actor, path[1], input) });
  }
  if (request.method === 'PUT' && path.length === 3 && path[0] === 'users' && /^[1-9]\d{0,18}$/.test(path[1]) && path[2] === 'permissions') {
    const input = await inputOf(request, ['role', 'organizationIds', 'expectedRole', 'expectedOrganizationIds', 'password']);
    return ok({ user: await replacePermissions(db, actor, path[1], input) });
  }
  if (request.method === 'POST' && path.length === 1 && path[0] === 'faculties') {
    fail(403,'campus_catalog_managed');
  }
  if (request.method === 'POST' && path.length === 1 && path[0] === 'organizations') {
    fail(403,'campus_catalog_managed');
  }
  return ok({ error: 'not_found' }, 404);
}
