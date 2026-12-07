import { readFile } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { PGlite } from '@electric-sql/pglite';
import { createLoginHandler } from '../../src/auth/login.mjs';
import { hashPassword } from '../../src/auth/password-hash.mjs';
import { createPasswordResetHandlers } from '../../src/auth/password-reset.mjs';

export const resetEmail = 'reset-test@rmutp.ac.th';
export const initialPassword = 'violet hills above campus';
export const replacementPassword = 'clouds across the courtyard';

export async function passwordResetFixture({ deliverCode } = {}) {
  const pg = new PGlite();
  await pg.exec('CREATE ROLE anon; CREATE ROLE authenticated;');
  for (const file of ['20261110072844_unicommu_auth.sql','20261112090000_otp_daily_limit.sql','20261204091000_password_resets.sql']) {
    await pg.exec(await readFile(new URL(`../../../supabase/migrations/${file}`, import.meta.url), 'utf8'));
  }
  let rejectRevocation = false;
  const adapter = (client) => ({
    dialect: 'postgres', users: 'unicommu.users', sessions: 'unicommu.sessions',
    otpRequests: 'unicommu.otp_daily_requests', now: 'CURRENT_TIMESTAMP',
    resendCutoff: "CURRENT_TIMESTAMP + INTERVAL '9 minutes'",
    otpExpiry: "CURRENT_TIMESTAMP + INTERVAL '10 minutes'",
    async execute(sql, values = []) {
      if (rejectRevocation && sql.startsWith('DELETE FROM unicommu.sessions')) throw new Error('Session storage unavailable');
      let position = 0;
      const result = await client.query(sql.replaceAll('?', () => `$${++position}`), values);
      return [/^\s*SELECT/i.test(sql) ? result.rows : { affectedRows: result.affectedRows }];
    },
    transaction: work => pg.transaction(tx => work(adapter(tx))),
  });
  const db = adapter(pg);
  const hash = await hashPassword(initialPassword);
  await db.execute(`INSERT INTO unicommu.users(email,display_name,password_hash,email_verified_at,role)
    VALUES (?, 'Reset test', ?, CURRENT_TIMESTAMP, 'department'), ('pending@rmutp.ac.th','Pending',?,NULL,'student'),
           ('other@rmutp.ac.th','Other',?,CURRENT_TIMESTAMP,'student')`, [resetEmail, hash, hash, hash]);
  const codes = [];
  const notices = [];
  const auth = createLoginHandler();
  const reset = createPasswordResetHandlers({
    responseFloorMs: 0,
    sendCode: async (email, code) => {
      await deliverCode?.(email, code);
      codes.push({ email, code });
    },
    sendNotice: email => { notices.push(email); },
  });
  function call(handler, body) {
    const req = Readable.from([Buffer.from(JSON.stringify(body))]);
    req.headers = { 'content-type': 'application/json' };
    req.socket = { remoteAddress: '127.0.0.1' };
    return handler(req, db);
  }
  return {
    db, codes, notices,
    request: email => call(reset.requestCode, { email }),
    verify: (challenge, code) => call(reset.verifyCode, { challenge, code }),
    complete: (resetToken, password) => call(reset.complete, { resetToken, password }),
    login: (email, password) => call(auth, { email, password }),
    rejectRevocation: value => { rejectRevocation = value; },
    close: () => pg.close(),
  };
}
