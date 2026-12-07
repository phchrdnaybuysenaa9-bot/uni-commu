import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scrypt, randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { communityFixture } from './helpers/community-fixture.mjs';
import { createSession, currentSession } from '../src/auth/session.mjs';
import { changeAdministrator, createAdminReauthentication } from '../src/admin/administrators.mjs';

const password = 'Only for isolated admin tests';
const salt = Buffer.alloc(16, 9);
const derived = await promisify(scrypt)(password, salt, 32, { N:32768, r:8, p:3, maxmem:64*1024*1024 });
const encoded = `scrypt$32768$8$3$${salt.toString('hex')}$${derived.toString('hex')}`;
const change = (enabled, expectedRole, secret = password) => ({ enabled, expectedRole, password:secret });

test('administrators are granted and revoked through authenticated, reauthenticated API requests', async t => {
  const f=await communityFixture();
  const role = async id => (await f.db.execute('SELECT role FROM unicommu.users WHERE id=?',[id]))[0][0].role;
  const endpoint = id => `/admin/users/${id}/administrator`;
  try {
    await f.db.execute('UPDATE unicommu.users SET password_hash=?',[encoded]);
    await t.test('students cannot promote themselves or others, even with correct credentials', async()=>{
      const rejected=await f.request(endpoint(f.sessions[0].user.id),'PUT',change(true,'student'),0);
      assert.equal(rejected.status,403); assert.equal(await role(f.sessions[0].user.id),'student');
    });
    await t.test('missing or wrong actor password, invalid flags and unverified target make no changes', async()=>{
      const target=f.sessions[1].user.id;
      for(const [payload,status] of [[{enabled:true,expectedRole:'student'},400],[change(true,'student','incorrect'),401],[{...change(true,'student'),enabled:'true'},400],[{...change(true,'student'),role:'admin'},400]]) {
        assert.equal((await f.request(endpoint(target),'PUT',payload,2)).status,status);
        assert.equal(await role(target),'student');
      }
      await f.db.execute('UPDATE unicommu.users SET email_verified_at=NULL WHERE id=?',[target]);
      assert.equal((await f.request(endpoint(target),'PUT',change(true,'student'),2)).status,409);
      await f.db.execute('UPDATE unicommu.users SET email_verified_at=CURRENT_TIMESTAMP WHERE id=?',[target]);
      assert.equal((await currentSession({headers:{authorization:`Bearer ${f.sessions[1].token}`}},f.db)).status,200);
    });
    await t.test('audit failure rolls back role change and session revocation', async()=>{
      const target=f.sessions[0].user.id;
      const broken={...f.db,transaction:work=>f.db.transaction(tx=>work({...tx,execute:(sql,values)=>{
        if(sql.includes('INSERT INTO unicommu.admin_audit_log'))throw new Error('Audit unavailable');
        return tx.execute(sql,values);
      }}))};
      await assert.rejects(changeAdministrator(broken,f.sessions[2].user,target,change(true,'student')));
      assert.equal(await role(target),'student');
      assert.equal((await currentSession({headers:{authorization:`Bearer ${f.sessions[0].token}`}},f.db)).status,200);
    });
    await t.test('administrator permission is rechecked under lock after password verification',async()=>{
      const actor=f.sessions[2].user, target=f.sessions[0].user.id;
      const changedActor={...f.db,transaction:async work=>{
        await f.db.execute("UPDATE unicommu.users SET role='student' WHERE id=?",[actor.id]);
        return f.db.transaction(work);
      }};
      await assert.rejects(changeAdministrator(changedActor,actor,target,change(true,'student')),error=>error.publicError==='admin_required');
      assert.equal(await role(target),'student');
      await f.db.execute("UPDATE unicommu.users SET role='admin' WHERE id=?",[actor.id]);
    });
    await t.test('promotion returns no credentials and revokes target sessions; demotion restores club membership',async()=>{
      const target=f.sessions[1].user.id, faculty=randomUUID(), org=randomUUID();
      await f.db.execute('INSERT INTO unicommu.faculties(id,name) VALUES (?,?)',[faculty,'คณะทดสอบ']);
      await f.db.execute("INSERT INTO unicommu.organizations(id,name,kind) VALUES (?,?,'student_club')",[org,'สโมทดสอบ']);
      await f.db.execute('INSERT INTO unicommu.organization_faculties(organization_id,faculty_id) VALUES (?,?)',[org,faculty]);
      await f.db.execute('INSERT INTO unicommu.organization_members(organization_id,user_id,approved_by) VALUES (?,?,?)',[org,target,f.sessions[2].user.id]);
      await f.db.execute("UPDATE unicommu.users SET role='department' WHERE id=?",[target]);
      const promoted=await f.request(endpoint(target),'PUT',change(true,'department'),2);
      assert.equal(promoted.status,200); assert.equal(promoted.body.user.role,'admin');
      assert.equal(promoted.body.user.organizations[0].id,org);
      assert.deepEqual(Object.keys(promoted.body.user).sort(),['email','id','name','organizations','role','verified']);
      assert.equal((await currentSession({headers:{authorization:`Bearer ${f.sessions[1].token}`}},f.db)).status,401);
      assert.equal((await f.request(endpoint(target),'PUT',change(false,'department'),2)).body.error,'admin_role_conflict');
      const demoted=await f.request(endpoint(target),'PUT',change(false,'admin'),2);
      assert.equal(demoted.status,200); assert.equal(demoted.body.user.role,'department');
      assert.equal(demoted.body.user.organizations[0].id,org);
      const [audit]=await f.db.execute("SELECT * FROM unicommu.admin_audit_log WHERE action IN ('administrator.grant','administrator.revoke')");
      assert.equal(audit.length,2); assert.ok(audit.every(row=>String(row.actor_id)===f.sessions[2].user.id));
      assert.ok(!JSON.stringify(audit).includes(password)); assert.ok(!JSON.stringify(audit).includes(encoded));
    });
    await t.test('concurrent attempts to revoke each other leave an administrator; self-removal and the final removal are refused',async()=>{
      const first=f.sessions[0].user.id, second=f.sessions[2].user.id;
      assert.equal((await f.request(endpoint(first),'PUT',change(true,'student'),2)).status,200);
      f.sessions[0]=await createSession(f.db,{id:first,display_name:'Admin test',role:'admin'});
      assert.equal((await f.request(endpoint(second),'PUT',change(false,'admin'),2)).body.error,'admin_self_change_forbidden');
      const results=await Promise.all([
        f.request(endpoint(first),'PUT',change(false,'admin'),2),
        f.request(endpoint(second),'PUT',change(false,'admin'),0),
      ]);
      assert.equal(results.filter(result=>result.status===200).length,1);
      const [admins]=await f.db.execute("SELECT id FROM unicommu.users WHERE role='admin'");
      assert.equal(admins.length,1);
      const remaining=f.sessions.findIndex(session=>session.user.id===String(admins[0].id));
      assert.equal((await f.request(endpoint(String(admins[0].id)),'PUT',change(false,'admin'),remaining)).body.error,'last_admin_required');
    });
  } finally { await f.close(); }
});

test('reauthentication limits repeated wrong passwords and permits retry after the window',async()=>{
  const f=await communityFixture();
  let time=1000;
  const reauthenticate=createAdminReauthentication({now:()=>time});
  try {
    await f.db.execute('UPDATE unicommu.users SET password_hash=? WHERE id=?',[encoded,f.sessions[2].user.id]);
    for(let count=0;count<5;count++) await assert.rejects(reauthenticate(f.db,f.sessions[2].user,'wrong'),error=>error.publicError==='admin_reauthentication_failed');
    await assert.rejects(reauthenticate(f.db,f.sessions[2].user,password),error=>error.publicError==='admin_change_rate_limited');
    time+=15*60*1000+1;
    assert.equal(await reauthenticate(f.db,f.sessions[2].user,password),encoded);
  } finally {await f.close();}
});
