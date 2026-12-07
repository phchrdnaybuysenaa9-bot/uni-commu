import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scrypt,randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { communityFixture } from './helpers/community-fixture.mjs';
import { createSession,currentSession } from '../src/auth/session.mjs';
import { replacePermissions } from '../src/admin/permissions.mjs';
import { CLUB_ID } from '../src/community/campus.mjs';

const password='Only for unified permission tests';
const salt=Buffer.alloc(16,5);
const hash=await promisify(scrypt)(password,salt,32,{N:32768,r:8,p:3,maxmem:64*1024*1024});
const encoded=`scrypt$32768$8$3$${salt.toString('hex')}$${hash.toString('hex')}`;
test('one permission save atomically updates role and organizations without bypassing administrator protections',async t=>{
  const f=await communityFixture();
  const target=f.sessions[1].user.id;
  const user=async id=>(await f.request(`/admin/users?email=fixture${Number(id)-1}@rmutp.ac.th`,'GET',undefined,2)).body.user;
  const input=(before,role,organizationIds=[],secret)=>({role,organizationIds,expectedRole:before.role,expectedOrganizationIds:before.organizations.map(org=>org.id),...(secret?{password:secret}:{})});
  const save=(id,body,actor=2)=>f.request(`/admin/users/${id}/permissions`,'PUT',body,actor);
  let science,other;
  try{
    await f.db.execute('UPDATE unicommu.users SET password_hash=?',[encoded]);
    science={id:CLUB_ID};other={id:randomUUID()};
    await t.test('students cannot use the new route and inconsistent role/scope requests are rejected',async()=>{
      const before=await user(target);
      assert.equal((await save(target,input(before,'admin',[],password),0)).status,403);
      for(const body of [input(before,'department',[other.id]),input(before,'student',[science.id]),{...input(before,'student'),role:'owner'},{...input(before,'department',[science.id]),organizationIds:[science.id,science.id]}])
        assert.equal((await save(target,body)).status,400);
      assert.equal((await user(target)).role,'student');
    });
    await t.test('assigning the central club needs no faculty or organization selection; stale saves cannot overwrite it',async()=>{
      const before=await user(target);
      const result=await save(target,input(before,'department'));
      assert.equal(result.status,200);assert.equal(result.body.user.role,'department');assert.equal(result.body.user.organizations.length,1);
      assert.equal(result.body.user.organizations[0].id,CLUB_ID);
      assert.equal((await save(target,input(before,'student'))).body.error,'permissions_conflict');
      assert.equal((await currentSession({headers:{authorization:`Bearer ${f.sessions[1].token}`}},f.db)).status,401);
    });
    await t.test('promotion requires approver password and preserves existing memberships',async()=>{
      const before=await user(target),ids=before.organizations.map(org=>org.id);
      assert.equal((await save(target,input(before,'admin',ids))).status,400);
      assert.equal((await save(target,input(before,'admin',ids,'incorrect'))).status,401);
      assert.equal((await save(target,input(before,'admin',[],password))).status,400);
      const result=await save(target,input(before,'admin',ids,password));
      assert.equal(result.status,200);assert.equal(result.body.user.role,'admin');assert.equal(result.body.user.organizations.length,1);
    });
    await t.test('forging the expected role cannot skip reauthentication when removing an administrator',async()=>{
      const before=await user(target);
      const forged={...input(before,'student'),expectedRole:'department'};
      assert.equal((await save(target,forged)).body.error,'permissions_conflict');
      assert.equal((await user(target)).role,'admin');
    });
    await t.test('admin to student removes both administrator authority and all club memberships in one save',async()=>{
      const result=await save(target,input(await user(target),'student',[],password));
      assert.equal(result.status,200);assert.equal(result.body.user.role,'student');assert.deepEqual(result.body.user.organizations,[]);
    });
    await t.test('admin to central club replaces role and memberships atomically without choosing faculties',async()=>{
      assert.equal((await save(target,input(await user(target),'admin',[],password))).status,200);
      assert.equal((await save(target,input(await user(target),'department',[randomUUID()],password))).status,400);
      assert.equal((await user(target)).role,'admin');
      const result=await save(target,input(await user(target),'department',[],password));
      assert.equal(result.status,200);assert.equal(result.body.user.role,'department');assert.equal(result.body.user.organizations[0].id,CLUB_ID);
    });
    await t.test('failed audit preserves role, memberships and active target sessions',async()=>{
      const before=await user(target);
      f.sessions[1]=await createSession(f.db,{id:target,display_name:before.name,role:'department'});
      const broken={...f.db,transaction:work=>f.db.transaction(tx=>work({...tx,execute:(sql,values)=>{
        if(sql.includes('INSERT INTO unicommu.admin_audit_log'))throw new Error('Audit unavailable');return tx.execute(sql,values);
      }}))};
      await assert.rejects(replacePermissions(broken,f.sessions[2].user,target,input(before,'admin',[CLUB_ID],password)));
      const after=await user(target);assert.equal(after.role,'department');assert.equal(after.organizations[0].id,CLUB_ID);
      assert.equal((await currentSession({headers:{authorization:`Bearer ${f.sessions[1].token}`}},f.db)).status,200);
    });
    await t.test('concurrent cross-removals and self removal cannot eliminate all administrators',async()=>{
      const first=f.sessions[0].user.id,second=f.sessions[2].user.id;
      assert.equal((await save(first,input(await user(first),'admin',[],password))).status,200);
      f.sessions[0]=await createSession(f.db,{id:first,display_name:'Admin fixture',role:'admin'});
      const beforeFirst=await user(first),beforeSecond=await user(second);
      assert.equal((await save(second,input(beforeSecond,'student',[],password))).body.error,'admin_self_change_forbidden');
      const results=await Promise.all([save(first,input(beforeFirst,'student',[],password),2),save(second,input(beforeSecond,'student',[],password),0)]);
      assert.equal(results.filter(result=>result.status===200).length,1);
      const [admins]=await f.db.execute("SELECT id FROM unicommu.users WHERE role='admin'");assert.equal(admins.length,1);
      const remaining=f.sessions.findIndex(session=>session.user.id===String(admins[0].id));
      assert.equal((await save(String(admins[0].id),{role:'student',organizationIds:[],expectedRole:'admin',expectedOrganizationIds:[],password},remaining)).body.error,'last_admin_required');
      const [audit]=await f.db.execute("SELECT * FROM unicommu.admin_audit_log WHERE action='permissions.replace'");
      assert.ok(audit.length>=6);assert.ok(!JSON.stringify(audit).includes(password));
    });
  }finally{await f.close();}
});
