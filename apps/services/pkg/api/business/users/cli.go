package users

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"strings"
	"time"
)

const (
	deviceBytes = 32
	codeBytes   = 6
)

type Pairing struct {
	Device string `json:"device"`
	Code   string `json:"code"`
}

func digest(value string) string {
	hash := sha256.Sum256([]byte(value))

	return hex.EncodeToString(hash[:])
}

func (s *Service) BeginCLI(ctx context.Context, address string) (Pairing, bool, error) {
	device := make([]byte, deviceBytes)
	code := make([]byte, codeBytes)

	_, err := rand.Read(device)
	if err != nil {
		return Pairing{}, false, fmt.Errorf("device random: %w", err)
	}

	_, err = rand.Read(code)
	if err != nil {
		return Pairing{}, false, fmt.Errorf("code random: %w", err)
	}

	pair := Pairing{
		Device: hex.EncodeToString(device),
		Code:   strings.ToUpper(hex.EncodeToString(code)),
	}

	ok, err := s.repo.BeginCLI(ctx, digest(pair.Device), digest(pair.Code), digest(address))
	if err != nil {
		return Pairing{}, false, fmt.Errorf("start CLI pairing: %w", err)
	}

	return pair, ok, nil
}

func (s *Service) ApproveCLI(ctx context.Context, code, session string) (bool, error) {
	normalized := strings.ToUpper(strings.ReplaceAll(strings.TrimSpace(code), "-", ""))
	if len(normalized) != hex.EncodedLen(codeBytes) {
		return false, nil
	}

	ok, err := s.repo.ApproveCLI(ctx, digest(normalized), session)
	if err != nil {
		return false, fmt.Errorf("approve CLI: %w", err)
	}

	return ok, nil
}

func (s *Service) RedeemCLI(
	ctx context.Context,
	device, sessionID string,
	expiry time.Time,
) (bool, error) {
	if len(device) != hex.EncodedLen(deviceBytes) {
		return false, nil
	}

	ok, err := s.repo.RedeemCLI(ctx, digest(device), sessionID, expiry)
	if err != nil {
		return false, fmt.Errorf("redeem CLI: %w", err)
	}

	return ok, nil
}

func (s *Service) RejectCLI(ctx context.Context, code, session string) (bool, error) {
	normalized := strings.ToUpper(strings.ReplaceAll(strings.TrimSpace(code), "-", ""))
	if len(normalized) != hex.EncodedLen(codeBytes) {
		return false, nil
	}

	ok, err := s.repo.RejectCLI(ctx, digest(normalized), session)
	if err != nil {
		return false, fmt.Errorf("reject CLI: %w", err)
	}

	return ok, nil
}

func (s *Service) ActiveCLI(ctx context.Context, device string) (bool, error) {
	active, err := s.repo.ActiveCLI(ctx, digest(device))
	if err != nil {
		return false, fmt.Errorf("check CLI pairing: %w", err)
	}

	return active, nil
}
