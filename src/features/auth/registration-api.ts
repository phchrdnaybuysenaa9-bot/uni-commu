import { Platform } from 'react-native';

export const apiUrl = process.env.EXPO_PUBLIC_API_URL ||
  (__DEV__ && Platform.OS === 'web' ? 'http://127.0.0.1:3001' :
    __DEV__ && Platform.OS === 'android' ? 'http://10.0.2.2:3001' : undefined);
// Real delivery is the default; local test codes require an explicit opt-in.
export const usesTestOtp = __DEV__ && process.env.EXPO_PUBLIC_EMAIL_VERIFICATION === 'test';

const messages: Record<string, string> = {
  university_email_required: 'กรุณาใช้อีเมลมหาวิทยาลัย @rmutp.ac.th',
  invalid_display_name: 'กรุณากรอกชื่อแสดงผลไม่เกิน 100 ตัวอักษร',
  invalid_password_length: 'กรุณาใช้รหัสผ่าน 9–128 ตัวอักษร',
  password_too_common: 'รหัสผ่านนี้เดาง่ายหรือใช้กันบ่อย กรุณาใช้วลีที่ยาวและไม่ซ้ำกับชื่อหรืออีเมล',
  email_already_registered: 'อีเมลนี้ถูกใช้สมัครบัญชีแล้ว กรุณาใช้อีเมลอื่น',
  local_verification_disabled: 'กรุณาเปิดโหมดทดสอบการยืนยันใน Backend แล้วลองอีกครั้ง',
  invalid_otp: 'รหัสไม่ถูกต้องหรือใช้ไม่ได้แล้ว ลองตรวจรหัสหรือขอรหัสใหม่',
  verification_unavailable: 'ยืนยันอีเมลไม่ได้ในตอนนี้ กรุณาลองอีกครั้ง',
  otp_resend_wait: 'กรุณารอ 1 นาทีหลังขอรหัสครั้งล่าสุด',
  otp_daily_limit: 'อีเมลนี้ขอรหัสครบ 10 ครั้งในวันนี้แล้ว กรุณาลองใหม่หลังเที่ยงคืนตามเวลาไทย',
  email_delivery_unavailable: 'ส่งรหัสยืนยันไม่ได้ กรุณาลองอีกครั้ง',
  invalid_credentials: 'อีเมลหรือรหัสผ่านไม่ถูกต้อง',
  email_not_verified: 'กรุณายืนยันอีเมลด้วย OTP ก่อนเข้าสู่ระบบ',
  login_rate_limited: 'ลองเข้าสู่ระบบหลายครั้งเกินไป กรุณารอ 15 นาทีแล้วลองอีกครั้ง',
  login_busy: 'มีผู้ใช้งานพร้อมกันหลายคน กรุณาลองอีกครั้งสักครู่',
  login_unavailable: 'ระบบเข้าสู่ระบบยังไม่พร้อม กรุณาลองอีกครั้ง',
  session_expired: 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบอีกครั้ง',
  profile_unavailable: 'บันทึกชื่อแสดงผลไม่ได้ กรุณาลองอีกครั้ง',
  media_not_configured: 'ระบบเก็บรูปโปรไฟล์ยังไม่พร้อม กรุณาลองอีกครั้งภายหลัง',
  media_unavailable: 'บันทึกรูปโปรไฟล์ไม่ได้ กรุณาลองอีกครั้ง',
  invalid_image: 'กรุณาเลือกรูป JPG, PNG หรือ WebP ที่เปิดได้',
  image_too_large: 'รูปโปรไฟล์ต้องมีขนาดไม่เกิน 5 MB',
  body_too_large: 'รูปโปรไฟล์มีขนาดใหญ่เกินไป กรุณาเลือกรูปใหม่',
  upload_busy: 'มีคนอัปโหลดรูปพร้อมกันหลายคน กรุณาลองอีกครั้งสักครู่',
  invalid_reset_code: 'รหัสไม่ถูกต้องหรือหมดอายุ ลองตรวจรหัสหรือขอรหัสใหม่',
  invalid_reset_token: 'การยืนยันหมดอายุแล้ว กรุณาเริ่มขอรหัสใหม่',
  password_reset_rate_limited: 'ขอตั้งรหัสผ่านใหม่หลายครั้งเกินไป กรุณาลองอีกครั้งใน 15 นาที',
  password_reset_unavailable: 'ยังตั้งรหัสผ่านใหม่ไม่ได้ กรุณาลองอีกครั้ง',
};

async function request(path: string, data?: object, token?: string, signal?: AbortSignal) {
  if (!apiUrl) throw new Error('ยังไม่ได้ตั้งค่าที่อยู่ Backend สำหรับอุปกรณ์นี้');

  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) abort();
  signal?.addEventListener('abort', abort);
  const timeout = setTimeout(() => controller.abort(), 25000);
  try {
    const response = await fetch(`${apiUrl.replace(/\/$/, '')}${path}`, {
      method: data ? 'POST' : 'GET',
      headers: {
        ...(data ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(usesTestOtp ? { 'X-UniCommu-Verification': 'local' } : {}),
      },
      body: JSON.stringify(data),
      signal: controller.signal,
    });
    if (path === '/auth/session' && response.status === 401) return null;
    const result = await response.json();
    if (!response.ok) {
      throw new Error(messages[result.error] ?? 'ระบบยังทำรายการไม่ได้ กรุณาลองอีกครั้ง');
    }
    return result;
  } catch (error) {
    if (controller.signal.aborted || error instanceof TypeError || error instanceof SyntaxError) {
      throw new Error('ติดต่อระบบไม่ได้ กรุณาตรวจว่า Backend เปิดอยู่แล้วลองอีกครั้ง');
    }
    throw error;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', abort);
  }
}

export type AuthSession = {
  token: string;
  expiresAt: string;
  user: { id: string; name: string; role: 'student' | 'department' | 'admin'; avatarUrl?: string };
};

export async function loginAccount(email: string, password: string): Promise<AuthSession> {
  const result = await request('/auth/login', { email, password });
  return readSession(result);
}

export async function restoreAccount(token: string, signal: AbortSignal): Promise<AuthSession | null> {
  const result = await request('/auth/session', undefined, token, signal);
  return result === null ? null : readSession({ ...result, token });
}

function readSession(result: AuthSession): AuthSession {
  if (typeof result.token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(result.token) ||
      typeof result.expiresAt !== 'string' || !(Date.parse(result.expiresAt) > Date.now()) ||
      typeof result.user?.id !== 'string' || typeof result.user?.name !== 'string' ||
      !['student', 'department', 'admin'].includes(result.user?.role)) {
    throw new Error('ข้อมูลเข้าสู่ระบบไม่ครบ กรุณาลองอีกครั้ง');
  }
  return result as AuthSession;
}

export async function logoutAccount(token: string) {
  await request('/auth/logout', {}, token);
}

export async function updateAccountProfile(token: string, displayName: string, avatarBase64?: string): Promise<{ displayName: string; avatarUrl?: string }> {
  const result = await request('/auth/profile', { displayName, avatarBase64 }, token);
  if (typeof result?.displayName !== 'string' || !result.displayName ||
      (avatarBase64 && (typeof result.avatarUrl !== 'string' || !result.avatarUrl))) {
    throw new Error(messages.profile_unavailable);
  }
  return { displayName: result.displayName, avatarUrl: result.avatarUrl };
}

export async function registerAccount(email: string, displayName: string, password: string) {
  const result = await request('/auth/register', { email, displayName, password });
  if (typeof result.challenge !== 'string') {
    throw new Error('ระบบไม่ส่งข้อมูลยืนยันกลับมา กรุณาตรวจการตั้งค่า Backend');
  }
  return { challenge: result.challenge as string, testCode: readTestCode(result.testCode) };
}

export async function confirmEmail(challenge: string, code: string): Promise<AuthSession> {
  return readSession(await request('/auth/verify-email', { challenge, code }));
}

export async function resendEmailOtp(challenge: string) {
  const result = await request('/auth/resend-otp', { challenge });
  return readTestCode(result.testCode);
}

export async function requestPasswordReset(email: string) {
  const result = await request('/auth/password-reset/request', { email });
  if (typeof result.challenge !== 'string') throw new Error(messages.password_reset_unavailable);
  return result.challenge as string;
}

export async function verifyPasswordReset(challenge: string, code: string) {
  const result = await request('/auth/password-reset/verify', { challenge, code });
  if (typeof result.resetToken !== 'string') throw new Error(messages.password_reset_unavailable);
  return result.resetToken as string;
}

export async function completePasswordReset(resetToken: string, password: string) {
  await request('/auth/password-reset/complete', { resetToken, password });
}

function readTestCode(value: unknown) {
  return usesTestOtp && typeof value === 'string' ? value : '';
}
