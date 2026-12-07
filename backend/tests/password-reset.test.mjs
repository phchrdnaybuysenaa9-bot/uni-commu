import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { currentSession } from '../src/auth/session.mjs';
import { passwordResetFixture, initialPassword, replacementPassword, resetEmail } from './helpers/password-reset-fixture.mjs';

const tokenStatus = async (db, token) => (await currentSession({ headers: { authorization: `Bearer ${token}` } }, db)).status;

test('a transient SMTP connection failure retries the same recovery code', { timeout: 10_000 }, async () => {
  const sent = [];
  const delivered = Promise.withResolvers();
  const f = await passwordResetFixture({ deliverCode: (email, code) => {
    sent.push({ email, code });
    if (sent.length === 1) throw Object.assign(new Error('Connection timeout'), { code: 'ETIMEDOUT', timeoutType: 'CONNECT_TIMEOUT' });
    delivered.resolve();
  } });
  try {
    const request = await f.request(resetEmail);
    assert.equal(request.status, 202);
    await delivered.promise;
    assert.equal(sent.length, 2);
    assert.deepEqual(sent[0], sent[1]);
    assert.equal((await f.verify(request.body.challenge, sent[1].code)).status, 200);
  } finally { await f.close(); }
});

test('password reset uses a separate one-time grant and revokes every session of the right account', async () => {
  const f = await passwordResetFixture();
  try {
    const first = await f.login(resetEmail, initialPassword);
    const second = await f.login(resetEmail, initialPassword);
    const other = await f.login('other@rmutp.ac.th', initialPassword);
    assert.equal(first.status, 200);
    assert.equal(second.status, 200);
    assert.equal(other.status, 200);
    for (const email of ['missing@rmutp.ac.th', 'pending@rmutp.ac.th', resetEmail.toUpperCase()]) {
      const result = await f.request(email);
      assert.equal(result.status, 202);
      assert.deepEqual(Object.keys(result.body), ['challenge']);
      assert.match(result.body.challenge, /^[A-Za-z0-9_-]{43}$/);
      if (email === resetEmail.toUpperCase()) {
        assert.equal(f.codes.length, 1);
        assert.equal(f.codes[0].email, resetEmail);
        const { challenge } = result.body;
        assert.equal((await f.complete(challenge, replacementPassword)).status, 400);
        const { code } = f.codes[0];
        const race = await Promise.all([f.verify(challenge, code), f.verify(challenge, code)]);
        assert.deepEqual(race.map(value => value.status).sort(), [200, 400]);
        const { resetToken } = race.find(value => value.status === 200).body;
        assert.equal(await tokenStatus(f.db, resetToken), 401);
        assert.equal((await f.complete(resetToken, 'short')).body.error, 'invalid_password_length');
        f.rejectRevocation(true);
        assert.equal((await f.complete(resetToken, replacementPassword)).status, 503);
        f.rejectRevocation(false);
        assert.equal(await tokenStatus(f.db, first.body.token), 200);
        const changes = await Promise.all([f.complete(resetToken, replacementPassword), f.complete(resetToken, replacementPassword)]);
        assert.deepEqual(changes.map(value => value.status).sort(), [200, 400]);
      } else {
        assert.equal(f.codes.length, 0);
      }
    }
    assert.deepEqual(f.notices, [resetEmail]);
    assert.equal(await tokenStatus(f.db, first.body.token), 401);
    assert.equal(await tokenStatus(f.db, second.body.token), 401);
    assert.equal(await tokenStatus(f.db, other.body.token), 200);
    assert.equal((await f.login(resetEmail, initialPassword)).status, 401);
    const signedIn = await f.login(resetEmail, replacementPassword);
    assert.equal(signedIn.status, 200);
    assert.equal(signedIn.body.user.role, 'department');
  } finally { await f.close(); }
});

test('password reset enforces resend cooldown, expiry and five verification attempts', async () => {
  const f = await passwordResetFixture();
  try {
    const initial = await f.request(resetEmail);
    assert.equal((await f.request(resetEmail)).status, 202);
    assert.equal(f.codes.length, 1);
    const { challenge } = initial.body;
    const { code } = f.codes[0];
    const wrong = code === '999999' ? '000000' : '999999';
    assert.equal((await f.verify(randomBytes(32).toString('base64url'), code)).status, 400);
    for (let attempt = 0; attempt < 5; attempt++) assert.equal((await f.verify(challenge, wrong)).status, 400);
    assert.equal((await f.verify(challenge, code)).status, 400);
    await f.db.execute("UPDATE unicommu.password_resets SET expires_at=CURRENT_TIMESTAMP - INTERVAL '1 second'");
    const next = await f.request(resetEmail);
    assert.equal(f.codes.length, 2);
    await f.db.execute("UPDATE unicommu.password_resets SET expires_at=CURRENT_TIMESTAMP - INTERVAL '1 second'");
    assert.equal((await f.verify(next.body.challenge, f.codes[1].code)).status, 400);
    assert.equal((await f.login(resetEmail, initialPassword)).status, 200);
  } finally { await f.close(); }
});
