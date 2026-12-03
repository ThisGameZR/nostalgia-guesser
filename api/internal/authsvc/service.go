package authsvc

import (
	"context"
	"errors"
	"fmt"
	"net/url"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"nostalgiaguesser/api/internal/config"
	"nostalgiaguesser/api/internal/email"
)

var (
	ErrInvalidOrExpiredToken = errors.New("invalid or expired token")
	ErrInvalidRefreshToken   = errors.New("invalid refresh token")
)

type Service struct {
	pool   *pgxpool.Pool
	cfg    config.Config
	mailer email.Sender
}

func NewService(pool *pgxpool.Pool, cfg config.Config, mailer email.Sender) *Service {
	return &Service{pool: pool, cfg: cfg, mailer: mailer}
}

type Session struct {
	AccessToken  string
	RefreshToken string
	UserID       string
	Email        string
	IsAnonymous  bool
}

// CreateGuest provisions a brand new anonymous user (mirrors what used to
// happen when Supabase's signInAnonymously() fired the handle_new_user
// trigger) and returns a fresh access+refresh pair for it.
func (s *Service) CreateGuest(ctx context.Context) (Session, error) {
	userID := uuid.NewString()

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return Session{}, err
	}
	defer tx.Rollback(ctx)

	if _, err := tx.Exec(ctx,
		`insert into public.users (id, email, is_anonymous) values ($1, null, true)`,
		userID,
	); err != nil {
		return Session{}, err
	}

	if err := provisionProfile(ctx, tx, userID, "", false); err != nil {
		return Session{}, err
	}

	if err := tx.Commit(ctx); err != nil {
		return Session{}, err
	}

	return s.issueSession(ctx, userID, "", true)
}

// RequestMagicLink creates a one-time token for the given email (creating
// the user row up front if this address has never been seen) and emails
// the sign-in link. It never reveals whether the address already had an
// account -- same response either way.
func (s *Service) RequestMagicLink(ctx context.Context, rawEmail, next string) error {
	emailNorm := normalizeEmail(rawEmail)
	if emailNorm == "" {
		return fmt.Errorf("email required")
	}
	if next == "" || next[0] != '/' || (len(next) > 1 && next[1] == '/') {
		next = "/"
	}

	var userID *string
	err := s.pool.QueryRow(ctx, `select id::text from public.users where email = $1`, emailNorm).Scan(&userID)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return err
	}

	raw, hash, err := newOpaqueToken()
	if err != nil {
		return err
	}

	_, err = s.pool.Exec(ctx,
		`insert into public.magic_link_tokens (email, user_id, token_hash, expires_at)
		 values ($1, $2, $3, $4)`,
		emailNorm, userID, hash, time.Now().Add(s.cfg.MagicLinkTTL),
	)
	if err != nil {
		return err
	}

	link := fmt.Sprintf("%s/auth/verify?token=%s&next=%s", s.cfg.AppURL, raw, url.QueryEscape(next))
	return s.mailer.SendMagicLink(ctx, emailNorm, link)
}

// VerifyMagicLink consumes a one-time token: it either links the email to
// an existing anonymous guest (upgrade-in-place, same user id, matching the
// old "add an email before purchasing" flow) or creates a brand new user.
func (s *Service) VerifyMagicLink(ctx context.Context, rawToken string, upgradeUserID string) (Session, error) {
	hash := hashToken(rawToken)

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return Session{}, err
	}
	defer tx.Rollback(ctx)

	var tokenID, tokenEmail string
	var tokenUserID *string
	err = tx.QueryRow(ctx,
		`select id::text, email, user_id::text from public.magic_link_tokens
		 where token_hash = $1 and consumed_at is null and expires_at > now()`,
		hash,
	).Scan(&tokenID, &tokenEmail, &tokenUserID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return Session{}, ErrInvalidOrExpiredToken
		}
		return Session{}, err
	}

	if _, err := tx.Exec(ctx, `update public.magic_link_tokens set consumed_at = now() where id = $1`, tokenID); err != nil {
		return Session{}, err
	}

	isAdmin := s.isAdminEmail(tokenEmail)
	var userID string

	switch {
	case tokenUserID != nil:
		// Token was requested by an already-identified account; just confirm the email.
		userID = *tokenUserID
		if _, err := tx.Exec(ctx, `update public.users set email = $1, is_anonymous = false where id = $2`, tokenEmail, userID); err != nil {
			return Session{}, err
		}
	case upgradeUserID != "":
		// A guest is upgrading their existing anonymous session to a real account.
		userID = upgradeUserID
		if _, err := tx.Exec(ctx,
			`update public.users set email = $1, is_anonymous = false where id = $2`,
			tokenEmail, userID,
		); err != nil {
			return Session{}, err
		}
	default:
		userID = uuid.NewString()
		if _, err := tx.Exec(ctx,
			`insert into public.users (id, email, is_anonymous) values ($1, $2, false)`,
			userID, tokenEmail,
		); err != nil {
			return Session{}, err
		}
		if err := provisionProfile(ctx, tx, userID, tokenEmail, isAdmin); err != nil {
			return Session{}, err
		}
	}

	if isAdmin {
		if _, err := tx.Exec(ctx, `update public.profiles set role = 'admin' where id = $1`, userID); err != nil {
			return Session{}, err
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return Session{}, err
	}

	return s.issueSession(ctx, userID, tokenEmail, false)
}

func (s *Service) isAdminEmail(rawEmail string) bool {
	_, ok := s.cfg.AdminEmails[normalizeEmail(rawEmail)]
	return ok
}

// Refresh rotates a refresh token: the old one is invalidated and a new
// pair is issued, matching Supabase's enable_refresh_token_rotation.
func (s *Service) Refresh(ctx context.Context, rawRefreshToken string) (Session, error) {
	hash := hashToken(rawRefreshToken)

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return Session{}, err
	}
	defer tx.Rollback(ctx)

	var sessionID, userID string
	err = tx.QueryRow(ctx,
		`select id::text, user_id::text from public.auth_sessions
		 where refresh_token_hash = $1 and expires_at > now() and rotated_at is null`,
		hash,
	).Scan(&sessionID, &userID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return Session{}, ErrInvalidRefreshToken
		}
		return Session{}, err
	}

	if _, err := tx.Exec(ctx, `update public.auth_sessions set rotated_at = now() where id = $1`, sessionID); err != nil {
		return Session{}, err
	}

	var userEmail *string
	var isAnonymous bool
	if err := tx.QueryRow(ctx, `select email, is_anonymous from public.users where id = $1`, userID).Scan(&userEmail, &isAnonymous); err != nil {
		return Session{}, err
	}

	if err := tx.Commit(ctx); err != nil {
		return Session{}, err
	}

	emailStr := ""
	if userEmail != nil {
		emailStr = *userEmail
	}
	return s.issueSession(ctx, userID, emailStr, isAnonymous)
}

func (s *Service) Logout(ctx context.Context, rawRefreshToken string) error {
	hash := hashToken(rawRefreshToken)
	_, err := s.pool.Exec(ctx, `update public.auth_sessions set rotated_at = now() where refresh_token_hash = $1`, hash)
	return err
}

func (s *Service) issueSession(ctx context.Context, userID, email string, isAnonymous bool) (Session, error) {
	access, err := s.signAccessToken(userID, email, isAnonymous)
	if err != nil {
		return Session{}, err
	}

	rawRefresh, refreshHash, err := newOpaqueToken()
	if err != nil {
		return Session{}, err
	}

	_, err = s.pool.Exec(ctx,
		`insert into public.auth_sessions (user_id, refresh_token_hash, expires_at) values ($1, $2, $3)`,
		userID, refreshHash, time.Now().Add(s.cfg.RefreshTokenTTL),
	)
	if err != nil {
		return Session{}, err
	}

	return Session{
		AccessToken:  access,
		RefreshToken: rawRefresh,
		UserID:       userID,
		Email:        email,
		IsAnonymous:  isAnonymous,
	}, nil
}

// LoadViewer resolves the pro/admin flags for a user id -- the one DB
// round trip the old getViewer() also had to make (via the has_pro RPC).
func (s *Service) LoadViewer(ctx context.Context, userID, email string, isAnonymous bool) (Viewer, error) {
	v := Viewer{UserID: userID, Email: email, IsAnonymous: isAnonymous}

	err := s.pool.QueryRow(ctx, `
		select
			coalesce((select role = 'admin' from public.profiles where id = $1), false),
			exists (
				select 1 from public.subscriptions
				where user_id = $1 and tier = 'pro' and status in ('active', 'trialing')
				  and (current_period_end is null or current_period_end > now())
			)
	`, userID).Scan(&v.IsAdmin, &v.IsPro)
	if err != nil {
		return Viewer{}, err
	}
	return v, nil
}

func provisionProfile(ctx context.Context, tx pgx.Tx, userID, userEmail string, isAdmin bool) error {
	username := "player_" + strings.ReplaceAll(userID, "-", "")[:10]
	role := "player"
	if isAdmin {
		role = "admin"
	}

	if _, err := tx.Exec(ctx,
		`insert into public.profiles (id, username, display_name, role) values ($1, $2, 'Player', $3)
		 on conflict (id) do nothing`,
		userID, username, role,
	); err != nil {
		return err
	}

	if _, err := tx.Exec(ctx,
		`insert into public.streaks (user_id) values ($1) on conflict (user_id) do nothing`,
		userID,
	); err != nil {
		return err
	}

	_ = userEmail
	return nil
}

func normalizeEmail(raw string) string {
	return strings.ToLower(strings.TrimSpace(raw))
}
