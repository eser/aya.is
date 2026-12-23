package appcontext

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"strings"

	"github.com/eser/aya.is/services/pkg/ajan/aifx"
	"github.com/eser/aya.is/services/pkg/ajan/configfx"
	"github.com/eser/aya.is/services/pkg/ajan/connfx"
	"github.com/eser/aya.is/services/pkg/ajan/httpclient"
	"github.com/eser/aya.is/services/pkg/ajan/httpfx"
	"github.com/eser/aya.is/services/pkg/ajan/i18nfx"
	"github.com/eser/aya.is/services/pkg/ajan/logfx"
	"github.com/eser/aya.is/services/pkg/ajan/workerfx"
	aiadapter "github.com/eser/aya.is/services/pkg/api/adapters/ai"
	appleadapter "github.com/eser/aya.is/services/pkg/api/adapters/apple"
	"github.com/eser/aya.is/services/pkg/api/adapters/arcade"
	"github.com/eser/aya.is/services/pkg/api/adapters/auth_tokens"
	"github.com/eser/aya.is/services/pkg/api/adapters/coolify"
	"github.com/eser/aya.is/services/pkg/api/adapters/devto"
	"github.com/eser/aya.is/services/pkg/api/adapters/externalsite"
	"github.com/eser/aya.is/services/pkg/api/adapters/github"
	"github.com/eser/aya.is/services/pkg/api/adapters/linkedin"
	profilesadapter "github.com/eser/aya.is/services/pkg/api/adapters/profiles"
	"github.com/eser/aya.is/services/pkg/api/adapters/resend"
	"github.com/eser/aya.is/services/pkg/api/adapters/s3client"
	"github.com/eser/aya.is/services/pkg/api/adapters/speakerdeck"
	"github.com/eser/aya.is/services/pkg/api/adapters/storage"
	telegramadapter "github.com/eser/aya.is/services/pkg/api/adapters/telegram"
	"github.com/eser/aya.is/services/pkg/api/adapters/unsplash"
	"github.com/eser/aya.is/services/pkg/api/adapters/workers"
	xadapter "github.com/eser/aya.is/services/pkg/api/adapters/x"
	"github.com/eser/aya.is/services/pkg/api/adapters/youtube"
	"github.com/eser/aya.is/services/pkg/api/business/auth"
	bulletinbiz "github.com/eser/aya.is/services/pkg/api/business/bulletin"
	"github.com/eser/aya.is/services/pkg/api/business/discussions"
	"github.com/eser/aya.is/services/pkg/api/business/events"
	"github.com/eser/aya.is/services/pkg/api/business/files"
	"github.com/eser/aya.is/services/pkg/api/business/linksync"
	"github.com/eser/aya.is/services/pkg/api/business/mailbox"
	"github.com/eser/aya.is/services/pkg/api/business/privacy"
	"github.com/eser/aya.is/services/pkg/api/business/profile_points"
	"github.com/eser/aya.is/services/pkg/api/business/profile_questions"
	"github.com/eser/aya.is/services/pkg/api/business/profiles"
	"github.com/eser/aya.is/services/pkg/api/business/protection"
	"github.com/eser/aya.is/services/pkg/api/business/resourcesync"
	"github.com/eser/aya.is/services/pkg/api/business/runtime_states"
	"github.com/eser/aya.is/services/pkg/api/business/sessions"
	"github.com/eser/aya.is/services/pkg/api/business/siteimporter"
	"github.com/eser/aya.is/services/pkg/api/business/stories"
	"github.com/eser/aya.is/services/pkg/api/business/story_date_proposals"
	"github.com/eser/aya.is/services/pkg/api/business/story_interactions"
	"github.com/eser/aya.is/services/pkg/api/business/story_series"
	telegrambiz "github.com/eser/aya.is/services/pkg/api/business/telegram"
	"github.com/eser/aya.is/services/pkg/api/business/uploads"
	"github.com/eser/aya.is/services/pkg/api/business/users"
	_ "github.com/lib/pq"
	"github.com/pressly/goose/v3"
)

var (
	ErrInitFailed       = errors.New("failed to initialize app context")
	ErrJWTSecretMissing = errors.New("JWT_SECRET environment variable is required")
)

type AppContext struct {
	// Adapters
	Config *AppConfig
	Logger *logfx.Logger

	HTTPClient *httpclient.Client

	Connections *connfx.Registry
	AIModels    *aifx.Registry
	Localizer   *i18nfx.Localizer

	Arcade *arcade.Arcade

	Repository      *storage.Repository
	JWTTokenService *auth_tokens.JWTTokenService
	S3Client        *s3client.Client

	// External Services
	GitHubClient         *github.Client
	GitHubProvider       *github.Provider
	AppleClient          *appleadapter.Client
	AppleProvider        *appleadapter.Provider
	LinkedInProvider     *linkedin.Provider
	YouTubeProvider      *youtube.Provider
	SpeakerDeckProvider  *speakerdeck.Provider
	DevtoProvider        *devto.Provider
	ExternalSiteProvider *externalsite.Provider
	XProvider            *xadapter.Provider
	PKCEStore            *profiles.PKCEStore
	UnsplashClient       *unsplash.Client
	TelegramClient       *telegramadapter.Client
	TelegramBot          *telegramadapter.Bot

	// Business
	TelegramService            *telegrambiz.Service
	UploadService              *uploads.Service
	AuthService                *auth.Service
	UserService                *users.Service
	ProfileService             *profiles.Service
	ProfilePointsService       *profile_points.Service
	ProfileQuestionsService    *profile_questions.Service
	DiscussionsService         *discussions.Service
	MailboxService             *mailbox.Service
	StoryService               *stories.Service
	StoryInteractionService    *story_interactions.Service
	StoryDateProposalService   *story_date_proposals.Service
	StorySeriesService         *story_series.Service
	SessionService             *sessions.Service
	ProtectionService          *protection.Service
	ProfileLinkSyncService     *linksync.Service
	SiteImporterService        *siteimporter.Service
	ProfileResourceSyncService *resourcesync.Service
	AuditService               *events.AuditService
	QueueService               *events.QueueService
	QueueRegistry              *events.HandlerRegistry
	RuntimeStateService        *runtime_states.Service
	WorkerRegistry             *workerfx.Registry
	BulletinService            *bulletinbiz.Service
	StorySummarizer            *aiadapter.StorySummarizer
	PrivacyService             *privacy.Service
	FileService                *files.Service

	// Infrastructure
	WebserverSyncer profiles.WebserverSyncer
}

func New() *AppContext {
	return &AppContext{} //nolint:exhaustruct
}

func (a *AppContext) Init(ctx context.Context) error { //nolint:funlen,gocognit,cyclop,maintidx
	// ----------------------------------------------------
	// Adapter: Config
	// ----------------------------------------------------
	cl := configfx.NewConfigManager()

	a.Config = &AppConfig{} //nolint:exhaustruct

	err := cl.LoadDefaults(a.Config)
	if err != nil {
		return fmt.Errorf("%w: %w", ErrInitFailed, err)
	}

	// Validate required secrets
	if a.Config.Auth.JwtSecret == "" {
		return fmt.Errorf("%w: %w", ErrInitFailed, ErrJWTSecretMissing)
	}

	// ----------------------------------------------------
	// Adapter: Logger
	// ----------------------------------------------------
	a.Logger = logfx.NewLogger(
		logfx.WithConfig(&a.Config.Log),
	)

	a.Logger.DebugContext(
		ctx,
		"[AppContext] Initialization in progress",
		slog.String("module", "appcontext"),
		slog.String("name", a.Config.AppName),
		slog.String("environment", a.Config.AppEnv),
		slog.String("site_uri", a.Config.SiteURI),
		slog.Any("features", a.Config.Features),
	)

	// ----------------------------------------------------
	// Adapter: HTTPClient
	// ----------------------------------------------------
	a.HTTPClient = httpclient.NewClient(
		httpclient.WithConfig(&a.Config.HTTPClient),
	)

	// ----------------------------------------------------
	// Adapter: Connections
	// ----------------------------------------------------
	a.Connections = connfx.NewRegistry(
		connfx.WithLogger(a.Logger),
		connfx.WithDefaultFactories(),
	)

	err = a.Connections.LoadFromConfig(ctx, &a.Config.Conn)
	if err != nil {
		return fmt.Errorf("%w: %w", ErrInitFailed, err)
	}

	// ----------------------------------------------------
	// Adapter: AI Models (optional - only if configured)
	// ----------------------------------------------------
	a.AIModels = aifx.NewRegistry(
		aifx.WithLogger(a.Logger),
		aifx.WithDefaultFactories(),
	)

	if len(a.Config.AI.Targets) > 0 {
		err = a.AIModels.LoadFromConfig(ctx, &a.Config.AI)
		if err != nil {
			return fmt.Errorf("%w: %w", ErrInitFailed, err)
		}
	}

	// // ----------------------------------------------------
	// // Adapter: Metrics
	// // ----------------------------------------------------
	// a.Metrics = metricsfx.NewMetricsProvider(
	// 	&a.Config.Metrics,
	// 	a.Connections,
	// )

	// err = a.Metrics.Init()
	// if err != nil {
	// 	return fmt.Errorf("%w: %w", ErrInitFailed, err)
	// }

	// ----------------------------------------------------
	// Adapter: Arcade
	// ----------------------------------------------------
	a.Arcade = arcade.New(
		a.Config.Externals.Arcade,
		a.HTTPClient,
	)

	// ----------------------------------------------------
	// Adapter: Repository
	// ----------------------------------------------------
	a.Repository, err = storage.NewRepositoryFromDefault(a.Logger, a.Connections)
	if err != nil {
		return fmt.Errorf("%w: %w", ErrInitFailed, err)
	}

	// Run database migrations
	migrationsDir := a.Config.Data.MigrationsPath

	goose.SetLogger(a.Logger)

	err = a.Repository.RunMigrations(ctx, migrationsDir)
	if err != nil {
		return fmt.Errorf("%w: failed to run migrations: %w", ErrInitFailed, err)
	}

	// Seed data if database is empty
	seedFilePath := a.Config.Data.SeedFilePath

	err = a.Repository.SeedData(ctx, seedFilePath)
	if err != nil {
		return fmt.Errorf("%w: failed to seed data: %w", ErrInitFailed, err)
	}

	// ----------------------------------------------------
	// Adapter: JWTTokenService
	// ----------------------------------------------------
	a.JWTTokenService = auth_tokens.NewJWTTokenService(&a.Config.Auth)

	// ----------------------------------------------------
	// Adapter: S3Client (optional - only if configured)
	// ----------------------------------------------------
	if a.Config.S3.IsConfigured() {
		a.S3Client, err = s3client.New(ctx, a.Config.S3)
		if err != nil {
			return fmt.Errorf("%w: failed to create S3 client: %w", ErrInitFailed, err)
		}

		a.Logger.DebugContext(
			ctx,
			"[AppContext] S3 client initialized",
			slog.String("module", "appcontext"),
			slog.String("endpoint", a.Config.S3.Endpoint),
			slog.String("bucket", a.Config.S3.BucketName),
		)
	}

	exportStorage, err := a.newExportStorage(ctx)
	if err != nil {
		return err
	}

	// ----------------------------------------------------
	// Business Services
	// ----------------------------------------------------

	// ID generator function using users.DefaultIDGenerator
	idGen := func() string {
		return string(users.DefaultIDGenerator())
	}

	// Event system services (audit + queue)
	a.AuditService = events.NewAuditService(
		a.Logger,
		a.Repository,
		idGen,
		func(ctx context.Context) *string {
			if sid, ok := ctx.Value(httpfx.ContextKey("session_id")).(string); ok {
				return &sid
			}

			return nil
		},
	)

	a.QueueService = events.NewQueueService(
		a.Logger,
		a.Repository,
		idGen,
	)

	a.QueueRegistry = events.NewHandlerRegistry()

	a.ProfileService = profiles.NewService(
		a.Logger,
		&a.Config.Profiles,
		a.Repository,
		a.AuditService,
	)
	a.UserService = users.NewService(
		a.Logger,
		a.Repository,
		a.AuditService,
	)
	a.StoryService = stories.NewService(a.Logger, &a.Config.Stories, a.Repository, a.AuditService)
	a.StoryInteractionService = story_interactions.NewService(
		a.Logger,
		a.Repository,
		story_interactions.DefaultIDGenerator,
		a.AuditService,
	)
	a.StoryDateProposalService = story_date_proposals.NewService(
		a.Logger,
		a.Repository,
		story_date_proposals.DefaultIDGenerator,
		a.AuditService,
		a.StoryService,
		a.ProfileService,
	)
	a.StorySeriesService = story_series.NewService(
		a.Logger,
		a.Repository,
		story_series.DefaultIDGenerator,
		a.AuditService,
	)
	a.ProfilePointsService = profile_points.NewService(
		a.Logger,
		a.Repository,
		profile_points.DefaultIDGenerator,
		a.AuditService,
	)

	a.ProfileQuestionsService = profile_questions.NewService(
		a.Logger,
		a.Repository,
		a.ProfileService,
		a.AuditService,
		profile_questions.DefaultIDGenerator,
	)

	a.DiscussionsService = discussions.NewService(
		a.Logger,
		a.Repository,
		a.ProfileService,
		a.AuditService,
		discussions.DefaultIDGenerator,
	)

	mailboxRepo := storage.NewMailboxRepository(a.Repository)
	a.MailboxService = mailbox.NewService(
		a.Logger,
		mailboxRepo,
		idGen,
	)

	// UploadService (only if S3 client is available)
	if a.S3Client != nil {
		a.UploadService = uploads.NewService(a.Logger, a.S3Client)
	}

	a.AuthService = auth.NewService(
		a.Logger,
		a.JWTTokenService,
		&a.Config.Auth,
		a.UserService,
	)

	a.ProtectionService = protection.NewService(
		a.Logger,
		&a.Config.Protection,
		a.Repository,
		idGen,
	)

	a.SessionService = sessions.NewService(
		a.Logger,
		&a.Config.Sessions,
		a.Repository,
		a.UserService,
		idGen,
		a.AuditService,
	)

	a.ProfileLinkSyncService = linksync.NewService(
		a.Logger,
		a.Repository,
		idGen,
	)

	a.SiteImporterService = siteimporter.NewService(
		a.Logger,
		a.ProfileLinkSyncService,
		idGen,
	)

	a.ProfileResourceSyncService = resourcesync.NewService(
		a.Logger,
		storage.NewResourceSyncRepository(a.Repository),
	)

	// Register points event handler
	pointsEventHandler := workers.NewPointsEventHandler(
		a.Logger,
		a.ProfilePointsService,
	)
	pointsEventHandler.RegisterHandlers(a.QueueRegistry)

	a.RuntimeStateService = runtime_states.NewService(a.Logger, a.Repository)
	a.WorkerRegistry = workerfx.NewRegistry()

	// ----------------------------------------------------
	// External Services
	// ----------------------------------------------------

	// GitHub provider (used for both auth and profile links)
	a.GitHubClient = github.NewClient(
		&a.Config.Auth.GitHub,
		a.Logger,
		a.HTTPClient,
	)

	a.GitHubProvider = github.NewProvider(a.GitHubClient)

	// Apple provider (for auth)
	a.AppleClient = appleadapter.NewClient(
		&a.Config.Auth.Apple,
		a.Logger,
		a.HTTPClient,
	)

	a.AppleProvider = appleadapter.NewProvider(a.AppleClient)

	// YouTube provider (for profile links)
	a.YouTubeProvider = youtube.NewProvider(
		&a.Config.Auth.YouTube,
		a.Logger,
		a.HTTPClient,
	)

	// LinkedIn provider (for profile links)
	a.LinkedInProvider = linkedin.NewProvider(
		&a.Config.Auth.LinkedIn,
		a.Logger,
		a.HTTPClient,
	)

	// X provider (for profile links - OAuth 2.0 with PKCE)
	a.PKCEStore = profiles.NewPKCEStore()
	a.XProvider = xadapter.NewProvider(
		&a.Config.Auth.X,
		a.Logger,
		a.HTTPClient,
		a.PKCEStore,
	)

	// SpeakerDeck provider (for profile links - no OAuth, RSS-based)
	a.SpeakerDeckProvider = speakerdeck.NewProvider(
		a.Logger,
		a.HTTPClient,
	)
	a.SiteImporterService.RegisterProvider(a.SpeakerDeckProvider)

	// Dev.to provider (for profile links - no OAuth, Dev.to API-based)
	a.DevtoProvider = devto.NewProvider(
		a.Logger,
		a.HTTPClient,
	)
	a.SiteImporterService.RegisterProvider(a.DevtoProvider)

	// External site provider (for profile links - no OAuth, GitHub-based)
	a.ExternalSiteProvider = externalsite.NewProvider(
		a.Logger,
		a.HTTPClient,
	)
	a.SiteImporterService.RegisterProvider(a.ExternalSiteProvider)

	// Unsplash client (for background images, optional)
	if a.Config.Externals.Unsplash.IsConfigured() {
		a.UnsplashClient = unsplash.NewClient(
			&a.Config.Externals.Unsplash,
			a.Logger,
			a.HTTPClient,
		)

		a.Logger.DebugContext(
			ctx,
			"[AppContext] Unsplash client initialized",
			slog.String("module", "appcontext"),
		)
	}

	// ----------------------------------------------------
	// Telegram Bot (optional - only if configured)
	// ----------------------------------------------------
	if a.Config.Telegram.Enabled && a.Config.Telegram.IsConfigured() { //nolint:nestif
		a.TelegramClient = telegramadapter.NewClient(
			&a.Config.Telegram,
			a.Logger,
			a.HTTPClient,
		)

		telegramRepo := storage.NewTelegramRepository(a.Repository)

		a.TelegramService = telegrambiz.NewService(
			a.Logger,
			telegramRepo,
			idGen,
			a.AuditService,
		)

		a.TelegramBot = telegramadapter.NewBot(
			a.TelegramClient,
			a.TelegramService,
			a.MailboxService,
			a.Logger,
		)

		// Notify envelope recipients via Telegram DM.
		a.MailboxService.SetOnCreated(
			telegramadapter.NewEnvelopeNotifier(a.TelegramClient, a.TelegramService, a.Logger),
		)

		// Auto-redeem telegram group invitations when accepted.
		telegramRedeemer := telegramadapter.NewEnvelopeAutoRedeemer(
			a.TelegramClient,
			a.TelegramService,
			a.MailboxService,
			a.Logger,
		)
		candidateAccepter := profilesadapter.NewCandidateAutoAccepter(a.ProfileService, a.Logger)

		a.MailboxService.SetOnAccepted(func(ctx context.Context, envelope *mailbox.Envelope) {
			telegramRedeemer(ctx, envelope)
			candidateAccepter(ctx, envelope)
		})

		// Set up webhook or clear it for polling mode
		if !a.Config.Telegram.UsePolling && a.Config.Telegram.WebhookURL != "" {
			webhookErr := a.TelegramClient.SetWebhook(
				ctx,
				a.Config.Telegram.WebhookURL,
				a.Config.Telegram.WebhookSecret,
			)
			if webhookErr != nil {
				a.Logger.WarnContext(
					ctx,
					"[AppContext] Failed to set Telegram webhook (continuing without)",
					slog.String("module", "appcontext"),
					slog.String("error", webhookErr.Error()),
				)
			}
		} else if a.Config.Telegram.UsePolling {
			_ = a.TelegramClient.DeleteWebhook(ctx)
		}

		a.Logger.DebugContext(ctx, "[AppContext] Telegram bot initialized",
			slog.String("module", "appcontext"),
			slog.String("bot_username", a.Config.Telegram.BotUsername))
	} else {
		// When Telegram is not configured, register only the candidate callbacks.
		candidateAccepter := profilesadapter.NewCandidateAutoAccepter(a.ProfileService, a.Logger)
		a.MailboxService.SetOnAccepted(candidateAccepter)
	}

	// Candidate rejection callback — always registered regardless of Telegram.
	a.MailboxService.SetOnRejected(
		profilesadapter.NewCandidateAutoRejecter(a.ProfileService, a.Logger),
	)

	// ----------------------------------------------------
	// Localizer (i18nfx)
	// ----------------------------------------------------
	a.Localizer, err = i18nfx.NewLocalizer(&a.Config.I18n)
	if err != nil {
		return fmt.Errorf("%w: initializing localizer: %w", ErrInitFailed, err)
	}

	// ----------------------------------------------------
	// Bulletin Service (optional — requires at least one channel)
	// ----------------------------------------------------
	{
		bulletinRepo := storage.NewBulletinRepository(a.Repository)

		var bulletinChannels []bulletinbiz.Channel

		// Telegram channel (if Telegram is configured)
		if a.TelegramClient != nil && a.TelegramService != nil {
			telegramChannel := telegramadapter.NewBulletinSender(
				a.TelegramClient,
				a.TelegramService,
				a.Logger,
				a.Config.Bulletin.FrontendURI,
			)
			bulletinChannels = append(bulletinChannels, telegramChannel)
		}

		// Email channel via Resend API (if configured)
		if a.Config.Externals.Resend.IsConfigured() {
			resendClient := resend.NewClient(
				a.Config.Externals.Resend.APIKey,
			)

			emailResolver := storage.NewBulletinEmailResolver(a.Repository)

			templatePath := "etc/templates/bulletin_email.html.tmpl"

			emailChannel, emailErr := resend.NewBulletinSender(
				resendClient,
				emailResolver,
				a.Logger,
				a.Localizer,
				&a.Config.Externals.Resend,
				a.Config.Bulletin.FrontendURI,
				templatePath,
			)
			if emailErr != nil {
				a.Logger.WarnContext(
					ctx,
					"[AppContext] Failed to initialize email bulletin channel",
					slog.String("module", "appcontext"),
					slog.String("error", emailErr.Error()),
				)
			} else {
				bulletinChannels = append(bulletinChannels, emailChannel)
			}
		}

		a.BulletinService = bulletinbiz.NewService(
			a.Logger,
			&a.Config.Bulletin,
			bulletinRepo,
			bulletinChannels,
			idGen,
			a.AuditService,
		)

		a.Logger.DebugContext(ctx, "[AppContext] Bulletin service initialized",
			slog.String("module", "appcontext"),
			slog.Int("channels", len(bulletinChannels)))
	}

	a.FileService = files.NewService(a.Repository)
	dns := &a.Config.Profiles.DNSVerification
	a.FileService.Domains = &files.DomainService{
		Store:    a.Repository,
		DNS:      profilesadapter.DomainDNS{Resolver: net.DefaultResolver, Config: dns},
		Reserved: strings.Split(a.Config.Workers.DomainSync.BaseDomains, ","),
		Target: files.DomainTarget{
			CNAME: dns.ExpectedCNAME,
			IPv4:  dns.ExpectedIPv4,
			IPv6:  dns.ExpectedIPv6,
		},
	}
	a.initPrivacy(ctx, exportStorage)

	// ----------------------------------------------------
	// AI: Story Summarizer (optional — batch API)
	// ----------------------------------------------------
	{
		defaultModel := a.AIModels.GetDefault()
		if defaultModel != nil {
			if batchModel, ok := defaultModel.(aifx.BatchCapableModel); ok {
				a.StorySummarizer = aiadapter.NewStorySummarizer(batchModel, a.Logger)

				a.Logger.DebugContext(ctx, "[AppContext] Story summarizer initialized",
					slog.String("module", "appcontext"))
			}
		}
	}

	// ----------------------------------------------------
	// Infrastructure: Webserver Syncer (Coolify)
	// ----------------------------------------------------
	a.WebserverSyncer = coolify.NewClient(&a.Config.Coolify, a.Logger)

	// ----------------------------------------------------
	// Auth Providers (adapters)
	// ----------------------------------------------------
	a.AuthService.RegisterProvider("github", a.GitHubProvider)
	a.AuthService.RegisterProvider("apple", a.AppleProvider)

	return nil
}

// newExportStorage creates the client of the private bucket for personal data archives. It returns nil when no
// bucket is configured, which disables the export feature.
func (a *AppContext) newExportStorage(ctx context.Context) (*s3client.Client, error) {
	if a.Config.S3Export.BucketName == "" {
		return nil, nil //nolint:nilnil // "not configured" is a valid state, not an error
	}

	exportConfig := a.Config.S3Export

	if exportConfig.Endpoint == "" {
		exportConfig.Endpoint = a.Config.S3.Endpoint
	}

	if exportConfig.Region == "" {
		exportConfig.Region = a.Config.S3.Region
	}

	if exportConfig.AccessKeyID == "" {
		exportConfig.AccessKeyID = a.Config.S3.AccessKeyID
		exportConfig.SecretAccessKey = a.Config.S3.SecretAccessKey
	}

	// Archives are never served from a public URL, only through short-lived signed links.
	exportConfig.PublicURL = ""

	client, err := s3client.New(ctx, exportConfig)
	if err != nil {
		return nil, fmt.Errorf("%w: failed to create export S3 client: %w", ErrInitFailed, err)
	}

	a.Logger.DebugContext(
		ctx,
		"[AppContext] Export S3 client initialized",
		slog.String("module", "appcontext"),
		slog.String("bucket", exportConfig.BucketName),
	)

	return client, nil
}

// initPrivacy wires the privacy service: hiding a profile, personal data export and account deletion.
func (a *AppContext) initPrivacy(ctx context.Context, exportStorage *s3client.Client) {
	privacyConfig := a.Config.Privacy
	if privacyConfig.FrontendURI == "" {
		privacyConfig.FrontendURI = a.Config.Bulletin.FrontendURI
	}

	// Assigning a nil *s3client.Client to the interface would make it non-nil, so only pass it when set.
	var privacyStorage privacy.ObjectStorage
	if exportStorage != nil {
		privacyStorage = exportStorage
	}

	var privacyMailer privacy.Mailer

	if a.Config.Externals.Resend.IsConfigured() {
		mailer, mailerErr := resend.NewPrivacyMailer(
			resend.NewClient(a.Config.Externals.Resend.APIKey),
			a.Logger,
			a.Localizer,
			&a.Config.Externals.Resend,
		)
		if mailerErr != nil {
			a.Logger.WarnContext(ctx, "[AppContext] Failed to initialize privacy mailer",
				slog.String("module", "appcontext"),
				slog.String("error", mailerErr.Error()))
		} else {
			privacyMailer = mailer
		}
	}

	a.PrivacyService = privacy.NewService(
		a.Logger,
		&privacyConfig,
		a.Repository,
		privacyStorage,
		a.QueueService,
		privacyMailer,
		a.AuditService,
	)

	workers.NewPrivacyExportHandler(a.Logger, a.PrivacyService).RegisterHandlers(a.QueueRegistry)

	// A profile its owner hid comes back the moment they log in again.
	a.AuthService.AddLoginHook(func(hookCtx context.Context, user *users.User) error {
		return a.PrivacyService.UnhideOnLogin(hookCtx, user.ID)
	})

	a.Logger.DebugContext(ctx, "[AppContext] Privacy service initialized",
		slog.String("module", "appcontext"),
		slog.Bool("export_enabled", privacyStorage != nil),
		slog.Bool("export_email_enabled", privacyMailer != nil))
}
