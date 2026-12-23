-- name: StartDomainClaim :one
WITH owner AS (
  SELECT profile_id FROM owned_file_space WHERE viewer = sqlc.arg(viewer) AND slug = sqlc.arg(slug)
), cleanup AS (
  DELETE FROM profile_domain_claim WHERE profile_id IN (SELECT profile_id FROM owner)
    AND expires_at <= NOW() AND domain <> sqlc.arg(domain)
)
INSERT INTO profile_domain_claim AS c (profile_id, domain, challenge)
SELECT o.profile_id, sqlc.arg(domain), sqlc.arg(challenge) FROM owner o
WHERE NOT EXISTS (SELECT 1 FROM profile_custom_domain d WHERE lower(d.domain) = sqlc.arg(domain)
  OR (d.www_prefix AND 'www.' || lower(d.domain) = sqlc.arg(domain)))
AND (SELECT count(*) FROM profile_domain_claim p WHERE p.profile_id = o.profile_id
  AND p.expires_at > NOW() AND p.domain <> sqlc.arg(domain)) < 10
ON CONFLICT (profile_id, domain) DO UPDATE SET
  challenge = CASE WHEN c.expires_at > NOW() THEN c.challenge ELSE excluded.challenge END,
  expires_at = GREATEST(c.expires_at, excluded.expires_at)
RETURNING challenge;

-- name: ListDomainClaims :many
SELECT c.domain, c.challenge FROM profile_domain_claim c
JOIN owned_file_space a ON a.profile_id = c.profile_id
WHERE a.viewer = sqlc.arg(viewer) AND a.slug = sqlc.arg(slug)
AND c.expires_at > NOW() ORDER BY c.domain;

-- name: CompleteDomainClaim :one
WITH added AS (
  INSERT INTO profile_custom_domain (id, profile_id, domain, www_prefix,
    verification_status, dns_verified_at, last_dns_check_at)
  SELECT sqlc.arg(id), c.profile_id, c.domain, FALSE, 'verified', NOW(), NOW()
  FROM profile_domain_claim c JOIN owned_file_space a ON a.profile_id = c.profile_id
  WHERE a.viewer = sqlc.arg(viewer) AND a.slug = sqlc.arg(slug)
    AND c.domain = sqlc.arg(domain) AND c.challenge = sqlc.arg(challenge) AND c.expires_at > NOW()
    AND NOT EXISTS (SELECT 1 FROM profile_custom_domain d WHERE lower(d.domain) = c.domain
      OR (d.www_prefix AND 'www.' || lower(d.domain) = c.domain))
  ON CONFLICT (domain) DO NOTHING RETURNING profile_id, domain
)
DELETE FROM profile_domain_claim p USING added
WHERE p.profile_id = added.profile_id AND p.domain = added.domain
RETURNING p.domain;
