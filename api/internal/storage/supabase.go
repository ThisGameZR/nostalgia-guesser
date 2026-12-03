// Package storage uploads images to Supabase Storage using the project's
// service-role key. Browser uploads used to go straight to Supabase Storage
// authenticated by a Supabase Auth session and gated by storage RLS
// policies keyed on auth.uid() -- since Go now owns auth exclusively, the
// browser has no Supabase session at all, so uploads route through this
// API endpoint instead (Go re-implements the "only your own
// submissions/<uid>/ folder" check in application code before calling
// this).
package storage

import (
	"bytes"
	"context"
	"fmt"
	"io"
	"net/http"
)

type Client struct {
	baseURL    string
	bucket     string
	serviceKey string
	http       *http.Client
}

func NewClient(supabaseURL, bucket, serviceKey string) *Client {
	return &Client{baseURL: supabaseURL, bucket: bucket, serviceKey: serviceKey, http: http.DefaultClient}
}

// Upload puts an object at the given key within the configured bucket,
// mirroring the public URL shape src/lib/game/images.ts already builds
// (`${SUPABASE_URL}/storage/v1/object/public/<bucket>/<key>`).
func (c *Client) Upload(ctx context.Context, key, contentType string, data []byte) error {
	url := fmt.Sprintf("%s/storage/v1/object/%s/%s", c.baseURL, c.bucket, key)

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, url, bytes.NewReader(data))
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+c.serviceKey)
	req.Header.Set("Content-Type", contentType)
	req.Header.Set("x-upsert", "false")

	resp, err := c.http.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()

	if resp.StatusCode >= 300 {
		body, _ := io.ReadAll(resp.Body)
		return fmt.Errorf("supabase storage upload failed (%d): %s", resp.StatusCode, string(body))
	}
	return nil
}
