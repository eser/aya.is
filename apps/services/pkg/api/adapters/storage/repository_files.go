package storage

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"

	"github.com/eser/aya.is/services/pkg/api/business/files"
)

func (r *Repository) LoadFiles(ctx context.Context, user, slug string) (*files.Snapshot, error) {
	row, err := r.queries.ReadOwnedSpace(ctx, ReadOwnedSpaceParams{Viewer: user, Slug: slug})
	if errors.Is(err, sql.ErrNoRows) {
		return nil, files.ErrConflict
	}

	if err != nil {
		return nil, fmt.Errorf("read files: %w", err)
	}

	snapshot := &files.Snapshot{Revision: row.Revision, Domains: nil, Files: nil}

	err = json.Unmarshal([]byte(row.Draft), &snapshot.Files)
	if err != nil {
		return nil, fmt.Errorf("decode draft: %w", err)
	}

	err = json.Unmarshal([]byte(row.Domains), &snapshot.Domains)
	if err != nil {
		return nil, fmt.Errorf("decode domains: %w", err)
	}

	return snapshot, nil
}

func (r *Repository) StoreFiles(
	ctx context.Context,
	user, slug, domain string,
	revision int32,
	draft, release string,
) (int32, error) {
	next, err := r.queries.WriteOwnedSpace(
		ctx,
		WriteOwnedSpaceParams{
			Viewer:   user,
			Domain:   domain,
			Expected: revision,
			Draft:    draft,
			Release:  release,
			Slug:     slug,
		},
	)
	if errors.Is(err, sql.ErrNoRows) {
		return 0, files.ErrConflict
	}

	if err != nil {
		return 0, fmt.Errorf("write files: %w", err)
	}

	return next, nil
}

func (r *Repository) Published(ctx context.Context, domain, slug string) (files.Tree, error) {
	data, err := r.queries.ReadPublishedSite(
		ctx,
		ReadPublishedSiteParams{Domain: domain, Slug: slug},
	)
	if errors.Is(err, sql.ErrNoRows) {
		return files.Tree{}, nil
	}

	if err != nil {
		return nil, fmt.Errorf("read website: %w", err)
	}

	var tree files.Tree

	err = json.Unmarshal([]byte(data), &tree)
	if err != nil {
		return nil, fmt.Errorf("decode website: %w", err)
	}

	return tree, nil
}
