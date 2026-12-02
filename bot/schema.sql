CREATE TABLE IF NOT EXISTS access_codes (
  code_hash TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL,
  redeemed_at INTEGER,
  revoked_at INTEGER
);

CREATE INDEX IF NOT EXISTS access_codes_created_at ON access_codes(created_at);
