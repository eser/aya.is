package http

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"slices"
	"strings"

	"github.com/eser/aya.is/services/pkg/ajan/httpfx"
	"github.com/eser/aya.is/services/pkg/api/business/auth"
	"github.com/eser/aya.is/services/pkg/api/business/files"
	"github.com/eser/aya.is/services/pkg/api/business/users"
	"github.com/eser/aya.is/services/pkg/lib/cursors"
)

// MCP never uses ambient browser cookies for authoring.
func fileCaller(authService *auth.Service, userService *users.Service) func(*http.Request) string {
	return func(request *http.Request) string {
		if !strings.HasPrefix(request.Header.Get("Authorization"), "Bearer ") ||
			request.Header.Get("Cookie") != "" {
			return ""
		}

		id := GetSessionIDFromRequest(request, authService)
		if id == "" {
			return ""
		}

		session, err := userService.GetSessionByID(request.Context(), id)
		if err != nil || session == nil || session.Status != users.SessionStatusActive ||
			session.LoggedInUserID == nil {
			return ""
		}

		return *session.LoggedInUserID
	}
}

func fileResult(ctx *httpfx.Context, value any, err error) httpfx.Result {
	switch {
	case errors.Is(err, files.ErrInvalid):
		return ctx.Results.Error(
			http.StatusBadRequest,
			httpfx.WithErrorMessage("Invalid files or quota exceeded"),
		)
	case errors.Is(err, files.ErrConflict):
		return ctx.Results.Error(
			http.StatusConflict,
			httpfx.WithErrorMessage("Unavailable or changed"),
		)
	case err != nil:
		return ctx.Results.Error(http.StatusInternalServerError, httpfx.WithSanitizedError(err))
	default:
		return ctx.Results.JSON(cursors.WrapResponseWithCursor(value, nil))
	}
}

const envelopeSize = 1024

func registerFileRoutes(
	routes *httpfx.Router,
	authService *auth.Service,
	userService *users.Service,
	service *files.Service,
) {
	routes.Route("GET /{locale}/site/website", func(ctx *httpfx.Context) httpfx.Result {
		ctx.ResponseWriter.Header().Set("Cache-Control", "no-store")
		query := ctx.Request.URL.Query()
		tree, err := service.Published(
			ctx.Request.Context(),
			query.Get("domain"),
			query.Get("slug"),
		)

		return fileResult(ctx, tree, err)
	}).HasSummary("Published website files").HasResponse(http.StatusOK)

	private := func(ctx *httpfx.Context) httpfx.Result {
		ctx.ResponseWriter.Header().Set("Cache-Control", "private, no-store")
		origin := ctx.Request.Header.Get("Origin")

		user, ok := privacyUserID(ctx, userService)
		if !ok ||
			(origin != "" && !slices.Contains(authService.Config.GetCorsAllowedOrigins(), origin)) {
			return ctx.Results.Unauthorized(httpfx.WithErrorMessage("Unauthorized"))
		}

		query := ctx.Request.URL.Query()
		slug := query.Get("slug")

		requestCtx := ctx.Request.Context()
		if strings.HasSuffix(ctx.Request.URL.Path, "/files/domains") {
			return manageDomains(ctx, service, user, slug)
		}

		if ctx.Request.Method == http.MethodPut {
			return writeFiles(ctx, service, user, slug)
		}

		snapshot, err := service.LoadFiles(requestCtx, user, slug)

		return fileResult(ctx, snapshot, err)
	}
	for _, method := range []string{"GET", "POST"} {
		routes.Route(method+" /{locale}/files/domains", AuthMiddleware(authService, userService), private).
			HasSummary("Manage profile domains").
			HasResponse(http.StatusOK)
	}

	for _, method := range []string{"GET", "PUT"} {
		routes.Route(method+" /{locale}/files", AuthMiddleware(authService, userService), private).
			HasSummary("Manage private files").
			HasResponse(http.StatusOK)
	}
}

func writeFiles(ctx *httpfx.Context, service *files.Service, user, slug string) httpfx.Result {
	requestCtx := ctx.Request.Context()

	var change files.Change

	body := http.MaxBytesReader(
		ctx.ResponseWriter,
		ctx.Request.Body,
		files.MaxBytes+envelopeSize,
	)

	decoder := json.NewDecoder(body)
	if !strings.HasPrefix(ctx.Request.Header.Get("Content-Type"), "application/json") ||
		decoder.Decode(&change) != nil ||
		!errors.Is(decoder.Decode(new(any)), io.EOF) {
		return fileResult(ctx, nil, files.ErrInvalid)
	}

	next, err := service.Save(requestCtx, user, slug, change)

	return fileResult(ctx, next, err)
}

func manageDomains(ctx *httpfx.Context, service *files.Service, user, slug string) httpfx.Result {
	var input struct {
		Action string `json:"action"`
		Domain string `json:"domain"`
	}

	input.Action = "list"

	if ctx.Request.Method == http.MethodPost {
		decoder := json.NewDecoder(
			http.MaxBytesReader(ctx.ResponseWriter, ctx.Request.Body, envelopeSize),
		)
		if !strings.HasPrefix(ctx.Request.Header.Get("Content-Type"), "application/json") ||
			decoder.Decode(&input) != nil ||
			!errors.Is(decoder.Decode(new(any)), io.EOF) {
			return fileResult(ctx, nil, files.ErrInvalid)
		}
	}

	result, err := service.ManageDomain(
		ctx.Request.Context(),
		user,
		slug,
		input.Action,
		input.Domain,
	)

	return fileResult(ctx, result, err)
}
