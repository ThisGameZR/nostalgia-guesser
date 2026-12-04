package httpapi

import (
	"context"
	"log/slog"
	"net/http"
	"sync/atomic"
	"time"

	"github.com/go-chi/chi/v5/middleware"
)

// Pinger is the one thing readiness needs from the database pool.
type Pinger interface {
	Ping(ctx context.Context) error
}

// ReadyHandler backs /readyz. It reports 503 once draining is set (SIGTERM
// received) so the Service stops routing new traffic before the listener
// closes, and 503 whenever the database is unreachable. /healthz stays a
// plain 200: liveness must not depend on Postgres, or a database blip would
// restart every pod.
func ReadyHandler(db Pinger, draining *atomic.Bool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if draining.Load() {
			w.WriteHeader(http.StatusServiceUnavailable)
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
		defer cancel()
		if err := db.Ping(ctx); err != nil {
			w.WriteHeader(http.StatusServiceUnavailable)
			return
		}
		w.WriteHeader(http.StatusOK)
	}
}

// AccessLog writes one structured line per request. Probe and scrape paths
// are skipped: they fire every few seconds and would drown real traffic.
func AccessLog(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/healthz", "/readyz", "/metrics":
			next.ServeHTTP(w, r)
			return
		}
		start := time.Now()
		ww := middleware.NewWrapResponseWriter(w, r.ProtoMajor)
		next.ServeHTTP(ww, r)
		status := ww.Status()
		if status == 0 {
			status = http.StatusOK
		}
		slog.Info("request",
			"method", r.Method, "path", r.URL.Path, "status", status,
			"duration_ms", time.Since(start).Milliseconds(), "bytes", ww.BytesWritten())
	})
}
