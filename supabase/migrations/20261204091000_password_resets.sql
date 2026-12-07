BEGIN;
CREATE TABLE unicommu.password_resets (
  user_id bigint PRIMARY KEY REFERENCES unicommu.users(id) ON DELETE CASCADE,
  challenge_hash bytea NOT NULL UNIQUE CHECK (octet_length(challenge_hash) = 32),
  code_hash bytea CHECK (octet_length(code_hash) = 32),
  expires_at timestamptz NOT NULL,
  attempts smallint NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5)
);
ALTER TABLE unicommu.password_resets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON unicommu.password_resets FROM PUBLIC, anon, authenticated;
COMMIT;
