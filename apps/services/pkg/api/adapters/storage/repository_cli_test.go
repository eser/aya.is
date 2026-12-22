package storage //nolint:testpackage // exercise queries in a rollback-only transaction

import (
	"crypto/rand"
	"database/sql"
	"os"
	"testing"
	"time"
)

func TestCLILogin(t *testing.T) {
	t.Parallel()

	dsn := os.Getenv("CLI_TEST_DSN")
	if dsn == "" {
		t.Skip("requires an isolated migrated database with seed data")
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
	defer transaction.Rollback() //nolint:errcheck // no data should persist

	web := rand.Text()

	_, err = transaction.ExecContext(ctx, `
 INSERT INTO "session" (id,status,oauth_request_state,oauth_request_code_verifier,logged_in_user_id)
 SELECT $1,'active','','',id FROM "user" WHERE deleted_at IS NULL LIMIT 1`, web)
	if err != nil {
		t.Fatal(err)
	}

	repo := &Repository{ //nolint:exhaustruct // test only the queries
		queries: &Queries{db: transaction},
	}
	checkPairing(t, repo, web)
}

func checkPairing(t *testing.T, repo *Repository, web string) {
	t.Helper()
	ctx := t.Context()
	device, code := rand.Text(), rand.Text()
	expiry := time.Now().Add(time.Hour)
	expect := func(want bool) func(bool, error) {
		return func(ok bool, err error) {
			t.Helper()

			if err != nil || ok != want {
				t.Fatalf("wanted %t, got %t (%v)", want, ok, err)
			}
		}
	}
	expect(true)(repo.BeginCLI(ctx, device, code, rand.Text()))
	expect(false)(repo.RedeemCLI(ctx, device, rand.Text(), expiry))
	expect(false)(repo.ApproveCLI(ctx, rand.Text(), web))
	expect(true)(repo.ApproveCLI(ctx, code, web))
	expect(false)(repo.ApproveCLI(ctx, code, web))
	expect(false)(repo.RedeemCLI(ctx, rand.Text(), rand.Text(), expiry))
	terminal := rand.Text()
	expect(true)(repo.RedeemCLI(ctx, device, terminal, expiry))
	expect(false)(repo.RedeemCLI(ctx, device, rand.Text(), expiry))
	expect(true)(repo.BeginCLI(ctx, device, code, rand.Text()))
	expect(false)(repo.ApproveCLI(ctx, code, terminal))
	expect(true)(repo.ActiveCLI(ctx, device))
	expect(false)(repo.RejectCLI(ctx, code, terminal))
	expect(true)(repo.RejectCLI(ctx, code, web))
	expect(false)(repo.ActiveCLI(ctx, device))
	expect(false)(repo.ApproveCLI(ctx, code, web))
}
