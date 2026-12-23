package profiles

import (
	"context"
	"net"

	"github.com/eser/aya.is/services/pkg/api/business/profiles"
)

type DomainDNS struct {
	*net.Resolver

	Config *profiles.DNSVerificationConfig
}

func (d DomainDNS) Routed(ctx context.Context, domain string) bool {
	ok, _ := profiles.VerifyDomainDNS(ctx, domain, d.Config)

	return ok
}
