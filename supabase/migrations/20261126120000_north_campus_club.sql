BEGIN;

-- RMUTP admission office: https://admission.rmutp.ac.th/ (North Bangkok campus).
-- Reuse existing faculty/campus IDs so existing post labels remain intact.
INSERT INTO unicommu.campuses(id,name) VALUES
 ('c60b35a8-4279-4f78-8821-000000000001','ศูนย์พระนครเหนือ') ON CONFLICT(name) DO NOTHING;
INSERT INTO unicommu.faculties(id,name) VALUES
 ('c60b35a8-4279-4f78-8821-000000000003','คณะวิศวกรรมศาสตร์'),
 ('c60b35a8-4279-4f78-8821-000000000004','คณะวิทยาศาสตร์และเทคโนโลยี') ON CONFLICT(name) DO NOTHING;
INSERT INTO unicommu.campus_faculties(campus_id,faculty_id)
 SELECT c.id,f.id FROM unicommu.campuses c CROSS JOIN unicommu.faculties f
 WHERE c.name='ศูนย์พระนครเหนือ' AND f.name IN ('คณะวิศวกรรมศาสตร์','คณะวิทยาศาสตร์และเทคโนโลยี')
 ON CONFLICT DO NOTHING;
INSERT INTO unicommu.organizations(id,name,kind) VALUES
 ('c60b35a8-4279-4f78-8821-000000000002','สโมสรนักศึกษา ศูนย์พระนครเหนือ','student_club') ON CONFLICT(id) DO NOTHING;
INSERT INTO unicommu.organization_faculties(organization_id,faculty_id)
 SELECT 'c60b35a8-4279-4f78-8821-000000000002',f.id FROM unicommu.faculties f
 WHERE f.name IN ('คณะวิศวกรรมศาสตร์','คณะวิทยาศาสตร์และเทคโนโลยี') ON CONFLICT DO NOTHING;

-- Existing memberships and their history stay untouched. Reappoint an existing
-- club account through the admin form, or the explicit per-account maintenance CLI.

COMMIT;
