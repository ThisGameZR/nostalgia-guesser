package billing

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	stripesdk "github.com/stripe/stripe-go/v81"
	portalsession "github.com/stripe/stripe-go/v81/billingportal/session"
	checkoutsession "github.com/stripe/stripe-go/v81/checkout/session"
	"github.com/stripe/stripe-go/v81/customer"
	"github.com/stripe/stripe-go/v81/subscription"
	"github.com/stripe/stripe-go/v81/webhook"

	"nostalgiaguesser/api/internal/config"
)

var (
	ErrNotSignedIn   = errors.New("sign in first")
	ErrAnonymous     = errors.New("add an email to your account before purchasing")
	ErrUnknownSku    = errors.New("unknown product")
	ErrNoBillingInfo = errors.New("no billing history")
)

type Service struct {
	pool *pgxpool.Pool
	cfg  config.Config
}

func NewService(pool *pgxpool.Pool, cfg config.Config) *Service {
	stripesdk.Key = cfg.StripeSecretKey
	return &Service{pool: pool, cfg: cfg}
}

// resolveCustomerID finds or creates the Stripe customer mapped to this
// user, mirroring resolveCustomerId() in the old checkout route.
func (s *Service) resolveCustomerID(ctx context.Context, userID, email string) (string, error) {
	var existing string
	err := s.pool.QueryRow(ctx, `select stripe_customer_id from public.customers where user_id = $1`, userID).Scan(&existing)
	if err == nil {
		return existing, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return "", err
	}

	params := &stripesdk.CustomerParams{
		Metadata: map[string]string{"supabase_user_id": userID},
	}
	if email != "" {
		params.Email = &email
	}
	cust, err := customer.New(params)
	if err != nil {
		return "", err
	}

	if _, err := s.pool.Exec(ctx,
		`insert into public.customers (user_id, stripe_customer_id) values ($1, $2)
		 on conflict (user_id) do update set stripe_customer_id = excluded.stripe_customer_id`,
		userID, cust.ID,
	); err != nil {
		return "", err
	}

	return cust.ID, nil
}

// Checkout ports POST /api/stripe/checkout.
func (s *Service) Checkout(ctx context.Context, userID, email string, isAnonymous bool, sku Sku) (string, error) {
	if isAnonymous {
		return "", ErrAnonymous
	}
	cfgSku, ok := skuTable[sku]
	if !ok {
		return "", ErrUnknownSku
	}

	customerID, err := s.resolveCustomerID(ctx, userID, email)
	if err != nil {
		return "", err
	}
	priceID, err := s.priceIDFor(sku)
	if err != nil {
		return "", err
	}

	mode := string(cfgSku.mode)
	metadata := map[string]string{"supabase_user_id": userID, "sku": string(sku)}

	params := &stripesdk.CheckoutSessionParams{
		Customer:          &customerID,
		Mode:              &mode,
		LineItems:         []*stripesdk.CheckoutSessionLineItemParams{{Price: &priceID, Quantity: stripesdk.Int64(1)}},
		ClientReferenceID: &userID,
		Metadata:          metadata,
		SuccessURL:        stripesdk.String(s.cfg.AppURL + "/account?checkout=success"),
		CancelURL:         stripesdk.String(s.cfg.AppURL + "/pricing?checkout=cancelled"),
	}
	if cfgSku.mode == ModeSubscription {
		params.AllowPromotionCodes = stripesdk.Bool(true)
		params.SubscriptionData = &stripesdk.CheckoutSessionSubscriptionDataParams{Metadata: metadata}
	} else {
		params.PaymentIntentData = &stripesdk.CheckoutSessionPaymentIntentDataParams{Metadata: metadata}
	}

	session, err := checkoutsession.New(params)
	if err != nil {
		return "", err
	}
	return session.URL, nil
}

// Portal ports POST /api/stripe/portal.
func (s *Service) Portal(ctx context.Context, userID string) (string, error) {
	var customerID string
	err := s.pool.QueryRow(ctx, `select stripe_customer_id from public.customers where user_id = $1`, userID).Scan(&customerID)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", ErrNoBillingInfo
	}
	if err != nil {
		return "", err
	}

	session, err := portalsession.New(&stripesdk.BillingPortalSessionParams{
		Customer:  &customerID,
		ReturnURL: stripesdk.String(s.cfg.AppURL + "/account"),
	})
	if err != nil {
		return "", err
	}
	return session.URL, nil
}

type SubscriptionSummary struct {
	Status            *string    `json:"status"`
	CancelAtPeriodEnd bool       `json:"cancel_at_period_end"`
	CurrentPeriodEnd  *time.Time `json:"current_period_end"`
	ThemePacks        int        `json:"theme_packs"`
}

// MySubscription backs the account page's billing panel and theme
// unlock check -- the most recent subscription row plus a count of
// unconsumed theme-pack purchases.
func (s *Service) MySubscription(ctx context.Context, userID string) (SubscriptionSummary, error) {
	var summary SubscriptionSummary

	err := s.pool.QueryRow(ctx, `
		select status::text, cancel_at_period_end, current_period_end
		from public.subscriptions where user_id = $1
		order by updated_at desc limit 1
	`, userID).Scan(&summary.Status, &summary.CancelAtPeriodEnd, &summary.CurrentPeriodEnd)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return SubscriptionSummary{}, err
	}

	if err := s.pool.QueryRow(ctx,
		`select count(*) from public.purchases where user_id = $1 and kind = 'theme_pack'`, userID,
	).Scan(&summary.ThemePacks); err != nil {
		return SubscriptionSummary{}, err
	}

	return summary, nil
}

// HandleWebhook ports POST /api/stripe/webhook, including the claim-first
// idempotency (a stripe_events insert failure means "already processed,
// no-op") and the "delete the claim on handler error so Stripe's retry can
// have another go" behavior.
func (s *Service) HandleWebhook(ctx context.Context, body []byte, signature string) (duplicate bool, err error) {
	event, err := webhook.ConstructEvent(body, signature, s.cfg.StripeWebhookSecret)
	if err != nil {
		return false, fmt.Errorf("signature verification failed: %w", err)
	}

	if _, err := s.pool.Exec(ctx, `insert into public.stripe_events (id, type) values ($1, $2)`, event.ID, string(event.Type)); err != nil {
		return true, nil
	}

	if handleErr := s.dispatchEvent(ctx, event); handleErr != nil {
		_, _ = s.pool.Exec(ctx, `delete from public.stripe_events where id = $1`, event.ID)
		return false, handleErr
	}

	return false, nil
}

func (s *Service) dispatchEvent(ctx context.Context, event stripesdk.Event) error {
	switch event.Type {
	case "customer.subscription.created", "customer.subscription.updated", "customer.subscription.deleted":
		var sub stripesdk.Subscription
		if err := unmarshalRaw(event, &sub); err != nil {
			return err
		}
		return s.syncSubscription(ctx, &sub)

	case "checkout.session.completed":
		var sess stripesdk.CheckoutSession
		if err := unmarshalRaw(event, &sess); err != nil {
			return err
		}
		if sess.Mode == stripesdk.CheckoutSessionModePayment {
			return s.grantPurchase(ctx, &sess)
		}
		if sess.Mode == stripesdk.CheckoutSessionModeSubscription && sess.Subscription != nil {
			sub, err := subscription.Get(sess.Subscription.ID, nil)
			if err != nil {
				return err
			}
			return s.syncSubscription(ctx, sub)
		}
		return nil

	case "invoice.payment_failed":
		var inv stripesdk.Invoice
		if err := unmarshalRaw(event, &inv); err != nil {
			return err
		}
		if inv.Subscription != nil {
			sub, err := subscription.Get(inv.Subscription.ID, nil)
			if err != nil {
				return err
			}
			return s.syncSubscription(ctx, sub)
		}
		return nil

	default:
		return nil
	}
}

func unmarshalRaw(event stripesdk.Event, v any) error {
	if event.Data == nil {
		return fmt.Errorf("event %s has no data", event.ID)
	}
	return json.Unmarshal(event.Data.Raw, v)
}

func (s *Service) syncSubscription(ctx context.Context, sub *stripesdk.Subscription) error {
	userID := sub.Metadata["supabase_user_id"]
	if userID == "" {
		return nil
	}

	priceID := ""
	if sub.Items != nil && len(sub.Items.Data) > 0 && sub.Items.Data[0].Price != nil {
		priceID = sub.Items.Data[0].Price.ID
	}

	active := sub.Status == stripesdk.SubscriptionStatusActive || sub.Status == stripesdk.SubscriptionStatusTrialing
	tier := "free"
	if active {
		tier = s.tierForPrice(priceID)
	}

	var periodEnd *time.Time
	if sub.CurrentPeriodEnd > 0 {
		t := time.Unix(sub.CurrentPeriodEnd, 0)
		periodEnd = &t
	}

	_, err := s.pool.Exec(ctx, `
		insert into public.subscriptions
		  (user_id, stripe_subscription_id, stripe_customer_id, price_id, tier, status, cancel_at_period_end, current_period_end, updated_at)
		values ($1, $2, $3, $4, $5, $6, $7, $8, now())
		on conflict (stripe_subscription_id) do update set
		  price_id = excluded.price_id, tier = excluded.tier, status = excluded.status,
		  cancel_at_period_end = excluded.cancel_at_period_end, current_period_end = excluded.current_period_end,
		  updated_at = now()
	`, userID, sub.ID, customerIDOf(sub), nullableString(priceID), tier, string(sub.Status), sub.CancelAtPeriodEnd, periodEnd)
	return err
}

func (s *Service) grantPurchase(ctx context.Context, sess *stripesdk.CheckoutSession) error {
	userID := sess.Metadata["supabase_user_id"]
	if userID == "" {
		userID = sess.ClientReferenceID
	}
	if userID == "" {
		return nil
	}

	iter := checkoutsession.ListLineItems(&stripesdk.CheckoutSessionListLineItemsParams{Session: &sess.ID})
	index := 0
	for iter.Next() {
		item := iter.LineItem()
		if item.Price == nil {
			continue
		}
		kind := s.purchaseKindForPrice(item.Price.ID)
		if kind == "" {
			continue
		}

		quantity := item.Quantity
		if quantity < 1 {
			quantity = 1
		}
		for i := int64(0); i < quantity; i++ {
			paymentIntentID := ""
			if sess.PaymentIntent != nil {
				paymentIntentID = sess.PaymentIntent.ID
			}
			// Suffixed so a multi-quantity purchase creates distinct rows
			// while staying idempotent across webhook replays.
			idempotencyKey := fmt.Sprintf("%s_%d", paymentIntentID, index)
			index++

			if _, err := s.pool.Exec(ctx, `
				insert into public.purchases (user_id, kind, stripe_payment_intent_id, sku)
				values ($1, $2, $3, $4)
				on conflict (stripe_payment_intent_id) do nothing
			`, userID, kind, idempotencyKey, item.Price.ID); err != nil {
				return err
			}
		}
	}
	return iter.Err()
}

func customerIDOf(sub *stripesdk.Subscription) string {
	if sub.Customer != nil {
		return sub.Customer.ID
	}
	return ""
}

func nullableString(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}
