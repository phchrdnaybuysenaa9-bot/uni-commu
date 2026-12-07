# Community API

ฟีดชุมชนใช้ PostgreSQL ใน schema `unicommu` ผ่าน backend เดิมและ bearer session จากระบบล็อกอิน ทุก endpoint ต้องมีอีเมลที่ยืนยันแล้วและ session ที่ยังไม่หมดอายุ ไม่ใช้ Supabase Auth JWT และไม่ส่ง database/Storage secret ไปใน Expo

## เริ่มใช้งาน

รันจากโฟลเดอร์หลัก:

```powershell
npm.cmd --prefix backend run migrate:community
npm.cmd --prefix backend run migrate:post-options
npm.cmd --prefix backend run migrate:admin
npm.cmd --prefix backend run migrate:campus
npm.cmd --prefix backend run migrate:announcements
npm.cmd --prefix backend start
```

Migration PostgreSQL: `supabase/migrations/20261121090000_community.sql` เพิ่มเฉพาะตารางใหม่ พร้อม FK, indexes และ RLS ไม่ seed โพสต์ บัญชี หรือชื่อคณะ สคริปต์ตรวจ checksum และบันทึก migration history ป้องกันรันซ้ำ ส่วน MySQL 8.0.16+ ใช้ `database/migrations/005_community.sql` หลัง 001–004; ชุดทดสอบ SQL อัตโนมัติและฐานข้อมูลที่เชื่อมจริงในรอบนี้เป็น PostgreSQL

ตารางหลัก: `posts`, `post_media`, `hashtags`, `post_hashtags`, `post_likes`, `post_bookmarks`, `comments`, `comment_likes`, `post_reports`

ตารางจัดหมวดหมู่: `campuses`, `faculties`, `programs`, `campus_faculties`, `post_faculties`, `post_programs`

อาจารย์และสมาชิกสโมที่แอดมินมอบหมายใช้สิทธิ์ผู้เผยแพร่ประกาศร่วมกัน ผ่าน role `department` และสมาชิกกลุ่มส่วนกลางเดิมใน `organization_members` การสมัครบัญชีอย่างเดียวไม่ให้สิทธิ์เผยแพร่

แอดมินให้หรือถอนสิทธิ์ผู้เผยแพร่ประกาศและแอดมินได้จากหน้าโปรไฟล์ → จัดการสิทธิ์ โดยไม่ต้องเลือกคณะให้บัญชี
ดูการตั้งแอดมินคนแรกและ API ใน [ADMIN.md](ADMIN.md)

## Endpoints

| Method | Path | การทำงาน |
| --- | --- | --- |
| GET | `/community/posts` | ฟีดใหม่สุด แบ่งหน้าด้วย cursor |
| GET | `/community/announcements` | ประกาศเรียงตามเวลาเผยแพร่ พร้อมตัวกรองและ cursor |
| POST | `/community/announcements` | ผู้เผยแพร่สร้างประกาศพร้อมคณะและสาขาที่เกี่ยวข้อง |
| POST | `/community/posts` | สร้างโพสต์โดยใช้ผู้ใช้จาก session |
| GET | `/community/posts/:id` | รายละเอียดโพสต์ |
| DELETE | `/community/posts/:id` | เจ้าของลบโพสต์ออกจากชุมชน |
| PUT | `/community/posts/:id/notifications` | เจ้าของตั้ง `{ "enabled": true/false }` รายโพสต์ |
| PUT / DELETE | `/community/posts/:id/like` | กดใจ / เลิกกดใจ |
| PUT / DELETE | `/community/posts/:id/bookmark` | บันทึก / เลิกบันทึก |
| GET / POST | `/community/posts/:id/comments` | อ่านความคิดเห็น / ส่งความคิดเห็นหรือตอบกลับ |
| PUT / DELETE | `/community/comments/:id/like` | กดใจ / เลิกกดใจความคิดเห็น |
| PUT | `/community/posts/:id/report` | ส่งเหตุผล `reason` และรายละเอียดเสริม `detail` แยกตามบัญชี |
| GET | `/community/catalog` | ศูนย์พระนครเหนือ คณะวิทยาศาสตร์และเทคโนโลยีและสี่สาขาที่เปิดใช้ `canClassify`, `readOnly` และสถานะการแนบรูป |
| POST | `/community/media` | อัปโหลดรูปของผู้ใช้ปัจจุบัน |
| GET | `/community/notifications` | แจ้งเตือนประกาศของชุมชน และไลก์/ความคิดเห็นของโพสต์ตนเอง พร้อม cursor และยอดยังไม่อ่าน |
| PUT | `/community/notifications/:id/read` | ทำเครื่องหมายอ่านแล้วเฉพาะรายการของตน |
| PUT | `/community/notifications/read` | ทำเครื่องหมายอ่านแล้วทุกรายการของตน |
| PUT | `/community/notifications/announcements/read` | บันทึกว่าอ่านประกาศที่แสดงแล้ว รับ `postIds` ไม่เกิน 100 รายการต่อคำขอ |

โพสต์ที่มีรายงานจากอย่างน้อย 11 บัญชีจะถูกซ่อนจากฟีด หน้าประกาศ ค้นหา โปรไฟล์ รายการบันทึก และการแจ้งเตือน แอดมินเปิดดูได้จากหน้ารายงาน สถานะตรวจแล้วใช้ติดตามการตรวจแต่ละรายงาน ส่วนสถานะซ่อนของโพสต์บันทึกที่ตัวโพสต์

ฟีดรองรับ `limit` 1–30 (default 20), `cursor`, `category`, `q`, `facultyId`, `mine=1`, `saved=1` คำค้นใช้ parameterized SQL และ escape wildcard มีลำดับแน่นอนด้วย `created_at,id` คืน `items,nextCursor` ส่วน comment คืนครั้งละ 100 รายการพร้อม cursor

สร้างโพสต์:

```json
{
  "body": "ชวนเพื่อนทำกิจกรรม #ศูนย์A",
  "category": "กิจกรรม",
  "mediaIds": [],
  "clientRequestId": "unique_request_000001"
}
```

ข้อความ 1–2,000 Unicode code points หมวดหมู่: `เรื่องเรียน`, `กิจกรรม`, `ชีวิตในมหาวิทยาลัย` แฮชแท็กเป็นตัวเลือก แยกจากข้อความอัตโนมัติและไม่ซ้ำ สูงสุด 20 แท็ก แท็กละ 80 ตัวอักษร ส่ง `authorId`, role หรือป้ายคณะมากับ POST ไม่ได้

`clientRequestId` เป็นค่าคงที่ของการส่งครั้งนั้น หากเครือข่ายหลุดให้ส่งซ้ำด้วยค่าเดิมและเนื้อหาเดิม เซิร์ฟเวอร์คืนโพสต์เดิม ไม่สร้างซ้ำ หากเนื้อหาต่างกันได้ 409 ความคิดเห็นใช้หลักเดียวกัน พร้อม `parentId` ของความคิดเห็นหลักในโพสต์เดียวกัน ไลก์/บันทึกเป็น PUT/DELETE ที่ทำซ้ำได้อย่างปลอดภัยและมี unique key คู่โพสต์/บัญชี

## การเลือกคณะและสาขา

`POST /community/announcements` รับข้อมูลเหมือนการสร้างโพสต์ และเพิ่ม `facultyIds` กับ `programIds` เป็นรายการ UUID แบบไม่บังคับ สาขาจะเพิ่มคณะต้นสังกัดให้ด้วย เว้นทั้งสองค่าไว้สำหรับประกาศทั่วไป ผู้ใช้ต้องมี role `department` และได้รับอนุมัติเป็นสมาชิกกลุ่มส่วนกลาง

`GET /catalog` คืนรายการคณะและสาขาของศูนย์พระนครเหนือพร้อม `canClassify` ที่ตรวจจากฐานข้อมูล กด `+` ที่หน้าชุมชนเพื่อสร้างประกาศ เลือกคณะวิทยาศาสตร์และเทคโนโลยี และระบุได้หลายสาขาจากวิทยาการคอมพิวเตอร์ วิทยาศาสตร์และเทคโนโลยีสิ่งแวดล้อม วัสดุศาสตร์อุตสาหกรรม และวิทยาการข้อมูลและเทคโนโลยีสารสนเทศ

หลัง migration ศูนย์พระนครเหนือและประกาศ ให้รัน `npm run migrate:direct-announcements` จาก `backend` เพื่อเพิ่มรายชื่อสาขาปริญญาตรีและเตรียมระบบสร้างประกาศใน Supabase ส่วน MySQL ใช้ `011_direct_announcements.sql`

แอดมินมี `readOnly: true` และ `canClassify: false` แม้ยังมีสมาชิกกลุ่มส่วนกลางเดิมอยู่ ใช้อ่านฟีด ประกาศ ความคิดเห็น แจ้งเตือน และจัดการสิทธิ์ผ่าน `/admin` ได้ คำขอแก้เนื้อหาชุมชนทุกชนิดคืน `403 community_read_only` ยกเว้นทำเครื่องหมายแจ้งเตือนว่าอ่านแล้ว การเพิ่ม/ถอนสิทธิ์ยังใช้การตรวจแอดมินและการยืนยันเดิม

## สร้างประกาศและแจ้งทุกบัญชี

Migration `20261204090000_post_announcements.sql` เพิ่ม `post_announcements` และ `announcement_notifications` พร้อม FK/index/RLS โดยไม่แก้ตารางแจ้งเตือนกิจกรรมเดิม ส่วน MySQL ใช้ `009_post_announcements.sql`

เมื่อผู้เผยแพร่กดเผยแพร่ ประกาศจะขึ้นทั้งในฟีดและหน้าประกาศ ทุกบัญชีที่ยืนยันอีเมลแล้ว ณ เวลานั้นจะได้รับ “มีประกาศใหม่” ในแอป การตรวจสิทธิ์ การสร้างโพสต์ ป้ายคณะและสาขา และการสร้างรายการแจ้งเตือนอยู่ใน transaction เดียว

หนึ่งประกาศมีหนึ่งแจ้งเตือนต่อผู้รับ การส่งซ้ำด้วย `clientRequestId` และเนื้อหาเดิมคืนประกาศเดิม เจ้าของลบประกาศจากเมนูโพสต์เพื่อนำออกจากทั้งสองหน้าและรายการแจ้งเตือน

โพสต์ที่เคยถูกปักเป็นประกาศจะแสดงเป็นโพสต์ทั่วไปในฟีด ประวัติเดิมยังเก็บในฐานข้อมูล ส่วนหน้าประกาศและการแจ้งเตือนจะแสดงรายการที่สร้างผ่านช่องทางเผยแพร่ประกาศโดยตรง

`GET /announcements` รองรับ `facultyId`, `programId`, `category`, `q`, `since` (ISO UTC), `limit` 1–30 และ `cursor` เรียงตาม `published_at,post_id` เลือกหมวดหมู่โดยใช้ทุกคณะได้ ตัวกรองวันนี้/7 วันล่าสุดใช้เวลาประเทศไทย หน้านี้ใช้ข้อมูลจริงและไม่ผสมประกาศตัวอย่าง

`GET /notifications` รวม `kind: announcement|like|comment` พร้อมยอดยังไม่อ่านรวมและยอดประกาศที่ยังไม่อ่านทั้งบัญชี หน้าแรกและหน้าแจ้งเตือนแสดงยอดประกาศใหม่ในป้ายที่เปิดหน้าประกาศได้ หน้าประกาศแสดงป้าย “ใหม่” จากสถานะอ่านของแต่ละบัญชี เมื่อออกจากหน้า แอปบันทึกสถานะเฉพาะประกาศที่โหลดมาแสดงแล้ว

## เมนูเจ้าของโพสต์

Migration `20261123090000_post_options.sql` เพิ่ม `posts.notifications_enabled` และตาราง `post_notifications` พร้อม RLS ส่วน MySQL ใช้ `006_post_options.sql` หลัง 005 ใช้คำสั่ง migration เดิมซ้ำได้โดยตรวจ checksum ผ่าน helper ใน `backend/src/database/migrate.mjs`

เมนูสามจุดให้เจ้าของลบโพสต์หรือสลับการแจ้งเตือนรายโพสต์ ส่วนทุกบัญชีคัดลอกลิงก์ได้ และโพสต์ของผู้อื่นมีรายงานแทนการลบ การลบต้องยืนยันก่อนเรียก API โดยตรวจ author ID จาก session ที่เซิร์ฟเวอร์ทุกครั้ง ใช้ soft delete: เนื้อหาและข้อมูลประกอบคงอยู่ในฐานข้อมูล แต่ฟีด ค้นหา รายละเอียด ความคิดเห็น บันทึก และแจ้งเตือนจะไม่แสดงโพสต์ที่ลบแล้ว URL รูปที่เซ็นไปก่อนหน้าอาจยังเปิดได้จนหมดอายุ

ไลก์และความคิดเห็นจากบัญชีอื่นสร้างแจ้งเตือนในแอปให้เจ้าของ ไม่แจ้งกิจกรรมของตนเอง การส่งคำขอซ้ำไม่สร้างแจ้งเตือนซ้ำ การปิดแจ้งเตือนหยุดเฉพาะกิจกรรมใหม่ของโพสต์นั้น ส่วนรายการเดิมยังอยู่ เมื่อเปิดกลับจะรับกิจกรรมใหม่ต่อได้ ยังไม่ส่ง native push ไปหน้าจอล็อก แอปโหลดใหม่เมื่อเปิดหน้าฟีด/การแจ้งเตือน กลับเข้า foreground และทุก 15 วินาทีขณะใช้งาน

ลิงก์แชร์ใช้ `EXPO_PUBLIC_WEB_URL` ถ้าตั้งไว้ หรือ origin ของหน้าเว็บปัจจุบัน; native ใช้ Expo Linking เป็น fallback ลิงก์จาก localhost ไม่ใช่เว็บไซต์สาธารณะ หากจะส่งให้คนนอกเครื่องต้องตั้งค่าที่อยู่เว็บที่ deploy แล้ว ผู้เปิดลิงก์ยังต้องเข้าสู่ระบบมหาวิทยาลัย

## รูปภาพ

ตั้งค่าใน `backend/.env` และ Render backend เท่านั้น:

```dotenv
SUPABASE_URL=https://YOUR_PROJECT.supabase.co
SUPABASE_SECRET_KEY=YOUR_SERVER_ONLY_SECRET_KEY
```

ใช้ Secret key ที่ขึ้นต้น `sb_secret_` จาก Supabase → Settings → API Keys ส่งผ่าน `apikey` header เท่านั้น ถ้าโปรเจกต์ยังใช้คีย์ JWT แบบเดิม รองรับ `SUPABASE_SERVICE_ROLE_KEY` เป็น fallback ด้วย ห้ามใช้ prefix `EXPO_PUBLIC_` กับ secret จากนั้นรัน `npm.cmd --prefix backend run setup:storage` เพื่อสร้าง private bucket `unicommu-posts` และรีสตาร์ต backend

อัปโหลดด้วย `{ "base64": "..." }` สูงสุด 5 MB รองรับภาพนิ่ง JPEG/PNG/WebP เซิร์ฟเวอร์ decode ตรวจชนิดจริงและจำกัด 25 ล้านพิกเซลก่อนหมุนตาม orientation, ย่อไม่เกิน 1920×1920, encode WebP ใหม่และตัด metadata ที่ฝังในรูป รูปใน DB เป็นตำแหน่ง Storage และขนาด ไม่เก็บ base64 ส่วน URL ที่เซ็นให้ดูรูปมีอายุ 1 ชั่วโมง โหลดฟีดใหม่เพื่อรับลิงก์ใหม่

API รองรับรูปสูงสุด 8 รูปต่อโพสต์ หน้าสร้างโพสต์รอบนี้ให้แนบและแสดง 1 รูป รูปที่อัปโหลดต้องเป็นของบัญชีเดียวกันและยังไม่ผูกกับโพสต์อื่น หากยังไม่ตั้งค่า Storage แอปยังโพสต์ข้อความได้ มีเพดานรูปที่ยังไม่เผยแพร่ 16 รูปต่อบัญชี ควรเพิ่มงานล้างไฟล์ที่ถูกทิ้งก่อนเปิดรับใช้งานวงกว้าง

## ตรวจสอบ

```powershell
npm.cmd --prefix backend test
```

ชุดทดสอบใช้ PostgreSQL แยกใน PGlite ไม่มีการส่ง OTP หรืออีเมล ทดสอบการเก็บข้อมูล การส่งซ้ำ ขอบเขตคณะและสาขา การแยกบัญชี pagination ความคิดเห็นข้ามโพสต์ รูป และ RLS

ทดสอบกับ PostgreSQL ที่ตั้งค่าไว้ (รันใน `backend/`):

```powershell
$env:RUN_COMMUNITY_DB_TESTS='true'
node --env-file-if-exists=.env --test tests/community.integration.test.mjs
```

ใช้บัญชี/โพสต์สังเคราะห์ใน transaction และ rollback ทั้งหมดหลังตรวจสอบ ไม่ส่งอีเมล
