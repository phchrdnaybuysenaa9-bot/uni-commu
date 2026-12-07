import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import nodemailer from 'nodemailer';

export function emailConfiguration(env = process.env) {
  const required = ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASSWORD', 'SMTP_FROM'];
  const missing = required.filter((key) => !env[key]?.trim());
  const port = Number(env.SMTP_PORT || 587);
  if (!Number.isInteger(port) || port < 1 || port > 65535) missing.push('SMTP_PORT');
  return { missing, port };
}

export async function createEmailTransport(env = process.env) {
  const { missing, port } = emailConfiguration(env);
  if (missing.length) throw new Error(`Missing or invalid email settings: ${missing.join(', ')}`);
  const hostname = env.SMTP_HOST.trim();
  const literalAddress = isIP(hostname);
  let address = hostname;
  if (!literalAddress) {
    try {
      const addresses = await lookup(hostname, { all: true });
      address = (addresses.find(candidate => candidate.family === 4) ?? addresses[0]).address;
    } catch (cause) {
      throw Object.assign(new Error('SMTP hostname lookup failed', { cause }), { code: 'EDNS' });
    }
  }
  return nodemailer.createTransport({
    host: address,
    port,
    secure: port === 465,
    requireTLS: true,
    // Use the system resolver for the connection, and verify TLS against the hostname.
    ...(literalAddress ? {} : { tls: { servername: hostname } }),
    auth: { user: env.SMTP_USER, pass: env.SMTP_PASSWORD },
    connectionTimeout: 5000,
    greetingTimeout: 5000,
    socketTimeout: 7000,
  });
}

export function otpMessage(email, code, from, purpose = 'registration') {
  if (!/^\d{6}$/.test(code)) throw new Error('OTP must contain exactly six digits');
  const reset = purpose === 'password-reset';
  const heading = reset ? 'ตั้งรหัสผ่าน UniCommu ใหม่' : 'ยืนยันอีเมลมหาวิทยาลัย';
  const instructions = reset
    ? 'นำรหัสนี้ไปกรอกในหน้าลืมรหัสผ่านของ UniCommu'
    : 'นำรหัสนี้ไปกรอกในหน้าสมัครสมาชิก เพื่อยืนยันอีเมลของคุณ';
  const reminder = reset
    ? 'หากคุณไม่ได้ขอตั้งรหัสผ่านใหม่ กรุณาเพิกเฉยต่ออีเมลนี้ และอย่าแบ่งปันรหัสกับผู้อื่น'
    : 'หากคุณไม่ได้สมัคร UniCommu กรุณาเพิกเฉยต่ออีเมลนี้ และอย่าแบ่งปันรหัสกับผู้อื่น';
  return {
    from, to: email, subject: reset ? 'รหัสตั้งรหัสผ่านใหม่ UniCommu' : 'รหัสยืนยันอีเมล UniCommu',
    text: `${heading}\n${instructions}\nรหัสของคุณคือ ${code}\nรหัสนี้ใช้ได้ 10 นาที และใช้ได้ครั้งเดียว\n${reminder}`,
    html: `<!doctype html><html lang="th"><body style="margin:0;background:#EEEFF1;font-family:Arial,sans-serif;color:#1F2937">
      <table role="presentation" style="width:100%;padding:32px 16px"><tr><td align="center">
      <table role="presentation" style="width:100%;max-width:480px;background:#FFFFFF;border-radius:20px;padding:32px"><tr><td>
      <p style="color:#7747B8;font-size:24px;font-weight:bold;margin:0 0 24px">UniCommu</p>
      <h1 style="font-size:24px;line-height:1.5;margin:0 0 16px">${heading}</h1>
      <p style="line-height:1.7">${instructions}</p>
      <p style="padding:20px 12px;text-align:center;background:#EADFF7;color:#563573;font-size:36px;font-weight:bold;letter-spacing:6px">${code}</p>
      <p style="line-height:1.7">รหัสใช้ได้ <strong>10 นาที</strong> และใช้ได้ครั้งเดียว</p>
      <p style="font-size:14px;line-height:1.7;color:#5B6472">${reminder}</p>
      </td></tr></table></td></tr></table></body></html>`,
  };
}

const configured = emailConfiguration().missing.length === 0;
async function sendMessage(message) {
  const transport = await createEmailTransport();
  try {
    const info = await transport.sendMail(message);
    if (!info.accepted?.length || info.rejected?.length) {
      const error = new Error('SMTP did not accept the recipient');
      error.code = 'EMAIL_RECIPIENT_REJECTED';
      throw error;
    }
  } finally {
    transport.close();
  }
}

export const sendEmailOtp = configured ? (email, code) => sendMessage(otpMessage(email, code, process.env.SMTP_FROM)) : undefined;
export const sendPasswordResetOtp = configured ? (email, code) => sendMessage(otpMessage(email, code, process.env.SMTP_FROM, 'password-reset')) : undefined;
export const sendPasswordResetNotice = configured ? (email) => sendMessage({
  from: process.env.SMTP_FROM, to: email, subject: 'ตั้งรหัสผ่าน UniCommu ใหม่สำเร็จ',
  text: 'ตั้งรหัสผ่าน UniCommu ใหม่และออกจากระบบในอุปกรณ์เดิมแล้ว\nหากคุณไม่ได้ทำรายการนี้ ให้ขอตั้งรหัสผ่านใหม่จากหน้าเข้าสู่ระบบ และตรวจสอบความปลอดภัยของอีเมลมหาวิทยาลัยของคุณ',
}) : undefined;
