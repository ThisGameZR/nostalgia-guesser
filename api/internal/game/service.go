package game

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

var (
	ErrNotSignedIn        = errors.New("you must be signed in to play")
	ErrProRequired        = errors.New("pro subscription required for this mode")
	ErrPuzzleNotAvailable = errors.New("that puzzle is not available yet")
	ErrNoItemsAvailable   = errors.New("no items available for that era yet")
	ErrSessionNotFound    = errors.New("session not found")
	ErrSessionFinished    = errors.New("this game is already finished")
	ErrWrongRound         = errors.New("unexpected round index")
	ErrInvalidRange       = errors.New("pick a range between 1970 and 2025")
	ErrRangeTooWide       = errors.New("your range is too wide for this round")
	ErrAlreadyAnswered    = errors.New("you already answered this round")
	ErrItemMissing        = errors.New("round item is missing")
	ErrNoHintAvailable    = errors.New("no hint is available for that round")
	ErrUnsupportedMode    = errors.New("unsupported game mode")
)

type Service struct {
	pool   *pgxpool.Pool
	hasPro func(ctx context.Context, userID string) (bool, error)
}

func NewService(pool *pgxpool.Pool, hasPro func(ctx context.Context, userID string) (bool, error)) *Service {
	return &Service{pool: pool, hasPro: hasPro}
}

// StartSession ports public.start_session. mode is "daily", "arcade", or
// "survival" (duel has its own package). localDate/era are optional,
// mirroring the RPC's optional params.
func (s *Service) StartSession(ctx context.Context, userID, mode string, localDate *time.Time, era *string) (SessionState, error) {
	switch mode {
	case "daily":
		return s.startDaily(ctx, userID, localDate)
	case "arcade", "survival":
		return s.startArcadeOrSurvival(ctx, userID, mode, era)
	default:
		return SessionState{}, ErrUnsupportedMode
	}
}

func (s *Service) startDaily(ctx context.Context, userID string, localDate *time.Time) (SessionState, error) {
	today := time.Now().UTC().Truncate(24 * time.Hour)
	date := today
	if localDate != nil {
		date = localDate.UTC().Truncate(24 * time.Hour)
	}

	// Timezones legitimately span UTC-12..UTC+14; anything wider than one day
	// off server "today" is a clock-shifted client fishing for tomorrow's puzzle.
	diffDays := int(date.Sub(today).Hours() / 24)
	if diffDays > 1 || diffDays < -1 {
		return SessionState{}, ErrPuzzleNotAvailable
	}

	dateStr := date.Format("2006-01-02")

	if _, err := s.GenerateDailyPuzzle(ctx, dateStr); err != nil {
		return SessionState{}, err
	}

	var sessionID string
	err := s.pool.QueryRow(ctx,
		`select id::text from public.game_sessions where user_id = $1 and mode = 'daily' and puzzle_date = $2`,
		userID, dateStr,
	).Scan(&sessionID)

	if errors.Is(err, pgx.ErrNoRows) {
		var itemIDs []string
		if err := s.pool.QueryRow(ctx,
			`select item_ids::text[] from public.daily_puzzles where puzzle_date = $1`, dateStr,
		).Scan(&itemIDs); err != nil {
			return SessionState{}, err
		}

		err = s.pool.QueryRow(ctx,
			`insert into public.game_sessions (user_id, mode, puzzle_date, item_ids, round_count)
			 values ($1, 'daily', $2, $3, $4) returning id::text`,
			userID, dateStr, itemIDs, DailyRoundCount,
		).Scan(&sessionID)
		if err != nil {
			return SessionState{}, err
		}
	} else if err != nil {
		return SessionState{}, err
	}

	return s.buildSessionState(ctx, sessionID)
}

func (s *Service) startArcadeOrSurvival(ctx context.Context, userID, mode string, era *string) (SessionState, error) {
	if s.hasPro != nil {
		pro, err := s.hasPro(ctx, userID)
		if err != nil {
			return SessionState{}, err
		}
		if !pro {
			return SessionState{}, ErrProRequired
		}
	}

	limit := ArcadeRoundCount
	if mode == "survival" {
		limit = SurvivalRoundCount
	}

	var rows pgx.Rows
	var err error
	if era != nil && *era != "" {
		rows, err = s.pool.Query(ctx,
			`select id::text from public.items where status = 'published' and era = $1 order by random() limit $2`,
			*era, limit,
		)
	} else {
		rows, err = s.pool.Query(ctx,
			`select id::text from public.items where status = 'published' order by random() limit $1`, limit,
		)
	}
	if err != nil {
		return SessionState{}, err
	}
	defer rows.Close()

	var itemIDs []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return SessionState{}, err
		}
		itemIDs = append(itemIDs, id)
	}
	if len(itemIDs) == 0 {
		return SessionState{}, ErrNoItemsAvailable
	}

	var maxWidth *int
	if mode == "survival" {
		w := SurvivalStartWidth
		maxWidth = &w
	}

	var sessionID string
	err = s.pool.QueryRow(ctx,
		`insert into public.game_sessions (user_id, mode, era_filter, item_ids, round_count, max_width)
		 values ($1, $2, $3, $4, $5, $6) returning id::text`,
		userID, mode, era, itemIDs, len(itemIDs), maxWidth,
	).Scan(&sessionID)
	if err != nil {
		return SessionState{}, err
	}

	return s.buildSessionState(ctx, sessionID)
}

type sessionRow struct {
	ID           string
	UserID       string
	Mode         string
	PuzzleDate   *time.Time
	EraFilter    *string
	ItemIDs      []string
	RoundCount   int
	CurrentRound int
	TotalScore   int
	MaxWidth     *int
	Busted       bool
	CompletedAt  *time.Time
}

func (s *Service) loadSessionForUpdate(ctx context.Context, tx pgx.Tx, sessionID, userID string) (sessionRow, error) {
	var row sessionRow
	err := tx.QueryRow(ctx,
		`select id::text, user_id::text, mode::text, puzzle_date, era_filter, item_ids::text[],
		        round_count, current_round, total_score, max_width, busted, completed_at
		 from public.game_sessions
		 where id = $1 and user_id = $2
		 for update`,
		sessionID, userID,
	).Scan(&row.ID, &row.UserID, &row.Mode, &row.PuzzleDate, &row.EraFilter, &row.ItemIDs,
		&row.RoundCount, &row.CurrentRound, &row.TotalScore, &row.MaxWidth, &row.Busted, &row.CompletedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return sessionRow{}, ErrSessionNotFound
	}
	return row, err
}

type itemRow struct {
	ID          string
	Name        string
	Blurb       *string
	TargetYear  int
	ImagePath   string
	Attribution *string
	SourceURL   *string
}

func (s *Service) loadItem(ctx context.Context, tx pgx.Tx, itemID string) (itemRow, error) {
	var it itemRow
	err := tx.QueryRow(ctx,
		`select id::text, name, blurb, target_year, image_path, attribution, source_url
		 from public.items where id = $1`,
		itemID,
	).Scan(&it.ID, &it.Name, &it.Blurb, &it.TargetYear, &it.ImagePath, &it.Attribution, &it.SourceURL)
	if errors.Is(err, pgx.ErrNoRows) {
		return itemRow{}, ErrItemMissing
	}
	return it, err
}

// SubmitGuess ports public.submit_guess (both the base version and the
// hints-migration version that added the 25% penalty).
func (s *Service) SubmitGuess(ctx context.Context, userID, sessionID string, roundIndex, startYear, endYear int) (GuessResponse, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return GuessResponse{}, err
	}
	defer tx.Rollback(ctx)

	sess, err := s.loadSessionForUpdate(ctx, tx, sessionID, userID)
	if err != nil {
		return GuessResponse{}, err
	}
	if sess.CompletedAt != nil {
		return GuessResponse{}, ErrSessionFinished
	}
	if roundIndex != sess.CurrentRound {
		return GuessResponse{}, fmt.Errorf("%w: expected round %d but got %d", ErrWrongRound, sess.CurrentRound, roundIndex)
	}
	if startYear > endYear || startYear < MinYear || endYear > MaxYear {
		return GuessResponse{}, ErrInvalidRange
	}
	if sess.MaxWidth != nil && (endYear-startYear+1) > *sess.MaxWidth {
		return GuessResponse{}, fmt.Errorf("%w: at most %d years wide", ErrRangeTooWide, *sess.MaxWidth)
	}
	if roundIndex >= len(sess.ItemIDs) {
		return GuessResponse{}, ErrItemMissing
	}

	item, err := s.loadItem(ctx, tx, sess.ItemIDs[roundIndex])
	if err != nil {
		return GuessResponse{}, err
	}

	score, bust, bullseye := ScoreRange(startYear, endYear, item.TargetYear)

	var hinted bool
	if err := tx.QueryRow(ctx,
		`select exists(select 1 from public.round_hints where session_id = $1 and round_index = $2)`,
		sessionID, roundIndex,
	).Scan(&hinted); err != nil {
		return GuessResponse{}, err
	}
	if hinted {
		score = int(float64(score) * 0.75)
	}

	_, err = tx.Exec(ctx,
		`insert into public.round_guesses
		   (session_id, round_index, item_id, start_year, end_year, target_year, score, bust, bullseye, hinted)
		 values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
		sessionID, roundIndex, item.ID, startYear, endYear, item.TargetYear, score, bust, bullseye, hinted,
	)
	if err != nil {
		if isUniqueViolation(err) {
			return GuessResponse{}, ErrAlreadyAnswered
		}
		return GuessResponse{}, err
	}

	completed := roundIndex+1 >= sess.RoundCount || (sess.Mode == "survival" && bust)
	bustedFlag := sess.Busted || (sess.Mode == "survival" && bust)

	newMaxWidth := sess.MaxWidth
	if sess.Mode == "survival" && !bust {
		w := SurvivalStartWidth
		if sess.MaxWidth != nil {
			w = *sess.MaxWidth
		}
		w -= SurvivalWidthStep
		if w < SurvivalMinWidth {
			w = SurvivalMinWidth
		}
		newMaxWidth = &w
	}

	_, err = tx.Exec(ctx,
		`update public.game_sessions
		 set current_round = current_round + 1,
		     total_score = total_score + $1,
		     busted = $2,
		     max_width = $3,
		     completed_at = case when $4 then now() else null end
		 where id = $5`,
		score, bustedFlag, newMaxWidth, completed, sessionID,
	)
	if err != nil {
		return GuessResponse{}, err
	}

	if completed && sess.Mode == "daily" && sess.PuzzleDate != nil {
		if err := s.recordDailyCompletion(ctx, tx, userID, *sess.PuzzleDate, sessionID); err != nil {
			return GuessResponse{}, err
		}
	}

	state, err := s.buildSessionStateTx(ctx, tx, sessionID)
	if err != nil {
		return GuessResponse{}, err
	}

	if err := tx.Commit(ctx); err != nil {
		return GuessResponse{}, err
	}

	return GuessResponse{
		TargetYear: item.TargetYear,
		Score:      score,
		Bust:       bust,
		Bullseye:   bullseye,
		Hinted:     hinted,
		Item: ItemPreview{
			ID: item.ID, Name: item.Name, Blurb: item.Blurb,
			ImagePath: item.ImagePath, Attribution: item.Attribution, SourceURL: item.SourceURL,
		},
		Session: state,
	}, nil
}

// RequestHint ports public.request_hint.
func (s *Service) RequestHint(ctx context.Context, userID, sessionID string, roundIndex int) (HintResponse, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return HintResponse{}, err
	}
	defer tx.Rollback(ctx)

	sess, err := s.loadSessionForUpdate(ctx, tx, sessionID, userID)
	if err != nil {
		return HintResponse{}, err
	}
	if sess.CompletedAt != nil || roundIndex != sess.CurrentRound || roundIndex >= len(sess.ItemIDs) {
		return HintResponse{}, ErrNoHintAvailable
	}

	item, err := s.loadItem(ctx, tx, sess.ItemIDs[roundIndex])
	if err != nil {
		return HintResponse{}, err
	}

	if _, err := tx.Exec(ctx,
		`insert into public.round_hints (session_id, round_index) values ($1, $2) on conflict do nothing`,
		sessionID, roundIndex,
	); err != nil {
		return HintResponse{}, err
	}

	if err := tx.Commit(ctx); err != nil {
		return HintResponse{}, err
	}

	decade := (item.TargetYear / 10) * 10
	from := decade
	if from < MinYear {
		from = MinYear
	}
	to := decade + 9
	if to > MaxYear {
		to = MaxYear
	}
	return HintResponse{From: from, To: to}, nil
}

func (s *Service) GetSessionState(ctx context.Context, userID, sessionID string) (SessionState, error) {
	var ownerID string
	if err := s.pool.QueryRow(ctx, `select user_id::text from public.game_sessions where id = $1`, sessionID).Scan(&ownerID); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return SessionState{}, ErrSessionNotFound
		}
		return SessionState{}, err
	}
	if ownerID != userID {
		return SessionState{}, ErrSessionNotFound
	}
	return s.buildSessionState(ctx, sessionID)
}

func (s *Service) buildSessionState(ctx context.Context, sessionID string) (SessionState, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return SessionState{}, err
	}
	defer tx.Rollback(ctx)
	state, err := s.buildSessionStateTx(ctx, tx, sessionID)
	if err != nil {
		return SessionState{}, err
	}
	return state, tx.Commit(ctx)
}

func (s *Service) buildSessionStateTx(ctx context.Context, tx pgx.Tx, sessionID string) (SessionState, error) {
	sess, err := loadSessionPlain(ctx, tx, sessionID)
	if err != nil {
		return SessionState{}, err
	}

	state := SessionState{
		SessionID:    sess.ID,
		Mode:         sess.Mode,
		EraFilter:    sess.EraFilter,
		RoundCount:   sess.RoundCount,
		CurrentRound: sess.CurrentRound,
		TotalScore:   sess.TotalScore,
		MaxWidth:     sess.MaxWidth,
		Busted:       sess.Busted,
		Completed:    sess.CompletedAt != nil,
	}

	if sess.PuzzleDate != nil {
		d := sess.PuzzleDate.Format("2006-01-02")
		state.PuzzleDate = &d
		var puzzleNumber int
		if err := tx.QueryRow(ctx, `select puzzle_number from public.daily_puzzles where puzzle_date = $1`, d).Scan(&puzzleNumber); err == nil {
			state.PuzzleNumber = &puzzleNumber
		}
	}

	// Only the current round and the next one, mirroring session_state's
	// "preload the next image without handing over the whole set" behavior.
	for idx := sess.CurrentRound; idx <= sess.CurrentRound+1 && idx < len(sess.ItemIDs); idx++ {
		var name, imagePath, category string
		var blurb, attribution, sourceURL *string
		err := tx.QueryRow(ctx,
			`select name, blurb, image_path, category, attribution, source_url from public.items where id = $1`,
			sess.ItemIDs[idx],
		).Scan(&name, &blurb, &imagePath, &category, &attribution, &sourceURL)
		if err != nil {
			continue
		}
		state.Rounds = append(state.Rounds, RoundPreview{
			RoundIndex: idx, ItemID: sess.ItemIDs[idx], Name: name, Blurb: blurb,
			ImagePath: imagePath, Category: category, Attribution: attribution, SourceURL: sourceURL,
		})
	}
	if state.Rounds == nil {
		state.Rounds = []RoundPreview{}
	}

	rows, err := tx.Query(ctx,
		`select rg.round_index, rg.item_id::text, i.name, i.image_path, i.attribution, i.source_url,
		        rg.start_year, rg.end_year, rg.target_year, rg.score, rg.bust, rg.bullseye, rg.hinted
		 from public.round_guesses rg
		 join public.items i on i.id = rg.item_id
		 where rg.session_id = $1
		 order by rg.round_index`,
		sessionID,
	)
	if err != nil {
		return SessionState{}, err
	}
	defer rows.Close()

	results := []RoundResult{}
	for rows.Next() {
		var r RoundResult
		if err := rows.Scan(&r.RoundIndex, &r.ItemID, &r.Name, &r.ImagePath, &r.Attribution, &r.SourceURL,
			&r.StartYear, &r.EndYear, &r.TargetYear, &r.Score, &r.Bust, &r.Bullseye, &r.Hinted); err != nil {
			return SessionState{}, err
		}
		results = append(results, r)
	}
	state.Results = results

	return state, nil
}

func loadSessionPlain(ctx context.Context, tx pgx.Tx, sessionID string) (sessionRow, error) {
	var row sessionRow
	err := tx.QueryRow(ctx,
		`select id::text, user_id::text, mode::text, puzzle_date, era_filter, item_ids::text[],
		        round_count, current_round, total_score, max_width, busted, completed_at
		 from public.game_sessions where id = $1`,
		sessionID,
	).Scan(&row.ID, &row.UserID, &row.Mode, &row.PuzzleDate, &row.EraFilter, &row.ItemIDs,
		&row.RoundCount, &row.CurrentRound, &row.TotalScore, &row.MaxWidth, &row.Busted, &row.CompletedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return sessionRow{}, ErrSessionNotFound
	}
	return row, err
}

func isUniqueViolation(err error) bool {
	var pgErr interface{ SQLState() string }
	if errors.As(err, &pgErr) {
		return pgErr.SQLState() == "23505"
	}
	return false
}
