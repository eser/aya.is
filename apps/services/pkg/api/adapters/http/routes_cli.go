package http

import (
	"context"
	"encoding/json"
	"net/http"
	"slices"

	"github.com/eser/aya.is/services/pkg/ajan/httpfx"
	"github.com/eser/aya.is/services/pkg/ajan/httpfx/middlewares"
	"github.com/eser/aya.is/services/pkg/api/business/auth"
	"github.com/eser/aya.is/services/pkg/api/business/users"
	"github.com/eser/aya.is/services/pkg/lib/cursors"
)

const maxPairingBody = 1024

func cliResult(ctx *httpfx.Context, value any, err error) httpfx.Result {
	if err != nil {
		return ctx.Results.Error(http.StatusInternalServerError, httpfx.WithSanitizedError(err))
	}

	return ctx.Results.JSON(cursors.WrapResponseWithCursor(value, nil))
}

func registerCLIRoutes(routes *httpfx.Router, service *auth.Service, userService *users.Service) {
	routes.Route("POST /{locale}/auth/cli/start", func(ctx *httpfx.Context) httpfx.Result {
		ctx.ResponseWriter.Header().Set("Cache-Control", "no-store")
		pair, ok, err := userService.BeginCLI(
			ctx.Request.Context(),
			middlewares.GetClientAddrs(ctx.Request),
		)
		if err == nil && !ok {
			return ctx.Results.Error(
				http.StatusTooManyRequests,
				httpfx.WithErrorMessage("Too many requests"),
			)
		}

		return cliResult(ctx, pair, err)
	}).HasSummary("Start CLI login").HasResponse(http.StatusOK)

	routes.Route("POST /{locale}/auth/cli/approve", cliDecision(service, userService.ApproveCLI)).
		HasSummary("Approve CLI access in a browser").
		HasResponse(http.StatusOK)
	routes.Route("POST /{locale}/auth/cli/reject", cliDecision(service, userService.RejectCLI)).
		HasSummary("Reject CLI access in a browser").
		HasResponse(http.StatusOK)
	routes.Route("POST /{locale}/auth/cli/token", func(ctx *httpfx.Context) httpfx.Result {
		ctx.ResponseWriter.Header().Set("Cache-Control", "no-store")
		var input users.Pairing
		body := http.MaxBytesReader(ctx.ResponseWriter, ctx.Request.Body, maxPairingBody)
		if json.NewDecoder(body).Decode(&input) != nil {
			return ctx.Results.BadRequest(httpfx.WithErrorMessage("Invalid request"))
		}
		id := string(userService.GenerateID())
		token, expiry, err := service.GenerateSessionToken(id)
		if err != nil {
			return cliResult(ctx, nil, err)
		}
		ok, err := userService.RedeemCLI(ctx.Request.Context(), input.Device, id, expiry)
		if err != nil {
			return cliResult(ctx, nil, err)
		}
		if !ok {
			active, checkErr := userService.ActiveCLI(ctx.Request.Context(), input.Device)
			if checkErr == nil && !active {
				return ctx.Results.Error(
					http.StatusGone,
					httpfx.WithErrorMessage("Login expired or rejected"),
				)
			}

			return cliResult(ctx, nil, checkErr)
		}

		return cliResult(ctx, map[string]any{"token": token, "expires_at": expiry.Unix()}, err)
	}).HasSummary("Redeem an approved CLI login once").HasResponse(http.StatusOK)
}

func cliDecision(
	service *auth.Service,
	decide func(context.Context, string, string) (bool, error),
) func(*httpfx.Context) httpfx.Result {
	return func(ctx *httpfx.Context) httpfx.Result {
		ctx.ResponseWriter.Header().Set("Cache-Control", "no-store")
		origin := ctx.Request.Header.Get("Origin")

		session, err := GetSessionIDFromCookie(ctx.Request, service.Config)
		if err != nil || origin == "" ||
			!slices.Contains(service.Config.GetCorsAllowedOrigins(), origin) {
			return ctx.Results.Unauthorized(httpfx.WithErrorMessage("Browser session required"))
		}

		var input users.Pairing

		body := http.MaxBytesReader(ctx.ResponseWriter, ctx.Request.Body, maxPairingBody)
		if json.NewDecoder(body).Decode(&input) != nil {
			return ctx.Results.BadRequest(httpfx.WithErrorMessage("Invalid code"))
		}

		ok, err := decide(ctx.Request.Context(), input.Code, session)

		return cliResult(ctx, ok, err)
	}
}
