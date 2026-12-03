package game

import (
	"errors"
	"net/http"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"

	"nostalgiaguesser/api/internal/apiutil"
	"nostalgiaguesser/api/internal/authsvc"
	"nostalgiaguesser/api/internal/metrics"
)

func RegisterRoutes(r chi.Router, svc *Service) {
	r.Post("/sessions", authsvc.RequireAuth(svc.handleStartSession))
	r.Get("/sessions/{id}", authsvc.RequireAuth(svc.handleGetSession))
	r.Post("/sessions/{id}/guesses", authsvc.RequireAuth(svc.handleSubmitGuess))
	r.Post("/sessions/{id}/hints", authsvc.RequireAuth(svc.handleRequestHint))
	r.Get("/stats", authsvc.RequireAuth(svc.handlePlayerStats))
	r.Get("/streaks/me", authsvc.RequireAuth(svc.handleCurrentStreak))
	r.Post("/streaks/repair", authsvc.RequireAuth(svc.handleRepairStreak))
	r.Get("/leaderboard", svc.handleLeaderboard)
}

func (s *Service) handleCurrentStreak(w http.ResponseWriter, r *http.Request) {
	v, _ := authsvc.FromContext(r.Context())
	streak, err := s.CurrentStreak(r.Context(), v.UserID)
	if err != nil {
		writeGameResult(w, nil, err)
		return
	}
	apiutil.WriteJSON(w, http.StatusOK, map[string]int{"current_streak": streak})
}

type startSessionRequest struct {
	Mode      string  `json:"mode"`
	LocalDate *string `json:"local_date,omitempty"`
	Era       *string `json:"era,omitempty"`
}

func (s *Service) handleStartSession(w http.ResponseWriter, r *http.Request) {
	v, _ := authsvc.FromContext(r.Context())

	var req startSessionRequest
	if err := apiutil.DecodeJSON(r, &req); err != nil {
		apiutil.WriteError(w, http.StatusBadRequest, "invalid request body")
		return
	}

	var localDate *time.Time
	if req.LocalDate != nil {
		if d, err := time.Parse("2006-01-02", *req.LocalDate); err == nil {
			localDate = &d
		}
	}

	state, err := s.StartSession(r.Context(), v.UserID, req.Mode, localDate, req.Era)
	if err == nil {
		metrics.SessionsStarted.WithLabelValues(req.Mode).Inc()
	}
	writeGameResult(w, state, err)
}

func (s *Service) handleGetSession(w http.ResponseWriter, r *http.Request) {
	v, _ := authsvc.FromContext(r.Context())
	state, err := s.GetSessionState(r.Context(), v.UserID, chi.URLParam(r, "id"))
	writeGameResult(w, state, err)
}

type submitGuessRequest struct {
	RoundIndex int `json:"round_index"`
	StartYear  int `json:"start_year"`
	EndYear    int `json:"end_year"`
}

func (s *Service) handleSubmitGuess(w http.ResponseWriter, r *http.Request) {
	v, _ := authsvc.FromContext(r.Context())

	var req submitGuessRequest
	if err := apiutil.DecodeJSON(r, &req); err != nil {
		apiutil.WriteError(w, http.StatusBadRequest, "invalid request body")
		return
	}

	result, err := s.SubmitGuess(r.Context(), v.UserID, chi.URLParam(r, "id"), req.RoundIndex, req.StartYear, req.EndYear)
	if err == nil {
		outcome := "hit"
		if result.Bust {
			outcome = "bust"
		}
		metrics.GuessesSubmitted.WithLabelValues(result.Session.Mode, outcome).Inc()
	}
	writeGameResult(w, result, err)
}

type requestHintRequest struct {
	RoundIndex int `json:"round_index"`
}

func (s *Service) handleRequestHint(w http.ResponseWriter, r *http.Request) {
	v, _ := authsvc.FromContext(r.Context())

	var req requestHintRequest
	if err := apiutil.DecodeJSON(r, &req); err != nil {
		apiutil.WriteError(w, http.StatusBadRequest, "invalid request body")
		return
	}

	result, err := s.RequestHint(r.Context(), v.UserID, chi.URLParam(r, "id"), req.RoundIndex)
	writeGameResult(w, result, err)
}

func (s *Service) handlePlayerStats(w http.ResponseWriter, r *http.Request) {
	v, _ := authsvc.FromContext(r.Context())
	stats, err := s.PlayerStats(r.Context(), v.UserID)
	writeGameResult(w, stats, err)
}

func (s *Service) handleRepairStreak(w http.ResponseWriter, r *http.Request) {
	v, _ := authsvc.FromContext(r.Context())
	err := s.RepairStreak(r.Context(), v.UserID)
	if err != nil {
		writeGameResult(w, nil, err)
		return
	}
	apiutil.WriteJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Service) handleLeaderboard(w http.ResponseWriter, r *http.Request) {
	date := r.URL.Query().Get("date")
	if date == "" {
		date = time.Now().UTC().Format("2006-01-02")
	}
	userID := r.URL.Query().Get("user_id")
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))

	entries, err := s.LeaderboardDaily(r.Context(), date, userID, limit, s.hasPro)
	if err != nil {
		writeGameResult(w, nil, err)
		return
	}
	if userID != "" {
		if len(entries) == 0 {
			apiutil.WriteJSON(w, http.StatusOK, nil)
			return
		}
		apiutil.WriteJSON(w, http.StatusOK, entries[0])
		return
	}
	apiutil.WriteJSON(w, http.StatusOK, entries)
}

func writeGameResult(w http.ResponseWriter, v any, err error) {
	if err == nil {
		apiutil.WriteJSON(w, http.StatusOK, v)
		return
	}

	status := http.StatusInternalServerError
	switch {
	case errors.Is(err, ErrSessionNotFound):
		status = http.StatusNotFound
	case errors.Is(err, ErrProRequired):
		status = http.StatusPaymentRequired
	case errors.Is(err, ErrPuzzleNotAvailable), errors.Is(err, ErrNoItemsAvailable),
		errors.Is(err, ErrSessionFinished), errors.Is(err, ErrWrongRound),
		errors.Is(err, ErrInvalidRange), errors.Is(err, ErrRangeTooWide),
		errors.Is(err, ErrAlreadyAnswered), errors.Is(err, ErrNoHintAvailable),
		errors.Is(err, ErrUnsupportedMode), errors.Is(err, ErrNoBrokenStreak),
		errors.Is(err, ErrNoRepairCredit):
		status = http.StatusBadRequest
	}

	apiutil.WriteError(w, status, err.Error())
}
