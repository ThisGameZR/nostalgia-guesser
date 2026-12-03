package admin

import "time"

// JSON tags are snake_case to match the shapes the review-card/item-card/
// submission-form frontend components already expect.

type Submission struct {
	ID          string     `json:"id"`
	Name        string     `json:"name"`
	Blurb       *string    `json:"blurb"`
	TargetYear  int        `json:"target_year"`
	ImageURL    string     `json:"image_url"`
	SourceURL   string     `json:"source_url"`
	Category    string     `json:"category"`
	License     *string    `json:"license"`
	Attribution *string    `json:"attribution"`
	Notes       *string    `json:"notes"`
	Status      string     `json:"status"`
	ReviewNotes *string    `json:"review_notes"`
	ReviewedBy  *string    `json:"reviewed_by"`
	ReviewedAt  *time.Time `json:"reviewed_at"`
	SubmittedBy string     `json:"submitted_by"`
	CreatedAt   time.Time  `json:"created_at"`
}

type Item struct {
	ID          string  `json:"id"`
	Name        string  `json:"name"`
	TargetYear  int     `json:"target_year"`
	ImagePath   string  `json:"image_path"`
	Category    string  `json:"category"`
	SourceURL   *string `json:"source_url"`
	License     *string `json:"license"`
	Attribution *string `json:"attribution"`
	Status      string  `json:"status"`
}
