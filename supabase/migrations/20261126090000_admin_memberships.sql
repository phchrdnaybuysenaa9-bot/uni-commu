BEGIN;
CREATE TABLE unicommu.admin_audit_log (
  id uuid PRIMARY KEY,
  actor_id bigint NOT NULL REFERENCES unicommu.users(id),
  action varchar(40) NOT NULL,
  target_type varchar(20) NOT NULL,
  target_id varchar(64) NOT NULL,
  before_state text NOT NULL,
  after_state text NOT NULL,
  created_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_admin_audit_actor ON unicommu.admin_audit_log(actor_id, created_at DESC);
ALTER TABLE unicommu.admin_audit_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON unicommu.admin_audit_log FROM PUBLIC, anon, authenticated;
COMMIT;
