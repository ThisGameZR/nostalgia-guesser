// Package email sends the magic-link sign-in email. It's a small interface
// on purpose: swapping SMTP for a transactional provider (Resend, Postmark,
// SES) later means writing one new Sender, not touching auth logic.
package email

import (
	"context"
	"fmt"
	"log/slog"
	"net/smtp"
)

type Sender interface {
	SendMagicLink(ctx context.Context, toEmail, link string) error
}

// LogSender is the local-dev fallback: it never sends real email, it just
// logs the link so you can click it from the terminal. Used automatically
// whenever SMTP_HOST is unset.
type LogSender struct{}

func (LogSender) SendMagicLink(_ context.Context, toEmail, link string) error {
	slog.Info("magic link (SMTP not configured, logging instead)", "to", toEmail, "link", link)
	return nil
}

type SMTPSender struct {
	Host string
	Port string
	User string
	Pass string
	From string
}

func (s SMTPSender) SendMagicLink(_ context.Context, toEmail, link string) error {
	addr := fmt.Sprintf("%s:%s", s.Host, s.Port)
	auth := smtp.PlainAuth("", s.User, s.Pass, s.Host)

	subject := "Your NostalgiaGuesser sign-in link"
	body := fmt.Sprintf(
		"Subject: %s\r\nFrom: %s\r\nTo: %s\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\nSign in: %s\r\n\r\nThis link expires soon and can only be used once.\r\n",
		subject, s.From, toEmail, link,
	)

	return smtp.SendMail(addr, auth, s.From, []string{toEmail}, []byte(body))
}

func NewFromEnv(host, port, user, pass, from string) Sender {
	if host == "" {
		return LogSender{}
	}
	return SMTPSender{Host: host, Port: port, User: user, Pass: pass, From: from}
}
