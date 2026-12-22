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
	call := func(client *mcp.ClientSession, name string, args map[string]any, wantError bool) {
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
