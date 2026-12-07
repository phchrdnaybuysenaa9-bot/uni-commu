import { createServer } from 'node:http';
import { createDatabase } from './database/connection.mjs';
import { register } from './auth/register.mjs';
import { verificationPage, verifyEmail } from './auth/verify-email.mjs';
import { resendOtp } from './auth/email-otp.mjs';
import { sendEmailOtp, sendPasswordResetNotice, sendPasswordResetOtp } from './email/email-delivery.mjs';
import { createLoginHandler } from './auth/login.mjs';
import { createPasswordResetHandlers } from './auth/password-reset.mjs';
import { currentSession, logout } from './auth/session.mjs';
import { updateProfile } from './auth/profile.mjs';
import { createCommunityHandler } from './community/routes.mjs';
import { createPostStorage } from './community/storage.mjs';

let pool;
try {
  pool = createDatabase(process.env);
} catch {
  console.error('Check DATABASE_URL or the MySQL settings in backend/.env.');
  process.exit(1);
}

const host = process.env.API_HOST ?? '127.0.0.1';
const port = Number(process.env.PORT ?? 3001);
const address = `${host}:${port}`;
const devCodes = host === '127.0.0.1' && process.env.DEV_EMAIL_VERIFICATION === 'true' && process.env.NODE_ENV !== 'production';
const storage = createPostStorage();
const login = createLoginHandler({ storage });
const reset = createPasswordResetHandlers({ sendCode: sendPasswordResetOtp, sendNotice: sendPasswordResetNotice });
const resetRoutes = new Map([
  ['/auth/password-reset/request', reset.requestCode],
  ['/auth/password-reset/verify', reset.verifyCode],
  ['/auth/password-reset/complete', reset.complete],
]);
const community = createCommunityHandler(storage);

createServer(async (request, response) => {
  response.setHeader('Content-Type', 'application/json; charset=utf-8');
  response.setHeader('Cache-Control', 'no-store');

  if (request.url.startsWith('/community/') || resetRoutes.has(request.url) || ['/auth/register', '/auth/verify-email', '/auth/resend-otp', '/auth/login', '/auth/session', '/auth/logout', '/auth/profile'].includes(request.url)) {
    const origin = request.headers.origin;
    response.setHeader('Vary', 'Origin');
    if (origin && (origin === process.env.WEB_ORIGIN || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin))) {
      response.setHeader('Access-Control-Allow-Origin', origin);
      response.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE');
      response.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-UniCommu-Verification');
    }
    if (request.method === 'OPTIONS') {
      response.writeHead(204).end();
      return;
    }
  }

  if (request.url.startsWith('/community/')) {
    const { status, body } = await community(request, pool);
    response.writeHead(status).end(JSON.stringify(body));
    return;
  }

  const authHandler = request.method === 'POST' && request.url === '/auth/login' ? login
    : request.method === 'POST' && request.url === '/auth/logout' ? logout
    : request.method === 'POST' && request.url === '/auth/profile' ? updateProfile
    : request.method === 'GET' && request.url === '/auth/session' ? currentSession
    : request.method === 'POST' ? resetRoutes.get(request.url) : null;
  if (authHandler) {
    const { status, body } = await authHandler(request, pool, storage);
    response.writeHead(status).end(JSON.stringify(body));
    return;
  }

  if (request.method === 'POST' && (request.url === '/auth/register' || request.url === '/auth/resend-otp')) {
    const localRequested = request.headers['x-unicommu-verification'] === 'local';
    const local = localRequested && devCodes && request.headers.host === address;
    if (localRequested && !local) {
      response.writeHead(503).end(JSON.stringify({ error: 'local_verification_disabled' }));
      return;
    }
    const handle = request.url === '/auth/register' ? register : resendOtp;
    const { status, body } = await handle(request, pool, sendEmailOtp, local);
    response.writeHead(status).end(JSON.stringify(body));
    return;
  }

  if (request.url === '/auth/verify-email') {
    if (request.method === 'GET') {
      response.setHeader('Content-Type', 'text/html; charset=utf-8');
      response.setHeader('Referrer-Policy', 'no-referrer');
      response.writeHead(200).end(verificationPage);
      return;
    }
    if (request.method === 'POST') {
      const { status, body } = await verifyEmail(request, pool);
      response.writeHead(status).end(JSON.stringify(body));
      return;
    }
  }

  if (request.method !== 'GET' || request.url !== '/health') {
    response.writeHead(404).end(JSON.stringify({ status: 'not_found' }));
    return;
  }

  try {
    await pool.check();
    response.writeHead(200).end(JSON.stringify({ status: 'ok', database: 'connected' }));
  } catch (error) {
    console.error('Database health check failed:', error.code ?? error.name);
    response.writeHead(503).end(JSON.stringify({ status: 'unavailable', database: 'unavailable' }));
  }
}).listen(port, host, () => {
  console.log(`UniCommu API running at http://${host}:${port}/health`);
});
