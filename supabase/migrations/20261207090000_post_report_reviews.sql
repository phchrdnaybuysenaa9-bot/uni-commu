BEGIN;

ALTER TABLE unicommu.post_reports
  ADD COLUMN id uuid NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN reason varchar(32),
  ADD COLUMN detail varchar(500),
  ADD COLUMN reviewed_at timestamptz(3),
  ADD CONSTRAINT uq_post_reports_id UNIQUE (id);

CREATE INDEX idx_post_reports_review_queue
  ON unicommu.post_reports (reviewed_at, created_at DESC, id DESC);

COMMIT;
