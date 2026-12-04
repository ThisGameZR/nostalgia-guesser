// Command api is the NostalgiaGuesser backend: auth, the solo/duel game
// loop, Stripe billing, admin moderation, and the scheduled-job endpoints
// that replace Vercel Cron. See README.md for local dev and deployment.
package main

import (
	"context"
	"errors"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/signal"
	"sync/atomic"
	"syscall"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/joho/godotenv"

	"nostalgiaguesser/api/internal/admin"
	"nostalgiaguesser/api/internal/authsvc"
	"nostalgiaguesser/api/internal/billing"
	"nostalgiaguesser/api/internal/config"
	"nostalgiaguesser/api/internal/db"
	"nostalgiaguesser/api/internal/duel"
	"nostalgiaguesser/api/internal/email"
	"nostalgiaguesser/api/internal/game"
	"nostalgiaguesser/api/internal/httpapi"
	"nostalgiaguesser/api/internal/jobs"
	"nostalgiaguesser/api/internal/storage"
)

// drainDelay covers endpoint propagation (kube-proxy/Traefik) after readiness fails.
const drainDelay = 5 * time.Second

func main() {
	if err := run(); err != nil {
		slog.Error("fatal", "err", err)
		os.Exit(1)
	}
}

func run() error {
	slog.SetDefault(slog.New(slog.NewJSONHandler(os.Stdout, nil)))

	// Mirrors Next.js's own precedence; ignored in prod where these come
	// from the environment (K8s ConfigMap/Secret) and no .env* file exists.
	_ = godotenv.Load(".env.local", ".env")

	cfg, err := config.Load()
	if err != nil {
		return err
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	pool, err := db.NewPool(ctx, cfg.DatabaseURL)
	if err != nil {
		return err
	}
	defer pool.Close()

	mailer := email.NewFromEnv(cfg.SMTPHost, cfg.SMTPPort, cfg.SMTPUser, cfg.SMTPPass, cfg.SMTPFrom)

	authService := authsvc.NewService(pool, cfg, mailer)
	hasPro := hasProChecker(pool)
	gameService := game.NewService(pool, hasPro)
	duelService := duel.NewService(pool, hasPro)
	billingService := billing.NewService(pool, cfg)
	storageClient := storage.NewClient(cfg.SupabaseURL, cfg.SupabaseStorageBucket, cfg.SupabaseServiceRoleKey)
	adminService := admin.NewService(pool, storageClient)
	jobsHandlers := jobs.New(gameService, duelService, cfg.InternalJobSecret)

	var draining atomic.Bool
	router := httpapi.NewRouter(httpapi.Services{
		Auth: authService, Game: gameService, Duel: duelService,
		Billing: billingService, Admin: adminService, Jobs: jobsHandlers, Pool: pool, Draining: &draining,
	}, cfg.AppURL)

	baseCtx, cancelBase := context.WithCancel(context.Background())
	defer cancelBase()
	server := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           router,
		ReadHeaderTimeout: 10 * time.Second,
		// Request contexts hang off baseCtx so shutdown can end long-lived
		// SSE streams (duel events); Shutdown alone waits on them forever.
		BaseContext: func(net.Listener) context.Context { return baseCtx },
	}
	server.RegisterOnShutdown(cancelBase)

	errCh := make(chan error, 1)
	go func() {
		slog.Info("listening", "addr", server.Addr)
		if err := server.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			errCh <- err
		}
	}()

	select {
	case <-ctx.Done():
	case err := <-errCh:
		return err
	}

	// Fail readiness first and give the endpoint controller time to pull this
	// pod out of the Service before the listener closes.
	slog.Info("shutting down", "drain", drainDelay.String())
	draining.Store(true)
	time.Sleep(drainDelay)

	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	return server.Shutdown(shutdownCtx)
}

func hasProChecker(pool *pgxpool.Pool) func(ctx context.Context, userID string) (bool, error) {
	return func(ctx context.Context, userID string) (bool, error) {
		var isPro bool
		err := pool.QueryRow(ctx, `
			select exists (
				select 1 from public.subscriptions
				where user_id = $1 and tier = 'pro' and status in ('active', 'trialing')
				  and (current_period_end is null or current_period_end > now())
			)
		`, userID).Scan(&isPro)
		return isPro, err
	}
}
