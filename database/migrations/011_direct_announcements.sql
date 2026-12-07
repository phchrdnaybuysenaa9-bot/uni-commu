USE unicommu_dev;
ALTER TABLE post_announcements ADD COLUMN directly_published boolean NOT NULL DEFAULT false;

START TRANSACTION;

-- RMUTP undergraduate admissions and the engineering faculty's program list.
-- https://admission.rmutp.ac.th/
-- https://sime.eng.rmutp.ac.th/
-- Keep any existing program IDs, including programs already used by posts.
INSERT INTO programs (id, faculty_id, name)
SELECT seed.id, faculty.id, seed.name
FROM (
  SELECT 'c60b35a8-4279-4f78-8821-000000000101' AS id, 'คณะวิทยาศาสตร์และเทคโนโลยี' AS faculty_name, 'วิทยาการคอมพิวเตอร์' AS name
  UNION ALL
  SELECT 'c60b35a8-4279-4f78-8821-000000000102', 'คณะวิทยาศาสตร์และเทคโนโลยี', 'วิทยาการข้อมูลและเทคโนโลยีสารสนเทศ'
  UNION ALL
  SELECT 'c60b35a8-4279-4f78-8821-000000000103', 'คณะวิทยาศาสตร์และเทคโนโลยี', 'วิทยาศาสตร์และเทคโนโลยีสิ่งแวดล้อม'
  UNION ALL
  SELECT 'c60b35a8-4279-4f78-8821-000000000104', 'คณะวิทยาศาสตร์และเทคโนโลยี', 'วัสดุศาสตร์อุตสาหกรรม'
  UNION ALL
  SELECT 'c60b35a8-4279-4f78-8821-000000000105', 'คณะวิทยาศาสตร์และเทคโนโลยี', 'เทคโนโลยีสุขภาพ เครื่องสำอางและการชะลอวัย'
  UNION ALL
  SELECT 'c60b35a8-4279-4f78-8821-000000000106', 'คณะวิทยาศาสตร์และเทคโนโลยี', 'สถิติสารสนเทศ'
  UNION ALL
  SELECT 'c60b35a8-4279-4f78-8821-000000000107', 'คณะวิทยาศาสตร์และเทคโนโลยี', 'การจัดการสภาพภูมิอากาศและสิ่งแวดล้อม'
  UNION ALL
  SELECT 'c60b35a8-4279-4f78-8821-000000000108', 'คณะวิศวกรรมศาสตร์', 'วิศวกรรมเครื่องกล'
  UNION ALL
  SELECT 'c60b35a8-4279-4f78-8821-000000000109', 'คณะวิศวกรรมศาสตร์', 'วิศวกรรมอุตสาหการ'
  UNION ALL
  SELECT 'c60b35a8-4279-4f78-8821-000000000110', 'คณะวิศวกรรมศาสตร์', 'วิศวกรรมไฟฟ้า'
  UNION ALL
  SELECT 'c60b35a8-4279-4f78-8821-000000000111', 'คณะวิศวกรรมศาสตร์', 'วิศวกรรมไฟฟ้าสื่อสารและระบบอัจฉริยะ'
  UNION ALL
  SELECT 'c60b35a8-4279-4f78-8821-000000000112', 'คณะวิศวกรรมศาสตร์', 'วิศวกรรมคอมพิวเตอร์'
  UNION ALL
  SELECT 'c60b35a8-4279-4f78-8821-000000000113', 'คณะวิศวกรรมศาสตร์', 'วิศวกรรมเมคคาทรอนิกส์'
  UNION ALL
  SELECT 'c60b35a8-4279-4f78-8821-000000000114', 'คณะวิศวกรรมศาสตร์', 'วิศวกรรมโยธา'
  UNION ALL
  SELECT 'c60b35a8-4279-4f78-8821-000000000115', 'คณะวิศวกรรมศาสตร์', 'วิศวกรรมเครื่องมือและแม่พิมพ์'
  UNION ALL
  SELECT 'c60b35a8-4279-4f78-8821-000000000116', 'คณะวิศวกรรมศาสตร์', 'วิศวกรรมการจัดการอุตสาหกรรมเพื่อความยั่งยืน'
  UNION ALL
  SELECT 'c60b35a8-4279-4f78-8821-000000000117', 'คณะวิศวกรรมศาสตร์', 'อัญมณีรังสรรค์'
) AS seed
JOIN faculties faculty ON faculty.name = seed.faculty_name
JOIN campus_faculties cf ON cf.faculty_id = faculty.id
JOIN campuses campus ON campus.id = cf.campus_id
WHERE campus.name = 'ศูนย์พระนครเหนือ'
ON DUPLICATE KEY UPDATE programs.id = programs.id;

COMMIT;
