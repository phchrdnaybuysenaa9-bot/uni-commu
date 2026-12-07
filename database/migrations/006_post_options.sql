USE unicommu_dev;
ALTER TABLE posts ADD COLUMN notifications_enabled boolean NOT NULL DEFAULT true;
CREATE TABLE post_notifications (
  id char(36) PRIMARY KEY,
  recipient_id bigint unsigned NOT NULL,
  actor_id bigint unsigned NOT NULL,
  post_id char(36) NOT NULL,
  kind varchar(10) NOT NULL CHECK (kind IN ('like','comment')),
  comment_id char(36),
  event_key varchar(100) NOT NULL,
  created_at timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  read_at timestamp(3),
  UNIQUE (recipient_id,event_key),
  CHECK (recipient_id <> actor_id),
  CHECK ((kind='like' AND comment_id IS NULL) OR (kind='comment' AND comment_id IS NOT NULL)),
  FOREIGN KEY (recipient_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE,
  FOREIGN KEY (comment_id,post_id) REFERENCES comments(id,post_id) ON DELETE CASCADE,
  INDEX idx_post_notifications_recipient (recipient_id,created_at DESC,id DESC),
  INDEX idx_post_notifications_post (post_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
