import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { setPostReportReviewed } from '../src/admin/post-reports.mjs';
import { createSession } from '../src/auth/session.mjs';
import { communityFixture } from './helpers/community-fixture.mjs';

test('reports stay private, support one report per account, and move between review queues', async () => {
  const f = await communityFixture();
  try {
    const create = async body => (await f.request('/posts', 'POST', { body, clientRequestId: randomUUID() })).body.item;
    const post = await create('โพสต์สำหรับทดสอบรายงาน');
    const reportPath = `/posts/${post.id}/report`;
    assert.equal((await f.request(reportPath, 'PUT', { reason: 'spam' })).status, 403);
    assert.equal((await f.request(reportPath, 'PUT', { reason: 'invalid' }, 1)).status, 400);
    assert.equal((await f.request(reportPath, 'PUT', { reason: 'other', detail: 'x'.repeat(501) }, 1)).status, 400);
    assert.equal((await f.request('/admin/reports')).status, 403);
    assert.equal((await f.request('/admin/reports?status=invalid', 'GET', undefined, 2)).status, 400);
    assert.equal((await f.request('/admin/reports?cursor=bad', 'GET', undefined, 2)).status, 400);

    const detail = '  ข้อความประกอบการรายงาน  ';
    const saved = await f.request(reportPath, 'PUT', { reason: 'other', detail }, 1);
    assert.equal(saved.status, 200);
    assert.equal(saved.body.item.reported, true);
    assert.equal((await f.request(reportPath, 'PUT', { reason: 'spam' }, 1)).status, 200);
    assert.equal((await f.request(`/posts/${post.id}`)).body.item.reported, false);
    assert.equal((await f.request(`/posts/${post.id}`, 'GET', undefined, 1)).body.item.reported, true);

    const queue = async (status = 'pending') => (await f.request(`/admin/reports?status=${status}`, 'GET', undefined, 2)).body.items;
    const pending = await queue();
    assert.equal(pending.length, 1);
    const [report] = pending;
    assert.equal(report.postId, post.id);
    assert.equal(report.reason, 'other');
    assert.equal(report.detail, detail.trim());
    assert.equal(report.reviewedAt, null);
    assert.equal(report.title, post.title);
    assert.equal(Object.hasOwn(report, 'userId'), false);

    const edit = `/admin/reports/${report.id}`;
    assert.equal((await f.request(edit, 'PUT', { reviewed: true }, 1)).status, 403);
    assert.equal((await f.request(edit, 'PUT', { reviewed: 'true' }, 2)).status, 400);
    const broken = {
      ...f.db,
      transaction: work => f.db.transaction(tx => work({
        ...tx,
        execute(sql, values) {
          if (sql.startsWith('INSERT INTO unicommu.admin_audit_log')) throw new Error('Audit unavailable');
          return tx.execute(sql, values);
        },
      })),
    };
    await assert.rejects(setPostReportReviewed(broken, f.sessions[2].user.id, report.id, true), /Audit unavailable/);
    assert.equal((await queue()).length, 1);
    for (let retry = 0; retry < 2; retry++) {
      assert.deepEqual((await f.request(edit, 'PUT', { reviewed: true }, 2)).body, { id: report.id, reviewed: true });
    }
    assert.deepEqual(await queue(), []);
    assert.ok((await queue('reviewed'))[0].reviewedAt);
    assert.equal((await f.request(`/posts/${post.id}`)).status, 200);
    const [audits] = await f.db.execute("SELECT id FROM unicommu.admin_audit_log WHERE action='report.review' AND target_id=?", [report.id]);
    assert.equal(audits.length, 1);
    assert.equal((await f.request(edit, 'PUT', { reviewed: false }, 2)).status, 200);
    assert.equal((await queue())[0].reviewedAt, null);
    assert.deepEqual(await queue('reviewed'), []);

    const legacy = await create('โพสต์ที่ถูกรายงานก่อนเพิ่มเหตุผล');
    await f.db.execute('INSERT INTO unicommu.post_reports (post_id,user_id) VALUES (?,?)', [legacy.id, f.sessions[1].user.id]);
    assert.equal((await f.request(`/posts/${legacy.id}`, 'DELETE')).status, 200);
    const removed = (await queue()).find(item => item.postId === legacy.id);
    assert.equal(removed.reason, null);
    assert.equal(removed.title, null);
    assert.equal(removed.author, null);
    for (const role of ['anon', 'authenticated']) {
      await f.pg.exec(`SET ROLE ${role}`);
      await assert.rejects(f.pg.query('SELECT * FROM unicommu.post_reports'));
      await f.pg.exec('RESET ROLE');
    }
  } finally {
    await f.close();
  }
});

test('eleven distinct reports hide a post from public lists, details, interactions and notifications', async () => {
  const f = await communityFixture();
  try {
    const publisher = f.sessions[0].user;
    const granted = await f.request(`/admin/users/${publisher.id}/permissions`, 'PUT', {
      role: 'department', organizationIds: [], expectedRole: 'student', expectedOrganizationIds: [],
    }, 2);
    assert.equal(granted.status, 200);
    f.sessions[0] = await createSession(f.db, { id: publisher.id, display_name: publisher.name, role: 'department' });
    const reporters = [1];
    for (let i = 0; i < 10; i++) {
      const inserted = await f.pg.query(
        "INSERT INTO unicommu.users(email,display_name,password_hash,role,email_verified_at) VALUES ($1,$2,'invalid','student',CURRENT_TIMESTAMP) RETURNING id,display_name,role",
        [`reporter-${i}@rmutp.ac.th`, `Reporter ${i}`],
      );
      reporters.push(f.sessions.push(await createSession(f.db, inserted.rows[0])) - 1);
    }
    const body = 'ประกาศที่ถูกรายงานเกินสิบครั้ง';
    const post = (await f.request('/announcements', 'POST', { body, clientRequestId: randomUUID() })).body.item;
    const path = `/posts/${post.id}`;
    await f.request(`${path}/bookmark`, 'PUT', {}, 1);
    await f.request(`${path}/like`, 'PUT', {}, 1);
    const comment = (await f.request(`${path}/comments`, 'POST', { body: 'ข้อความ', clientRequestId: randomUUID() }, 1)).body.id;
    const inbox = (await f.request('/notifications')).body;
    const announcementNotice = inbox.items.find(item => item.postId === post.id && item.kind === 'announcement');
    assert.ok(announcementNotice);
    const report = reporter => f.request(`${path}/report`, 'PUT', { reason: 'spam' }, reporter);
    for (const reporter of reporters.slice(0, 10)) {
      assert.equal((await report(reporter)).body.item.reported, true);
    }
    assert.equal((await report(reporters[0])).body.item.reported, true);
    assert.equal((await f.request(path)).status, 200);
    assert.equal((await f.request('/announcements')).body.items[0].id, post.id);
    assert.ok((await f.request('/notifications')).body.unreadCount >= 1);

    const eleventh = reporters.at(-1);
    for (const response of await Promise.all([report(eleventh), report(eleventh)])) {
      assert.deepEqual(response, { status: 200, body: { hidden: true } });
    }
    const [[stored]] = await f.db.execute('SELECT deleted_at,report_hidden_at FROM unicommu.posts WHERE id=?', [post.id]);
    assert.equal(stored.deleted_at, null);
    assert.ok(stored.report_hidden_at);
    const [[count]] = await f.db.execute('SELECT COUNT(*) AS total FROM unicommu.post_reports WHERE post_id=?', [post.id]);
    assert.equal(Number(count.total), 11);

    for (const [url, account] of [
      ['/posts', 1], ['/announcements', 1], ['/posts?mine=1', 0], ['/posts?saved=1', 1],
      [`/posts?q=${encodeURIComponent(body)}`, 1], ['/posts', 2],
    ]) {
      assert.ok((await f.request(url, 'GET', undefined, account)).body.items.every(item => item.id !== post.id));
    }
    assert.equal((await f.request(path, 'GET', undefined, 1)).status, 404);
    assert.equal((await f.request(`${path}/comments`, 'GET', undefined, 1)).status, 404);
    assert.equal((await f.request(`${path}/bookmark`, 'PUT', {}, 1)).status, 404);
    assert.equal((await f.request(`/comments/${comment}/like`, 'PUT', {}, 1)).status, 404);
    const hiddenInbox = (await f.request('/notifications')).body;
    assert.equal(hiddenInbox.unreadCount, 0);
    assert.deepEqual(hiddenInbox.items, []);
    assert.equal((await f.request(`/notifications/${announcementNotice.id}/read`, 'PUT', {})).status, 404);

    const adminPost = await f.request(path, 'GET', undefined, 2);
    assert.equal(adminPost.body.item.hiddenByReports, true);
    assert.equal((await f.request(`${path}/comments`, 'GET', undefined, 2)).body.items[0].id, comment);
    const reports = (await f.request('/admin/reports', 'GET', undefined, 2)).body.items;
    assert.equal(reports.length, 11);
    assert.ok(reports.every(item => item.hiddenByReports));
    assert.equal((await f.request(`/admin/reports/${reports[0].id}`, 'PUT', { reviewed: true }, 2)).status, 200);
    assert.equal((await f.request(path)).status, 404);
  } finally {
    await f.close();
  }
});
