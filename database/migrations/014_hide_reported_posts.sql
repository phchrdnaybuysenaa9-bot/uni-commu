USE unicommu_dev;

ALTER TABLE posts ADD COLUMN report_hidden_at timestamp(3) NULL;

UPDATE posts
SET report_hidden_at = CURRENT_TIMESTAMP(3)
WHERE deleted_at IS NULL AND id IN (
  SELECT post_id FROM post_reports GROUP BY post_id HAVING COUNT(*) >= 11
);
