// Package jobs exposes the scheduled maintenance work that used to run
// behind Vercel Cron -> /api/cron/puzzles (ensure_daily_puzzles,
// repair_daily_puzzles, sweep_duels) as internal HTTP endpoints. In K3s
// these become CronJob targets instead; the shared-secret header check is
// the same pattern Vercel Cron used ("Authorization: Bearer $CRON_SECRET"),
// just verified here instead of by the platform.
package jobs

import (
	"context"
	"crypto/subtle"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"

	"nostalgiaguesser/api/internal/apiutil"
	"nostalgiaguesser/api/internal/duel"
	"nostalgiaguesser/api/internal/game"
)

type Handlers struct {
	game   *game.Service
	duel   *duel.Service
	secret string
}

func New(gameSvc *game.Service, duelSvc *duel.Service, secret string) *Handlers {
	return &Handlers{game: gameSvc, duel: duelSvc, secret: secret}
}

func (h *Handlers) RegisterRoutes(r chi.Router) {
	r.Post("/internal/jobs/puzzles", h.requireSecret(h.handlePuzzles))
	r.Post("/internal/jobs/duel-sweep", h.requireSecret(h.handleDuelSweep))
}

func (h *Handlers) requireSecret(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		token := strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer ")
		if h.secret == "" || subtle.ConstantTimeCompare([]byte(token), []byte(h.secret)) != 1 {
			apiutil.WriteError(w, http.StatusUnauthorized, "unauthorized")
			return
		}
		next(w, r)
	}
}

func (h *Handlers) handlePuzzles(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()

	ensured, err := h.game.EnsureDailyPuzzles(ctx, 14)
	if err != nil {
		apiutil.WriteError(w, http.StatusInternalServerError, err.Error())
		return
	}

	repaired, err := h.game.RepairDailyPuzzles(ctx)
	if err != nil {
		apiutil.WriteError(w, http.StatusInternalServerError, err.Error())
		return
	}

	swept := h.sweepDuels(ctx)

	apiutil.WriteJSON(w, http.StatusOK, map[string]int{
		"ensured": ensured, "repaired": repaired, "duelsSwept": swept,
	})
}

func (h *Handlers) handleDuelSweep(w http.ResponseWriter, r *http.Request) {
	swept := h.sweepDuels(r.Context())
	apiutil.WriteJSON(w, http.StatusOK, map[string]int{"duelsSwept": swept})
}

func (h *Handlers) sweepDuels(ctx context.Context) int {
	swept, err := h.duel.SweepDuels(ctx)
	if err != nil {
		return 0
	}
	return swept
}
