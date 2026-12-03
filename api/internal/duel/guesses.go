package duel

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"

	"nostalgiaguesser/api/internal/game"
)

// SubmitDuelGuess ports public.submit_duel_guess.
func (s *Service) SubmitDuelGuess(ctx context.Context, userID, duelID string, roundIndex, startYear, endYear int) (GuessResponse, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return GuessResponse{}, err
	}
	defer tx.Rollback(ctx)

	d, err := s.loadDuel(ctx, tx, duelID)
	if err != nil {
		return GuessResponse{}, err
	}
	if userID != d.PlayerOne && (d.PlayerTwo == nil || userID != *d.PlayerTwo) {
		return GuessResponse{}, ErrNotParticipant
	}
	if d.Status != "active" {
		return GuessResponse{}, ErrNotActive
	}
	if roundIndex != d.CurrentRound {
		return GuessResponse{}, ErrRoundClosed
	}
	// One second of slack absorbs network latency without letting anyone stall.
	if d.RoundDeadline != nil && time.Now().After(d.RoundDeadline.Add(time.Second)) {
		_ = tx.Rollback(ctx)
		_, _ = s.ResolveDuelTimeouts(ctx, userID, duelID)
		return GuessResponse{}, ErrTimeUp
	}
	if startYear > endYear || startYear < MinYear || endYear > MaxYear {
		return GuessResponse{}, ErrInvalidRange
	}
	if roundIndex >= len(d.ItemIDs) {
		return GuessResponse{}, ErrNotFound
	}

	var targetYear int
	if err := tx.QueryRow(ctx, `select target_year from public.items where id = $1`, d.ItemIDs[roundIndex]).Scan(&targetYear); err != nil {
		return GuessResponse{}, err
	}

	score, bust, bullseye := game.ScoreRange(startYear, endYear, targetYear)

	if _, err := tx.Exec(ctx, `
		insert into public.duel_rounds (duel_id, round_index, user_id, start_year, end_year, target_year, score, bust, bullseye)
		values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
		on conflict (duel_id, round_index, user_id) do nothing
	`, duelID, roundIndex, userID, startYear, endYear, targetYear, score, bust, bullseye); err != nil {
		return GuessResponse{}, err
	}

	if err := s.advanceDuel(ctx, tx, duelID); err != nil {
		return GuessResponse{}, err
	}

	state, err := s.buildState(ctx, tx, userID, duelID)
	if err != nil {
		return GuessResponse{}, err
	}

	if err := tx.Commit(ctx); err != nil {
		return GuessResponse{}, err
	}

	s.hub.publish(duelID, "locked_in")

	return GuessResponse{TargetYear: targetYear, Score: score, Bust: bust, Bullseye: bullseye, Duel: state}, nil
}

// ResolveDuelTimeouts ports public.resolve_duel_timeouts: awards zero-score
// timed-out rows to anyone who let the clock run out, then advances. The
// client polls this every 1.5s as its correctness backstop; it doubles as
// the "opponent disconnected" safety net.
func (s *Service) ResolveDuelTimeouts(ctx context.Context, userID, duelID string) (State, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return State{}, err
	}
	defer tx.Rollback(ctx)

	d, err := s.loadDuel(ctx, tx, duelID)
	if err != nil {
		return State{}, err
	}

	if d.Status == "active" && d.RoundDeadline != nil && time.Now().After(*d.RoundDeadline) && d.CurrentRound < len(d.ItemIDs) {
		var targetYear int
		if err := tx.QueryRow(ctx, `select target_year from public.items where id = $1`, d.ItemIDs[d.CurrentRound]).Scan(&targetYear); err != nil {
			return State{}, err
		}

		players := []string{d.PlayerOne}
		if d.PlayerTwo != nil {
			players = append(players, *d.PlayerTwo)
		}
		for _, p := range players {
			if _, err := tx.Exec(ctx, `
				insert into public.duel_rounds (duel_id, round_index, user_id, start_year, end_year, target_year, score, bust, bullseye, timed_out)
				values ($1, $2, $3, null, null, $4, 0, true, false, true)
				on conflict (duel_id, round_index, user_id) do nothing
			`, duelID, d.CurrentRound, p, targetYear); err != nil {
				return State{}, err
			}
		}

		if err := s.advanceDuel(ctx, tx, duelID); err != nil {
			return State{}, err
		}
	}

	state, err := s.buildState(ctx, tx, userID, duelID)
	if err != nil {
		return State{}, err
	}
	return state, tx.Commit(ctx)
}

// advanceDuel ports public.advance_duel -- progresses the round once both
// players have answered (or been timed out), recomputing cumulative scores
// and, on the final round, the winner.
func (s *Service) advanceDuel(ctx context.Context, tx pgx.Tx, duelID string) error {
	d, err := s.loadDuel(ctx, tx, duelID)
	if err != nil || d.Status != "active" {
		return ignoreNotFound(err)
	}

	var answers int
	if err := tx.QueryRow(ctx,
		`select count(*) from public.duel_rounds where duel_id = $1 and round_index = $2`,
		duelID, d.CurrentRound,
	).Scan(&answers); err != nil {
		return err
	}
	if answers < 2 {
		return nil
	}

	var scoreOne, scoreTwo int
	if err := tx.QueryRow(ctx, `select coalesce(sum(score),0) from public.duel_rounds where duel_id = $1 and user_id = $2`, duelID, d.PlayerOne).Scan(&scoreOne); err != nil {
		return err
	}
	if d.PlayerTwo != nil {
		if err := tx.QueryRow(ctx, `select coalesce(sum(score),0) from public.duel_rounds where duel_id = $1 and user_id = $2`, duelID, *d.PlayerTwo).Scan(&scoreTwo); err != nil {
			return err
		}
	}

	nextRound := d.CurrentRound + 1
	status := "active"
	var deadline *time.Time
	if nextRound >= d.RoundCount {
		status = "complete"
	} else {
		t := time.Now().Add(RoundSeconds * time.Second)
		deadline = &t
	}

	if _, err := tx.Exec(ctx,
		`update public.duels set score_one = $1, score_two = $2, current_round = $3, round_deadline = $4, status = $5 where id = $6`,
		scoreOne, scoreTwo, nextRound, deadline, status, duelID,
	); err != nil {
		return err
	}

	if status == "complete" {
		var winner *string
		switch {
		case scoreOne > scoreTwo:
			winner = &d.PlayerOne
		case scoreTwo > scoreOne && d.PlayerTwo != nil:
			winner = d.PlayerTwo
		}
		if _, err := tx.Exec(ctx, `update public.duels set winner = $1 where id = $2`, winner, duelID); err != nil {
			return err
		}
	}

	return nil
}

func ignoreNotFound(err error) error {
	if errors.Is(err, ErrNotFound) {
		return nil
	}
	return err
}

// SweepDuels ports public.sweep_duels: a server-side backstop for when
// nobody is polling -- resolves timeouts on any stale active duel and
// abandons queue entries nobody ever joined.
func (s *Service) SweepDuels(ctx context.Context) (int, error) {
	rows, err := s.pool.Query(ctx, `
		select id::text, player_one::text from public.duels
		where status = 'active' and round_deadline is not null and round_deadline < now() - interval '2 seconds'
	`)
	if err != nil {
		return 0, err
	}
	type target struct{ id, player string }
	var targets []target
	for rows.Next() {
		var t target
		if err := rows.Scan(&t.id, &t.player); err != nil {
			rows.Close()
			return 0, err
		}
		targets = append(targets, t)
	}
	rows.Close()

	for _, t := range targets {
		if _, err := s.ResolveDuelTimeouts(ctx, t.player, t.id); err != nil {
			return 0, err
		}
	}

	tag, err := s.pool.Exec(ctx, `
		update public.duels set status = 'abandoned'
		where status = 'waiting' and created_at < now() - interval '5 minutes'
	`)
	if err != nil {
		return len(targets), err
	}
	return len(targets) + int(tag.RowsAffected()), nil
}
