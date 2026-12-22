package storage

import (
	"context"
	"fmt"
	"time"
)

func (r *Repository) BeginCLI(ctx context.Context, device, code, address string) (bool, error) {
	count, err := r.queries.BeginCLILogin(
		ctx,
		BeginCLILoginParams{DeviceHash: device, CodeHash: code, AddressHash: address},
	)
	if err != nil {
		return false, fmt.Errorf("insert CLI login: %w", err)
	}

	return count == 1, nil
}

func (r *Repository) ApproveCLI(ctx context.Context, code, session string) (bool, error) {
	count, err := r.queries.ApproveCLILogin(
		ctx,
		ApproveCLILoginParams{CodeHash: code, WebSession: session},
	)
	if err != nil {
		return false, fmt.Errorf("approve CLI login: %w", err)
	}

	return count == 1, nil
}

func (r *Repository) RedeemCLI(
	ctx context.Context,
	device, id string,
	expiry time.Time,
) (bool, error) {
	count, err := r.queries.RedeemCLILogin(
		ctx,
		RedeemCLILoginParams{DeviceHash: device, NewID: id, Expiry: expiry},
	)
	if err != nil {
		return false, fmt.Errorf("redeem CLI login: %w", err)
	}

	return count == 1, nil
}
