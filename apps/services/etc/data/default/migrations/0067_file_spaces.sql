-- +goose Up
CREATE TABLE file_space (
  profile_id CHAR(26) PRIMARY KEY REFERENCES profile(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL,
  draft TEXT NOT NULL
);

CREATE TABLE profile_site (
  domain_id CHAR(26) PRIMARY KEY REFERENCES profile_custom_domain(id) ON DELETE CASCADE,
  profile_id CHAR(26) NOT NULL REFERENCES file_space(profile_id) ON DELETE CASCADE,
  domain TEXT NOT NULL,
  published TEXT NOT NULL
);

CREATE VIEW owned_file_space AS
SELECT u.id AS viewer, p.id AS profile_id, p.slug
FROM profile p JOIN "user" u ON u.individual_profile_id = p.id OR EXISTS (
  SELECT 1 FROM profile_membership m WHERE m.profile_id = p.id AND m.member_profile_id = u.individual_profile_id
    AND m.kind = 'owner' AND m.deleted_at IS NULL AND (m.finished_at IS NULL OR m.finished_at > NOW())
)
WHERE u.deleted_at IS NULL AND p.deleted_at IS NULL;

-- +goose Down
DROP VIEW owned_file_space;
DROP TABLE profile_site;
DROP TABLE file_space;
