USE unicommu_dev;

ALTER TABLE post_reports
  ADD COLUMN id char(36) NOT NULL DEFAULT (UUID()),
  ADD COLUMN reason varchar(32) NULL,
  ADD COLUMN detail varchar(500) NULL,
  ADD COLUMN reviewed_at timestamp(3) NULL,
  ADD UNIQUE KEY uq_post_reports_id (id),
  ADD INDEX idx_post_reports_review_queue (reviewed_at, created_at DESC, id DESC);
