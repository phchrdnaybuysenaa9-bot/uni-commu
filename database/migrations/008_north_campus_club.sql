-- MySQL 8 equivalent of 20261126120000_north_campus_club.sql.
START TRANSACTION;
INSERT IGNORE INTO campuses(id,name) VALUES ('c60b35a8-4279-4f78-8821-000000000001','ศูนย์พระนครเหนือ');
INSERT IGNORE INTO faculties(id,name) VALUES
 ('c60b35a8-4279-4f78-8821-000000000003','คณะวิศวกรรมศาสตร์'),
 ('c60b35a8-4279-4f78-8821-000000000004','คณะวิทยาศาสตร์และเทคโนโลยี');
INSERT IGNORE INTO campus_faculties(campus_id,faculty_id)
 SELECT c.id,f.id FROM campuses c CROSS JOIN faculties f
 WHERE c.name='ศูนย์พระนครเหนือ' AND f.name IN ('คณะวิศวกรรมศาสตร์','คณะวิทยาศาสตร์และเทคโนโลยี');
INSERT IGNORE INTO organizations(id,name,kind) VALUES
 ('c60b35a8-4279-4f78-8821-000000000002','สโมสรนักศึกษา ศูนย์พระนครเหนือ','student_club');
INSERT IGNORE INTO organization_faculties(organization_id,faculty_id)
 SELECT 'c60b35a8-4279-4f78-8821-000000000002',f.id FROM faculties f
 WHERE f.name IN ('คณะวิศวกรรมศาสตร์','คณะวิทยาศาสตร์และเทคโนโลยี');
-- Existing memberships are retained; reappoint individual accounts explicitly.
COMMIT;
