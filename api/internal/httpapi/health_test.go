package httpapi

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
)

type fakeDB struct{ err error }

func (f fakeDB) Ping(context.Context) error { return f.err }

func TestReadyHandler(t *testing.T) {
	var draining atomic.Bool
	cases := []struct {
		name     string
		db       fakeDB
		drain    bool
		wantCode int
	}{
		{"healthy", fakeDB{}, false, http.StatusOK},
		{"db down", fakeDB{errors.New("down")}, false, http.StatusServiceUnavailable},
		{"draining", fakeDB{}, true, http.StatusServiceUnavailable},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			draining.Store(c.drain)
			rec := httptest.NewRecorder()
			ReadyHandler(c.db, &draining)(rec, httptest.NewRequest("GET", "/readyz", nil))
			if rec.Code != c.wantCode {
				t.Fatalf("got %d, want %d", rec.Code, c.wantCode)
			}
		})
	}
}

func TestAccessLogPassesThrough(t *testing.T) {
	h := AccessLog(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusTeapot)
	}))
	for _, path := range []string{"/x", "/healthz"} {
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, httptest.NewRequest("GET", path, nil))
		if rec.Code != http.StatusTeapot {
			t.Fatalf("%s: got %d", path, rec.Code)
		}
	}
}
