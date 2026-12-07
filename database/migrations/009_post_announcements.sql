USE unicommu_dev;
CREATE TABLE post_announcements (
  post_id char(36) PRIMARY KEY,
  published_by bigint unsigned NOT NULL,
  published_at timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  active boolean NOT NULL DEFAULT true,
  FOREIGN KEY(post_id) REFERENCES posts(id) ON DELETE CASCADE,
  FOREIGN KEY(published_by) REFERENCES users(id),
  INDEX idx_post_announcements_feed(active,published_at DESC,post_id DESC)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
CREATE TABLE announcement_notifications (
  id char(36) PRIMARY KEY,
  recipient_id bigint unsigned NOT NULL,
  post_id char(36) NOT NULL,
  created_at timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  read_at timestamp(3),
  UNIQUE(recipient_id,post_id),
  FOREIGN KEY(recipient_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY(post_id) REFERENCES post_announcements(post_id) ON DELETE CASCADE,
  INDEX idx_announcement_notifications_inbox(recipient_id,created_at DESC,id DESC)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
