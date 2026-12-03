package authsvc

import (
	"log/slog"
	"net/http"
)

// Middleware populates the request context with a Viewer whenever a valid
// access-token cookie is present. It never rejects a request itself --
// individual handlers call RequireAuth/RequireAdmin/RequirePro when they
// need to enforce something, exactly like the old per-route Supabase
// getViewer() + isPro/isAdmin checks.
func (s *Service) Middleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		raw, ok := readCookie(r, accessCookieName)
		if !ok || raw == "" {
			next.ServeHTTP(w, r)
			return
		}

		claims, err := s.parseAccessToken(raw)
		if err != nil {
			next.ServeHTTP(w, r)
			return
		}

		viewer, err := s.LoadViewer(r.Context(), claims.UserID, claims.Email, claims.IsAnonymous)
		if err != nil {
			slog.Error("load viewer failed", "err", err, "user_id", claims.UserID)
			next.ServeHTTP(w, r)
			return
		}

		r = r.WithContext(WithViewer(r.Context(), viewer))
		next.ServeHTTP(w, r)
	})
}

func RequireAuth(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if _, ok := FromContext(r.Context()); !ok {
			http.Error(w, `{"error":"unauthorized"}`, http.StatusUnauthorized)
			return
		}
		next(w, r)
	}
}

func RequireAdmin(next http.HandlerFunc) http.HandlerFunc {
	return RequireAuth(func(w http.ResponseWriter, r *http.Request) {
		v, _ := FromContext(r.Context())
		if !v.IsAdmin {
			http.Error(w, `{"error":"forbidden"}`, http.StatusForbidden)
			return
		}
		next(w, r)
	})
}

func RequirePro(next http.HandlerFunc) http.HandlerFunc {
	return RequireAuth(func(w http.ResponseWriter, r *http.Request) {
		v, _ := FromContext(r.Context())
		if !v.IsPro {
			http.Error(w, `{"error":"pro subscription required"}`, http.StatusPaymentRequired)
			return
		}
		next(w, r)
	})
}
