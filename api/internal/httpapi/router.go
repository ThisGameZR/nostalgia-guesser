// Package httpapi wires every feature package's routes onto one chi
// router: CORS for the Next.js frontend, the auth-viewer middleware, request
// metrics, health/readiness probes, and the /metrics scrape endpoint.
package httpapi

import (
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/cors"
	"github.com/jackc/pgx/v5/pgxpool"

	"nostalgiaguesser/api/internal/admin"
	"nostalgiaguesser/api/internal/authsvc"
	"nostalgiaguesser/api/internal/billing"
	"nostalgiaguesser/api/internal/duel"
	"nostalgiaguesser/api/internal/game"
	"nostalgiaguesser/api/internal/jobs"
	"nostalgiaguesser/api/internal/metrics"
)

type Services struct {
	Auth    *authsvc.Service
	Game    *game.Service
	Duel    *duel.Service
	Billing *billing.Service
	Admin   *admin.Service
	Jobs    *jobs.Handlers
	Pool    *pgxpool.Pool
}

func NewRouter(svc Services, appURL string) *chi.Mux {
	r := chi.NewRouter()

	r.Use(cors.Handler(cors.Options{
		AllowedOrigins:   []string{appURL},
		AllowedMethods:   []string{"GET", "POST", "PATCH", "DELETE", "OPTIONS"},
		AllowedHeaders:   []string{"Content-Type", "Authorization", "Stripe-Signature"},
		AllowCredentials: true,
		MaxAge:           300,
	}))

	r.Use(metrics.Middleware(func(req *http.Request) string {
		ctx := chi.RouteContext(req.Context())
		if ctx == nil {
			return req.URL.Path
		}
		pattern := ctx.RoutePattern()
		if pattern == "" {
			return req.URL.Path
		}
		return pattern
	}))

	r.Use(svc.Auth.Middleware)

	r.Get("/healthz", func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(http.StatusOK) })
	r.Get("/readyz", func(w http.ResponseWriter, r *http.Request) {
		if err := svc.Pool.Ping(r.Context()); err != nil {
			w.WriteHeader(http.StatusServiceUnavailable)
			return
		}
		w.WriteHeader(http.StatusOK)
	})
	r.Handle("/metrics", metrics.Handler())

	svc.Auth.RegisterRoutes(r)
	svc.Auth.RegisterProfileRoutes(r)
	game.RegisterRoutes(r, svc.Game)
	duel.RegisterRoutes(r, svc.Duel)
	billing.RegisterRoutes(r, svc.Billing)
	admin.RegisterRoutes(r, svc.Admin)
	svc.Jobs.RegisterRoutes(r)

	return r
}
