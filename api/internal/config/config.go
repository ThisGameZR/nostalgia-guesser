// Package config loads runtime configuration from environment variables.
// Every value that used to live in Vercel/Supabase project settings moves
// here so the same binary runs unmodified in local dev, docker-compose, and
// the K3s deployment (only the env values differ).
package config

import (
	"fmt"
	"os"
	"strconv"
	"strings"
	"time"
)

type Config struct {
	Port string

	DatabaseURL string

	AuthJWTSecret   string
	AccessTokenTTL  time.Duration
	RefreshTokenTTL time.Duration
	MagicLinkTTL    time.Duration
	AdminEmails     map[string]struct{}
	CookieDomain    string
	CookieSecure    bool

	AppURL string

	SMTPHost string
	SMTPPort string
	SMTPUser string
	SMTPPass string
	SMTPFrom string

	StripeSecretKey         string
	StripeWebhookSecret     string
	StripePriceProMonthly   string
	StripePriceProYearly    string
	StripePriceStreakRepair string
	StripePriceThemePack    string

	InternalJobSecret string

	SupabaseURL            string
	SupabaseServiceRoleKey string
	SupabaseStorageBucket  string
}

func Load() (Config, error) {
	cfg := Config{
		Port:                    getEnv("PORT", "8080"),
		DatabaseURL:             os.Getenv("DATABASE_URL"),
		AuthJWTSecret:           os.Getenv("AUTH_JWT_SECRET"),
		AccessTokenTTL:          durationEnv("ACCESS_TOKEN_TTL", time.Hour),
		RefreshTokenTTL:         durationEnv("REFRESH_TOKEN_TTL", 30*24*time.Hour),
		MagicLinkTTL:            durationEnv("MAGIC_LINK_TTL", time.Hour),
		CookieDomain:            os.Getenv("COOKIE_DOMAIN"),
		CookieSecure:            getEnv("COOKIE_SECURE", "true") == "true",
		AppURL:                  getEnv("APP_URL", "http://localhost:3000"),
		SMTPHost:                os.Getenv("SMTP_HOST"),
		SMTPPort:                getEnv("SMTP_PORT", "587"),
		SMTPUser:                os.Getenv("SMTP_USER"),
		SMTPPass:                os.Getenv("SMTP_PASS"),
		SMTPFrom:                getEnv("SMTP_FROM", "no-reply@nostalgiaguesser.local"),
		StripeSecretKey:         os.Getenv("STRIPE_SECRET_KEY"),
		StripeWebhookSecret:     os.Getenv("STRIPE_WEBHOOK_SECRET"),
		StripePriceProMonthly:   os.Getenv("STRIPE_PRICE_PRO_MONTHLY"),
		StripePriceProYearly:    os.Getenv("STRIPE_PRICE_PRO_YEARLY"),
		StripePriceStreakRepair: os.Getenv("STRIPE_PRICE_STREAK_REPAIR"),
		StripePriceThemePack:    os.Getenv("STRIPE_PRICE_THEME_PACK"),
		InternalJobSecret:       os.Getenv("INTERNAL_JOB_SECRET"),
		SupabaseURL:             os.Getenv("SUPABASE_URL"),
		SupabaseServiceRoleKey:  os.Getenv("SUPABASE_SERVICE_ROLE_KEY"),
		SupabaseStorageBucket:   getEnv("SUPABASE_STORAGE_BUCKET", "items"),
	}

	cfg.AdminEmails = parseEmailSet(os.Getenv("ADMIN_EMAILS"))

	if cfg.DatabaseURL == "" {
		return cfg, fmt.Errorf("DATABASE_URL is required")
	}
	if cfg.AuthJWTSecret == "" {
		return cfg, fmt.Errorf("AUTH_JWT_SECRET is required")
	}

	return cfg, nil
}

func getEnv(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}

func durationEnv(key string, fallback time.Duration) time.Duration {
	v := os.Getenv(key)
	if v == "" {
		return fallback
	}
	seconds, err := strconv.Atoi(v)
	if err != nil {
		return fallback
	}
	return time.Duration(seconds) * time.Second
}

func parseEmailSet(raw string) map[string]struct{} {
	set := map[string]struct{}{}
	for _, e := range strings.Split(raw, ",") {
		e = strings.ToLower(strings.TrimSpace(e))
		if e != "" {
			set[e] = struct{}{}
		}
	}
	return set
}
