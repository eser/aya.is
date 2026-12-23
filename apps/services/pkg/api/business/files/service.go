package files

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"path"
	"strings"
)

const (
	MaxBytes   = 8 << 20
	maxEntries = 256
	maxPath    = 240
)

var (
	ErrInvalid  = errors.New("invalid file space")
	ErrConflict = errors.New("file space unavailable or changed")
)

// A trailing slash denotes an explicit (possibly empty) directory.
// Binary uploads use base64. Paths are virtual and never touch the host filesystem.
type Entry struct {
	Content string `json:"content"`
	Binary  bool   `json:"binary"`
}
type (
	Tree     map[string]Entry
	Snapshot struct {
		Domains  map[string]bool `json:"domains"`
		Files    Tree            `json:"files"`
		Revision int32           `json:"revision"`
	}
)

type Change struct {
	Files    Tree   `json:"files"`
	Domain   string `json:"domain"`
	Action   string `json:"action"`
	Revision int32  `json:"revision"`
}
type Repository interface {
	LoadFiles(ctx context.Context, user, slug string) (*Snapshot, error)
	StoreFiles(
		ctx context.Context,
		user, slug, domain string,
		revision int32,
		draft, release string,
	) (int32, error)
	Published(ctx context.Context, domain, slug string) (Tree, error)
}
type Service struct {
	Repository

	Domains *DomainService
}

func NewService(repo Repository) *Service { return &Service{Repository: repo, Domains: nil} }

func validPath(name, clean string) bool {
	if clean == "" || len(name) > maxPath || strings.ContainsAny(name, "\\\x00\n\r") ||
		path.Clean(clean) != clean ||
		strings.HasPrefix(clean, "/") ||
		clean == "." ||
		clean == ".." ||
		strings.HasPrefix(clean, "../") {
		return false
	}

	return true
}

func validEntry(name string, entry Entry) bool {
	clean := strings.TrimSuffix(name, "/")
	if !validPath(name, clean) {
		return false
	}

	if name != clean {
		return entry.Content == "" && !entry.Binary
	}

	if entry.Binary {
		_, err := base64.StdEncoding.DecodeString(entry.Content)

		return err == nil
	}

	return true
}

func encode(tree Tree) (string, error) {
	data, err := json.Marshal(tree)
	if err != nil || len(data) > MaxBytes {
		return "", ErrInvalid
	}

	return string(data), nil
}

// A file cannot also be a directory, including implicit parent directories.
func (tree Tree) hasFileParent(name string) bool {
	for index, char := range name {
		if char == '/' {
			if _, exists := tree[name[:index]]; exists {
				return true
			}
		}
	}

	return false
}

func (change Change) prepare(domain string) (string, string, error) {
	if change.Files == nil || len(change.Files) > maxEntries || change.Revision < 0 {
		return "", "", ErrInvalid
	}

	release := Tree{}

	for name, entry := range change.Files {
		if !validEntry(name, entry) || change.Files.hasFileParent(name) {
			return "", "", ErrInvalid
		}

		if strings.HasPrefix(name, "_site/") && !strings.HasSuffix(name, "/") {
			release[strings.TrimPrefix(name, "_site/")] = entry
		}
	}

	draft, err := encode(change.Files)
	if err != nil {
		return "", "", err
	}

	return change.release(domain, draft, release)
}

func (change Change) release(domain, draft string, release Tree) (string, string, error) {
	switch change.Action {
	case "save":
		if domain != "" {
			return "", "", ErrInvalid
		}

		return draft, "", nil
	case "unpublish":
		if domain != "" {
			return draft, "", nil
		}
	case "publish":
		if domain != "" && len(release) > 0 {
			live, encodeErr := encode(release)

			return draft, live, encodeErr
		}
	}

	return "", "", ErrInvalid
}

func (s *Service) Save(ctx context.Context, user, slug string, change Change) (int32, error) {
	draft, release, err := change.prepare(change.Domain)
	if err != nil {
		return 0, err
	}

	revision, err := s.StoreFiles(
		ctx,
		user, slug, change.Domain,
		change.Revision,
		draft,
		release,
	)
	if err != nil {
		return 0, fmt.Errorf("store files: %w", err)
	}

	return revision, nil
}
