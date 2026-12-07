import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { communityFixture } from './helpers/community-fixture.mjs';
import { bootstrapAdmin } from '../src/admin/bootstrap.mjs';
import { createSession, currentSession } from '../src/auth/session.mjs';
import { replaceMemberships } from '../src/admin/memberships.mjs';

const input = (organizationIds, expectedOrganizationIds = []) => ({ organizationIds, expectedOrganizationIds });
test('only administrators grant the central club; campus catalog is fixed and revocation is immediate', async t => {
  const f = await communityFixture();
  let faculty, org, anotherOrg, target;
  try {
    await t.test('students and a forged department role cannot view accounts or create a club', async () => {
      assert.equal((await f.request('/admin/catalog')).status, 403);
      assert.equal((await f.request('/admin/users?email=fixture1@rmutp.ac.th')).status, 403);
      await f.db.execute("UPDATE unicommu.users SET role='department' WHERE id=1");
      assert.equal((await f.request('/admin/faculties', 'POST', { name: 'Forged faculty' })).status, 403);
      assert.equal((await f.request('/admin/users/1/memberships', 'PUT', input([]))).status, 403);
      await f.db.execute("UPDATE unicommu.users SET role='student' WHERE id=1");
    });
    await t.test('catalog contains only the science faculty and one central club; free-form additions are disabled', async () => {
      const catalog = (await f.request('/admin/catalog', 'GET', undefined, 2)).body;
      assert.equal(catalog.faculties.length, 1); assert.equal(catalog.organizations.length, 1);
      [faculty]=catalog.faculties;[org]=catalog.organizations;
      assert.deepEqual(catalog.faculties.map(f=>f.name).sort(),['คณะวิทยาศาสตร์และเทคโนโลยี'].sort());
      assert.equal((await f.request('/admin/faculties','POST',{name:'คณะอื่น'},2)).body.error,'campus_catalog_managed');
      assert.equal((await f.request('/admin/organizations','POST',{name:'สโมอื่น',facultyIds:[faculty.id]},2)).body.error,'campus_catalog_managed');
      anotherOrg={id:randomUUID()};
    });
    await t.test('email lookup is exact, normalized and never returns authentication material', async () => {
      const found = await f.request('/admin/users?email=%20FIXTURE1%40RMUTP.AC.TH%20', 'GET', undefined, 2);
      assert.equal(found.status, 200); target = found.body.user;
      assert.equal(target.email, 'fixture1@rmutp.ac.th');
      assert.deepEqual(Object.keys(target).sort(), ['email', 'id', 'name', 'organizations', 'role', 'verified']);
      assert.equal((await f.request('/admin/users?email=fixture', 'GET', undefined, 2)).status, 400);
      assert.equal((await f.request('/admin/users?email=absent@rmutp.ac.th', 'GET', undefined, 2)).status, 404);
    });
    await t.test('a grant changes only the target, records the approver and invalidates its prior sessions', async () => {
      const beforeSession = f.sessions[1].token;
      const granted = await f.request(`/admin/users/${target.id}/memberships`, 'PUT', input([org.id]), 2);
      assert.equal(granted.status, 200); assert.equal(granted.body.user.role, 'department');
      assert.equal(granted.body.user.organizations[0].approvedBy, f.sessions[2].user.id);
      assert.equal((await currentSession({ headers: { authorization: `Bearer ${beforeSession}` } }, f.db)).status, 401);
      const [[admin]] = await f.db.execute('SELECT role FROM unicommu.users WHERE id=?', [f.sessions[2].user.id]);
      assert.equal(admin.role, 'admin');
      f.sessions[1] = await createSession(f.db, { id: target.id, display_name: target.name, role: 'department' });
      const published = await f.request('/announcements', 'POST', { body: 'ประกาศเพื่อทดสอบสิทธิ์', clientRequestId: randomUUID(), facultyIds: [faculty.id] }, 1);
      assert.equal(published.status, 201);
      assert.equal(published.body.item.faculties.length, 1);
      assert.equal(published.body.item.author.id, target.id);
      assert.equal((await f.request('/admin/catalog', 'GET', undefined, 1)).status, 403);
    });
    await t.test('malformed input, admin targets and stale edits cannot alter permissions', async () => {
      assert.equal((await f.request(`/admin/users/${target.id}/memberships`, 'PUT', { ...input([org.id], [org.id]), role: 'admin' }, 2)).status, 400);
      assert.equal((await f.request(`/admin/users/${target.id}/memberships`, 'PUT', input([randomUUID()], [org.id]), 2)).status, 400);
      assert.equal((await f.request(`/admin/users/${target.id}/memberships`, 'PUT', input([]), 2)).status, 409);
      assert.equal((await f.request(`/admin/users/${f.sessions[2].user.id}/memberships`, 'PUT', input([]), 2)).status, 403);
      assert.equal((await f.request(`/admin/users/${target.id}/memberships`, 'PUT', input([org.id, org.id], [org.id]), 2)).status, 400);
      await f.db.execute('UPDATE unicommu.users SET email_verified_at=NULL WHERE id=?', [target.id]);
      assert.equal((await f.request(`/admin/users/${target.id}/memberships`, 'PUT', input([], [org.id]), 2)).status, 409);
      await f.db.execute('UPDATE unicommu.users SET email_verified_at=CURRENT_TIMESTAMP WHERE id=?', [target.id]);
    });
    await t.test('membership changes roll back if writing the audit fails', async () => {
      const broken = { ...f.db, transaction: work => f.db.transaction(tx => work({ ...tx, execute: (sql, values) => {
        if (sql.includes('INSERT INTO unicommu.admin_audit_log')) throw new Error('Audit storage unavailable');
        return tx.execute(sql, values);
      } })) };
      await assert.rejects(replaceMemberships(broken, f.sessions[2].user, target.id, [], [org.id]));
      const [[stillMember]] = await f.db.execute('SELECT count(*) AS count FROM unicommu.organization_members WHERE user_id=?', [target.id]);
      assert.equal(Number(stillMember.count), 1);
      assert.equal((await currentSession({ headers: { authorization: `Bearer ${f.sessions[1].token}` } }, f.db)).status, 200);
    });
    await t.test('unrelated organizations cannot be assigned; former members cannot publish announcements', async () => {
      assert.equal((await f.request(`/admin/users/${target.id}/memberships`, 'PUT', input([org.id, anotherOrg.id], [org.id]), 2)).status, 400);
      const revoked = await f.request(`/admin/users/${target.id}/memberships`, 'PUT', input([], [org.id]), 2);
      assert.equal(revoked.body.user.role, 'student'); assert.deepEqual(revoked.body.user.organizations, []);
      f.sessions[1] = await createSession(f.db, { id: target.id, display_name: target.name, role: 'student' });
      assert.equal((await f.request('/announcements', 'POST', { body: 'ประกาศหลังถอนสิทธิ์', clientRequestId: randomUUID(), facultyIds: [faculty.id] }, 1)).status, 403);
      const [audits] = await f.db.execute("SELECT * FROM unicommu.admin_audit_log WHERE action='memberships.replace'");
      assert.equal(audits.length, 2);
      assert.ok(audits.every(row => String(row.actor_id) === f.sessions[2].user.id));
    });
    await t.test('audit records are inaccessible to browser database roles', async () => {
      await f.pg.exec('SET ROLE anon');
      await assert.rejects(f.pg.query('SELECT * FROM unicommu.admin_audit_log'));
      await f.pg.exec('RESET ROLE');
    });
  } finally { await f.close(); }
});

test('bootstrap promotes only the first verified administrator, revokes its session and is idempotent', async () => {
  const f = await communityFixture();
  try {
    await f.db.execute("UPDATE unicommu.users SET role='student'");
    await f.db.execute('UPDATE unicommu.users SET email_verified_at=NULL WHERE id=1');
    await assert.rejects(bootstrapAdmin(f.db, 'fixture0@rmutp.ac.th'), /verify its email/);
    await assert.rejects(bootstrapAdmin(f.db, 'outside@gmail.com'), /university email/);
    await f.db.execute('UPDATE unicommu.users SET email_verified_at=CURRENT_TIMESTAMP WHERE id=1');
    const admin = await bootstrapAdmin(f.db, ' FIXTURE0@RMUTP.AC.TH ');
    assert.equal(admin.changed, true); assert.equal(admin.role, 'admin');
    assert.equal((await currentSession({ headers: { authorization: `Bearer ${f.sessions[0].token}` } }, f.db)).status, 401);
    assert.equal((await bootstrapAdmin(f.db, 'fixture0@rmutp.ac.th')).changed, false);
    await assert.rejects(bootstrapAdmin(f.db, 'fixture1@rmutp.ac.th'), /administrator already exists/);
    const [records] = await f.db.execute("SELECT * FROM unicommu.admin_audit_log WHERE action='admin.bootstrap'");
    assert.equal(records.length, 1);
    assert.equal(JSON.parse(records[0].after_state).role, 'admin');
  } finally { await f.close(); }
});
