BEGIN;

-- Only announcements created through the new publishing flow appear in the app.
ALTER TABLE unicommu.post_announcements ADD COLUMN directly_published boolean NOT NULL DEFAULT false;

-- RMUTP undergraduate admissions and the engineering faculty's program list.
-- https://admission.rmutp.ac.th/
-- https://sime.eng.rmutp.ac.th/
-- Keep any existing program IDs, including programs already used by posts.
INSERT INTO unicommu.programs (id, faculty_id, name)
SELECT seed.id, faculty.id, seed.name
FROM (
  VALUES
  ('c60b35a8-4279-4f78-8821-000000000101'::uuid, 'คณะวิทยาศาสตร์และเทคโนโลยี', 'วิทยาการคอมพิวเตอร์'),
  ('c60b35a8-4279-4f78-8821-000000000102'::uuid, 'คณะวิทยาศาสตร์และเทคโนโลยี', 'วิทยาการข้อมูลและเทคโนโลยีสารสนเทศ'),
  ('c60b35a8-4279-4f78-8821-000000000103'::uuid, 'คณะวิทยาศาสตร์และเทคโนโลยี', 'วิทยาศาสตร์และเทคโนโลยีสิ่งแวดล้อม'),
  ('c60b35a8-4279-4f78-8821-000000000104'::uuid, 'คณะวิทยาศาสตร์และเทคโนโลยี', 'วัสดุศาสตร์อุตสาหกรรม'),
  ('c60b35a8-4279-4f78-8821-000000000105'::uuid, 'คณะวิทยาศาสตร์และเทคโนโลยี', 'เทคโนโลยีสุขภาพ เครื่องสำอางและการชะลอวัย'),
  ('c60b35a8-4279-4f78-8821-000000000106'::uuid, 'คณะวิทยาศาสตร์และเทคโนโลยี', 'สถิติสารสนเทศ'),
  ('c60b35a8-4279-4f78-8821-000000000107'::uuid, 'คณะวิทยาศาสตร์และเทคโนโลยี', 'การจัดการสภาพภูมิอากาศและสิ่งแวดล้อม'),
  ('c60b35a8-4279-4f78-8821-000000000108'::uuid, 'คณะวิศวกรรมศาสตร์', 'วิศวกรรมเครื่องกล'),
  ('c60b35a8-4279-4f78-8821-000000000109'::uuid, 'คณะวิศวกรรมศาสตร์', 'วิศวกรรมอุตสาหการ'),
  ('c60b35a8-4279-4f78-8821-000000000110'::uuid, 'คณะวิศวกรรมศาสตร์', 'วิศวกรรมไฟฟ้า'),
  ('c60b35a8-4279-4f78-8821-000000000111'::uuid, 'คณะวิศวกรรมศาสตร์', 'วิศวกรรมไฟฟ้าสื่อสารและระบบอัจฉริยะ'),
  ('c60b35a8-4279-4f78-8821-000000000112'::uuid, 'คณะวิศวกรรมศาสตร์', 'วิศวกรรมคอมพิวเตอร์'),
  ('c60b35a8-4279-4f78-8821-000000000113'::uuid, 'คณะวิศวกรรมศาสตร์', 'วิศวกรรมเมคคาทรอนิกส์'),
  ('c60b35a8-4279-4f78-8821-000000000114'::uuid, 'คณะวิศวกรรมศาสตร์', 'วิศวกรรมโยธา'),
  ('c60b35a8-4279-4f78-8821-000000000115'::uuid, 'คณะวิศวกรรมศาสตร์', 'วิศวกรรมเครื่องมือและแม่พิมพ์'),
  ('c60b35a8-4279-4f78-8821-000000000116'::uuid, 'คณะวิศวกรรมศาสตร์', 'วิศวกรรมการจัดการอุตสาหกรรมเพื่อความยั่งยืน'),
  ('c60b35a8-4279-4f78-8821-000000000117'::uuid, 'คณะวิศวกรรมศาสตร์', 'อัญมณีรังสรรค์')
) AS seed(id, faculty_name, name)
JOIN unicommu.faculties faculty ON faculty.name = seed.faculty_name
JOIN unicommu.campus_faculties cf ON cf.faculty_id = faculty.id
JOIN unicommu.campuses campus ON campus.id = cf.campus_id
WHERE campus.name = 'ศูนย์พระนครเหนือ'
ON CONFLICT (faculty_id, name) DO NOTHING;

COMMIT;
