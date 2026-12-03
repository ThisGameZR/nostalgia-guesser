package game

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
)

var ErrNoBrokenStreak = errors.New("there is no broken streak to repair")
var ErrNoRepairCredit = errors.New("no streak repair credit available")

// recordDailyCompletion ports public.record_daily_completion: writes the
// daily_scores row (feeds the leaderboard) and updates the streak counter.
func (s *Service) recordDailyCompletion(ctx context.Context, tx pgx.Tx, userID string, puzzleDate time.Time, sessionID string) error {
	var score, bullseyes, busts int
	if err := tx.QueryRow(ctx,
		`select coalesce(sum(score), 0), count(*) filter (where bullseye), count(*) filter (where bust)
		 from public.round_guesses where session_id = $1`,
		sessionID,
	).Scan(&score, &bullseyes, &busts); err != nil {
		return err
	}

	dateStr := puzzleDate.Format("2006-01-02")

	if _, err := tx.Exec(ctx,
		`insert into public.daily_scores (puzzle_date, user_id, score, bullseyes, busts)
		 values ($1, $2, $3, $4, $5)
		 on conflict (puzzle_date, user_id) do update
		   set score = excluded.score, bullseyes = excluded.bullseyes, busts = excluded.busts`,
		dateStr, userID, score, bullseyes, busts,
	); err != nil {
		return err
	}

	if _, err := tx.Exec(ctx, `insert into public.streaks (user_id) values ($1) on conflict (user_id) do nothing`, userID); err != nil {
		return err
	}

	var lastPlayed *time.Time
	var currentStreak, longestStreak int
	if err := tx.QueryRow(ctx,
		`select last_played_date, current_streak, longest_streak from public.streaks where user_id = $1 for update`,
		userID,
	).Scan(&lastPlayed, &currentStreak, &longestStreak); err != nil {
		return err
	}

	switch {
	case lastPlayed != nil && sameDate(*lastPlayed, puzzleDate):
		return nil
	case lastPlayed != nil && sameDate(*lastPlayed, puzzleDate.AddDate(0, 0, -1)):
		newStreak := currentStreak + 1
		_, err := tx.Exec(ctx,
			`update public.streaks set current_streak = $1, longest_streak = greatest(longest_streak, $1),
			 last_played_date = $2, updated_at = now() where user_id = $3`,
			newStreak, dateStr, userID,
		)
		return err
	default:
		previous := 0
		if lastPlayed != nil {
			previous = currentStreak
		}
		_, err := tx.Exec(ctx,
			`update public.streaks set previous_streak = $1, current_streak = 1, longest_streak = greatest(longest_streak, 1),
			 last_played_date = $2, updated_at = now() where user_id = $3`,
			previous, dateStr, userID,
		)
		return err
	}
}

func sameDate(a, b time.Time) bool {
	return a.Format("2006-01-02") == b.Format("2006-01-02")
}

// RepairStreak ports public.repair_streak.
func (s *Service) RepairStreak(ctx context.Context, userID string) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	var previousStreak, currentStreak, longestStreak int
	err = tx.QueryRow(ctx,
		`select previous_streak, current_streak, longest_streak from public.streaks where user_id = $1 for update`,
		userID,
	).Scan(&previousStreak, &currentStreak, &longestStreak)
	if errors.Is(err, pgx.ErrNoRows) || previousStreak == 0 {
		return ErrNoBrokenStreak
	}
	if err != nil {
		return err
	}

	var purchaseID string
	err = tx.QueryRow(ctx,
		`select id::text from public.purchases
		 where user_id = $1 and kind = 'streak_repair' and consumed_at is null
		 order by created_at limit 1 for update skip locked`,
		userID,
	).Scan(&purchaseID)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrNoRepairCredit
	}
	if err != nil {
		return err
	}

	if _, err := tx.Exec(ctx, `update public.purchases set consumed_at = now() where id = $1`, purchaseID); err != nil {
		return err
	}

	restored := previousStreak + currentStreak
	if _, err := tx.Exec(ctx,
		`update public.streaks set current_streak = $1, longest_streak = greatest(longest_streak, $1),
		 previous_streak = 0, updated_at = now() where user_id = $2`,
		restored, userID,
	); err != nil {
		return err
	}

	return tx.Commit(ctx)
}

// PlayerStats ports public.player_stats.
func (s *Service) PlayerStats(ctx context.Context, userID string) (PlayerStats, error) {
	var stats PlayerStats
	err := s.pool.QueryRow(ctx, `
		select
			(select count(*) from public.daily_scores where user_id = $1),
			(select coalesce(sum(score), 0) from public.daily_scores where user_id = $1),
			(select coalesce(max(score), 0) from public.daily_scores where user_id = $1),
			(select coalesce(round(avg(score))::int, 0) from public.daily_scores where user_id = $1),
			(select coalesce(sum(bullseyes), 0) from public.daily_scores where user_id = $1),
			(select coalesce(sum(busts), 0) from public.daily_scores where user_id = $1),
			coalesce((select current_streak from public.streaks where user_id = $1), 0),
			coalesce((select longest_streak from public.streaks where user_id = $1), 0),
			coalesce((select previous_streak from public.streaks where user_id = $1), 0),
			(select count(*) from public.purchases where user_id = $1 and kind = 'streak_repair' and consumed_at is null)
	`, userID).Scan(
		&stats.GamesPlayed, &stats.TotalScore, &stats.BestScore, &stats.AverageScore,
		&stats.Bullseyes, &stats.Busts, &stats.CurrentStreak, &stats.LongestStreak,
		&stats.RepairableStreak, &stats.RepairCredits,
	)
	if err != nil {
		return PlayerStats{}, err
	}

	stats.AccuracyByDecade = map[string]DecadeStats{}
	rows, err := s.pool.Query(ctx, `
		select (rg.target_year / 10 * 10)::text as decade,
		       count(*), count(*) filter (where not rg.bust), coalesce(round(avg(rg.score))::int, 0)
		from public.round_guesses rg
		join public.game_sessions gs on gs.id = rg.session_id
		where gs.user_id = $1
		group by 1
	`, userID)
	if err != nil {
		return PlayerStats{}, err
	}
	defer rows.Close()
	for rows.Next() {
		var decade string
		var d DecadeStats
		if err := rows.Scan(&decade, &d.Rounds, &d.Hits, &d.AvgScore); err != nil {
			return PlayerStats{}, err
		}
		stats.AccuracyByDecade[decade] = d
	}

	return stats, nil
}

// CurrentStreak is a lightweight read used by the daily page's streak
// badge -- player_stats computes a lot more than this page needs.
func (s *Service) CurrentStreak(ctx context.Context, userID string) (int, error) {
	var streak int
	err := s.pool.QueryRow(ctx, `select current_streak from public.streaks where user_id = $1`, userID).Scan(&streak)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, nil
	}
	return streak, err
}

// LeaderboardDaily ports the public.leaderboard_daily view. If userID is
// non-empty, returns just that single user's row (rank still computed over
// the whole board, via the CTE) instead of the top `limit` rows -- mirrors
// the leaderboard page's two separate queries (top 100, plus "your place"
// even when you're outside it).
func (s *Service) LeaderboardDaily(ctx context.Context, dateStr, userID string, limit int, hasPro func(ctx context.Context, userID string) (bool, error)) ([]LeaderboardEntry, error) {
	if limit <= 0 {
		limit = 100
	}

	query := `
		with board as (
			select ds.user_id::text as user_id, p.username, p.display_name, ds.score, ds.bullseyes, ds.busts,
			       rank() over (order by ds.score desc, ds.completed_at asc) as rank
			from public.daily_scores ds
			join public.profiles p on p.id = ds.user_id
			where ds.puzzle_date = $1
		)
		select user_id, username, display_name, score, bullseyes, busts, rank from board
	`
	var rows pgx.Rows
	var err error
	if userID != "" {
		rows, err = s.pool.Query(ctx, query+` where user_id = $2`, dateStr, userID)
	} else {
		rows, err = s.pool.Query(ctx, query+` order by rank limit $2`, dateStr, limit)
	}
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	entries := []LeaderboardEntry{}
	for rows.Next() {
		var e LeaderboardEntry
		if err := rows.Scan(&e.UserID, &e.Username, &e.DisplayName, &e.Score, &e.Bullseyes, &e.Busts, &e.Rank); err != nil {
			return nil, err
		}
		if hasPro != nil {
			e.IsPro, _ = hasPro(ctx, e.UserID)
		}
		entries = append(entries, e)
	}
	return entries, nil
}
