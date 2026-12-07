BEGIN;

-- Reports are unique by post and reporting account.
ALTER TABLE unicommu.posts ADD COLUMN report_hidden_at timestamptz(3);

UPDATE unicommu.posts
SET report_hidden_at = CURRENT_TIMESTAMP
WHERE deleted_at IS NULL AND id IN (
  SELECT post_id FROM unicommu.post_reports GROUP BY post_id HAVING COUNT(*) >= 11
);

COMMIT;
