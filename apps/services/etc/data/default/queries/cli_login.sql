-- name: BeginCLILogin :execrows
WITH expired AS (
 DELETE FROM cli_login WHERE expires_at <= now()
)
INSERT INTO cli_login(device_hash, code_hash, address_hash)
SELECT sqlc.arg(device_hash)::text, sqlc.arg(code_hash)::text, sqlc.arg(address_hash)::text
WHERE (SELECT count(*) FROM cli_login WHERE address_hash = sqlc.arg(address_hash) AND expires_at > now()) < 10
  AND (SELECT count(*) FROM cli_login WHERE expires_at > now()) < 4096;

-- name: ApproveCLILogin :execrows
UPDATE cli_login SET approved_by = s.id
FROM "session" s
WHERE cli_login.code_hash = sqlc.arg(code_hash) AND cli_login.expires_at > now() AND approved_by IS NULL
  AND s.id = sqlc.arg(web_session)::char(26) AND s.logged_in_user_id IS NOT NULL AND s.status = 'active'
  AND s.oauth_provider IS DISTINCT FROM 'cli' AND (s.expires_at IS NULL OR s.expires_at > now());

-- name: RedeemCLILogin :execrows
WITH grant_row AS (
 DELETE FROM cli_login l USING "session" s, "user" u
 WHERE l.device_hash = sqlc.arg(device_hash) AND l.expires_at > now() AND l.approved_by = s.id
   AND s.status = 'active' AND (s.expires_at IS NULL OR s.expires_at > now())
   AND u.id = s.logged_in_user_id AND u.deleted_at IS NULL
 RETURNING l.approved_by
)
INSERT INTO "session" (id, status, oauth_request_state, oauth_request_code_verifier, logged_in_user_id,
 logged_in_at, last_activity_at, user_agent, expires_at, oauth_provider)
SELECT sqlc.arg(new_id)::char(26), 'active', '', '', logged_in_user_id, now(), now(), 'AYA CLI',
 sqlc.arg(expiry)::timestamptz, 'cli' FROM grant_row JOIN "session" ON "session".id=grant_row.approved_by;

-- name: RejectCLILogin :execrows
DELETE FROM cli_login l USING "session" s
WHERE l.code_hash = sqlc.arg(code_hash) AND l.expires_at > now() AND l.approved_by IS NULL
  AND s.id = sqlc.arg(web_session)::char(26) AND s.logged_in_user_id IS NOT NULL AND s.status = 'active'
  AND s.oauth_provider IS DISTINCT FROM 'cli' AND (s.expires_at IS NULL OR s.expires_at > now());

-- name: ActiveCLILogin :one
SELECT EXISTS(SELECT 1 FROM cli_login WHERE device_hash = sqlc.arg(device_hash) AND expires_at > now()) AS active;
