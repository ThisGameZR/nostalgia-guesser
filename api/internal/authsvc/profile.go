package authsvc

import (
	"errors"
	"net/http"
	"regexp"

	"nostalgiaguesser/api/internal/apiutil"
)

// RegisterProfileRoutes wires the profile-editing endpoints that used to be
// the updateProfile/setTheme Next.js server actions in
// src/app/account/actions.ts.
func (s *Service) RegisterProfileRoutes(mux Router) {
	mux.Post("/profile", RequireAuth(s.handleUpdateProfile))
	mux.Post("/profile/theme", RequireAuth(s.handleSetTheme))
}

var usernamePattern = regexp.MustCompile(`^[a-z0-9_]+$`)

type updateProfileRequest struct {
	DisplayName string `json:"displayName"`
	Username    string `json:"username"`
}

func (s *Service) handleUpdateProfile(w http.ResponseWriter, r *http.Request) {
	v, _ := FromContext(r.Context())

	var req updateProfileRequest
	if err := apiutil.DecodeJSON(r, &req); err != nil {
		apiutil.WriteError(w, http.StatusBadRequest, "invalid request body")
		return
	}

	if len(req.DisplayName) < 2 || len(req.DisplayName) > 24 {
		apiutil.WriteError(w, http.StatusBadRequest, "display name must be 2-24 characters")
		return
	}
	if len(req.Username) < 3 || len(req.Username) > 20 || !usernamePattern.MatchString(req.Username) {
		apiutil.WriteError(w, http.StatusBadRequest, "use letters, numbers and underscores only")
		return
	}

	_, err := s.pool.Exec(r.Context(),
		`update public.profiles set username = $1, display_name = $2 where id = $3`,
		req.Username, req.DisplayName, v.UserID,
	)
	if err != nil {
		if isUniqueViolationErr(err) {
			apiutil.WriteError(w, http.StatusConflict, "that username is taken")
			return
		}
		apiutil.WriteError(w, http.StatusInternalServerError, err.Error())
		return
	}

	apiutil.WriteJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

var knownThemes = map[string]bool{"default": true, "synthwave": true, "crt": true}

type setThemeRequest struct {
	Theme string `json:"theme"`
}

func (s *Service) handleSetTheme(w http.ResponseWriter, r *http.Request) {
	v, _ := FromContext(r.Context())

	var req setThemeRequest
	if err := apiutil.DecodeJSON(r, &req); err != nil || !knownThemes[req.Theme] {
		apiutil.WriteError(w, http.StatusBadRequest, "unknown theme")
		return
	}

	if req.Theme != "default" {
		var isPro bool
		var themeCredits int
		if err := s.pool.QueryRow(r.Context(), `
			select
				exists (select 1 from public.subscriptions where user_id = $1 and tier = 'pro' and status in ('active','trialing') and (current_period_end is null or current_period_end > now())),
				(select count(*) from public.purchases where user_id = $1 and kind = 'theme_pack')
		`, v.UserID).Scan(&isPro, &themeCredits); err != nil {
			apiutil.WriteError(w, http.StatusInternalServerError, err.Error())
			return
		}
		if !isPro && themeCredits == 0 {
			apiutil.WriteError(w, http.StatusPaymentRequired, "that theme needs pro or the theme pack")
			return
		}
	}

	if _, err := s.pool.Exec(r.Context(), `update public.profiles set theme = $1 where id = $2`, req.Theme, v.UserID); err != nil {
		apiutil.WriteError(w, http.StatusInternalServerError, err.Error())
		return
	}

	apiutil.WriteJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func isUniqueViolationErr(err error) bool {
	var pgErr interface{ SQLState() string }
	if errors.As(err, &pgErr) {
		return pgErr.SQLState() == "23505"
	}
	return false
}
