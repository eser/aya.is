package http_test

import (
	"context"
	"errors"
	"net/http/httptest"
	"testing"

	"github.com/eser/aya.is/services/pkg/ajan/httpfx"
	api "github.com/eser/aya.is/services/pkg/api/adapters/http"
	"github.com/eser/aya.is/services/pkg/api/business/auth"
	"github.com/eser/aya.is/services/pkg/api/business/profiles"
)

type registeredDomain struct{}

func (registeredDomain) GetByCustomDomain(
	_ context.Context,
	_, domain string,
) (*profiles.Profile, *profiles.ProfileCustomDomain, error) {
	if domain == "profile.example" {
		return new(profiles.Profile), nil, nil
	}

	return nil, nil, nil
}

func TestCustomDomainOAuth(t *testing.T) {
	t.Parallel()

	service := auth.NewService(nil, nil, appConfig(), nil)

	const destination = "https://profile.example/auth/callback"

	_, err := service.Initiate(t.Context(), "github", "https://api.aya.is/en", destination)
	if !errors.Is(
		err,
		auth.ErrUnsafeRedirectURI,
	) {
		t.Fatalf("unexpected login error %v", err)
	}

	_, err = service.AuthHandleCallback(t.Context(), "github", "", "", destination)
	if !errors.Is(
		err,
		auth.ErrUnsafeRedirectURI,
	) {
		t.Fatalf("unexpected callback error %v", err)
	}
}

func TestPublicDomainCredentials(t *testing.T) {
	t.Parallel()

	config := appConfig()
	handler := api.CorsMiddlewareWithCustomDomains(config, registeredDomain{})

	for _, testCase := range []struct {
		origin, method, path string
		status               int
		credentials          bool
	}{
		{"https://aya.is", "GET", "sessions/current", 204, true},
		{"https://profile.example", "GET", "profiles/test", 204, false},
		{"https://profile.example", "GET", "auth/refresh", 403, false},
		{"https://profile.example", "GET", "sessions/current", 403, false},
		{"https://profile.example", "POST", "profiles/test", 403, false},
		{"https://www.profile.example", "OPTIONS", "stories", 204, false},
	} {
		t.Run(testCase.origin+testCase.method+testCase.path, func(t *testing.T) {
			t.Parallel()
			request := httptest.NewRequestWithContext(
				t.Context(),
				testCase.method,
				"/en/"+testCase.path,
				nil,
			)
			request.Header.Set("Origin", testCase.origin)
			request.Header.Set("Cookie", "test=1")
			request.Header.Set("Authorization", "Bearer fixture")
			request.Header.Set("Access-Control-Request-Method", "GET")

			response := httptest.NewRecorder()

			result := handler(
				&httpfx.Context{
					Request:        request,
					ResponseWriter: response,
					Results:        httpfx.Results{},
				},
			)
			if result.InnerStatusCode != testCase.status ||
				(response.Header().Get("Access-Control-Allow-Credentials") == "true") != testCase.credentials {
				t.Fatalf("unexpected result %d %v", result.InnerStatusCode, response.Header())
			}

			if testCase.status == 204 &&
				response.Header().Get("Access-Control-Allow-Origin") != testCase.origin {
				t.Fatal("missing public read access")
			}

			if testCase.status == 204 && !testCase.credentials &&
				(request.Header.Get("Cookie") != "" || request.Header.Get("Authorization") != "") {
				t.Fatal("credentials forwarded")
			}
		})
	}
}

func appConfig() *auth.Config {
	config := new(auth.Config)
	config.CorsAllowedOrigins = "https://aya.is"

	return config
}
