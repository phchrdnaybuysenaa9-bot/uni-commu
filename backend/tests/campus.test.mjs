import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {communityFixture} from './helpers/community-fixture.mjs';
import {CLUB_ID,canClassify} from '../src/community/campus.mjs';
import {adoptCentralClub} from '../src/admin/central-club.mjs';
import {createSession} from '../src/auth/session.mjs';

test('catalog migration never changes memberships; per-account adoption preserves history and only accepts approved club staff',async()=>{
  const f=await communityFixture();
  try{
    const [beforeFaculties]=await f.db.execute('SELECT id,name FROM unicommu.faculties ORDER BY name');
    const approved=f.sessions[0].user.id,bareRole=f.sessions[1].user.id,actor=f.sessions[2].user.id;
    const legacy=randomUUID();
    await f.db.execute("UPDATE unicommu.users SET role='department' WHERE id IN (?,?)",[approved,bareRole]);
    await f.db.execute("INSERT INTO unicommu.organizations(id,name,kind) VALUES (?,?,'student_club')",[legacy,'Former faculty club']);
    await f.db.execute("INSERT INTO unicommu.organization_members(organization_id,user_id,approved_by,approved_at) VALUES (?,?,?,'2026-11-01T10:00:00Z')",[legacy,approved,actor]);
    assert.equal(await canClassify(f.db,approved),false);
    const sql=await readFile(new URL('../../supabase/migrations/20261126120000_north_campus_club.sql',import.meta.url),'utf8');
    await f.pg.exec(sql);await f.pg.exec(sql);
    assert.equal(await canClassify(f.db,approved),false);
    await assert.rejects(adoptCentralClub(f.db,'fixture1@rmutp.ac.th'),/approved_club_account_required/);
    const broken={...f.db,transaction:work=>f.db.transaction(tx=>work({...tx,execute:(sql,values)=>{
      if(sql.includes('INSERT INTO unicommu.admin_audit_log'))throw new Error('Audit unavailable');return tx.execute(sql,values);
    }}))};
    await assert.rejects(adoptCentralClub(broken,'fixture0@rmutp.ac.th'));
    assert.equal(await canClassify(f.db,approved),false);
    assert.equal((await adoptCentralClub(f.db,'fixture0@rmutp.ac.th')).changed,true);
    assert.equal((await adoptCentralClub(f.db,'fixture0@rmutp.ac.th')).changed,false);
    const [members]=await f.db.execute('SELECT organization_id,user_id,approved_by,approved_at FROM unicommu.organization_members');
    assert.equal(members.length,2);assert.ok(members.some(m=>m.organization_id===legacy));
    const central=members.find(m=>m.organization_id===CLUB_ID);
    assert.equal(String(central.user_id),approved);assert.equal(String(central.approved_by),actor);
    assert.equal(new Date(central.approved_at).toISOString(),'2026-11-01T10:00:00.000Z');
    assert.equal(await canClassify(f.db,approved),true);assert.equal(await canClassify(f.db,bareRole),false);
    const [afterFaculties]=await f.db.execute('SELECT id,name FROM unicommu.faculties ORDER BY name');
    assert.deepEqual(afterFaculties,beforeFaculties);
    const [audit]=await f.db.execute("SELECT id FROM unicommu.admin_audit_log WHERE action='club.centralize'");
    assert.equal(audit.length,1);
  }finally{await f.close();}
});

test('out-of-campus faculties and programs cannot leak into selectable catalog or be assigned by a club',async()=>{
  const f=await communityFixture();
  try{
    const faculty=randomUUID(),program=randomUUID(),campus=randomUUID();
    await f.db.execute('INSERT INTO unicommu.faculties(id,name) VALUES (?,?)',[faculty,'คณะนอกศูนย์']);
    await f.db.execute('INSERT INTO unicommu.campuses(id,name) VALUES (?,?)',[campus,'ศูนย์อื่น']);
    await f.db.execute('INSERT INTO unicommu.campus_faculties(campus_id,faculty_id) VALUES (?,?)',[campus,faculty]);
    await f.db.execute('INSERT INTO unicommu.programs(id,faculty_id,name) VALUES (?,?,?)',[program,faculty,'สาขานอกศูนย์']);
    const catalog=(await f.request('/catalog','GET',undefined,2)).body;
    assert.equal(catalog.campuses.length,1);assert.equal(catalog.campuses[0].name,'ศูนย์พระนครเหนือ');
    assert.deepEqual(catalog.faculties.map(f => f.name), ['คณะวิทยาศาสตร์และเทคโนโลยี']);
    assert.deepEqual(catalog.programs.map(p => p.name), [
      'วิทยาการคอมพิวเตอร์', 'วิทยาศาสตร์และเทคโนโลยีสิ่งแวดล้อม',
      'วัสดุศาสตร์อุตสาหกรรม', 'วิทยาการข้อมูลและเทคโนโลยีสารสนเทศ',
    ]);
    assert.equal(catalog.canClassify,false);assert.equal(catalog.readOnly,true);
    assert.ok(catalog.programs.every(p=>p.faculty_id!==faculty));
    assert.ok(catalog.programs.some(p=>p.name==='วิทยาการคอมพิวเตอร์'));
    assert.equal((await f.request('/catalog')).body.canClassify,false);
    await f.request(`/admin/users/${f.sessions[1].user.id}/permissions`,'PUT',{role:'department',organizationIds:[],expectedRole:'student',expectedOrganizationIds:[]},2);
    f.sessions[1]=await createSession(f.db,{id:f.sessions[1].user.id,display_name:'Club fixture',role:'department'});
    const [[engineering]] = await f.db.execute('SELECT id FROM unicommu.faculties WHERE name=?', ['คณะวิศวกรรมศาสตร์']);
    const [[retired]] = await f.db.execute('SELECT id FROM unicommu.programs WHERE name=?', ['สถิติสารสนเทศ']);
    for(const labels of [{facultyIds:[faculty]}, {programIds:[program]}, {facultyIds:[engineering.id]}, {programIds:[retired.id]}])
      assert.equal((await f.request('/announcements','POST',{body:'Campus scope fixture',clientRequestId:randomUUID(),...labels},1)).body.error,'invalid_labels');
    assert.deepEqual((await f.request('/posts')).body.items,[]);
  }finally{await f.close();}
});
