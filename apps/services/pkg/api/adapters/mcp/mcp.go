package mcp

import (
	"net/http"

	"github.com/eser/aya.is/services/pkg/ajan/httpfx"
	"github.com/eser/aya.is/services/pkg/api/business/files"
	"github.com/eser/aya.is/services/pkg/api/business/profiles"
	"github.com/eser/aya.is/services/pkg/api/business/stories"
	"github.com/eser/aya.is/services/pkg/api/business/story_series"
	"github.com/modelcontextprotocol/go-sdk/mcp"
)

const (
	serverName    = "aya-mcp"
	serverVersion = "1.0.0"
)

func RegisterMCPRoutes(
	routes *httpfx.Router,
	profileService *profiles.Service,
	storyService *stories.Service,
	storySeriesService *story_series.Service,
	service *files.Service,
	caller func(*http.Request) string,
) {
	server := mcp.NewServer(
		&mcp.Implementation{ //nolint:exhaustruct // external SDK type
			Name:    serverName,
			Version: serverVersion,
		},
		nil,
	)

	registerSiteTools(server, service)
	registerWebsiteTools(server, service)
	registerDomainTools(server, service)
	registerProfileTools(server, profileService)
	registerStoryTools(server, storyService)
	registerNewsTools(server, storyService)
	registerSearchTools(server, profileService)
	registerSeriesTools(server, storySeriesService, storyService)

	handler := mcp.NewStreamableHTTPHandler(
		func(req *http.Request) *mcp.Server {
			return server
		},
		&mcp.StreamableHTTPOptions{ //nolint:exhaustruct // external SDK type
			Stateless: true,
		},
	)

	authenticated := http.HandlerFunc(func(writer http.ResponseWriter, request *http.Request) {
		writer.Header().Set("Cache-Control", "private, no-store")
		handler.ServeHTTP(
			writer,
			request.WithContext(withCaller(request.Context(), caller(request))),
		)
	})
	// Register with explicit HTTP methods to avoid conflict with OPTIONS wildcard
	routes.GetMux().Handle("GET /mcp", authenticated)
	routes.GetMux().Handle("POST /mcp", authenticated)
}
