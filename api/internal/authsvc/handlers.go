package authsvc

import (
	"errors"
	"net/http"

	"nostalgiaguesser/api/internal/apiutil"
)

type magicLinkRequest struct {
	Email string `json:"email"`
	Next  string `json:"next,omitempty"`
}

type verifyRequest struct {
	Token string `json:"token"`
}

type sessionResponse struct {
	UserID      string `json:"userId"`
	Email       string `json:"email,omitempty"`
	IsAnonymous bool   `json:"isAnonymous"`
}

func (s *Service) RegisterRoutes(mux Router) {
	mux.Post("/auth/guest", s.handleGuest)
	mux.Post("/auth/magic-link", s.handleRequestMagicLink)
	mux.Get("/auth/verify", s.handleVerifyMagicLink)
	mux.Post("/auth/verify", s.handleVerifyMagicLink)
	mux.Post("/auth/refresh", s.handleRefresh)
	mux.Post("/auth/logout", s.handleLogout)
	mux.Get("/me", s.handleMe)
}

// handleMe is what the Next.js server-side getViewer() calls to resolve
// the current session -- forwarded cookies in, Viewer JSON out. Returns
// isAnonymous: false / anonymous:false with a null-ish shape when signed
// out, mirroring the old ANONYMOUS_VIEWER default.
// viewerResponse mirrors the frontend's Viewer/Profile types
// (src/lib/auth.ts) exactly, so getViewer() only needs a new transport.
type viewerResponse struct {
	UserID      *string          `json:"userId"`
	IsAnonymous bool             `json:"isAnonymous"`
	IsPro       bool             `json:"isPro"`
	IsAdmin     bool             `json:"isAdmin"`
	Profile     *profileResponse `json:"profile"`
}

type profileResponse struct {
	ID          string  `json:"id"`
	Username    *string `json:"username"`
	DisplayName string  `json:"display_name"`
	Role        string  `json:"role"`
	Theme       string  `json:"theme"`
}

func (s *Service) handleMe(w http.ResponseWriter, r *http.Request) {
	v, ok := FromContext(r.Context())
	if !ok {
		apiutil.WriteJSON(w, http.StatusOK, viewerResponse{})
		return
	}

	profile := &profileResponse{ID: v.UserID, Role: "player"}
	_ = s.pool.QueryRow(r.Context(),
		`select username, display_name, role::text, theme from public.profiles where id = $1`, v.UserID,
	).Scan(&profile.Username, &profile.DisplayName, &profile.Role, &profile.Theme)

	userID := v.UserID
	apiutil.WriteJSON(w, http.StatusOK, viewerResponse{
		UserID: &userID, IsAnonymous: v.IsAnonymous, IsPro: v.IsPro, IsAdmin: v.IsAdmin, Profile: profile,
	})
}

// Router is the minimal subset of chi.Router this package depends on, kept
// as an interface so authsvc doesn't need to import chi directly.
type Router interface {
	Get(pattern string, h http.HandlerFunc)
	Post(pattern string, h http.HandlerFunc)
}

func (s *Service) handleGuest(w http.ResponseWriter, r *http.Request) {
	sess, err := s.CreateGuest(r.Context())
	if err != nil {
		apiutil.WriteError(w, http.StatusInternalServerError, "could not create guest session")
		return
	}
	setSessionCookies(w, s.cfg, sess)
	apiutil.WriteJSON(w, http.StatusOK, sessionResponse{UserID: sess.UserID, IsAnonymous: true})
}

func (s *Service) handleRequestMagicLink(w http.ResponseWriter, r *http.Request) {
	var req magicLinkRequest
	if err := apiutil.DecodeJSON(r, &req); err != nil {
		apiutil.WriteError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	if err := s.RequestMagicLink(r.Context(), req.Email, req.Next); err != nil {
		apiutil.WriteError(w, http.StatusBadRequest, "could not send magic link")
		return
	}
	apiutil.WriteJSON(w, http.StatusOK, map[string]bool{"sent": true})
}

func (s *Service) handleVerifyMagicLink(w http.ResponseWriter, r *http.Request) {
	token := r.URL.Query().Get("token")
	if token == "" {
		var req verifyRequest
		if err := apiutil.DecodeJSON(r, &req); err == nil {
			token = req.Token
		}
	}
	if token == "" {
		apiutil.WriteError(w, http.StatusBadRequest, "token required")
		return
	}

	upgradeUserID := ""
	if v, ok := FromContext(r.Context()); ok && v.IsAnonymous {
		upgradeUserID = v.UserID
	}

	sess, err := s.VerifyMagicLink(r.Context(), token, upgradeUserID)
	if err != nil {
		if errors.Is(err, ErrInvalidOrExpiredToken) {
			apiutil.WriteError(w, http.StatusBadRequest, "invalid or expired token")
			return
		}
		apiutil.WriteError(w, http.StatusInternalServerError, "could not verify token")
		return
	}

	setSessionCookies(w, s.cfg, sess)
	apiutil.WriteJSON(w, http.StatusOK, sessionResponse{UserID: sess.UserID, Email: sess.Email, IsAnonymous: sess.IsAnonymous})
}

func (s *Service) handleRefresh(w http.ResponseWriter, r *http.Request) {
	raw, ok := readCookie(r, refreshCookieName)
	if !ok {
		apiutil.WriteError(w, http.StatusUnauthorized, "no refresh token")
		return
	}

	sess, err := s.Refresh(r.Context(), raw)
	if err != nil {
		clearSessionCookies(w, s.cfg)
		apiutil.WriteError(w, http.StatusUnauthorized, "invalid refresh token")
		return
	}

	setSessionCookies(w, s.cfg, sess)
	apiutil.WriteJSON(w, http.StatusOK, sessionResponse{UserID: sess.UserID, Email: sess.Email, IsAnonymous: sess.IsAnonymous})
}

func (s *Service) handleLogout(w http.ResponseWriter, r *http.Request) {
	if raw, ok := readCookie(r, refreshCookieName); ok {
		_ = s.Logout(r.Context(), raw)
	}
	clearSessionCookies(w, s.cfg)
	apiutil.WriteJSON(w, http.StatusOK, map[string]bool{"ok": true})
}
