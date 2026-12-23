package storage //nolint:testpackage // uses the transaction-bound query adapter

import (
	"database/sql"
	"errors"
	"os"
	"strings"
	"testing"

	"github.com/eser/aya.is/services/pkg/api/business/files"
)

func TestFileSpaceIsolation(t *testing.T) {
	t.Parallel()

	dsn := os.Getenv("FILES_TEST_DSN")
	if dsn == "" {
		t.Skip("FILES_TEST_DSN must point to an empty PostgreSQL database")
	}

	database, err := sql.Open("pgx", dsn)
	if err != nil {
		t.Fatal(err)
	}

	t.Cleanup(func() { _ = database.Close() })
	ctx := t.Context()

	transaction, err := database.BeginTx(ctx, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer transaction.Rollback() //nolint:errcheck // test transaction

	migration, err := os.ReadFile("../../../../etc/data/default/migrations/0067_file_spaces.sql")
	if err != nil {
		t.Fatal(err)
	}

	upgrade, _, _ := strings.Cut(string(migration), "-- +goose Down")

	_, err = transaction.ExecContext(ctx, `
 CREATE TABLE profile(id char(26) PRIMARY KEY,slug text,deleted_at timestamptz);
 CREATE TABLE "user"(id char(26) PRIMARY KEY,individual_profile_id char(26),deleted_at timestamptz);
 CREATE TABLE profile_membership(profile_id char(26), member_profile_id char(26),kind text,
 deleted_at timestamptz,finished_at timestamptz);
 CREATE TABLE profile_custom_domain(id char(26) PRIMARY KEY,domain text,profile_id char(26),
 verification_status text,www_prefix boolean default true,
 dns_verified_at timestamptz,last_dns_check_at timestamptz,unique(domain));
 INSERT INTO profile VALUES('p','alice',NULL),('q','bob',NULL);
 INSERT INTO "user" VALUES('a','p',NULL),('b','q',NULL);
 INSERT INTO profile_custom_domain(id,domain,profile_id,verification_status) VALUES('d','example.org','p','verified');
 `)
	if err != nil {
		t.Fatal(err)
	}

	_, err = transaction.ExecContext(ctx, upgrade)
	if err != nil {
		t.Fatal(err)
	}

	repo := &Repository{ //nolint:exhaustruct // transaction only
		queries: &Queries{db: transaction},
	}
	service := files.NewService(repo)
	checkSpaces(t, service)

	checkExpired(t, transaction, service)
	checkUnpublish(t, transaction, service)
	checkClaims(t, transaction, repo)
}

func checkExpired(t *testing.T, transaction *sql.Tx, service *files.Service) {
	t.Helper()
	ctx := t.Context()

	_, err := transaction.ExecContext(
		ctx,
		"UPDATE profile_custom_domain SET verification_status='expired'",
	)
	if err != nil {
		t.Fatal(err)
	}

	live, err := service.Published(ctx, "example.org", "alice")
	if err != nil || len(live) != 0 {
		t.Fatalf("expired site: %v, %v", live, err)
	}
}

func checkSpaces(t *testing.T, service *files.Service) {
	t.Helper()
	ctx := t.Context()

	const domain = "example.org"

	tree := files.Tree{
		"private":          {Content: "secret", Binary: false},
		"_site/index.html": {Content: "first", Binary: false},
	}
	change := files.Change{Domain: "", Files: tree, Revision: 0, Action: "save"}

	_, err := service.Save(ctx, "a", "alice", change)
	if err != nil {
		t.Fatal(err)
	}

	other, err := service.LoadFiles(ctx, "b", "bob")
	if err != nil || len(other.Files) != 0 {
		t.Fatalf("personal files: %v, %v", other, err)
	}

	change.Action = "publish"
	change.Domain = domain
	change.Revision = 1

	_, err = service.Save(ctx, "b", "alice", change)
	if !errors.Is(err, files.ErrConflict) {
		t.Fatalf("non-owner: %v", err)
	}

	next, err := service.Save(ctx, "a", "alice", change)
	if err != nil {
		t.Fatal(err)
	}

	_, err = service.Save(ctx, "a", "alice", change)
	if !errors.Is(err, files.ErrConflict) {
		t.Fatalf("stale write: %v", err)
	}

	change.Action = "save"
	change.Domain = ""
	change.Revision = next

	delete(tree, "_site/index.html")

	_, err = service.Save(ctx, "a", "alice", change)
	if err != nil {
		t.Fatal(err)
	}

	checkPublished(t, service, domain)
}

func checkPublished(t *testing.T, service *files.Service, domain string) {
	t.Helper()

	live, err := service.Published(t.Context(), domain, "alice")
	if err != nil || len(live) != 1 || live["index.html"].Content != "first" {
		t.Fatalf("published snapshot: %v, %v", live, err)
	}
}

func checkUnpublish(t *testing.T, transaction *sql.Tx, service *files.Service) {
	t.Helper()
	ctx := t.Context()

	const domain = "example.org"

	_, err := transaction.ExecContext(
		ctx,
		"UPDATE profile_custom_domain SET verification_status='verified'",
	)
	if err != nil {
		t.Fatal(err)
	}

	snapshot, err := service.LoadFiles(ctx, "a", "alice")
	if err != nil || !snapshot.Domains[domain] {
		t.Fatalf("missing publication: %v", err)
	}

	change := files.Change{
		Domain:   domain,
		Action:   "unpublish",
		Revision: snapshot.Revision,
		Files:    snapshot.Files,
	}

	_, err = service.Save(ctx, "a", "alice", change)
	if err != nil {
		t.Fatal(err)
	}

	live, err := service.Published(ctx, domain, "alice")
	if err != nil || len(live) != 0 {
		t.Fatalf("still published: %v", err)
	}

	draft, err := service.LoadFiles(ctx, "a", "alice")
	if err != nil || draft.Files["private"].Content != "secret" {
		t.Fatalf("lost draft: %v", err)
	}
}

func checkClaims(t *testing.T, transaction *sql.Tx, repo *Repository) {
	t.Helper()
	ctx := t.Context()

	migration, err := os.ReadFile("../../../../etc/data/default/migrations/0069_domain_claims.sql")
	if err != nil {
		t.Fatal(err)
	}

	up, down, _ := strings.Cut(string(migration), "-- +goose Down")

	_, err = transaction.ExecContext(ctx, up)
	if err != nil {
		t.Fatal(err)
	}

	checkProof(t, repo)

	_, err = transaction.ExecContext(ctx, down)
	if err != nil {
		t.Fatal(err)
	}
}

func checkProof(t *testing.T, repo *Repository) {
	t.Helper()
	ctx := t.Context()

	claim := files.DomainClaim{Domain: "demo.dev", Name: "_aya.demo.dev", Value: "proof"}
	if !errors.Is(repo.StartClaim(ctx, "b", "alice", claim), files.ErrConflict) {
		t.Fatal("non-owner")
	}

	err := repo.StartClaim(ctx, "a", "alice", claim)
	if err != nil {
		t.Fatal(err)
	}

	other := claim

	other.Value = "other"

	err = repo.StartClaim(ctx, "b", "bob", other)
	if err != nil {
		t.Fatal(err)
	}

	if !errors.Is(repo.CompleteClaim(ctx, "b", "bob", claim), files.ErrConflict) {
		t.Fatal("wrong proof")
	}

	err = repo.CompleteClaim(ctx, "a", "alice", claim)
	if err != nil {
		t.Fatal(err)
	}

	if !errors.Is(repo.CompleteClaim(ctx, "b", "bob", other), files.ErrConflict) {
		t.Fatal("duplicate domain")
	}

	pending, err := repo.PendingClaims(ctx, "a", "alice")
	if err != nil || len(pending) != 0 {
		t.Fatal(pending, err)
	}
}
