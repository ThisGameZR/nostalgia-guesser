package authsvc

import "context"

// Viewer replicates what src/lib/auth.ts's getViewer() used to compute from
// a Supabase session + profiles/has_pro RPC -- now it's just what's in the
// JWT plus one DB lookup for the pro/admin flags done by the middleware.
type Viewer struct {
	UserID      string
	Email       string
	IsAnonymous bool
	IsPro       bool
	IsAdmin     bool
}

type ctxKey int

const viewerCtxKey ctxKey = iota

func WithViewer(ctx context.Context, v Viewer) context.Context {
	return context.WithValue(ctx, viewerCtxKey, v)
}

func FromContext(ctx context.Context) (Viewer, bool) {
	v, ok := ctx.Value(viewerCtxKey).(Viewer)
	return v, ok
}
