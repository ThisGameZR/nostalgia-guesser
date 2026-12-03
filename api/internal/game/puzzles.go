package game

import (
	"context"
	"crypto/md5"
	"encoding/hex"
	"errors"
	"sort"
	"time"

	"github.com/jackc/pgx/v5"
)

// GenerateDailyPuzzle ports public.generate_daily_puzzle: deterministically
// picks 5 published items for a date by hashing id+date, so regenerating a
// given day always yields the same puzzle (the "everyone worldwide gets the
// same puzzle" guarantee) without needing a lock or leader election.
func (s *Service) GenerateDailyPuzzle(ctx context.Context, dateStr string) ([]string, error) {
	var existing []string
	err := s.pool.QueryRow(ctx, `select item_ids::text[] from public.daily_puzzles where puzzle_date = $1`, dateStr).Scan(&existing)
	if err == nil {
		return existing, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return nil, err
	}

	date, err := time.Parse("2006-01-02", dateStr)
	if err != nil {
		return nil, err
	}

	recent := map[string]struct{}{}
	rows, err := s.pool.Query(ctx,
		`select unnest(item_ids)::text from public.daily_puzzles where puzzle_date > $1::date - interval '60 days'`,
		dateStr,
	)
	if err != nil {
		return nil, err
	}
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			rows.Close()
			return nil, err
		}
		recent[id] = struct{}{}
	}
	rows.Close()

	ids, err := s.pickPublishedItemsByHash(ctx, dateStr, recent, 5)
	if err != nil {
		return nil, err
	}
	// While the library is small the 60-day cooldown can starve the pool.
	if len(ids) < 5 {
		ids, err = s.pickPublishedItemsByHash(ctx, dateStr, nil, 5)
		if err != nil {
			return nil, err
		}
	}
	if len(ids) < 5 {
		return nil, errors.New("need at least 5 published items to build the daily puzzle")
	}

	epoch, _ := time.Parse("2006-01-02", "2026-01-01")
	puzzleNumber := int(date.Sub(epoch).Hours()/24) + 1

	_, err = s.pool.Exec(ctx,
		`insert into public.daily_puzzles (puzzle_date, puzzle_number, item_ids)
		 values ($1, $2, $3) on conflict (puzzle_date) do nothing`,
		dateStr, puzzleNumber, ids,
	)
	if err != nil {
		return nil, err
	}

	if err := s.pool.QueryRow(ctx, `select item_ids::text[] from public.daily_puzzles where puzzle_date = $1`, dateStr).Scan(&existing); err != nil {
		return nil, err
	}
	return existing, nil
}

func (s *Service) pickPublishedItemsByHash(ctx context.Context, dateStr string, exclude map[string]struct{}, limit int) ([]string, error) {
	rows, err := s.pool.Query(ctx, `select id::text from public.items where status = 'published'`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	type candidate struct {
		id   string
		hash string
	}
	var candidates []candidate
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		if _, skip := exclude[id]; skip {
			continue
		}
		sum := md5.Sum([]byte(id + dateStr))
		candidates = append(candidates, candidate{id: id, hash: hex.EncodeToString(sum[:])})
	}

	sort.Slice(candidates, func(i, j int) bool { return candidates[i].hash < candidates[j].hash })

	if len(candidates) > limit {
		candidates = candidates[:limit]
	}
	ids := make([]string, len(candidates))
	for i, c := range candidates {
		ids[i] = c.id
	}
	return ids, nil
}

// EnsureDailyPuzzles ports public.ensure_daily_puzzles -- builds yesterday
// through today+days so a missed cron run never breaks play.
func (s *Service) EnsureDailyPuzzles(ctx context.Context, days int) (int, error) {
	if days < 1 {
		days = 1
	}
	count := 0
	today := time.Now().UTC().Truncate(24 * time.Hour)
	for offset := -1; offset <= days; offset++ {
		date := today.AddDate(0, 0, offset)
		if _, err := s.GenerateDailyPuzzle(ctx, date.Format("2006-01-02")); err != nil {
			return count, err
		}
		count++
	}
	return count, nil
}

// RepairDailyPuzzles ports public.repair_daily_puzzles: rebuilds any future
// puzzle referencing a now-unpublished item, but only for dates nobody has
// started a session for yet.
func (s *Service) RepairDailyPuzzles(ctx context.Context) (int, error) {
	rows, err := s.pool.Query(ctx, `
		select dp.puzzle_date::text
		from public.daily_puzzles dp
		where dp.puzzle_date >= current_date
		  and exists (
		    select 1 from unnest(dp.item_ids) as iid
		    left join public.items i on i.id = iid
		    where i.id is null or i.status <> 'published'
		  )
		  and not exists (
		    select 1 from public.game_sessions gs
		    where gs.mode = 'daily' and gs.puzzle_date = dp.puzzle_date
		  )
	`)
	if err != nil {
		return 0, err
	}
	var dates []string
	for rows.Next() {
		var d string
		if err := rows.Scan(&d); err != nil {
			rows.Close()
			return 0, err
		}
		dates = append(dates, d)
	}
	rows.Close()

	for _, d := range dates {
		if _, err := s.pool.Exec(ctx, `delete from public.daily_puzzles where puzzle_date = $1`, d); err != nil {
			return 0, err
		}
		if _, err := s.GenerateDailyPuzzle(ctx, d); err != nil {
			return 0, err
		}
	}
	return len(dates), nil
}
