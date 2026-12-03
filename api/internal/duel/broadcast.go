package duel

import "sync"

// hub replaces the Supabase Realtime "duel:<id>" broadcast channel with an
// in-process pub/sub feeding Server-Sent Events. Polling (resolve timeouts
// every 1.5s from the client) remains the correctness backstop exactly as
// before -- this only shaves latency off the "opponent locked in" nudge.
//
// This is in-memory and per-pod, which is fine for a single-replica API
// deployment (this project's K3s target). If the API is ever scaled to
// multiple replicas, this hub needs to move to a shared broker (e.g. Redis
// pub/sub) so a nudge published on one pod reaches a subscriber connected
// to another -- worth calling out as a scaling TODO, not solving up front.
type hub struct {
	mu   sync.Mutex
	subs map[string]map[chan string]struct{}
}

func newHub() *hub {
	return &hub{subs: map[string]map[chan string]struct{}{}}
}

func (h *hub) subscribe(duelID string) chan string {
	ch := make(chan string, 4)
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.subs[duelID] == nil {
		h.subs[duelID] = map[chan string]struct{}{}
	}
	h.subs[duelID][ch] = struct{}{}
	return ch
}

func (h *hub) unsubscribe(duelID string, ch chan string) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if set, ok := h.subs[duelID]; ok {
		delete(set, ch)
		if len(set) == 0 {
			delete(h.subs, duelID)
		}
	}
	close(ch)
}

func (h *hub) publish(duelID, event string) {
	h.mu.Lock()
	defer h.mu.Unlock()
	for ch := range h.subs[duelID] {
		select {
		case ch <- event:
		default:
		}
	}
}
