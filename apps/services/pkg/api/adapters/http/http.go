package http

import (
	"context"

	"github.com/eser/aya.is/services/pkg/ajan/aifx"
	"github.com/eser/aya.is/services/pkg/ajan/httpfx"
	"github.com/eser/aya.is/services/pkg/ajan/httpfx/middlewares"
	"github.com/eser/aya.is/services/pkg/ajan/httpfx/modules/healthcheck"
	"github.com/eser/aya.is/services/pkg/ajan/httpfx/modules/openapi"
	"github.com/eser/aya.is/services/pkg/ajan/httpfx/modules/profiling"
	"github.com/eser/aya.is/services/pkg/ajan/logfx"
	"github.com/eser/aya.is/services/pkg/ajan/workerfx"
	mcpadapter "github.com/eser/aya.is/services/pkg/api/adapters/mcp"
	telegramadapter "github.com/eser/aya.is/services/pkg/api/adapters/telegram"
	"github.com/eser/aya.is/services/pkg/api/adapters/unsplash"
	"github.com/eser/aya.is/services/pkg/api/business/auth"
	bulletinbiz "github.com/eser/aya.is/services/pkg/api/business/bulletin"
	"github.com/eser/aya.is/services/pkg/api/business/discussions"
	"github.com/eser/aya.is/services/pkg/api/business/events"
	"github.com/eser/aya.is/services/pkg/api/business/files"
	"github.com/eser/aya.is/services/pkg/api/business/mailbox"
	"github.com/eser/aya.is/services/pkg/api/business/privacy"
	"github.com/eser/aya.is/services/pkg/api/business/profile_points"
	"github.com/eser/aya.is/services/pkg/api/business/profile_questions"
	"github.com/eser/aya.is/services/pkg/api/business/profiles"
	"github.com/eser/aya.is/services/pkg/api/business/protection"
	"github.com/eser/aya.is/services/pkg/api/business/runtime_states"
	"github.com/eser/aya.is/services/pkg/api/business/sessions"
	"github.com/eser/aya.is/services/pkg/api/business/stories"
	"github.com/eser/aya.is/services/pkg/api/business/story_date_proposals"
	"github.com/eser/aya.is/services/pkg/api/business/story_interactions"
	"github.com/eser/aya.is/services/pkg/api/business/story_series"
	telegrambiz "github.com/eser/aya.is/services/pkg/api/business/telegram"
	"github.com/eser/aya.is/services/pkg/api/business/uploads"
	"github.com/eser/aya.is/services/pkg/api/business/users"
)

// TelegramProviders holds Telegram bot components (nil when Telegram is disabled).
type TelegramProviders struct {
	Bot           *telegramadapter.Bot
	Service       *telegrambiz.Service
	WebhookSecret string
}

func Run( //nolint:funlen,maintidx // application route registration
	ctx context.Context,
	baseURI string,
	config *httpfx.Config,
	logger *logfx.Logger,
	discloseErrors bool,
	authService *auth.Service,
	userService *users.Service,
	profileService *profiles.Service,
	profilePointsService *profile_points.Service,
	profileQuestionsService *profile_questions.Service,
	discussionsService *discussions.Service,
	mailboxService *mailbox.Service,
	storyService *stories.Service,
	storyInteractionService *story_interactions.Service,
	storyDateProposalService *story_date_proposals.Service,
	storySeriesService *story_series.Service,
	sessionService *sessions.Service,
	protectionService *protection.Service,
	uploadService *uploads.Service,
	unsplashClient *unsplash.Client,
	profileLinkProviders *ProfileLinkProviders,
	telegramProviders *TelegramProviders,
	aiModels *aifx.Registry,
	runtimeStatesService *runtime_states.Service,
	workerRegistry *workerfx.Registry,
	auditService *events.AuditService,
	bulletinService *bulletinbiz.Service,
	privacyService *privacy.Service,
	fileService *files.Service,
) (func(), error) {
	httpfx.SetDiscloseErrors(discloseErrors)

	routes := httpfx.NewRouter("/")
	httpService := httpfx.NewHTTPService(config, routes, logger)

	// http middlewares
	routes.Use(middlewares.ErrorHandlerMiddleware())
	routes.Use(middlewares.SecurityHeadersMiddleware())
	routes.Use(middlewares.ResolveAddressMiddleware())
	routes.Use(middlewares.ResponseTimeMiddleware())
	routes.Use(
		middlewares.TracingMiddleware(logger, "/health-check"), //nolint:contextcheck
	)
	routes.Use(
		CorsMiddlewareWithCustomDomains(authService.Config, profileService), //nolint:contextcheck
	)
	routes.Use(middlewares.MetricsMiddleware(httpService.InnerMetrics)) //nolint:contextcheck

	// mcp adapter (must be registered before OPTIONS wildcard to avoid pattern conflict)
	mcpadapter.RegisterMCPRoutes(
		routes,
		profileService,
		storyService,
		storySeriesService,
		fileService,
		fileCaller(authService, userService),
	)

	// Global OPTIONS handler for preflight requests
	routes.Route("OPTIONS /{path...}", func(ctx *httpfx.Context) httpfx.Result {
		return ctx.Results.Ok()
	})

	// http modules
	healthcheck.RegisterHTTPRoutes(routes, config)
	openapi.RegisterHTTPRoutes(routes, config)
	profiling.RegisterHTTPRoutes(routes, config)

	// public http routes
	RegisterHTTPRoutesForUsers( //nolint:contextcheck
		baseURI,
		routes,
		logger,
		authService,
		userService,
		sessionService,
		profileService,
		auditService,
	)
	registerCLIRoutes(routes, authService, userService) //nolint:contextcheck
	RegisterHTTPRoutesForSessions(                      //nolint:contextcheck
		routes,
		logger,
		authService,
		userService,
		profileService,
		sessionService,
		protectionService,
		mailboxService,
	)
	RegisterHTTPRoutesForProtection( //nolint:contextcheck
		routes,
		logger,
		protectionService,
	)
	RegisterHTTPRoutesForSite( //nolint:contextcheck
		routes,
		logger,
		authService,
		userService,
		profileService,
		uploadService,
		unsplashClient,
	)
	RegisterHTTPRoutesForProfiles( //nolint:contextcheck
		routes,
		logger,
		authService,
		userService,
		profileService,
		storyService,
		profilePointsService,
		aiModels,
		bulletinService,
		auditService,
	)
	registerFileRoutes( //nolint:contextcheck
		routes,
		authService,
		userService,
		fileService,
	)
	RegisterHTTPRoutesForPrivacy( //nolint:contextcheck
		routes,
		logger,
		authService,
		userService,
		privacyService,
	)
	RegisterHTTPRoutesForProfilePoints( //nolint:contextcheck
		routes,
		logger,
		authService,
		userService,
		profileService,
		profilePointsService,
	)
	RegisterHTTPRoutesForStories( //nolint:contextcheck
		routes,
		logger,
		authService,
		userService,
		storyService,
		profilePointsService,
		aiModels,
	)
	// Share Wizard AI routes are temporarily disabled — they will be enabled
	// once profile points integration is in place to avoid spending AI credits.
	// RegisterHTTPRoutesForShareWizard( //nolint:contextcheck
	// 	routes,
	// 	logger,
	// 	authService,
	// 	userService,
	// 	aiModels,
	// )
	RegisterHTTPRoutesForSearch( //nolint:contextcheck
		routes,
		profileService,
	)
	RegisterHTTPRoutesForStorySeries( //nolint:contextcheck
		routes,
		logger,
		authService,
		userService,
		storySeriesService,
		storyService,
	)
	RegisterHTTPRoutesForProfileLinks( //nolint:contextcheck
		routes,
		logger,
		authService,
		userService,
		profileService,
		profileLinkProviders,
		baseURI,
		auditService,
	)
	RegisterHTTPRoutesForProfileResources( //nolint:contextcheck
		routes,
		logger,
		authService,
		userService,
		profileService,
		profileLinkProviders,
	)
	RegisterHTTPRoutesForProfileMemberships( //nolint:contextcheck
		routes,
		logger,
		authService,
		userService,
		profileService,
	)
	RegisterHTTPRoutesForProfileTeams( //nolint:contextcheck
		routes,
		logger,
		authService,
		userService,
		profileService,
	)
	RegisterHTTPRoutesForProfileCandidates( //nolint:contextcheck
		routes,
		logger,
		authService,
		userService,
		profileService,
		mailboxService,
	)
	RegisterHTTPRoutesForProfileQuestions( //nolint:contextcheck
		routes,
		logger,
		authService,
		userService,
		profileService,
		profileQuestionsService,
	)
	RegisterHTTPRoutesForDiscussions( //nolint:contextcheck
		routes,
		logger,
		authService,
		userService,
		profileService,
		discussionsService,
	)

	var telegramServiceForEnvelopes *telegrambiz.Service
	if telegramProviders != nil {
		telegramServiceForEnvelopes = telegramProviders.Service
	}

	RegisterHTTPRoutesForProfileEnvelopes( //nolint:contextcheck
		routes,
		logger,
		authService,
		userService,
		profileService,
		mailboxService,
		telegramServiceForEnvelopes,
	)
	RegisterHTTPRoutesForMailbox( //nolint:contextcheck
		routes,
		logger,
		authService,
		userService,
		profileService,
		mailboxService,
		telegramServiceForEnvelopes,
	)
	RegisterHTTPRoutesForActivities( //nolint:contextcheck
		routes,
		logger,
		authService,
		userService,
		storyService,
	)
	RegisterHTTPRoutesForStoryInteractions( //nolint:contextcheck
		routes,
		logger,
		authService,
		userService,
		storyService,
		storyInteractionService,
	)
	RegisterHTTPRoutesForStoryDateProposals( //nolint:contextcheck
		routes,
		logger,
		authService,
		userService,
		storyService,
		storyDateProposalService,
	)
	RegisterHTTPRoutesForAdminProfiles( //nolint:contextcheck
		routes,
		logger,
		authService,
		userService,
		profileService,
		profilePointsService,
	)
	RegisterHTTPRoutesForAdminPoints( //nolint:contextcheck
		routes,
		logger,
		authService,
		userService,
		profilePointsService,
	)
	RegisterHTTPRoutesForAdminWorkers( //nolint:contextcheck
		routes,
		logger,
		authService,
		userService,
		runtimeStatesService,
		workerRegistry,
	)

	if bulletinService != nil {
		var telegramServiceForBulletin *telegrambiz.Service
		if telegramProviders != nil {
			telegramServiceForBulletin = telegramProviders.Service
		}

		RegisterHTTPRoutesForBulletin( //nolint:contextcheck
			routes,
			logger,
			authService,
			userService,
			bulletinService,
			telegramServiceForBulletin,
		)
	}

	if telegramProviders != nil {
		RegisterHTTPRoutesForTelegram( //nolint:contextcheck
			routes,
			logger,
			authService,
			userService,
			profileService,
			telegramProviders,
		)
	}

	// run
	return httpService.Start(ctx) //nolint:wrapcheck
}
