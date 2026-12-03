// Package metrics exposes Prometheus counters/histograms from day one, per
// the requirements doc's observability NFR ("every deployment must expose
// basic health/metrics endpoints... not bolted on later").
package metrics

import (
	"net/http"
	"strconv"
	"time"

	"github.com/prometheus/client_golang/prometheus"
	"github.com/prometheus/client_golang/prometheus/promauto"
	"github.com/prometheus/client_golang/prometheus/promhttp"
)

var (
	RequestsTotal = promauto.NewCounterVec(prometheus.CounterOpts{
		Name: "ng_http_requests_total",
		Help: "Total HTTP requests handled by the API.",
	}, []string{"method", "route", "status"})

	RequestDuration = promauto.NewHistogramVec(prometheus.HistogramOpts{
		Name:    "ng_http_request_duration_seconds",
		Help:    "HTTP request latency in seconds.",
		Buckets: prometheus.DefBuckets,
	}, []string{"method", "route"})

	SessionsStarted = promauto.NewCounterVec(prometheus.CounterOpts{
		Name: "ng_sessions_started_total",
		Help: "Game sessions started, by mode.",
	}, []string{"mode"})

	GuessesSubmitted = promauto.NewCounterVec(prometheus.CounterOpts{
		Name: "ng_guesses_submitted_total",
		Help: "Round guesses submitted, by mode and outcome (hit/bust).",
	}, []string{"mode", "outcome"})

	DuelsJoined = promauto.NewCounter(prometheus.CounterOpts{
		Name: "ng_duels_joined_total",
		Help: "Duel join attempts (matched or queued).",
	})
)

// Middleware records request count and latency per route pattern. It must
// wrap a chi router so RoutePattern() is populated.
func Middleware(routePattern func(r *http.Request) string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			start := time.Now()
			sw := &statusWriter{ResponseWriter: w, status: 200}

			next.ServeHTTP(sw, r)

			route := routePattern(r)
			RequestsTotal.WithLabelValues(r.Method, route, strconv.Itoa(sw.status)).Inc()
			RequestDuration.WithLabelValues(r.Method, route).Observe(time.Since(start).Seconds())
		})
	}
}

func Handler() http.Handler {
	return promhttp.Handler()
}

type statusWriter struct {
	http.ResponseWriter
	status int
}

func (w *statusWriter) WriteHeader(status int) {
	w.status = status
	w.ResponseWriter.WriteHeader(status)
}

// Flush forwards to the underlying ResponseWriter's Flusher. Without this,
// wrapping loses http.Flusher support entirely (a type assertion on the
// wrapper itself fails even though the wrapped writer implements it),
// which breaks Server-Sent Events -- see duel.handleEvents.
func (w *statusWriter) Flush() {
	if f, ok := w.ResponseWriter.(http.Flusher); ok {
		f.Flush()
	}
}
