import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {communityFixture} from './helpers/community-fixture.mjs';
import {CLUB_ID} from '../src/community/campus.mjs';
import {createPost} from '../src/community/repository.mjs';
import {parsePost} from '../src/community/validation.mjs';
import {createSession} from '../src/auth/session.mjs';

test('administrators manage roles and read community content; only approved club staff publish announcements',async()=>{
  const f=await communityFixture();
  try{
    const admin=f.sessions[2].user,club=f.sessions[1].user;
    const post=(await f.request('/posts','POST',{body:'Student post',clientRequestId:randomUUID()})).body.item;
    const comment=(await f.request(`/posts/${post.id}/comments`,'POST',{body:'Student comment',clientRequestId:randomUUID()})).body;
    const faculty=(await f.request('/catalog')).body.faculties[0].id;
    const announcement={body:'Announcement from authorized staff',clientRequestId:randomUUID(),facultyIds:[faculty]};
    // A retained membership from before a promotion must not turn admin into club.
    await f.db.execute('INSERT INTO unicommu.organization_members(organization_id,user_id,approved_by) VALUES (?,?,?)',[CLUB_ID,admin.id,admin.id]);
    const catalog=(await f.request('/catalog','GET',undefined,2)).body;
    assert.equal(catalog.canClassify,false);assert.equal(catalog.readOnly,true);
    for(const path of ['/posts','/announcements',`/posts/${post.id}`,`/posts/${post.id}/comments`,'/notifications','/admin/members'])
      assert.equal((await f.request(path,'GET',undefined,2)).status,200);
    const mutations=[
      ['/posts','POST',{body:'Admin post',clientRequestId:randomUUID()}],
      ['/announcements','POST',announcement],
      [`/posts/${post.id}`,'DELETE',{}],
      [`/posts/${post.id}/notifications`,'PUT',{enabled:false}],
      [`/posts/${post.id}/like`,'PUT',{}],[`/posts/${post.id}/like`,'DELETE',{}],
      [`/posts/${post.id}/bookmark`,'PUT',{}],[`/posts/${post.id}/bookmark`,'DELETE',{}],
      [`/posts/${post.id}/report`,'PUT',{}],
      [`/posts/${post.id}/comments`,'POST',{body:'Admin comment',clientRequestId:randomUUID()}],
      [`/comments/${comment.id}/like`,'PUT',{}],['/media','POST',{base64:'invalid'}],
    ];
    for(const [path,method,body] of mutations){const result=await f.request(path,method,body,2);assert.equal(result.status,403,path);assert.equal(result.body.error,'community_read_only',path);}
    await assert.rejects(createPost(f.db,{id:admin.id,role:'department'},parsePost(announcement,{announcement:true}),{}),/organization_permission_required/);
    assert.deepEqual((await f.request('/announcements')).body.items,[]);
    // The administrative permission route stays available.
    const granted=await f.request(`/admin/users/${club.id}/permissions`,'PUT',{role:'department',organizationIds:[],expectedRole:'student',expectedOrganizationIds:[]},2);
    assert.equal(granted.status,200);assert.equal(granted.body.user.role,'department');
    f.sessions[1]=await createSession(f.db,{id:club.id,display_name:club.name,role:'department'});
    assert.equal((await f.request('/catalog','GET',undefined,1)).body.canClassify,true);
    assert.equal((await f.request('/catalog','GET',undefined,1)).body.readOnly,false);
    const published=await f.request('/announcements','POST',announcement,1);
    assert.equal(published.status,201);
    assert.equal((await f.request('/announcements','GET',undefined,2)).body.items[0].id,published.body.item.id);
    const inbox=(await f.request('/notifications','GET',undefined,2)).body;
    assert.equal(inbox.unreadCount,1);
    assert.equal((await f.request(`/notifications/${inbox.items[0].id}/read`,'PUT',{},2)).body.unreadCount,0);
    assert.equal((await f.request('/notifications/read','PUT',{},2)).status,200);
    assert.equal((await f.request('/admin/members','GET',undefined,1)).status,403);
    assert.equal((await f.request(`/posts/${post.id}/like`,'PUT',{},0)).status,200);
  }finally{await f.close();}
});
