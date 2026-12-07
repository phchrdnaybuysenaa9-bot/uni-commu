import { randomBytes } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { readJson } from '../http/read-json.mjs';
import { createEmailOtp, hashChallenge, hashOtp, validChallenge } from './email-otp.mjs';
import { reserveOtpRequest } from './otp-quota.mjs';
import { hashPassword } from './password-hash.mjs';
import { checkRegistrationPassword } from './password-policy.mjs';
import { normalizeUniversityEmail } from './university-email.mjs';

const resetTable = (db) => `${db.dialect === 'postgres' ? 'unicommu.' : ''}password_resets`;
const randomToken = () => randomBytes(32).toString('base64url');
const failure = (status, error) => ({ status, body: { error } });
const setupTimeouts = new Set(['CONNECT_TIMEOUT', 'GREETING_TIMEOUT', 'UPGRADE_TIMEOUT']);

async function deliverResetCode(sendCode, recipient, code) {
  try {
    await sendCode(recipient, code);
  } catch (error) {
    // Once message delivery starts, a timeout can mean the relay accepted it.
    const setupFailed = error.code === 'EDNS' || (error.code === 'ETIMEDOUT' && setupTimeouts.has(error.timeoutType));
    if (!setupFailed) throw error;
    await delay(1000);
    await sendCode(recipient, code);
  }
}

function allowRequest(attempts, address) {
  const now = Date.now();
  for (const [key, window] of attempts) if (window.until <= now) attempts.delete(key);
  const window = attempts.get(address);
  if (window) {
    if (window.count >= 20) return false;
    window.count++;
    return true;
  }
  if (attempts.size >= 10_000) return false;
  attempts.set(address, { count: 1, until: now + 15 * 60_000 });
  return true;
}

async function lockResetUser(tx, digest) {
  const [[user]] = await tx.execute(
    `SELECT id, email, display_name FROM ${tx.users}
      WHERE email_verified_at IS NOT NULL
        AND id = (SELECT user_id FROM ${resetTable(tx)} WHERE challenge_hash = ?) FOR UPDATE`,
    [digest],
  );
  return user;
}

export function createPasswordResetHandlers({ sendCode, sendNotice, responseFloorMs = 400 } = {}) {
  const requests = new Map();
  let pendingRequests = 0;
  let pendingPasswords = 0;

  async function requestCode(request, db) {
    const { input, status, body } = await readJson(request);
    if (status) return { status, body };
    const email = normalizeUniversityEmail(input?.email);
    if (!email) return failure(400, 'university_email_required');
    if (!sendCode) return failure(503, 'password_reset_unavailable');
    if (!allowRequest(requests, request.socket?.remoteAddress ?? 'unknown')) {
      return failure(429, 'password_reset_rate_limited');
    }
    if (pendingRequests >= 12) return failure(503, 'password_reset_unavailable');
    pendingRequests++;

    const started = performance.now();
    const challenge = randomToken();
    const code = createEmailOtp();
    let recipient;
    try {
      recipient = await db.transaction(async (tx) => {
        const [[user]] = await tx.execute(
          `SELECT id, email FROM ${tx.users} WHERE email = ? AND email_verified_at IS NOT NULL FOR UPDATE`, [email],
        );
        if (!user) return;
        const table = resetTable(tx);
        const [[recent]] = await tx.execute(
          `SELECT user_id FROM ${table} WHERE user_id = ? AND
            ((code_hash IS NOT NULL AND expires_at > ${tx.resendCutoff}) OR
             (code_hash IS NULL AND expires_at > ${tx.now}))`, [user.id],
        );
        if (recent) return;
        await reserveOtpRequest(tx, email);
        await tx.execute(`DELETE FROM ${table} WHERE user_id = ?`, [user.id]);
        await tx.execute(
          `INSERT INTO ${table} (user_id, challenge_hash, code_hash, expires_at) VALUES (?, ?, ?, ${tx.otpExpiry})`,
          [user.id, hashChallenge(challenge), hashOtp(challenge, code)],
        );
        return user.email;
      });
    } catch (error) {
      if (error.code !== 'otp_daily_limit') {
        pendingRequests--;
        console.error('Password reset request failed:', error.code ?? error.name);
        return failure(503, 'password_reset_unavailable');
      }
    }

    // Do not expose account existence, account quotas or SMTP response time.
    await delay(Math.max(0, responseFloorMs - (performance.now() - started)));
    if (recipient) {
      void deliverResetCode(sendCode, recipient, code).catch((error) => {
        console.error('Password reset email failed:', error.code ?? error.name, error.timeoutType ?? '');
      }).finally(() => { pendingRequests--; });
    } else {
      pendingRequests--;
    }
    return { status: 202, body: { challenge } };
  }

  async function verifyCode(request, db) {
    const { input, status, body } = await readJson(request);
    if (status) return { status, body };
    const { challenge, code } = input ?? {};
    if (!validChallenge(challenge) || typeof code !== 'string' || !/^\d{6}$/.test(code)) {
      return failure(400, 'invalid_reset_code');
    }
    const digest = hashChallenge(challenge);
    const resetToken = randomToken();
    try {
      return await db.transaction(async (tx) => {
        const user = await lockResetUser(tx, digest);
        if (!user) return failure(400, 'invalid_reset_code');
        const table = resetTable(tx);
        const pending = `user_id = ? AND challenge_hash = ? AND code_hash IS NOT NULL AND expires_at > ${tx.now} AND attempts < 5`;
        const [verified] = await tx.execute(
          `UPDATE ${table} SET challenge_hash = ?, code_hash = NULL, expires_at = ${tx.otpExpiry}
             WHERE ${pending} AND code_hash = ?`,
          [hashChallenge(resetToken), user.id, digest, hashOtp(challenge, code)],
        );
        if (verified.affectedRows === 1) return { status: 200, body: { resetToken } };
        await tx.execute(`UPDATE ${table} SET attempts = attempts + 1 WHERE ${pending}`, [user.id, digest]);
        return failure(400, 'invalid_reset_code');
      });
    } catch (error) {
      console.error('Password reset verification failed:', error.code ?? error.name);
      return failure(503, 'password_reset_unavailable');
    }
  }

  async function complete(request, db) {
    const { input, status, body } = await readJson(request);
    if (status) return { status, body };
    if (!validChallenge(input?.resetToken)) return failure(400, 'invalid_reset_token');
    if (pendingPasswords >= 4) return failure(503, 'password_reset_unavailable');
    pendingPasswords++;

    const digest = hashChallenge(input.resetToken);
    let recipient;
    try {
      const result = await db.transaction(async (tx) => {
        const user = await lockResetUser(tx, digest);
        if (!user) return failure(400, 'invalid_reset_token');
        const checked = checkRegistrationPassword(input.password, user.email, user.display_name);
        if (checked.error) return failure(400, checked.error);
        const [consumed] = await tx.execute(
          `DELETE FROM ${resetTable(tx)} WHERE user_id = ? AND challenge_hash = ?
            AND code_hash IS NULL AND expires_at > ${tx.now}`, [user.id, digest],
        );
        if (consumed.affectedRows !== 1) return failure(400, 'invalid_reset_token');
        await tx.execute(`UPDATE ${tx.users} SET password_hash = ? WHERE id = ?`, [await hashPassword(checked.password), user.id]);
        await tx.execute(`DELETE FROM ${tx.sessions} WHERE user_id = ?`, [user.id]);
        recipient = user.email;
        return { status: 200, body: { status: 'password_reset' } };
      });
      if (recipient && sendNotice) {
        void Promise.resolve().then(() => sendNotice(recipient)).catch((error) => {
          console.error('Password reset notice failed:', error.code ?? error.name);
        });
      }
      return result;
    } catch (error) {
      console.error('Password reset completion failed:', error.code ?? error.name);
      return failure(503, 'password_reset_unavailable');
    } finally {
      pendingPasswords--;
    }
  }

  return { requestCode, verifyCode, complete };
}
