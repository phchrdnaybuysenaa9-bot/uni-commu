import {test} from 'node:test';
import assert from 'node:assert/strict';
import {communityFixture} from './helpers/community-fixture.mjs';

test('only administrators can list role holders, and the directory never exposes authentication material',async()=>{
  const f=await communityFixture();
  try{
    assert.equal((await f.request('/admin/members')).status,403);
    await f.db.execute("UPDATE unicommu.users SET role='department' WHERE id=?",[f.sessions[1].user.id]);
    assert.equal((await f.request('/admin/members','GET',undefined,1)).status,403);
    const list=await f.request('/admin/members','GET',undefined,2);
    assert.equal(list.status,200);assert.equal(list.body.items.length,2);
    assert.deepEqual(list.body.items.map(u=>u.role),['department','admin']);
    for(const item of list.body.items)assert.deepEqual(Object.keys(item).sort(),['email','id','name','role','verified']);
    await f.db.execute("UPDATE unicommu.users SET role='student' WHERE id=?",[f.sessions[2].user.id]);
    assert.equal((await f.request('/admin/members','GET',undefined,2)).status,403);
  }finally{await f.close();}
});

test('directory filters escape wildcard characters and pagination has no duplicates or omitted members',async()=>{
  const f=await communityFixture();
  try{
    for(let i=0;i<30;i++)await f.db.execute(`INSERT INTO unicommu.users(email,display_name,password_hash,role,email_verified_at)
      VALUES (?,?,?,'department',CURRENT_TIMESTAMP)`,[`roster${i}@rmutp.ac.th`,i===0?'ชื่อ %_ พิเศษ':'สโมทดสอบ','not-a-real-password']);
    const fetch=async query=>(await f.request(`/admin/members${query}`,'GET',undefined,2)).body;
    const first=await fetch('');assert.equal(first.items.length,25);assert.ok(first.nextCursor);
    const second=await fetch(`?after=${first.nextCursor}`);assert.equal(second.items.length,6);assert.equal(second.nextCursor,null);
    assert.equal(new Set([...first.items,...second.items].map(u=>u.id)).size,31);
    assert.equal((await fetch('?role=admin')).items.length,1);
    assert.equal((await fetch('?role=department&limit=50')).items.length,30);
    assert.equal((await fetch(`?q=${encodeURIComponent('%_')}`)).items.length,1);
    assert.equal((await fetch('?q=ROSTER12%40RMUTP.AC.TH')).items[0].email,'roster12@rmutp.ac.th');
    assert.deepEqual((await fetch('?q=unmatched')).items,[]);
    for(const query of ['?role=student','?role=owner','?after=-1','?after=9999999999999999999','?limit=0','?limit=51','?limit=1%20OR%201=1',`?q=${'a'.repeat(121)}`])
      assert.equal((await f.request(`/admin/members${query}`,'GET',undefined,2)).status,400);
    // Removing club authority through the real save route removes its entry, not its account.
    const target=first.items.find(u=>u.role==='department');
    const user=(await f.request(`/admin/users?email=${encodeURIComponent(target.email)}`,'GET',undefined,2)).body.user;
    assert.equal((await f.request(`/admin/users/${target.id}/permissions`,'PUT',{
      role:'student',organizationIds:[],expectedRole:user.role,expectedOrganizationIds:user.organizations.map(o=>o.id),
    },2)).status,200);
    assert.deepEqual((await fetch(`?q=${encodeURIComponent(target.email)}`)).items,[]);
    assert.equal((await f.request(`/admin/users?email=${encodeURIComponent(target.email)}`,'GET',undefined,2)).body.user.role,'student');
  }finally{await f.close();}
});
