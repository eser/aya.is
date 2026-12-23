-- +goose Up
-- Pending claims must never enter the routing table or the legacy DNS sync worker.
CREATE TABLE profile_domain_claim (
  profile_id CHAR(26) NOT NULL REFERENCES profile(id) ON DELETE CASCADE,
  domain TEXT NOT NULL,
  challenge TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '7 days'),
  PRIMARY KEY (profile_id, domain)
);

-- +goose Down
DROP TABLE profile_domain_claim;
