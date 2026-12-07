import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { communityFixture } from './helpers/community-fixture.mjs';
import { createSession } from '../src/auth/session.mjs';
import { createPost } from '../src/community/repository.mjs';
import { parsePost } from '../src/community/validation.mjs';

async function fixture() {
  const f = await communityFixture();
  const publisher = f.sessions[1].user;
  const granted = await f.request(`/admin/users/${publisher.id}/permissions`, 'PUT', {
    role: 'department', organizationIds: [], expectedRole: 'student', expectedOrganizationIds: [],
  }, 2);
  assert.equal(granted.status, 200);
  f.sessions[1] = await createSession(f.db, { id: publisher.id, display_name: 'Announcement publisher', role: 'department' });
  const { faculties, programs } = (await f.request('/catalog')).body;
  const publish = (body, fields = {}, user = 1) => f.request('/announcements', 'POST', {
    body, category: 'เรื่องเรียน', clientRequestId: randomUUID(), ...fields,
  }, user);
  const inbox = async user => (await f.request('/notifications', 'GET', undefined, user)).body;
  return { ...f, faculties, programs, publish, inbox };
}

test('verified publishers create their own announcements and send one event per verified account', async t => {
  const f = await fixture();
  let announcement;
  const facultyIds = f.faculties.map(faculty => faculty.id);
  const programIds = f.programs.slice(0, 2).map(program => program.id);
  const request = { facultyIds, programIds, clientRequestId: randomUUID() };
  const body = 'ประกาศทดสอบจากอาจารย์ #เรียน';
  try {
    const student = await f.request('/posts', 'POST', { body: 'โพสต์นักศึกษา', clientRequestId: randomUUID() });
    assert.equal(student.status, 201);
    const studentId = student.body.item.id;
    await f.db.execute("INSERT INTO unicommu.users(email,display_name,password_hash,role) VALUES ('unverified@rmutp.ac.th','Not verified','invalid','student')");
    await t.test('only approved publishers may create announcements and the old post conversion is unavailable', async () => {
      assert.equal((await f.publish(body, request, 0)).status, 403);
      assert.equal((await f.publish(body, request, 2)).body.error, 'community_read_only');
      assert.equal((await f.request(`/posts/${studentId}/labels`, 'PUT', request, 1)).status, 404);
      assert.equal((await f.request(`/posts/${studentId}`)).body.item.announcement, null);
      assert.deepEqual((await f.request('/announcements')).body.items, []);
    });
    await t.test('publication appears in both lists with the selected faculties and programs', async () => {
      const result = await f.publish(body, request);
      assert.equal(result.status, 201);
      announcement = result.body.item;
      assert.notEqual(announcement.id, studentId);
      assert.equal(announcement.author.id, f.sessions[1].user.id);
      assert.equal(announcement.announcement.publisherId, announcement.author.id);
      assert.deepEqual(new Set(announcement.faculties.map(faculty => faculty.id)), new Set(facultyIds));
      assert.deepEqual(new Set(announcement.programs.map(program => program.id)), new Set(programIds));
      assert.deepEqual((await f.request('/announcements')).body.items.map(item => item.id), [announcement.id]);
      assert.deepEqual(new Set((await f.request('/posts')).body.items.map(item => item.id)), new Set([studentId, announcement.id]));
      for (let user = 0; user < 3; user++) {
        const inbox = await f.inbox(user);
        assert.equal(inbox.unreadCount, 1);
        assert.equal(inbox.items[0].kind, 'announcement');
        assert.equal(inbox.items[0].postId, announcement.id);
      }
    });
    await t.test('concurrent reordered retries neither duplicate the post nor rebroadcast it', async () => {
      const reordered = { ...request, facultyIds: [...facultyIds].reverse(), programIds: [...programIds].reverse() };
      const results = await Promise.all([f.publish(body, request), f.publish(body, reordered)]);
      for (const result of results) {
        assert.equal(result.status, 201);
        assert.equal(result.body.item.id, announcement.id);
        assert.equal(result.body.item.announcement.publishedAt, announcement.announcement.publishedAt);
      }
      assert.equal((await f.publish(body, { ...request, programIds: [] })).status, 409);
      const [[count]] = await f.db.execute('SELECT COUNT(*) AS total FROM unicommu.announcement_notifications');
      assert.equal(Number(count.total), 3);
    });
    await t.test('read state is per recipient and mark-all covers ordinary activity too', async () => {
      const own = (await f.inbox(0)).items[0];
      assert.equal((await f.request(`/notifications/${own.id}/read`, 'PUT', {}, 1)).status, 404);
      assert.equal((await f.request(`/notifications/${own.id}/read`, 'PUT', {})).body.unreadCount, 0);
      assert.equal((await f.inbox(1)).unreadCount, 1);
      await f.request(`/posts/${announcement.id}/like`, 'PUT');
      assert.deepEqual(new Set((await f.inbox(1)).items.map(item => item.kind)), new Set(['like', 'announcement']));
      assert.equal((await f.request('/notifications/read', 'PUT', {}, 1)).body.unreadCount, 0);
      assert.equal((await f.inbox(2)).unreadCount, 1);
    });
    await t.test('deletion by the publisher removes the announcement and related notifications', async () => {
      assert.equal((await f.request(`/posts/${announcement.id}`, 'DELETE', {}, 1)).status, 200);
      assert.deepEqual((await f.request('/announcements')).body.items, []);
      assert.equal((await f.inbox(2)).unreadCount, 0);
      assert.equal((await f.request(`/posts/${studentId}`)).status, 200);
    });
    await t.test('a failure writing notifications rolls back the entire new post', async () => {
      const input = parsePost({ body: 'Atomic publication', ...request, clientRequestId: randomUUID() }, { announcement: true });
      const broken = { ...f.db, transaction: work => f.db.transaction(tx => work({
        ...tx,
        execute(sql, values) {
          if (sql.includes('INSERT INTO unicommu.announcement_notifications')) throw new Error('Notification insert failed');
          return tx.execute(sql, values);
        },
      })) };
      await assert.rejects(createPost(broken, f.sessions[1].user, input, {}), /Notification insert failed/);
      assert.deepEqual((await f.request('/announcements')).body.items, []);
      assert.deepEqual((await f.request('/posts')).body.items.map(item => item.id), [studentId]);
    });
    await t.test('announcement rows and notifications are inaccessible to browser database roles', async () => {
      for (const role of ['anon', 'authenticated']) {
        await f.pg.exec(`SET ROLE ${role}`);
        for (const table of ['post_announcements', 'announcement_notifications']) {
          await assert.rejects(f.pg.query(`SELECT * FROM unicommu.${table}`));
        }
        await f.pg.exec('RESET ROLE');
      }
    });
  } finally { await f.close(); }
});

test('announcement filters and pagination include general announcements in every faculty view', async () => {
  const f = await fixture();
  try {
    const [science] = f.faculties;
    const fixtures = [
      ['เรื่องเรียนสำหรับสองสาขา', { programIds: f.programs.slice(0, 2).map(p => p.id) }],
      ['กิจกรรมเฉพาะคณะ', { category: 'กิจกรรม', facultyIds: [science.id] }],
      ['เรื่องเรียนของคณะ #ข้อสอบ', { facultyIds: [science.id] }],
      ['ประกาศทั่วไป', {}],
    ];
    const ids = [];
    for (const [body, fields] of fixtures) {
      const result = await f.publish(body, fields);
      assert.equal(result.status, 201);
      ids.push(result.body.item.id);
    }
    const [first, second, third, general] = ids;
    const byProgram = await f.request(`/announcements?programId=${f.programs[0].id}`);
    assert.deepEqual(byProgram.body.items.map(item => item.id), [first]);
    await f.db.execute("UPDATE unicommu.post_announcements SET published_at='2026-12-04T10:00:00Z'");
    await f.db.execute("UPDATE unicommu.post_announcements SET published_at='2026-12-01T10:00:00Z' WHERE post_id=?", [second]);
    const learning = encodeURIComponent('เรื่องเรียน');
    const list = async query => (await f.request(`/announcements?${query}`)).body.items.map(item => item.id);
    assert.deepEqual(new Set(await list(`category=${learning}`)), new Set([first, third, general]));
    assert.deepEqual(new Set(await list(`facultyId=${randomUUID()}&category=${learning}`)), new Set([general]));
    assert.deepEqual(new Set(await list(`facultyId=${science.id}&category=${learning}`)), new Set([first, third, general]));
    assert.equal((await list('since=2026-12-04T00%3A00%3A00.000Z')).length, 3);
    assert.deepEqual(await list(`q=${encodeURIComponent('ข้อสอบ')}`), [third]);
    const seen = [];
    let cursor = '';
    do {
      const page = (await f.request(`/announcements?limit=1${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`)).body;
      seen.push(...page.items.map(item => item.id));
      cursor = page.nextCursor;
    } while (cursor);
    assert.equal(seen.length, 4);
    assert.equal(new Set(seen).size, 4);
    assert.equal(seen.at(-1), second);
    for (const filter of ['category=invalid', 'facultyId=bad', 'programId=bad', 'since=yesterday', 'since=2026-02-30T00%3A00%3A00.000Z', 'limit=31', 'cursor=bad']) {
      assert.equal((await f.request(`/announcements?${filter}`)).status, 400);
    }
  } finally { await f.close(); }
});

test('previously pinned posts stay in the feed and disappear from the announcement list and inbox', async () => {
  const f = await fixture();
  try {
    const post = (await f.request('/posts', 'POST', { body: 'Previously published post', clientRequestId: randomUUID() })).body.item;
    const publisher = f.sessions[1].user.id;
    await f.db.execute('INSERT INTO unicommu.post_announcements(post_id,published_by) VALUES (?,?)', [post.id, publisher]);
    const notificationId = randomUUID();
    await f.db.execute('INSERT INTO unicommu.announcement_notifications(id,recipient_id,post_id) VALUES (?,?,?)', [notificationId, f.sessions[0].user.id, post.id]);
    assert.deepEqual((await f.request('/announcements')).body.items, []);
    assert.equal((await f.request('/posts')).body.items[0].id, post.id);
    const { item } = (await f.request(`/posts/${post.id}`)).body;
    assert.equal(item.author.id, f.sessions[0].user.id);
    assert.equal(item.announcement, null);
    assert.equal((await f.inbox(0)).unreadCount, 0);
    assert.deepEqual((await f.inbox(0)).items, []);
    assert.equal((await f.request(`/notifications/${notificationId}/read`, 'PUT', {})).status, 404);
  } finally { await f.close(); }
});

test('the announcement count covers the whole inbox and reading a page leaves other events untouched', async () => {
  const f = await fixture();
  try {
    for (let i = 1; i <= 31; i++) {
      assert.equal((await f.publish(`Test announcement ${i}`)).status, 201);
    }
    const ordinary = (await f.request('/posts', 'POST', { body: 'Student post', clientRequestId: randomUUID() })).body.item;
    await f.request(`/posts/${ordinary.id}/like`, 'PUT', undefined, 1);
    const inbox = await f.inbox(0);
    assert.equal(inbox.items.length, 30);
    assert.equal(inbox.unreadAnnouncementCount, 31);
    assert.equal(inbox.unreadCount, 32);
    assert.equal(inbox.latestUnreadAnnouncementId, inbox.items.find(item => item.kind === 'announcement').id);

    const visible = (await f.request('/announcements?limit=5')).body.items;
    assert.equal(visible.length, 5);
    assert.ok(visible.every(item => item.announcement.unread));
    const newer = (await f.publish('Published during the visit')).body.item;
    const payload = { postIds: [...visible.map(item => item.id), ordinary.id] };
    const route = '/notifications/announcements/read';
    for (let retry = 0; retry < 2; retry++) {
      const read = await f.request(route, 'PUT', payload);
      assert.equal(read.status, 200);
      assert.equal(read.body.unreadAnnouncementCount, 27);
      assert.equal(read.body.unreadCount, 28);
    }
    assert.equal((await f.request(`/posts/${visible[0].id}`)).body.item.announcement.unread, false);
    assert.equal((await f.request(`/posts/${newer.id}`)).body.item.announcement.unread, true);
    assert.equal((await f.inbox(1)).unreadAnnouncementCount, 32);
    assert.equal((await f.request(route, 'PUT', { postIds: ['bad-id'] })).status, 400);
    assert.equal((await f.request(route, 'PUT', { postIds: [visible[0].id] }, 2)).status, 200);
    const allRead = await f.request('/notifications/read', 'PUT', {});
    assert.equal(allRead.body.unreadAnnouncementCount, 0);
    assert.equal(allRead.body.latestUnreadAnnouncementId, null);
  } finally { await f.close(); }
});
