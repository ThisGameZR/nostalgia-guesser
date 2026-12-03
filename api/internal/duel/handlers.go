package duel

import (
	"errors"
	"fmt"
	"net/http"

	"github.com/go-chi/chi/v5"

	"nostalgiaguesser/api/internal/apiutil"
	"nostalgiaguesser/api/internal/authsvc"
	"nostalgiaguesser/api/internal/metrics"
)

func RegisterRoutes(r chi.Router, svc *Service) {
	r.Post("/duels/join", authsvc.RequireAuth(svc.handleJoin))
	r.Get("/duels/{id}", authsvc.RequireAuth(svc.handleGetState))
	r.Post("/duels/{id}/guesses", authsvc.RequireAuth(svc.handleSubmitGuess))
	r.Post("/duels/{id}/timeout-check", authsvc.RequireAuth(svc.handleTimeoutCheck))
	r.Get("/duels/{id}/events", authsvc.RequireAuth(svc.handleEvents))
}

func (s *Service) handleJoin(w http.ResponseWriter, r *http.Request) {
	v, _ := authsvc.FromContext(r.Context())
	state, err := s.JoinDuel(r.Context(), v.UserID)
	if err == nil {
		metrics.DuelsJoined.Inc()
	}
	writeResult(w, state, err)
}

func (s *Service) handleGetState(w http.ResponseWriter, r *http.Request) {
	v, _ := authsvc.FromContext(r.Context())
	state, err := s.DuelState(r.Context(), v.UserID, chi.URLParam(r, "id"))
	writeResult(w, state, err)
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

	result, err := s.SubmitDuelGuess(r.Context(), v.UserID, chi.URLParam(r, "id"), req.RoundIndex, req.StartYear, req.EndYear)
	writeResult(w, result, err)
}

func (s *Service) handleTimeoutCheck(w http.ResponseWriter, r *http.Request) {
	v, _ := authsvc.FromContext(r.Context())
	state, err := s.ResolveDuelTimeouts(r.Context(), v.UserID, chi.URLParam(r, "id"))
	writeResult(w, state, err)
}

// handleEvents streams "locked_in" nudges over Server-Sent Events. It's a
// latency optimization only -- the timeout-check poll every 1.5s is what
// actually keeps the match correct if this connection drops.
func (s *Service) handleEvents(w http.ResponseWriter, r *http.Request) {
	duelID := chi.URLParam(r, "id")

	flusher, ok := w.(http.Flusher)
	if !ok {
		apiutil.WriteError(w, http.StatusInternalServerError, "streaming unsupported")
		return
	}

	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("Connection", "keep-alive")
	w.WriteHeader(http.StatusOK)
	flusher.Flush()

	ch := s.hub.subscribe(duelID)
	defer s.hub.unsubscribe(duelID, ch)

	for {
		select {
		case <-r.Context().Done():
			return
		case event, ok := <-ch:
			if !ok {
				return
			}
			fmt.Fprintf(w, "event: %s\ndata: {}\n\n", event)
			flusher.Flush()
		}
	}
}

func writeResult(w http.ResponseWriter, v any, err error) {
	if err == nil {
		apiutil.WriteJSON(w, http.StatusOK, v)
		return
	}

	status := http.StatusInternalServerError
	switch {
	case errors.Is(err, ErrNotFound):
		status = http.StatusNotFound
	case errors.Is(err, ErrProRequired):
		status = http.StatusPaymentRequired
	case errors.Is(err, ErrNotParticipant):
		status = http.StatusForbidden
	case errors.Is(err, ErrNotActive), errors.Is(err, ErrRoundClosed),
		errors.Is(err, ErrTimeUp), errors.Is(err, ErrInvalidRange), errors.Is(err, ErrNotEnoughItems):
		status = http.StatusBadRequest
	}

	apiutil.WriteError(w, status, err.Error())
}
