package files

import (
	"context"
	"crypto/rand"
	"fmt"
	"net"
	"regexp"
	"slices"
	"strings"
	"time"
)

type DomainClaim struct {
	Domain string `json:"domain"`
	Name   string `json:"txt_name"`
	Value  string `json:"txt_value"`
}

type DomainStore interface {
	StartClaim(ctx context.Context, user, slug string, claim DomainClaim) error
	PendingClaims(ctx context.Context, user, slug string) ([]DomainClaim, error)
	CompleteClaim(ctx context.Context, user, slug string, claim DomainClaim) error
}

type DomainDNS interface {
	LookupTXT(ctx context.Context, name string) ([]string, error)
	Routed(ctx context.Context, domain string) bool
}

type DomainService struct {
	Store    DomainStore
	DNS      DomainDNS
	Target   DomainTarget
	Reserved []string
}
type DomainTarget struct {
	CNAME string `json:"cname"`
	IPv4  string `json:"ipv4"`
	IPv6  string `json:"ipv6"`
}
type DomainResult struct {
	Domains map[string]bool `json:"domains"`
	Target  DomainTarget    `json:"target"`
	Status  string          `json:"status"`
	Pending []DomainClaim   `json:"pending"`
}

const (
	listDomains   = "list"
	dnsTimeout    = 8 * time.Second
	maxHostLength = 248
)

var hostname = regexp.MustCompile(
	`^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]([a-z0-9-]{0,61}[a-z0-9])?$`,
)

func (d *DomainService) allowed(domain string) bool {
	if len(domain) > maxHostLength || !hostname.MatchString(domain) || net.ParseIP(domain) != nil {
		return false
	}

	for _, base := range append([]string{
		"aya.is", "localhost", "local", "internal", "invalid", "test", "arpa", d.Target.CNAME,
	}, d.Reserved...) {
		name := strings.TrimSuffix(strings.ToLower(strings.TrimSpace(base)), ".")
		if domain == name || strings.HasSuffix(domain, "."+name) {
			return false
		}
	}

	return true
}

func (d *DomainService) verify(
	ctx context.Context,
	user, slug string,
	claim DomainClaim,
) (string, error) {
	ctx, cancel := context.WithTimeout(ctx, dnsTimeout)
	defer cancel()

	records, err := d.DNS.LookupTXT(ctx, claim.Name+".")
	if err != nil || !slices.Contains(records, claim.Value) {
		return "txt_pending", nil
	}

	if !d.DNS.Routed(ctx, claim.Domain+".") {
		return "routing_pending", nil
	}

	err = d.Store.CompleteClaim(ctx, user, slug, claim)
	if err != nil {
		return "", fmt.Errorf("complete domain: %w", err)
	}

	return "verified", nil
}

// Only verified names enter the routing table. Adding a claim never reserves a hostname globally.
func (s *Service) ManageDomain(
	ctx context.Context,
	user, slug, action, raw string,
) (DomainResult, error) {
	manager := s.Domains
	if user == "" || slug == "" || manager == nil {
		return DomainResult{}, ErrConflict
	}

	space, err := s.LoadFiles(ctx, user, slug)
	if err != nil {
		return DomainResult{}, fmt.Errorf("domain owner: %w", err)
	}

	domain := strings.ToLower(strings.TrimSuffix(strings.TrimSpace(raw), "."))
	if action != listDomains && !manager.allowed(domain) {
		return DomainResult{}, ErrInvalid
	}

	return manager.manage(ctx, user, slug, domain, action, space.Domains)
}

func (manager *DomainService) manage(
	ctx context.Context,
	user, slug, domain, action string,
	domains map[string]bool,
) (DomainResult, error) {
	if action == "add" {
		err := manager.Store.StartClaim(
			ctx,
			user,
			slug,
			DomainClaim{Domain: domain, Value: "aya-site=" + rand.Text(), Name: "_aya." + domain},
		)
		if err != nil {
			return DomainResult{}, fmt.Errorf("start domain: %w", err)
		}
	} else if action != listDomains && action != "verify" {
		return DomainResult{}, ErrInvalid
	}

	pending, err := manager.Store.PendingClaims(ctx, user, slug)
	if err != nil {
		return DomainResult{}, fmt.Errorf("list domains: %w", err)
	}

	result := DomainResult{
		Domains: domains,
		Pending: pending,
		Target:  manager.Target,
		Status:  "listed",
	}
	if action == listDomains {
		return result, nil
	}

	return manager.resolve(ctx, user, slug, domain, action, result)
}

func (manager *DomainService) resolve(
	ctx context.Context,
	user, slug, domain, action string,
	result DomainResult,
) (DomainResult, error) {
	for i, claim := range result.Pending {
		if claim.Domain != domain {
			continue
		}

		result.Status = "pending"

		if action == "verify" {
			var err error

			result.Status, err = manager.verify(ctx, user, slug, claim)
			if err != nil {
				return DomainResult{}, err
			}

			if result.Status == "verified" {
				result.Pending = slices.Delete(result.Pending, i, i+1)
				if result.Domains == nil {
					result.Domains = make(map[string]bool)
				}

				result.Domains[domain] = false
			}
		}

		return result, nil
	}

	return DomainResult{}, ErrConflict
}
