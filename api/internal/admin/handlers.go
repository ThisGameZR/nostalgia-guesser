package admin

import (
	"errors"
	"io"
	"net/http"

	"github.com/go-chi/chi/v5"

	"nostalgiaguesser/api/internal/apiutil"
	"nostalgiaguesser/api/internal/authsvc"
)

func RegisterRoutes(r chi.Router, svc *Service) {
	r.Post("/submissions", authsvc.RequireAuth(svc.handleCreateSubmission))
	r.Post("/submissions/upload", authsvc.RequireAuth(svc.handleUploadImage))
	r.Get("/submissions/mine", authsvc.RequireAuth(svc.handleMySubmissions))

	r.Get("/admin/submissions", authsvc.RequireAdmin(svc.handleSubmissionQueue))
	r.Post("/admin/submissions/{id}/approve", authsvc.RequireAdmin(svc.handleApprove))
	r.Post("/admin/submissions/{id}/reject", authsvc.RequireAdmin(svc.handleReject))

	r.Get("/admin/items", authsvc.RequireAdmin(svc.handleListItems))
	r.Patch("/admin/items/{id}", authsvc.RequireAdmin(svc.handleSetItemStatus))
}

type createSubmissionRequest struct {
	Name        string  `json:"name"`
	Blurb       *string `json:"blurb,omitempty"`
	TargetYear  int     `json:"target_year"`
	ImageURL    string  `json:"image_url"`
	SourceURL   string  `json:"source_url"`
	Category    string  `json:"category"`
	License     *string `json:"license,omitempty"`
	Attribution *string `json:"attribution,omitempty"`
	Notes       *string `json:"notes,omitempty"`
}

func (s *Service) handleCreateSubmission(w http.ResponseWriter, r *http.Request) {
	v, _ := authsvc.FromContext(r.Context())

	var req createSubmissionRequest
	if err := apiutil.DecodeJSON(r, &req); err != nil {
		apiutil.WriteError(w, http.StatusBadRequest, "invalid request body")
		return
	}

	sub, err := s.CreateSubmission(r.Context(), v.UserID, CreateSubmissionInput{
		Name: req.Name, Blurb: req.Blurb, TargetYear: req.TargetYear, ImageURL: req.ImageURL,
		SourceURL: req.SourceURL, Category: req.Category, License: req.License, Attribution: req.Attribution, Notes: req.Notes,
	})
	writeResult(w, sub, err)
}

func (s *Service) handleUploadImage(w http.ResponseWriter, r *http.Request) {
	v, _ := authsvc.FromContext(r.Context())

	if err := r.ParseMultipartForm(maxUploadBytes + 1024); err != nil {
		apiutil.WriteError(w, http.StatusBadRequest, "invalid upload")
		return
	}

	file, header, err := r.FormFile("file")
	if err != nil {
		apiutil.WriteError(w, http.StatusBadRequest, "missing file")
		return
	}
	defer file.Close()

	data, err := io.ReadAll(io.LimitReader(file, maxUploadBytes+1))
	if err != nil {
		apiutil.WriteError(w, http.StatusBadRequest, "could not read upload")
		return
	}

	contentType := header.Header.Get("Content-Type")
	path, err := s.UploadSubmissionImage(r.Context(), v.UserID, contentType, data)
	if err != nil {
		writeResult(w, nil, err)
		return
	}

	apiutil.WriteJSON(w, http.StatusOK, map[string]string{"path": path})
}

func (s *Service) handleMySubmissions(w http.ResponseWriter, r *http.Request) {
	v, _ := authsvc.FromContext(r.Context())
	subs, err := s.MySubmissions(r.Context(), v.UserID)
	writeResult(w, subs, err)
}

func (s *Service) handleSubmissionQueue(w http.ResponseWriter, r *http.Request) {
	subs, err := s.SubmissionQueue(r.Context(), r.URL.Query().Get("status"))
	writeResult(w, subs, err)
}

type reviewRequest struct {
	ReviewNotes string `json:"review_notes"`
}

func (s *Service) handleApprove(w http.ResponseWriter, r *http.Request) {
	v, _ := authsvc.FromContext(r.Context())

	var req reviewRequest
	_ = apiutil.DecodeJSON(r, &req)

	var notes *string
	if req.ReviewNotes != "" {
		notes = &req.ReviewNotes
	}

	item, err := s.ApproveSubmission(r.Context(), v.UserID, chi.URLParam(r, "id"), notes)
	writeResult(w, item, err)
}

func (s *Service) handleReject(w http.ResponseWriter, r *http.Request) {
	v, _ := authsvc.FromContext(r.Context())

	var req reviewRequest
	if err := apiutil.DecodeJSON(r, &req); err != nil {
		apiutil.WriteError(w, http.StatusBadRequest, "invalid request body")
		return
	}

	sub, err := s.RejectSubmission(r.Context(), v.UserID, chi.URLParam(r, "id"), req.ReviewNotes)
	writeResult(w, sub, err)
}

func (s *Service) handleListItems(w http.ResponseWriter, r *http.Request) {
	items, counts, err := s.ListItems(r.Context(), r.URL.Query().Get("status"))
	if err != nil {
		writeResult(w, nil, err)
		return
	}
	apiutil.WriteJSON(w, http.StatusOK, map[string]any{"items": items, "counts": counts})
}

type setItemStatusRequest struct {
	Status string `json:"status"`
}

func (s *Service) handleSetItemStatus(w http.ResponseWriter, r *http.Request) {
	var req setItemStatusRequest
	if err := apiutil.DecodeJSON(r, &req); err != nil {
		apiutil.WriteError(w, http.StatusBadRequest, "invalid request body")
		return
	}

	err := s.SetItemStatus(r.Context(), chi.URLParam(r, "id"), req.Status)
	if err != nil {
		writeResult(w, nil, err)
		return
	}
	apiutil.WriteJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func writeResult(w http.ResponseWriter, v any, err error) {
	if err == nil {
		apiutil.WriteJSON(w, http.StatusOK, v)
		return
	}

	status := http.StatusInternalServerError
	switch {
	case errors.Is(err, ErrSubmissionNotFound):
		status = http.StatusNotFound
	case errors.Is(err, ErrAlreadyApproved), errors.Is(err, ErrRejectionNeedsNotes), errors.Is(err, ErrInvalidItemStatus),
		errors.Is(err, ErrImageTooLarge), errors.Is(err, ErrUnsupportedImage):
		status = http.StatusBadRequest
	}
	apiutil.WriteError(w, status, err.Error())
}
