-- name: ReadOwnedSpace :one
SELECT COALESCE(f.revision, 0)::int AS revision, COALESCE(f.draft, '{}')::text AS draft,
  COALESCE((SELECT json_object_agg(d.domain, s.domain_id IS NOT NULL)
    FROM profile_custom_domain d
    LEFT JOIN profile_site s ON s.domain_id = d.id AND s.domain = d.domain AND s.profile_id = a.profile_id
    WHERE d.profile_id = a.profile_id AND d.verification_status = 'verified'), '{}')::text AS domains
FROM owned_file_space a LEFT JOIN file_space f ON f.profile_id = a.profile_id
WHERE a.viewer = sqlc.arg(viewer) AND a.slug = sqlc.arg(slug);

-- name: WriteOwnedSpace :one
WITH target AS (
  SELECT a.profile_id, d.id AS domain_id, d.domain FROM owned_file_space a
  LEFT JOIN profile_custom_domain d ON d.profile_id = a.profile_id AND d.domain = sqlc.arg(domain)::text
    AND d.verification_status = 'verified'
  WHERE a.viewer = sqlc.arg(viewer) AND a.slug = sqlc.arg(slug)
    AND (sqlc.arg(domain)::text = '' OR d.id IS NOT NULL)
), saved AS (
  INSERT INTO file_space (profile_id, revision, draft)
  SELECT t.profile_id, sqlc.arg(expected)::int + 1, sqlc.arg(draft)::text
  FROM target t LEFT JOIN file_space f ON f.profile_id = t.profile_id
  WHERE COALESCE(f.revision, 0) = sqlc.arg(expected)
  ON CONFLICT (profile_id) DO UPDATE SET revision = excluded.revision, draft = excluded.draft
  WHERE file_space.revision = sqlc.arg(expected)
  RETURNING profile_id, revision
), released AS (
  INSERT INTO profile_site (domain_id, profile_id, domain, published)
  SELECT t.domain_id, t.profile_id, t.domain, sqlc.arg(release)::text
  FROM target t JOIN saved ON saved.profile_id = t.profile_id
  WHERE t.domain_id IS NOT NULL AND sqlc.arg(release)::text <> ''
  ON CONFLICT (domain_id) DO UPDATE SET published = excluded.published, profile_id = excluded.profile_id,
    domain = excluded.domain
), removed AS (
  DELETE FROM profile_site s USING target t, saved
  WHERE saved.profile_id = t.profile_id AND s.domain_id = t.domain_id AND sqlc.arg(release)::text = ''
)
SELECT revision FROM saved;

-- name: ReadPublishedSite :one
SELECT s.published FROM profile_site s JOIN profile_custom_domain d ON d.id = s.domain_id
JOIN profile p ON p.id = d.profile_id
WHERE s.domain = d.domain AND s.profile_id = p.id AND d.domain = sqlc.arg(domain)
  AND p.slug = sqlc.arg(slug) AND d.verification_status = 'verified' AND p.deleted_at IS NULL;
