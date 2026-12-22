-- +goose Up
CREATE TABLE cli_login (
  device_hash TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL UNIQUE,
  address_hash TEXT NOT NULL,
  approved_by CHAR(26) REFERENCES "session"(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL DEFAULT now() + interval '10 minutes'
);
CREATE INDEX cli_login_expiry ON cli_login(expires_at);
CREATE INDEX cli_login_address ON cli_login(address_hash);

-- +goose Down
DROP TABLE cli_login;
