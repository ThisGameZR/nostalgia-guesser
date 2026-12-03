// Package admin ports the moderation queue (approve_submission,
// reject_submission), item library management, and community submission
// intake from Postgres RPCs / direct table access into Go, gated on
// Viewer.IsAdmin instead of the is_admin() RLS check.
package admin

import (
	"context"
	"errors"
	"fmt"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"nostalgiaguesser/api/internal/storage"
)

var (
	ErrSubmissionNotFound  = errors.New("submission not found")
	ErrAlreadyApproved     = errors.New("that submission was already approved")
	ErrRejectionNeedsNotes = errors.New("rejections need a reason the submitter can act on")
	ErrInvalidItemStatus   = errors.New("invalid item status")
	ErrImageTooLarge       = errors.New("that image is over 6 mb")
	ErrUnsupportedImage    = errors.New("only png, jpeg and webp images are accepted")
)

const maxUploadBytes = 6 * 1024 * 1024

var allowedImageTypes = map[string]string{
	"image/png":  "png",
	"image/jpeg": "jpg",
	"image/webp": "webp",
}

type Service struct {
	pool    *pgxpool.Pool
	storage *storage.Client
}

func NewService(pool *pgxpool.Pool, storageClient *storage.Client) *Service {
	return &Service{pool: pool, storage: storageClient}
}

// UploadSubmissionImage ports the browser's old direct-to-Supabase-Storage
// upload (gated by storage RLS on auth.uid()) into an API call gated by the
// same "only your own submissions/<uid>/ folder" rule, now enforced here
// since the browser no longer holds a Supabase session to satisfy that RLS.
func (s *Service) UploadSubmissionImage(ctx context.Context, userID, contentType string, data []byte) (string, error) {
	if len(data) > maxUploadBytes {
		return "", ErrImageTooLarge
	}
	ext, ok := allowedImageTypes[contentType]
	if !ok {
		return "", ErrUnsupportedImage
	}

	key := fmt.Sprintf("submissions/%s/%s.%s", userID, uuid.NewString(), ext)
	if err := s.storage.Upload(ctx, key, contentType, data); err != nil {
		return "", err
	}
	return key, nil
}

type CreateSubmissionInput struct {
	Name        string
	Blurb       *string
	TargetYear  int
	ImageURL    string
	SourceURL   string
	Category    string
	License     *string
	Attribution *string
	Notes       *string
}

func (s *Service) CreateSubmission(ctx context.Context, userID string, in CreateSubmissionInput) (Submission, error) {
	category := in.Category
	if category == "" {
		category = "misc"
	}

	var sub Submission
	err := s.pool.QueryRow(ctx, `
		insert into public.submissions (submitted_by, name, blurb, target_year, image_url, source_url, category, license, attribution, notes)
		values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
		returning id::text, name, blurb, target_year, image_url, source_url, category, license, attribution, notes,
		          status::text, review_notes, reviewed_by::text, reviewed_at, submitted_by::text, created_at
	`, userID, in.Name, in.Blurb, in.TargetYear, in.ImageURL, in.SourceURL, category, in.License, in.Attribution, in.Notes,
	).Scan(&sub.ID, &sub.Name, &sub.Blurb, &sub.TargetYear, &sub.ImageURL, &sub.SourceURL, &sub.Category,
		&sub.License, &sub.Attribution, &sub.Notes, &sub.Status, &sub.ReviewNotes, &sub.ReviewedBy, &sub.ReviewedAt,
		&sub.SubmittedBy, &sub.CreatedAt)
	return sub, err
}

func (s *Service) MySubmissions(ctx context.Context, userID string) ([]Submission, error) {
	return s.querySubmissions(ctx, `where submitted_by = $1 order by created_at desc limit 20`, userID)
}

func (s *Service) SubmissionQueue(ctx context.Context, status string) ([]Submission, error) {
	if status == "" {
		status = "pending"
	}
	// Pending queues process oldest-first; reviewed history reads newest-first.
	order := "desc"
	if status == "pending" {
		order = "asc"
	}
	return s.querySubmissions(ctx, `where status = $1 order by created_at `+order+` limit 100`, status)
}

func (s *Service) querySubmissions(ctx context.Context, whereClause string, arg any) ([]Submission, error) {
	rows, err := s.pool.Query(ctx, `
		select id::text, name, blurb, target_year, image_url, source_url, category, license, attribution, notes,
		       status::text, review_notes, reviewed_by::text, reviewed_at, submitted_by::text, created_at
		from public.submissions `+whereClause, arg)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	subs := []Submission{}
	for rows.Next() {
		var sub Submission
		if err := rows.Scan(&sub.ID, &sub.Name, &sub.Blurb, &sub.TargetYear, &sub.ImageURL, &sub.SourceURL, &sub.Category,
			&sub.License, &sub.Attribution, &sub.Notes, &sub.Status, &sub.ReviewNotes, &sub.ReviewedBy, &sub.ReviewedAt,
			&sub.SubmittedBy, &sub.CreatedAt); err != nil {
			return nil, err
		}
		subs = append(subs, sub)
	}
	return subs, nil
}

// ApproveSubmission ports public.approve_submission.
func (s *Service) ApproveSubmission(ctx context.Context, adminID, submissionID string, reviewNotes *string) (Item, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return Item{}, err
	}
	defer tx.Rollback(ctx)

	var sub Submission
	err = tx.QueryRow(ctx, `
		select id::text, name, blurb, target_year, image_url, source_url, category, license, attribution, status::text, submitted_by::text
		from public.submissions where id = $1 for update
	`, submissionID).Scan(&sub.ID, &sub.Name, &sub.Blurb, &sub.TargetYear, &sub.ImageURL, &sub.SourceURL,
		&sub.Category, &sub.License, &sub.Attribution, &sub.Status, &sub.SubmittedBy)
	if errors.Is(err, pgx.ErrNoRows) {
		return Item{}, ErrSubmissionNotFound
	}
	if err != nil {
		return Item{}, err
	}
	if sub.Status == "approved" {
		return Item{}, ErrAlreadyApproved
	}

	var item Item
	err = tx.QueryRow(ctx, `
		insert into public.items (name, blurb, target_year, image_path, category, source_url, license, attribution, status, submitted_by, approved_by)
		values ($1, $2, $3, $4, $5, $6, $7, $8, 'published', $9, $10)
		returning id::text, name, target_year, image_path, category, source_url, license, attribution, status::text
	`, sub.Name, sub.Blurb, sub.TargetYear, sub.ImageURL, sub.Category, sub.SourceURL, sub.License, sub.Attribution,
		sub.SubmittedBy, adminID,
	).Scan(&item.ID, &item.Name, &item.TargetYear, &item.ImagePath, &item.Category, &item.SourceURL, &item.License, &item.Attribution, &item.Status)
	if err != nil {
		return Item{}, err
	}

	if _, err := tx.Exec(ctx, `
		update public.submissions set status = 'approved', review_notes = coalesce($1, review_notes), reviewed_by = $2, reviewed_at = now()
		where id = $3
	`, reviewNotes, adminID, submissionID); err != nil {
		return Item{}, err
	}

	return item, tx.Commit(ctx)
}

// RejectSubmission ports public.reject_submission.
func (s *Service) RejectSubmission(ctx context.Context, adminID, submissionID, reviewNotes string) (Submission, error) {
	if len(reviewNotes) < 3 {
		return Submission{}, ErrRejectionNeedsNotes
	}

	var sub Submission
	err := s.pool.QueryRow(ctx, `
		update public.submissions set status = 'rejected', review_notes = $1, reviewed_by = $2, reviewed_at = now()
		where id = $3
		returning id::text, name, blurb, target_year, image_url, source_url, category, license, attribution, notes,
		          status::text, review_notes, reviewed_by::text, reviewed_at, submitted_by::text, created_at
	`, reviewNotes, adminID, submissionID,
	).Scan(&sub.ID, &sub.Name, &sub.Blurb, &sub.TargetYear, &sub.ImageURL, &sub.SourceURL, &sub.Category,
		&sub.License, &sub.Attribution, &sub.Notes, &sub.Status, &sub.ReviewNotes, &sub.ReviewedBy, &sub.ReviewedAt,
		&sub.SubmittedBy, &sub.CreatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return Submission{}, ErrSubmissionNotFound
	}
	return sub, err
}

var validItemStatuses = map[string]bool{"draft": true, "published": true, "archived": true}

func (s *Service) ListItems(ctx context.Context, status string) ([]Item, map[string]int, error) {
	if status == "" {
		status = "draft"
	}
	if !validItemStatuses[status] {
		return nil, nil, ErrInvalidItemStatus
	}

	rows, err := s.pool.Query(ctx, `
		select id::text, name, target_year, image_path, category, source_url, license, attribution, status::text
		from public.items where status = $1 order by name limit 200
	`, status)
	if err != nil {
		return nil, nil, err
	}
	defer rows.Close()

	items := []Item{}
	for rows.Next() {
		var it Item
		if err := rows.Scan(&it.ID, &it.Name, &it.TargetYear, &it.ImagePath, &it.Category, &it.SourceURL, &it.License, &it.Attribution, &it.Status); err != nil {
			return nil, nil, err
		}
		items = append(items, it)
	}

	counts := map[string]int{}
	countRows, err := s.pool.Query(ctx, `select status::text, count(*) from public.items group by status`)
	if err != nil {
		return nil, nil, err
	}
	defer countRows.Close()
	for countRows.Next() {
		var st string
		var c int
		if err := countRows.Scan(&st, &c); err != nil {
			return nil, nil, err
		}
		counts[st] = c
	}

	return items, counts, nil
}

func (s *Service) SetItemStatus(ctx context.Context, itemID, status string) error {
	if !validItemStatuses[status] {
		return ErrInvalidItemStatus
	}
	tag, err := s.pool.Exec(ctx, `update public.items set status = $1 where id = $2`, status, itemID)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrSubmissionNotFound
	}
	return nil
}
