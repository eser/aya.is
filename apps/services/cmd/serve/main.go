package main

import (
	"context"
	"log/slog"

	"github.com/eser/aya.is/services/pkg/ajan/processfx"
	"github.com/eser/aya.is/services/pkg/ajan/workerfx"
	"github.com/eser/aya.is/services/pkg/api/adapters/appcontext"
	githubadapter "github.com/eser/aya.is/services/pkg/api/adapters/github"
	"github.com/eser/aya.is/services/pkg/api/adapters/http"
	"github.com/eser/aya.is/services/pkg/api/adapters/workers"
	"github.com/eser/aya.is/services/pkg/api/business/profiles"
	"github.com/eser/aya.is/services/pkg/api/business/users"
)

func main() {
	baseCtx := context.Background()

	appContext := appcontext.New()

	err := appContext.Init(baseCtx)
	if err != nil {
		panic(err)
	}

	process := processfx.New(baseCtx, appContext.Logger)

	startHTTPServer(process, appContext)
	startWorkers(process, appContext)

	process.Wait()
	process.Shutdown()
}

func startHTTPServer(process *processfx.Process, appContext *appcontext.AppContext) {
	process.StartGoroutine("http-server", func(ctx context.Context) error {
		cleanup, err := http.Run(
			ctx,
			appContext.Config.SiteURI,
			&appContext.Config.HTTP,
			appContext.Logger,
			appContext.Config.Features.DiscloseErrors,
			appContext.AuthService,
			appContext.UserService,
			appContext.ProfileService,
			appContext.ProfilePointsService,
			appContext.ProfileQuestionsService,
			appContext.DiscussionsService,
			appContext.MailboxService,
			appContext.StoryService,
			appContext.StoryInteractionService,
			appContext.StoryDateProposalService,
			appContext.StorySeriesService,
			appContext.SessionService,
			appContext.ProtectionService,
			appContext.UploadService,
			appContext.UnsplashClient,
			&http.ProfileLinkProviders{
				YouTube:                appContext.YouTubeProvider,
				GitHub:                 appContext.GitHubProvider,
				LinkedIn:               appContext.LinkedInProvider,
				X:                      appContext.XProvider,
				PKCEStore:              appContext.PKCEStore,
				SiteImporter:           appContext.SiteImporterService,
				PendingConnectionStore: profiles.NewPendingConnectionStore(),
			},
			buildTelegramProviders(appContext),
			appContext.AIModels,
			appContext.RuntimeStateService,
			appContext.WorkerRegistry,
			appContext.AuditService,
			appContext.BulletinService,
			appContext.PrivacyService,
			appContext.FileService,
		)
		if err != nil {
			appContext.Logger.ErrorContext(
				ctx,
				"[Main] HTTP server run failed",
				slog.String("module", "main"),
				slog.Any("error", err))
		}

		defer cleanup()

		<-ctx.Done()

		return nil
	})
}

func buildTelegramProviders(appContext *appcontext.AppContext) *http.TelegramProviders {
	if appContext.TelegramBot == nil {
		return nil
	}

	return &http.TelegramProviders{
		Bot:           appContext.TelegramBot,
		Service:       appContext.TelegramService,
		WebhookSecret: appContext.Config.Telegram.WebhookSecret,
	}
}

func startWorkers( //nolint:cyclop,funlen,maintidx
	process *processfx.Process,
	appContext *appcontext.AppContext,
) {
	idGen := func() string {
		return string(users.DefaultIDGenerator())
	}

	// Create story processor (used by sync workers to create/reconcile stories after sync)
	storyProcessor := workers.NewYouTubeStoryProcessor(
		&appContext.Config.Workers.YouTubeSync,
		appContext.Logger,
		appContext.ProfileLinkSyncService,
		appContext.Repository,
		idGen,
	)

	// YouTube full sync worker
	if appContext.Config.Workers.YouTubeSync.FullSyncEnabled {
		fullSyncWorker := workers.NewYouTubeFullSyncWorker(
			&appContext.Config.Workers.YouTubeSync,
			appContext.Logger,
			appContext.ProfileLinkSyncService,
			appContext.YouTubeProvider,
			idGen,
			appContext.RuntimeStateService,
			storyProcessor,
		)

		runner := workerfx.NewRunner(fullSyncWorker, appContext.Logger)
		runner.SetStateKey("youtube.sync.full_sync_worker")
		appContext.WorkerRegistry.Register(runner)

		process.StartGoroutine("youtube-full-sync-worker", func(ctx context.Context) error {
			return runner.Run(ctx)
		})
	}

	// YouTube incremental sync worker
	if appContext.Config.Workers.YouTubeSync.IncrementalSyncEnabled {
		incrementalSyncWorker := workers.NewYouTubeIncrementalSyncWorker(
			&appContext.Config.Workers.YouTubeSync,
			appContext.Logger,
			appContext.ProfileLinkSyncService,
			appContext.YouTubeProvider,
			idGen,
			appContext.RuntimeStateService,
			storyProcessor,
		)

		runner := workerfx.NewRunner(incrementalSyncWorker, appContext.Logger)
		runner.SetStateKey("youtube.sync.incremental_sync_worker")
		appContext.WorkerRegistry.Register(runner)

		process.StartGoroutine("youtube-incremental-sync-worker", func(ctx context.Context) error {
			return runner.Run(ctx)
		})
	}

	// YouTube live status worker
	if appContext.Config.Workers.YouTubeLiveStatus.Enabled {
		liveStatusWorker := workers.NewYouTubeLiveStatusWorker(
			&appContext.Config.Workers.YouTubeLiveStatus,
			appContext.Logger,
			appContext.ProfileLinkSyncService,
			appContext.YouTubeProvider,
			appContext.RuntimeStateService,
			appContext.AuditService,
		)

		runner := workerfx.NewRunner(liveStatusWorker, appContext.Logger)
		runner.SetStateKey("youtube.live_status_worker")
		appContext.WorkerRegistry.Register(runner)

		process.StartGoroutine("youtube-live-status-worker", func(ctx context.Context) error {
			return runner.Run(ctx)
		})
	}

	// GitHub resource sync worker
	if appContext.Config.Workers.GitHubSync.Enabled {
		githubFetcher := githubadapter.NewResourceFetcherAdapter(appContext.GitHubClient)

		githubSyncWorker := workers.NewGitHubSyncWorker(
			&appContext.Config.Workers.GitHubSync,
			appContext.Logger,
			appContext.ProfileResourceSyncService,
			githubFetcher,
			appContext.RuntimeStateService,
		)

		runner := workerfx.NewRunner(githubSyncWorker, appContext.Logger)
		runner.SetStateKey("github.resource_sync_worker")
		appContext.WorkerRegistry.Register(runner)

		process.StartGoroutine("github-resource-sync-worker", func(ctx context.Context) error {
			return runner.Run(ctx)
		})
	}

	// SpeakerDeck sync worker
	if appContext.Config.Workers.SpeakerDeckSync.FullSyncEnabled {
		speakerDeckStoryProcessor := workers.NewSpeakerDeckStoryProcessor(
			&appContext.Config.Workers.SpeakerDeckSync,
			appContext.Logger,
			appContext.ProfileLinkSyncService,
			appContext.Repository,
			idGen,
		)

		speakerDeckSyncWorker := workers.NewSpeakerDeckSyncWorker(
			&appContext.Config.Workers.SpeakerDeckSync,
			appContext.Logger,
			appContext.ProfileLinkSyncService,
			appContext.SiteImporterService,
			speakerDeckStoryProcessor,
			appContext.RuntimeStateService,
			idGen,
		)

		runner := workerfx.NewRunner(speakerDeckSyncWorker, appContext.Logger)
		runner.SetStateKey("speakerdeck.sync.full_sync_worker")
		appContext.WorkerRegistry.Register(runner)

		process.StartGoroutine("speakerdeck-full-sync-worker", func(ctx context.Context) error {
			return runner.Run(ctx)
		})
	}

	// Dev.to sync worker
	if appContext.Config.Workers.DevtoSync.FullSyncEnabled {
		devtoStoryProcessor := workers.NewDevtoStoryProcessor(
			&appContext.Config.Workers.DevtoSync,
			appContext.Logger,
			appContext.ProfileLinkSyncService,
			appContext.Repository,
			idGen,
		)

		devtoSyncWorker := workers.NewDevtoSyncWorker(
			&appContext.Config.Workers.DevtoSync,
			appContext.Logger,
			appContext.ProfileLinkSyncService,
			appContext.SiteImporterService,
			devtoStoryProcessor,
			appContext.RuntimeStateService,
			idGen,
		)

		runner := workerfx.NewRunner(devtoSyncWorker, appContext.Logger)
		runner.SetStateKey("devto.sync.full_sync_worker")
		appContext.WorkerRegistry.Register(runner)

		process.StartGoroutine("devto-full-sync-worker", func(ctx context.Context) error {
			return runner.Run(ctx)
		})
	}

	// External site sync worker
	if appContext.Config.Workers.ExternalSiteSync.FullSyncEnabled {
		externalSiteStoryProcessor := workers.NewExternalSiteStoryProcessor(
			&appContext.Config.Workers.ExternalSiteSync,
			appContext.Logger,
			appContext.ProfileLinkSyncService,
			appContext.Repository,
			idGen,
		)

		externalSiteSyncWorker := workers.NewExternalSiteSyncWorker(
			&appContext.Config.Workers.ExternalSiteSync,
			appContext.Logger,
			appContext.ProfileLinkSyncService,
			appContext.SiteImporterService,
			externalSiteStoryProcessor,
			appContext.RuntimeStateService,
			idGen,
		)

		runner := workerfx.NewRunner(externalSiteSyncWorker, appContext.Logger)
		runner.SetStateKey("external-site.sync.full_sync_worker")
		appContext.WorkerRegistry.Register(runner)

		process.StartGoroutine("external-site-full-sync-worker", func(ctx context.Context) error {
			return runner.Run(ctx)
		})
	}

	// Queue worker
	if appContext.Config.Workers.Queue.Enabled {
		workerID := idGen()

		queueWorker := workers.NewQueueWorker(
			&appContext.Config.Workers.Queue,
			appContext.Logger,
			appContext.Repository,
			appContext.QueueRegistry,
			workerID,
			appContext.RuntimeStateService,
		)

		runner := workerfx.NewRunner(queueWorker, appContext.Logger)
		appContext.WorkerRegistry.Register(runner)

		process.StartGoroutine("queue-worker", func(ctx context.Context) error {
			return runner.Run(ctx)
		})
	}

	// Privacy: remove personal data archives past their retention period
	if appContext.Config.Workers.PrivacyCleanup.Enabled && appContext.PrivacyService != nil {
		privacyCleanupWorker := workers.NewPrivacyCleanupWorker(
			&appContext.Config.Workers.PrivacyCleanup,
			appContext.Logger,
			appContext.PrivacyService,
			appContext.RuntimeStateService,
		)

		runner := workerfx.NewRunner(privacyCleanupWorker, appContext.Logger)
		runner.SetStateKey("privacy.cleanup_worker")
		appContext.WorkerRegistry.Register(runner)

		process.StartGoroutine("privacy-cleanup-worker", func(ctx context.Context) error {
			return runner.Run(ctx)
		})
	}

	// Telegram bot polling worker (dev mode — alternative to webhooks)
	if appContext.TelegramBot != nil &&
		appContext.Config.Telegram.UsePolling &&
		appContext.Config.Workers.TelegramBot.Enabled {
		telegramPollWorker := workers.NewTelegramPollWorker(
			&appContext.Config.Workers.TelegramBot,
			appContext.Logger,
			appContext.TelegramClient,
			appContext.TelegramBot,
		)

		runner := workerfx.NewRunner(telegramPollWorker, appContext.Logger)
		runner.SetStateKey("telegram.bot.poll_worker")
		appContext.WorkerRegistry.Register(runner)

		process.StartGoroutine("telegram-bot-poll-worker", func(ctx context.Context) error {
			return runner.Run(ctx)
		})
	}

	// Bulletin digest worker
	if appContext.Config.Workers.Bulletin.Enabled {
		bulletinWorker := workers.NewBulletinWorker(
			&appContext.Config.Workers.Bulletin,
			appContext.Logger,
			appContext.BulletinService,
			appContext.RuntimeStateService,
		)

		runner := workerfx.NewRunner(bulletinWorker, appContext.Logger)
		runner.SetStateKey("bulletin.worker")
		appContext.WorkerRegistry.Register(runner)

		process.StartGoroutine("bulletin-worker", func(ctx context.Context) error {
			return runner.Run(ctx)
		})
	}

	// Story AI summarization worker (batch API)
	if appContext.Config.Workers.StorySummaries.Enabled && appContext.StorySummarizer != nil {
		storySummariesWorker := workers.NewStorySummariesWorker(
			&appContext.Config.Workers.StorySummaries,
			appContext.Logger,
			appContext.StoryService,
			appContext.StorySummarizer,
			appContext.RuntimeStateService,
		)

		runner := workerfx.NewRunner(storySummariesWorker, appContext.Logger)
		runner.SetStateKey("story-summaries.worker")
		appContext.WorkerRegistry.Register(runner)

		process.StartGoroutine("story-summaries-worker", func(ctx context.Context) error {
			return runner.Run(ctx)
		})
	}

	// Custom domain sync worker (DNS verification + webserver sync)
	if appContext.Config.Workers.DomainSync.Enabled {
		domainSyncWorker := workers.NewDomainSyncWorker(
			&appContext.Config.Workers.DomainSync,
			appContext.Logger,
			appContext.Repository,
			appContext.WebserverSyncer,
			&appContext.Config.Profiles.DNSVerification,
			appContext.RuntimeStateService,
		)

		runner := workerfx.NewRunner(domainSyncWorker, appContext.Logger)
		runner.SetStateKey("domain.sync.domain_sync_worker")
		appContext.WorkerRegistry.Register(runner)

		process.StartGoroutine("domain-sync-worker", func(ctx context.Context) error {
			return runner.Run(ctx)
		})
	}
}
