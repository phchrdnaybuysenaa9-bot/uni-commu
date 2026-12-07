CREATE TABLE admin_audit_log (
  id char(36) PRIMARY KEY,
  actor_id bigint UNSIGNED NOT NULL,
  action varchar(40) NOT NULL,
  target_type varchar(20) NOT NULL,
  target_id varchar(64) NOT NULL,
  before_state text NOT NULL,
  after_state text NOT NULL,
  created_at datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  FOREIGN KEY (actor_id) REFERENCES users(id),
  INDEX idx_admin_audit_actor(actor_id, created_at DESC)
);
