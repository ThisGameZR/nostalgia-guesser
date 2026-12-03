package billing

import (
	"errors"
	"io"
	"net/http"

	"github.com/go-chi/chi/v5"

	"nostalgiaguesser/api/internal/apiutil"
	"nostalgiaguesser/api/internal/authsvc"
)

func RegisterRoutes(r chi.Router, svc *Service) {
	r.Get("/billing/me", authsvc.RequireAuth(svc.handleMySubscription))
	r.Post("/billing/checkout", authsvc.RequireAuth(svc.handleCheckout))
	r.Post("/billing/portal", authsvc.RequireAuth(svc.handlePortal))
	r.Post("/billing/webhook", svc.handleWebhook)
}

func (s *Service) handleMySubscription(w http.ResponseWriter, r *http.Request) {
	v, _ := authsvc.FromContext(r.Context())

	sub, err := s.MySubscription(r.Context(), v.UserID)
	if err != nil {
		writeBillingError(w, err)
		return
	}
	apiutil.WriteJSON(w, http.StatusOK, sub)
}

type checkoutRequest struct {
	Sku string `json:"sku"`
}

func (s *Service) handleCheckout(w http.ResponseWriter, r *http.Request) {
	v, _ := authsvc.FromContext(r.Context())

	var req checkoutRequest
	if err := apiutil.DecodeJSON(r, &req); err != nil {
		apiutil.WriteError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	if !IsSku(req.Sku) {
		apiutil.WriteError(w, http.StatusBadRequest, "unknown product")
		return
	}

	url, err := s.Checkout(r.Context(), v.UserID, v.Email, v.IsAnonymous, Sku(req.Sku))
	if err != nil {
		writeBillingError(w, err)
		return
	}
	apiutil.WriteJSON(w, http.StatusOK, map[string]string{"url": url})
}

func (s *Service) handlePortal(w http.ResponseWriter, r *http.Request) {
	v, _ := authsvc.FromContext(r.Context())

	url, err := s.Portal(r.Context(), v.UserID)
	if err != nil {
		writeBillingError(w, err)
		return
	}
	apiutil.WriteJSON(w, http.StatusOK, map[string]string{"url": url})
}

func (s *Service) handleWebhook(w http.ResponseWriter, r *http.Request) {
	body, err := io.ReadAll(r.Body)
	if err != nil {
		apiutil.WriteError(w, http.StatusBadRequest, "could not read request body")
		return
	}

	signature := r.Header.Get("Stripe-Signature")
	if signature == "" {
		apiutil.WriteError(w, http.StatusBadRequest, "missing signature")
		return
	}

	duplicate, err := s.HandleWebhook(r.Context(), body, signature)
	if err != nil {
		apiutil.WriteError(w, http.StatusInternalServerError, err.Error())
		return
	}
	apiutil.WriteJSON(w, http.StatusOK, map[string]bool{"received": true, "duplicate": duplicate})
}

func writeBillingError(w http.ResponseWriter, err error) {
	status := http.StatusInternalServerError
	switch {
	case errors.Is(err, ErrAnonymous):
		status = http.StatusForbidden
	case errors.Is(err, ErrUnknownSku):
		status = http.StatusBadRequest
	case errors.Is(err, ErrNoBillingInfo):
		status = http.StatusNotFound
	}
	apiutil.WriteError(w, status, err.Error())
}
