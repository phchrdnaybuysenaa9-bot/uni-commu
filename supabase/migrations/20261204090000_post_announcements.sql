BEGIN;
CREATE TABLE unicommu.post_announcements (
  post_id uuid PRIMARY KEY REFERENCES unicommu.posts(id) ON DELETE CASCADE,
  published_by bigint NOT NULL REFERENCES unicommu.users(id),
  published_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  active boolean NOT NULL DEFAULT true
);
CREATE INDEX idx_post_announcements_feed ON unicommu.post_announcements(published_at DESC,post_id DESC) WHERE active;
CREATE TABLE unicommu.announcement_notifications (
  id uuid PRIMARY KEY,
  recipient_id bigint NOT NULL REFERENCES unicommu.users(id) ON DELETE CASCADE,
  post_id uuid NOT NULL REFERENCES unicommu.post_announcements(post_id) ON DELETE CASCADE,
  created_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  read_at timestamptz(3),
  UNIQUE(recipient_id,post_id)
);
CREATE INDEX idx_announcement_notifications_inbox ON unicommu.announcement_notifications(recipient_id,created_at DESC,id DESC);
ALTER TABLE unicommu.post_announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE unicommu.announcement_notifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON unicommu.post_announcements,unicommu.announcement_notifications FROM PUBLIC,anon,authenticated;
COMMIT;
