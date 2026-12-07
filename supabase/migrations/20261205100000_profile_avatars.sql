BEGIN;

ALTER TABLE unicommu.users ADD COLUMN avatar_object_path varchar(200);

COMMIT;
