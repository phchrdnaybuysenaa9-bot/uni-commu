BEGIN;
ALTER TABLE unicommu.posts ADD COLUMN notifications_enabled boolean NOT NULL DEFAULT true;
CREATE TABLE unicommu.post_notifications (
  id uuid PRIMARY KEY,
  recipient_id bigint NOT NULL REFERENCES unicommu.users(id) ON DELETE CASCADE,
  actor_id bigint NOT NULL REFERENCES unicommu.users(id) ON DELETE CASCADE,
  post_id uuid NOT NULL REFERENCES unicommu.posts(id) ON DELETE CASCADE,
  kind varchar(10) NOT NULL CHECK (kind IN ('like','comment')),
  comment_id uuid,
  event_key varchar(100) NOT NULL,
  created_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  read_at timestamptz(3),
  UNIQUE (recipient_id,event_key),
  CHECK (recipient_id <> actor_id),
  CHECK ((kind='like' AND comment_id IS NULL) OR (kind='comment' AND comment_id IS NOT NULL)),
  FOREIGN KEY (comment_id,post_id) REFERENCES unicommu.comments(id,post_id) ON DELETE CASCADE
);
CREATE INDEX idx_post_notifications_recipient ON unicommu.post_notifications(recipient_id,created_at DESC,id DESC);
CREATE INDEX idx_post_notifications_post ON unicommu.post_notifications(post_id);
ALTER TABLE unicommu.post_notifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON unicommu.post_notifications FROM PUBLIC,anon,authenticated;
COMMIT;
