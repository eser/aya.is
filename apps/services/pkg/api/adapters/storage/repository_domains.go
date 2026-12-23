package storage

import (
	"context"
	"database/sql"
	"errors"
	"fmt"

	"github.com/eser/aya.is/services/pkg/ajan/lib"
	"github.com/eser/aya.is/services/pkg/api/business/files"
)

func claimError(err error) error {
	if errors.Is(err, sql.ErrNoRows) {
		return files.ErrConflict
	}

	if err != nil {
		return fmt.Errorf("domain claim: %w", err)
	}

	return nil
}

func (r *Repository) StartClaim(
	ctx context.Context,
	user, slug string,
	claim files.DomainClaim,
) error {
	_, err := r.queries.StartDomainClaim(
		ctx,
		StartDomainClaimParams{
			Viewer:    user,
			Slug:      slug,
			Domain:    claim.Domain,
			Challenge: claim.Value,
		},
	)

	return claimError(err)
}

func (r *Repository) PendingClaims(
	ctx context.Context,
	user, slug string,
) ([]files.DomainClaim, error) {
	rows, err := r.queries.ListDomainClaims(ctx, ListDomainClaimsParams{Viewer: user, Slug: slug})
	if err != nil {
		return nil, fmt.Errorf("list domain claims: %w", err)
	}

	claims := make([]files.DomainClaim, 0, len(rows))
	for _, row := range rows {
		claims = append(
			claims,
			files.DomainClaim{Domain: row.Domain, Name: "_aya." + row.Domain, Value: row.Challenge},
		)
	}

	return claims, nil
}

func (r *Repository) CompleteClaim(
	ctx context.Context,
	user, slug string,
	claim files.DomainClaim,
) error {
	_, err := r.queries.CompleteDomainClaim(
		ctx,
		CompleteDomainClaimParams{
			ID:        lib.IDsGenerateUnique(),
			Viewer:    user,
			Slug:      slug,
			Domain:    claim.Domain,
			Challenge: claim.Value,
		},
	)

	return claimError(err)
}
