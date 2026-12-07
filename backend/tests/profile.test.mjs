import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { test } from 'node:test';
import sharp from 'sharp';
import { updateProfile } from '../src/auth/profile.mjs';
import { currentSession, logout } from '../src/auth/session.mjs';
import { communityFixture } from './helpers/community-fixture.mjs';

function profileRequest(data, token) {
  const request = Readable.from([Buffer.from(JSON.stringify(data))]);
  request.headers = {
    'content-type': 'application/json',
    ...(token && { authorization: `Bearer ${token}` }),
  };
  return request;
}

test('profile names persist across session restores and update existing posts for other readers', async () => {
  const f = await communityFixture();
  try {
    const [student, reader] = f.sessions;
    const created = await f.request('/posts', 'POST', { body: 'โพสต์ก่อนแก้ชื่อ', clientRequestId: randomUUID() });
    assert.equal(created.status, 201);
    const route = `/posts/${created.body.item.id}`;
    assert.equal((await f.request(route, 'GET', undefined, 1)).body.item.author.name, student.user.name);

    for (const value of ['  ', null, 'ย'.repeat(101), 'invalid\0name']) {
      const invalid = await updateProfile(profileRequest({ displayName: value }, student.token), f.db);
      assert.equal(invalid.status, 400);
      assert.equal(invalid.body.error, 'invalid_display_name');
    }
    const otherAccount = { displayName: 'ชื่อใหม่', userId: reader.user.id };
    assert.equal((await updateProfile(profileRequest(otherAccount, student.token), f.db)).status, 400);
    assert.equal((await updateProfile(profileRequest({ displayName: 'ชื่อใหม่' }), f.db)).status, 401);

    const name = 'ชื่อที่แก้แล้ว 🌟';
    for (let retry = 0; retry < 2; retry++) {
      const response = await updateProfile(profileRequest({ displayName: `  ${name}  ` }, student.token), f.db);
      assert.deepEqual(response, { status: 200, body: { displayName: name } });
    }
    const sessionRequest = { headers: { authorization: `Bearer ${student.token}` } };
    const restored = await currentSession(sessionRequest, f.db);
    assert.deepEqual(restored.body.user, { ...student.user, name });
    assert.equal((await f.request(route, 'GET', undefined, 1)).body.item.author.name, name);
    assert.deepEqual((await currentSession({ headers: { authorization: `Bearer ${reader.token}` } }, f.db)).body.user, reader.user);

    await logout(sessionRequest, f.db);
    assert.equal((await updateProfile(profileRequest({ displayName: 'ชื่อหลังออกจากระบบ' }, student.token), f.db)).status, 401);
    assert.equal((await f.request(route, 'GET', undefined, 1)).body.item.author.name, name);
  } finally {
    await f.close();
  }
});

test('profile pictures are normalized and follow the author on existing posts and comments', async () => {
  const images = new Map();
  const storage = {
    ready: true,
    async upload(path, data) { images.set(path, data); },
    async remove(path) { images.delete(path); },
    async avatarUrl(path) { return images.has(path) ? `https://storage.example.test/${path.split('/').at(-1)}` : undefined; },
  };
  const f = await communityFixture(storage);
  try {
    const token = f.sessions[0].token;
    const publicSession = { headers: { authorization: `Bearer ${token}` } };
    const post = (await f.request('/posts', 'POST', { body: 'โพสต์ก่อนเปลี่ยนรูป', clientRequestId: randomUUID() })).body.item;
    const postRoute = `/posts/${post.id}`;
    await f.request(`${postRoute}/comments`, 'POST', { body: 'คอมเมนต์ก่อนเปลี่ยนรูป', clientRequestId: randomUUID() });
    const image = await sharp({ create: { width: 32, height: 20, channels: 3, background: '#9066ca' } }).png().toBuffer();
    const name = 'รูปและชื่อใหม่';
    const input = { displayName: name, avatarBase64: image.toString('base64') };
    const bad = await updateProfile(profileRequest({ ...input, avatarBase64: Buffer.from('<svg/>').toString('base64') }, token), f.db, storage);
    assert.equal(bad.body.error, 'invalid_image');
    assert.equal(images.size, 0);
    assert.equal((await currentSession(publicSession, f.db, storage)).body.user.name, f.sessions[0].user.name);

    const saved = await updateProfile(profileRequest(input, token), f.db, storage);
    assert.equal(saved.status, 200);
    const [[firstPath, bytes]] = images;
    assert.match(firstPath, new RegExp(`^avatars/${f.sessions[0].user.id}/[a-f0-9-]+\\.webp$`));
    const { width, height, format, exif } = await sharp(bytes).metadata();
    assert.deepEqual({ width, height, format, exif }, { width: 512, height: 512, format: 'webp', exif: undefined });
    const { avatarUrl } = saved.body;
    assert.equal((await currentSession(publicSession, f.db, storage)).body.user.avatarUrl, avatarUrl);
    assert.equal((await f.request(postRoute, 'GET', undefined, 1)).body.item.author.avatarUrl, avatarUrl);
    assert.equal((await f.request(`${postRoute}/comments`, 'GET', undefined, 1)).body.items[0].avatarUrl, avatarUrl);

    const offline = { ...storage, avatarUrl: async () => undefined };
    const failed = await updateProfile(profileRequest({ ...input, displayName: 'ชื่อที่ยังไม่ได้บันทึก' }, token), f.db, offline);
    assert.equal(failed.body.error, 'media_unavailable');
    assert.equal((await currentSession(publicSession, f.db, storage)).body.user.name, name);
    assert.equal((await currentSession(publicSession, f.db, storage)).body.user.avatarUrl, avatarUrl);
    await updateProfile(profileRequest({ displayName: 'เปลี่ยนเฉพาะชื่อ' }, token), f.db, storage);
    assert.equal((await currentSession(publicSession, f.db, storage)).body.user.avatarUrl, avatarUrl);

    const replaced = await updateProfile(profileRequest(input, token), f.db, storage);
    assert.equal(replaced.status, 200);
    assert.notEqual(replaced.body.avatarUrl, avatarUrl);
    assert.equal(images.has(firstPath), false);
    assert.equal(images.size, 1);
  } finally {
    await f.close();
  }
});
