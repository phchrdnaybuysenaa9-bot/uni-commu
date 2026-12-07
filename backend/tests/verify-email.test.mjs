import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { PGlite } from '@electric-sql/pglite';
import { hashChallenge, hashOtp } from '../src/auth/email-otp.mjs';
import { verifyEmail } from '../src/auth/verify-email.mjs';
import { currentSession, hashSessionToken } from '../src/auth/session.mjs';

async function fixture() {
  const pg = new PGlite();
  await pg.exec(await readFile(new URL('../../supabase/migrations/20261110072844_unicommu_auth.sql', import.meta.url), 'utf8'));
  let failSession = false;
  const adapter = client => ({
    users: 'unicommu.users', sessions: 'unicommu.sessions', now: 'CURRENT_TIMESTAMP',
    async execute(sql, values = []) {
      if (failSession && /INSERT INTO unicommu.sessions/.test(sql)) throw new Error('Session storage unavailable');
      let index = 0;
      const result = await client.query(sql.replaceAll('?', () => `$${++index}`), values);
      return [/^\s*SELECT/i.test(sql) ? result.rows : { affectedRows: result.affectedRows }];
    },
    transaction: work => pg.transaction(tx => work(adapter(tx))),
  });
  const db = adapter(pg);
  const challenge = randomBytes(32).toString('base64url');
  const code = '024681';
  await db.execute(`INSERT INTO unicommu.users
    (email, display_name, password_hash, email_verification_token_hash, email_verification_challenge_hash, email_verification_expires_at)
    VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP + INTERVAL '10 minutes')`,
  ['verification-test@rmutp.ac.th', 'ผู้ใช้ทดสอบ OTP', 'not-a-real-password', hashOtp(challenge, code), hashChallenge(challenge)]);
  const verify = (input = { challenge, code }) => {
    const request = Readable.from([Buffer.from(JSON.stringify(input))]);
    request.headers = { 'content-type': 'application/json' };
    return verifyEmail(request, db);
  };
  const sessions = async () => Number((await db.execute('SELECT count(*) AS total FROM unicommu.sessions'))[0][0].total);
  return { pg, db, challenge, code, verify, sessions, failSession: value => { failSession = value; } };
}

test('valid OTP returns a usable session for the verified user, without accepting replay', async () => {
  const f = await fixture();
  try {
    const result = await f.verify();
    assert.equal(result.status, 200);
    assert.equal(result.body.status, 'verified');
    assert.match(result.body.token, /^[A-Za-z0-9_-]{43}$/);
    assert.ok(Date.parse(result.body.expiresAt) > Date.now());
    assert.deepEqual(result.body.user, { id: '1', name: 'ผู้ใช้ทดสอบ OTP', role: 'student' });
    assert.equal(await f.sessions(), 1);
    const session = await currentSession({ headers: { authorization: `Bearer ${result.body.token}` } }, f.db);
    assert.equal(session.status, 200);
    assert.deepEqual(session.body.user, result.body.user);
    const [rows] = await f.db.execute('SELECT token_hash FROM unicommu.sessions');
    assert.deepEqual(Buffer.from(rows[0].token_hash), hashSessionToken(result.body.token));
    assert.equal((await f.verify()).status, 400);
    assert.equal(await f.sessions(), 1);
  } finally { await f.pg.close(); }
});

test('invalid, unknown and expired OTPs cannot create sessions; five guesses exhaust the code', async () => {
  const f = await fixture();
  try {
    for (const input of [null, {}, { challenge: f.challenge, code: 'abc123' }, { challenge: 'x'.repeat(43), code: f.code }]) {
      assert.equal((await f.verify(input)).status, 400);
    }
    await f.db.execute("UPDATE unicommu.users SET email_verification_expires_at = CURRENT_TIMESTAMP - INTERVAL '1 minute'");
    assert.equal((await f.verify()).status, 400);
    await f.db.execute("UPDATE unicommu.users SET email_verification_expires_at = CURRENT_TIMESTAMP + INTERVAL '10 minutes'");
    for (let i = 0; i < 5; i++) assert.equal((await f.verify({ challenge: f.challenge, code: '999999' })).status, 400);
    assert.equal((await f.verify()).status, 400);
    assert.equal(await f.sessions(), 0);
    const [users] = await f.db.execute('SELECT email_verified_at, email_verification_attempts FROM unicommu.users');
    assert.equal(users[0].email_verified_at, null);
    assert.equal(users[0].email_verification_attempts, 5);
  } finally { await f.pg.close(); }
});

test('session storage failure rolls back OTP consumption so the same code can be retried', async () => {
  const f = await fixture();
  try {
    f.failSession(true);
    assert.equal((await f.verify()).status, 503);
    const [users] = await f.db.execute('SELECT email_verified_at, email_verification_challenge_hash FROM unicommu.users');
    assert.equal(users[0].email_verified_at, null);
    assert.deepEqual(Buffer.from(users[0].email_verification_challenge_hash), hashChallenge(f.challenge));
    assert.equal(await f.sessions(), 0);
    f.failSession(false);
    assert.equal((await f.verify()).status, 200);
    assert.equal(await f.sessions(), 1);
  } finally { await f.pg.close(); }
});

test('simultaneous verification requests create only one session', async () => {
  const f = await fixture();
  try {
    const results = await Promise.all([f.verify(), f.verify()]);
    assert.deepEqual(results.map(r => r.status).sort(), [200, 400]);
    assert.equal(await f.sessions(), 1);
  } finally { await f.pg.close(); }
});
