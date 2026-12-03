// Package billing ports the Stripe checkout/portal/webhook flow from
// src/lib/stripe/* and src/app/api/stripe/* verbatim in logic: same SKU
// table, same stripe_events claim-and-delete-on-error idempotency, same
// metadata stamping so the webhook can attribute checkout/subscription
// events back to a user.
package billing

import (
	"fmt"
)

type Sku string

const (
	SkuProMonthly   Sku = "pro_monthly"
	SkuProYearly    Sku = "pro_yearly"
	SkuStreakRepair Sku = "streak_repair"
	SkuThemePack    Sku = "theme_pack"
)

type SkuMode string

const (
	ModeSubscription SkuMode = "subscription"
	ModePayment      SkuMode = "payment"
)

type skuConfig struct {
	mode         SkuMode
	purchaseKind string // "" for subscription SKUs
}

var skuTable = map[Sku]skuConfig{
	SkuProMonthly:   {mode: ModeSubscription},
	SkuProYearly:    {mode: ModeSubscription},
	SkuStreakRepair: {mode: ModePayment, purchaseKind: "streak_repair"},
	SkuThemePack:    {mode: ModePayment, purchaseKind: "theme_pack"},
}

func IsSku(v string) bool {
	_, ok := skuTable[Sku(v)]
	return ok
}

func (s *Service) priceIDFor(sku Sku) (string, error) {
	price := s.priceForSku(sku)
	if price == "" {
		return "", fmt.Errorf("no price configured for sku %q", sku)
	}
	return price, nil
}

func (s *Service) priceForSku(sku Sku) string {
	switch sku {
	case SkuProMonthly:
		return s.cfg.StripePriceProMonthly
	case SkuProYearly:
		return s.cfg.StripePriceProYearly
	case SkuStreakRepair:
		return s.cfg.StripePriceStreakRepair
	case SkuThemePack:
		return s.cfg.StripePriceThemePack
	default:
		return ""
	}
}

// tierForPrice is the webhook's reverse lookup from a Stripe price back to
// our plan_tier enum.
func (s *Service) tierForPrice(priceID string) string {
	if priceID != "" && (priceID == s.cfg.StripePriceProMonthly || priceID == s.cfg.StripePriceProYearly) {
		return "pro"
	}
	return "free"
}

func (s *Service) purchaseKindForPrice(priceID string) string {
	switch priceID {
	case s.cfg.StripePriceStreakRepair:
		return "streak_repair"
	case s.cfg.StripePriceThemePack:
		return "theme_pack"
	default:
		return ""
	}
}
