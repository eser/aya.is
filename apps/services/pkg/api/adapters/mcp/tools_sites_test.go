package mcp_test

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/eser/aya.is/services/pkg/ajan/httpfx"
	adapter "github.com/eser/aya.is/services/pkg/api/adapters/mcp"
	"github.com/eser/aya.is/services/pkg/api/business/files"
	"github.com/modelcontextprotocol/go-sdk/mcp"
)

type memorySpace struct {
	files.Repository

	draft    string
	revision int32
}

func (space *memorySpace) LoadFiles(_ context.Context, user, slug string) (*files.Snapshot, error) {
	if user != "owner" || slug != "alice" {
		return nil, files.ErrConflict
	}

	result := &files.Snapshot{Revision: space.revision, Domains: map[string]bool{}, Files: nil}

	err := json.Unmarshal([]byte(space.draft), &result.Files)
	if err != nil {
		return nil, fmt.Errorf("load draft: %w", err)
	}

	return result, nil
}

func (space *memorySpace) StoreFiles(
	_ context.Context, user, slug, domain string, revision int32, draft, release string,
) (int32, error) {
	if user != "owner" || slug != "alice" || domain != "" || release != "" ||
		revision != space.revision {
		return 0, files.ErrConflict
	}

	space.revision++
	space.draft = draft

	return space.revision, nil
}

func fileClient(t *testing.T, user string) *mcp.ClientSession {
	t.Helper()

	router := httpfx.NewRouter("/")
	service := files.NewService(&memorySpace{Repository: nil, draft: "{}", revision: 0})
	domains := new(domainFixture)
	service.Domains = &files.DomainService{
		Store:    domains,
		DNS:      domains,
		Reserved: nil,
		Target:   files.DomainTarget{CNAME: "aya.is", IPv4: "", IPv6: ""},
	}
	adapter.RegisterMCPRoutes(
		router,
		nil,
		nil,
		nil,
		service,
		func(_ *http.Request) string { return user },
	)
	server := httptest.NewServer(router.GetMux())
	t.Cleanup(server.Close)

	client := mcp.NewClient(
		&mcp.Implementation{Name: "test", Version: "1"}, //nolint:exhaustruct // SDK defaults
		nil,
	)
	transport := &mcp.StreamableClientTransport{ //nolint:exhaustruct // SDK defaults
		Endpoint: server.URL + "/mcp",
	}

	session, err := client.Connect(t.Context(), transport, nil)
	if err != nil {
		t.Fatal(err)
	}

	t.Cleanup(func() { _ = session.Close() })

	return session
}

func TestProfileFiles(t *testing.T) {
	t.Parallel()
	owner := fileClient(t, "owner")
	anonymous := fileClient(t, "")

	call := toolCaller(t)
	call(anonymous, "site_help", map[string]any{}, false)
	call(anonymous, "site_create", map[string]any{"profile": "alice", "revision": 0}, true)
	call(anonymous, "file_list", map[string]any{"profile": "alice"}, true)
	call(owner, "file_list", map[string]any{"profile": "alice"}, false)
	args := map[string]any{
		"profile":  "alice",
		"path":     "_site/index.html",
		"revision": 0,
		"content":  "<main/>",
	}
	call(owner, "file_edit", args, false)
	call(owner, "file_edit", args, true)
	call(owner, "file_read", map[string]any{"profile": "alice", "path": "_site/index.html"}, false)
	delete(args, "content")
	args["revision"] = 1
	call(owner, "file_remove", args, false)
	delete(args, "revision")
	call(owner, "file_read", args, true)
	call(owner, "site_create", map[string]any{"profile": "alice", "revision": 2}, false)
	call(owner, "site_create", map[string]any{"profile": "alice", "revision": 3}, true)

	args["revision"] = 3
	args["content"] = "new title"
	args["path"] = "../private.txt"
	call(owner, "site_edit_file", args, true)
	args["path"] = "index.html"
	call(owner, "site_edit_file", args, false)
	call(owner, "file_read", map[string]any{"profile": "alice", "path": "_site/index.html"}, false)
}

type domainFixture struct {
	claim                           files.DomainClaim
	wrongTXT, wrongRoute, completed bool
}

func (f *domainFixture) StartClaim(_ context.Context, _, _ string, claim files.DomainClaim) error {
	f.claim = claim

	return nil
}

func (f *domainFixture) PendingClaims(
	context.Context,
	string,
	string,
) ([]files.DomainClaim, error) {
	return []files.DomainClaim{f.claim}, nil
}

func (f *domainFixture) CompleteClaim(context.Context, string, string, files.DomainClaim) error {
	f.completed = true

	return nil
}

func (f *domainFixture) LookupTXT(_ context.Context, name string) ([]string, error) {
	if f.wrongTXT {
		return []string{"other"}, nil
	}

	if name != "_aya.demo.dev." {
		return nil, files.ErrInvalid
	}

	return []string{f.claim.Value}, nil
}

func (f *domainFixture) Routed(_ context.Context, name string) bool {
	return !f.wrongRoute && name == "demo.dev."
}

func toolCaller(t *testing.T) func(*mcp.ClientSession, string, map[string]any, bool) {
	t.Helper()

	return func(client *mcp.ClientSession, name string, args map[string]any, wantError bool) {
		t.Helper()

		params := &mcp.CallToolParams{Name: name, Arguments: args} //nolint:exhaustruct

		result, err := client.CallTool(t.Context(), params)
		if err != nil {
			t.Fatal(err)
		}

		if result.IsError != wantError {
			t.Fatalf("%s: %+v", name, result.Content)
		}
	}
}

func TestDomainAccess(t *testing.T) {
	t.Parallel()
	owner := fileClient(t, "owner")
	anonymous := fileClient(t, "")
	call := toolCaller(t)

	for _, tool := range []string{"domain_add", "domain_verify", "domain_list"} {
		args := map[string]any{"profile": "alice"}
		if tool != "domain_list" {
			args["domain"] = "demo.dev"
		}

		call(anonymous, tool, args, true)
		call(owner, tool, args, false)
	}

	call(owner, "domain_add", map[string]any{"profile": "alice", "domain": "api.aya.is"}, true)
	call(owner, "domain_add", map[string]any{"profile": "other", "domain": "demo.dev"}, true)
}

func TestDomainVerification(t *testing.T) {
	t.Parallel()

	service := files.NewService(&memorySpace{Repository: nil, draft: "{}", revision: 0})
	domains := new(domainFixture)
	service.Domains = &files.DomainService{
		Store: domains, DNS: domains, Reserved: nil,
		Target: files.DomainTarget{CNAME: "aya.is", IPv4: "", IPv6: ""},
	}

	added, err := service.ManageDomain(t.Context(), "owner", "alice", "add", " Demo.DEV. ")
	if err != nil || added.Pending[0].Domain != "demo.dev" || added.Pending[0].Value == "" {
		t.Fatal(added, err)
	}

	check := func(want string) {
		t.Helper()

		result, err := service.ManageDomain(t.Context(), "owner", "alice", "verify", "demo.dev")
		if err != nil || result.Status != want || domains.completed != (want == "verified") {
			t.Fatal(result, err)
		}
	}
	domains.wrongTXT = true

	check("txt_pending")

	domains.wrongTXT = false
	domains.wrongRoute = true

	check("routing_pending")

	domains.wrongRoute = false

	check("verified")
}
