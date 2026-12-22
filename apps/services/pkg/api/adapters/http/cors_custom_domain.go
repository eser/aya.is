package http

import (
	"context"
	"net/http"
	"net/url"
	"slices"
	"strings"

	"github.com/eser/aya.is/services/pkg/ajan/httpfx"
	"github.com/eser/aya.is/services/pkg/api/business/auth"
	"github.com/eser/aya.is/services/pkg/api/business/profiles"
)

type publicDomains interface {
	GetByCustomDomain(
		ctx context.Context,
		locale string,
		domain string,
	) (*profiles.Profile, *profiles.ProfileCustomDomain, error)
}

// Registration allows anonymous public reads only. Application origins are configured separately.
func CorsMiddlewareWithCustomDomains(
	authConfig *auth.Config,
	profileService publicDomains,
) httpfx.Handler {
	// Parse config values once at startup
	allowedOrigins := authConfig.GetCorsAllowedOrigins()
	allowedHeaders := strings.Join(authConfig.GetCorsAllowedHeaders(), ", ")
	allowedMethods := strings.Join(authConfig.GetCorsAllowedMethods(), ", ")

	return func(ctx *httpfx.Context) httpfx.Result {
		headers := ctx.ResponseWriter.Header()

		// Prevent caching of API responses by any intermediary (CDN, reverse proxy, browser).
		// API responses may contain personalized data that varies by authentication state.
		// Without these headers, a proxy could cache one user's response and serve it to another.
		headers.Set("Cache-Control", "no-store")
		headers.Set("Vary", "Origin, Cookie, Authorization")

		requestOrigin := ctx.Request.Header.Get("Origin")

		if requestOrigin == "" {
			return ctx.Next()
		}

		if slices.Contains(allowedOrigins, requestOrigin) {
			headers.Set("Access-Control-Allow-Origin", requestOrigin)
			headers.Set("Access-Control-Allow-Credentials", "true")
			headers.Set("Access-Control-Allow-Headers", allowedHeaders)
			headers.Set("Access-Control-Allow-Methods", allowedMethods)
		} else if domain := extractDomainFromOrigin(requestOrigin, true); domain != "" {
			profile, _, _ := profileService.GetByCustomDomain(ctx.Request.Context(), "en", domain)
			if profile != nil {
				if !publicRead(ctx.Request) {
					return ctx.Results.Error(http.StatusForbidden, httpfx.WithErrorMessage("Public reads only"))
				}

				ctx.Request.Header.Del("Cookie")
				ctx.Request.Header.Del("Authorization")
				headers.Set("Access-Control-Allow-Origin", requestOrigin)
				headers.Set("Access-Control-Allow-Headers", "Content-Type, Accept, Accept-Language")
				headers.Set("Access-Control-Allow-Methods", "GET, HEAD")
			}
		}
		// Handle preflight
		if ctx.Request.Method == http.MethodOptions {
			return ctx.Results.Ok()
		}

		return ctx.Next()
	}
}

// extractDomainFromOrigin extracts domain from origin URL.
// e.g., "https://eser.dev:443" -> "eser.dev"
// If stripWWW is true, "www." prefix is removed.
func extractDomainFromOrigin(origin string, stripWWW bool) string {
	parsed, err := url.Parse(origin)
	if err != nil {
		return ""
	}

	host := parsed.Hostname() // strips port
	if stripWWW {
		return strings.TrimPrefix(host, "www.")
	}

	return host
}

func publicRead(request *http.Request) bool {
	method := request.Method
	if method == http.MethodOptions {
		method = request.Header.Get("Access-Control-Request-Method")
	}

	parts := strings.Split(strings.Trim(request.URL.Path, "/"), "/")
	if (method != http.MethodGet && method != http.MethodHead) || len(parts) < 2 {
		return false
	}

	switch parts[1] {
	case "profiles", "stories", "site", "series", "search", "activities", "discussions", "bulletin":
		return true
	default:
		return false
	}
}
