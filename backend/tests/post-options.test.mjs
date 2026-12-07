import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { communityFixture } from './helpers/community-fixture.mjs';

test('post owner menu enforces ownership, persists mute and delivers in-app activity', async (t) => {
  const fixture = await communityFixture();
  const { request } = fixture;
  t.after(() => fixture.close());
  const created = await request('/posts', 'POST', {
    body: 'Owned post',
    clientRequestId: randomUUID(),
  });
  assert.equal(created.status, 201);
  const id = created.body.item.id;
  await t.test(
    'only the author can mute or delete, including when names match',
    async () => {
      assert.equal(created.body.item.notificationsEnabled, true);
      for (const user of [1, 2]) {
        assert.equal(
          (await request(`/posts/${id}`, 'DELETE', undefined, user)).status,
          403,
        );
        assert.equal(
          (
            await request(
              `/posts/${id}/notifications`,
              'PUT',
              { enabled: false },
              user,
            )
          ).status,
          403,
        );
      }
      assert.equal((await request(`/posts/${id}`)).status, 200);
      assert.equal(
        (
          await request(`/posts/${id}/notifications`, 'PUT', {
            enabled: 'false',
          })
        ).status,
        400,
      );
    },
  );
  let notificationId;
  await t.test(
    'a repeated like emits one notification and recipients cannot read each others notifications',
    async () => {
      await request(`/posts/${id}/like`, 'PUT', undefined, 1);
      await request(`/posts/${id}/like`, 'PUT', undefined, 1);
      const owner = await request('/notifications');
      assert.equal(owner.body.items.length, 1);
      assert.equal(owner.body.unreadCount, 1);
      notificationId = owner.body.items[0].id;
      assert.equal(owner.body.items[0].kind, 'like');
      assert.equal(
        (await request('/notifications', 'GET', undefined, 1)).body.items
          .length,
        0,
      );
      assert.equal(
        (
          await request(
            `/notifications/${notificationId}/read`,
            'PUT',
            undefined,
            1,
          )
        ).status,
        404,
      );
      assert.equal(
        (await request(`/notifications/${notificationId}/read`, 'PUT')).body
          .unreadCount,
        0,
      );
    },
  );
  await t.test(
    'muting survives reads and prevents new notifications without removing older ones',
    async () => {
      assert.equal(
        (await request(`/posts/${id}/notifications`, 'PUT', { enabled: false }))
          .body.item.notificationsEnabled,
        false,
      );
      assert.equal(
        (await request(`/posts/${id}`)).body.item.notificationsEnabled,
        false,
      );
      await request(
        `/posts/${id}/comments`,
        'POST',
        { body: 'Muted comment', clientRequestId: randomUUID() },
        1,
      );
      assert.equal((await request('/notifications')).body.items.length, 1);
      await request(`/posts/${id}/like`, 'DELETE', undefined, 1);
      await request(`/posts/${id}/like`, 'PUT', undefined, 1);
      assert.equal((await request('/notifications')).body.items.length, 0);
    },
  );
  await t.test(
    'unmuting resumes future comments, retries do not duplicate and self activity is silent',
    async () => {
      await request(`/posts/${id}/notifications`, 'PUT', { enabled: true });
      const comment = { body: 'New comment', clientRequestId: randomUUID() };
      await request(`/posts/${id}/comments`, 'POST', comment, 1);
      await request(`/posts/${id}/comments`, 'POST', comment, 1);
      await request(`/posts/${id}/comments`, 'POST', {
        body: 'My own reply',
        clientRequestId: randomUUID(),
      });
      await request(`/posts/${id}/like`, 'PUT');
      const owner = await request('/notifications');
      assert.equal(owner.body.items.length, 1);
      assert.equal(owner.body.unreadCount, 1);
      assert.equal(owner.body.items[0].preview, 'New comment');
      assert.equal(
        (await request('/notifications/read', 'PUT')).body.unreadCount,
        0,
      );
      assert.equal((await request('/notifications')).body.items[0].read, true);
    },
  );
  await t.test(
    'confirmed deletion hides the post, saves, interactions and its notifications; repeat deletion is safe',
    async () => {
      await request(`/posts/${id}/bookmark`, 'PUT');
      assert.equal((await request(`/posts/${id}`, 'DELETE')).status, 200);
      assert.equal((await request(`/posts/${id}`, 'DELETE')).status, 200);
      assert.equal((await request(`/posts/${id}`)).status, 404);
      assert.equal((await request('/posts')).body.items.length, 0);
      assert.equal((await request('/posts?saved=1')).body.items.length, 0);
      assert.equal((await request(`/posts/${id}/comments`)).status, 404);
      assert.equal(
        (await request(`/posts/${id}/like`, 'PUT', undefined, 1)).status,
        404,
      );
      assert.equal((await request('/notifications')).body.items.length, 0);
      assert.equal((await request('/notifications')).body.unreadCount, 0);
    },
  );
});
