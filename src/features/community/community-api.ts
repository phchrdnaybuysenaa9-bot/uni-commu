import { apiUrl } from '@/features/auth/registration-api';
import type { ContentItem,PostAnnouncement } from './mock-data';

export type ApiPost = {
  id: string;
  author: { id: string; name: string; avatarUrl?: string };
  title: string;
  body: string;
  category: string;
  createdAt: string;
  likeCount: number;
  commentCount: number;
  liked: boolean;
  saved: boolean;
  reported?: boolean;
  hiddenByReports?: boolean;
  notificationsEnabled?: boolean;
  announcement?:PostAnnouncement|null;
  tags: string[];
  media: { id: string; url: string; width: number; height: number }[];
  faculties: { id: string; name: string }[];
  programs: { id: string; name: string; facultyId: string }[];
};
export type CommunityComment = {
  id: string;
  author: string;
  authorId: string;
  avatarUrl?: string;
  body: string;
  createdAt: number;
  parentId: string | null;
  liked: boolean;
  likeCount?: number;
};
export type CommunityCatalog = {
  faculties: {id:string;name:string}[];
  programs: {id:string;name:string;faculty_id:string}[];
  mediaEnabled:boolean;
  canClassify:boolean;
  readOnly:boolean;
};
export type AnnouncementTarget = { facultyIds: string[]; programIds: string[] };
export type PostNotification = {id:string;postId:string;kind:'like'|'comment'|'announcement';actor:string;title:string;preview:string;createdAt:string;read:boolean};
const messages: Record<string, string> = {
  session_expired: 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบอีกครั้ง',
  community_unavailable: 'โหลดข้อมูลชุมชนไม่ได้ กรุณาลองอีกครั้ง',
  invalid_post: 'กรุณากรอกโพสต์ไม่เกิน 2,000 ตัวอักษร และแฮชแท็กไม่เกิน 20 แท็ก',
  invalid_comment: 'กรุณากรอกความคิดเห็นไม่เกิน 2,000 ตัวอักษร',
  invalid_reply: 'ไม่พบความคิดเห็นที่ต้องการตอบกลับ กรุณาโหลดใหม่',
  invalid_media: 'รูปนี้ใช้กับโพสต์ไม่ได้ กรุณาเลือกรูปใหม่',
  media_not_configured: 'ระบบแนบรูปยังไม่พร้อม สามารถเผยแพร่ข้อความก่อนได้',
  media_unavailable: 'อัปโหลดรูปไม่ได้ กรุณาลองอีกครั้ง',
  invalid_image: 'กรุณาใช้รูป JPG, PNG หรือ WebP ขนาดไม่เกิน 5 MB',
  image_too_large: 'รูปใหญ่เกิน 5 MB กรุณาเลือกรูปขนาดเล็กลง',
  upload_limit: 'มีรูปที่ยังไม่ได้เผยแพร่หลายรูป กรุณาลองใหม่ภายหลัง',
  upload_busy: 'ระบบกำลังอัปโหลดหลายรูป กรุณาลองอีกครั้ง',
  request_conflict: 'รายการนี้เปลี่ยนแปลงแล้ว กรุณาลองส่งใหม่',
  post_not_found: 'ไม่พบโพสต์นี้',
  post_owner_required: 'จัดการได้เฉพาะโพสต์ของคุณเท่านั้น',
  invalid_report_reason: 'กรุณาเลือกเหตุผลและระบุรายละเอียดไม่เกิน 500 ตัวอักษร',
  report_own_post: 'รายงานโพสต์ของตัวเองไม่ได้',
  invalid_report_filter: 'ตัวกรองรายงานไม่ถูกต้อง',
  invalid_report_review: 'สถานะรายงานไม่ถูกต้อง',
  report_not_found: 'ไม่พบรายงานนี้ กรุณาโหลดรายการใหม่',
  invalid_notification_preference: 'ตั้งค่าการแจ้งเตือนไม่สำเร็จ กรุณาลองอีกครั้ง',
  invalid_announcement_read: 'บันทึกการอ่านประกาศไม่ได้ กรุณาลองอีกครั้ง',
  admin_required: 'หน้านี้ใช้ได้เฉพาะผู้ดูแลชุมชน',
  account_not_found: 'ไม่พบบัญชีนี้ กรุณาตรวจอีเมลและให้เจ้าของบัญชีสมัครสมาชิกก่อน',
  account_not_verified: 'บัญชีนี้ยังไม่ยืนยันอีเมล กรุณาให้เจ้าของบัญชียืนยัน OTP ก่อนเพิ่มสิทธิ์',
  university_email_required: 'กรุณาใช้อีเมลมหาวิทยาลัย @rmutp.ac.th',
  admin_account_protected: 'หน้านี้ไม่สามารถเปลี่ยนสิทธิ์บัญชีแอดมินได้',
  invalid_memberships: 'กรุณาตรวจสอบสังกัดที่เลือกแล้วลองใหม่',
  membership_conflict: 'สิทธิ์บัญชีนี้เปลี่ยนไปแล้ว กรุณาโหลดข้อมูลล่าสุดก่อนแก้ไข',
  organization_scope_required: 'กรุณาระบุคณะที่สโมดูแลอย่างน้อย 1 คณะ',
  invalid_organization_name: 'กรุณากรอกชื่อ 1–120 ตัวอักษร',
  invalid_faculties: 'ไม่พบคณะที่เลือก กรุณาโหลดข้อมูลล่าสุด',
  organization_conflict: 'มีชื่อสโมนี้แล้ว แต่ดูแลคนละคณะ กรุณาตรวจสังกัดอีกครั้ง',
  admin_reauthentication_required: 'กรุณากรอกรหัสผ่านของคุณเพื่อยืนยันการเปลี่ยนสิทธิ์แอดมิน',
  admin_reauthentication_failed: 'รหัสผ่านของคุณไม่ถูกต้อง กรุณากรอกใหม่',
  admin_change_rate_limited: 'ยืนยันรหัสผ่านผิดหลายครั้ง กรุณารอ 15 นาทีแล้วลองอีกครั้ง',
  admin_change_busy: 'ระบบกำลังตรวจสอบหลายคำขอ กรุณาลองอีกครั้งสักครู่',
  last_admin_required: 'ไม่สามารถถอนผู้ดูแลชุมชนคนสุดท้ายได้',
  admin_self_change_forbidden: 'ไม่สามารถถอนสิทธิ์แอดมินของบัญชีที่กำลังใช้งานได้',
  admin_role_conflict: 'สิทธิ์บัญชีนี้เปลี่ยนไปแล้ว กรุณาโหลดสิทธิ์ล่าสุดก่อนทำรายการ',
  invalid_admin_change: 'ข้อมูลเปลี่ยนสิทธิ์แอดมินไม่ถูกต้อง กรุณาโหลดสิทธิ์ล่าสุด',
  invalid_permissions: 'กรุณาเลือกสิทธิ์ที่ต้องการแล้วลองใหม่',
  campus_catalog_managed: 'ระบบนี้ใช้รายชื่อคณะของศูนย์พระนครเหนือที่กำหนดไว้แล้ว',
  invalid_labels: 'กรุณาเลือกคณะหรือสาขาของศูนย์พระนครเหนือ',
  organization_permission_required: 'บัญชีนี้ไม่มีสิทธิ์เผยแพร่ประกาศ',
  community_read_only:'บัญชีแอดมินดูข้อมูลชุมชนและจัดการสิทธิ์ได้เท่านั้น',
  permissions_conflict: 'สิทธิ์บัญชีนี้เปลี่ยนไปแล้ว กรุณาโหลดสิทธิ์ล่าสุดก่อนบันทึก',
  invalid_member_filter: 'ตัวกรองรายชื่อไม่ถูกต้อง กรุณาค้นหาใหม่',
  invalid_filter:'ตัวกรองไม่ถูกต้อง กรุณาเลือกใหม่',
};
export async function communityRequest<T>(
  token: string,
  path: string,
  method = 'GET',
  data?: object,
): Promise<T> {
  if (!apiUrl) throw new Error('ยังไม่ได้ตั้งค่าที่อยู่ Backend สำหรับอุปกรณ์นี้');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 45000);
  try {
    const response = await fetch(
      `${apiUrl.replace(/\/$/, '')}/community${path}`,
      {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(data ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(data ? { body: JSON.stringify(data) } : {}),
        signal: controller.signal,
      },
    );
    const result = await response.json();
    if (!response.ok)
      throw Object.assign(new Error(messages[result.error] ?? 'ทำรายการไม่ได้ กรุณาลองอีกครั้ง'), { code: result.error });
    return result as T;
  } catch (error) {
    if (
      controller.signal.aborted ||
      error instanceof TypeError ||
      error instanceof SyntaxError
    )
      throw new Error('ติดต่อระบบไม่ได้ กรุณาตรวจการเชื่อมต่อแล้วลองอีกครั้ง');
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
export const requestId = () =>
  `request_${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}_${Math.random().toString(36).slice(2)}`;
export function contentFromApi(post: ApiPost): ContentItem {
  const first = post.media[0];
  return {
    id: post.id,
    kind: 'post',
    live: true,
    authorId: post.author.id,
    author: post.author.name,
    avatarUrl: post.author.avatarUrl,
    title: post.title,
    body: post.body,
    category: post.category,
    tags: post.tags,
    date: post.createdAt.slice(0, 10),
    createdAt: post.createdAt,
    faculty: post.faculties.map((f) => f.name).join(' · '),
    faculties: post.faculties,
    programs: post.programs,
    likes: post.likeCount,
    reported: post.reported,
    hiddenByReports: post.hiddenByReports,
    commentCount: post.commentCount,
    notificationsEnabled: post.notificationsEnabled,
    announcement:post.announcement??undefined,
    ...(first
      ? { photo: { uri: first.url, width: first.width, height: first.height } }
      : {}),
  };
}
