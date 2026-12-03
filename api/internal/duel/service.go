// Package duel ports the 1v1 real-time duel mode (join_duel, duel_state,
// submit_duel_guess, advance_duel, resolve_duel_timeouts, sweep_duels) from
// Postgres RPCs into Go. Every anti-cheat guarantee -- the FOR UPDATE SKIP
// LOCKED matchmaking claim, the server-enforced round deadline, the
// opponent-round-visible-only-once-closed rule, the idempotent (duel_id,
// round_index, user_id) primary key -- is reproduced exactly.
package duel

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	RoundCount   = 5
	RoundSeconds = 30
	MinYear      = 1970
	MaxYear      = 2025
)

var (
	ErrProRequired    = errors.New("pro subscription required for duels")
	ErrNotFound       = errors.New("duel not found")
	ErrNotParticipant = errors.New("you are not in this duel")
	ErrNotActive      = errors.New("this duel is not active")
	ErrRoundClosed    = errors.New("that round has already closed")
	ErrTimeUp         = errors.New("time is up for this round")
	ErrInvalidRange   = errors.New("pick a range between 1970 and 2025")
	ErrNotEnoughItems = errors.New("not enough published items for a duel")
)

type Service struct {
	pool   *pgxpool.Pool
	hasPro func(ctx context.Context, userID string) (bool, error)
	hub    *hub
}

func NewService(pool *pgxpool.Pool, hasPro func(ctx context.Context, userID string) (bool, error)) *Service {
	return &Service{pool: pool, hasPro: hasPro, hub: newHub()}
}

// JoinDuel ports public.join_duel.
func (s *Service) JoinDuel(ctx context.Context, userID string) (State, error) {
	if s.hasPro != nil {
		pro, err := s.hasPro(ctx, userID)
		if err != nil {
			return State{}, err
		}
		if !pro {
			return State{}, ErrProRequired
		}
	}

	var existingID string
	err := s.pool.QueryRow(ctx, `
		select id::text from public.duels
		where (player_one = $1 or player_two = $1) and status in ('waiting', 'active')
		order by created_at desc limit 1
	`, userID).Scan(&existingID)
	if err == nil {
		return s.DuelState(ctx, userID, existingID)
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return State{}, err
	}

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return State{}, err
	}
	defer tx.Rollback(ctx)

	var claimedID string
	err = tx.QueryRow(ctx, `
		with candidate as (
			select id from public.duels
			where status = 'waiting' and player_two is null and player_one <> $1
			  and created_at > now() - interval '3 minutes'
			order by created_at limit 1 for update skip locked
		)
		update public.duels d
		set player_two = $1, status = 'active', round_deadline = now() + interval '30 seconds'
		from candidate c where d.id = c.id
		returning d.id::text
	`, userID).Scan(&claimedID)

	if err == nil {
		if err := tx.Commit(ctx); err != nil {
			return State{}, err
		}
		return s.DuelState(ctx, userID, claimedID)
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return State{}, err
	}

	rows, err := tx.Query(ctx, `select id::text from public.items where status = 'published' order by random() limit 5`)
	if err != nil {
		return State{}, err
	}
	var itemIDs []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			rows.Close()
			return State{}, err
		}
		itemIDs = append(itemIDs, id)
	}
	rows.Close()
	if len(itemIDs) < 5 {
		return State{}, ErrNotEnoughItems
	}

	var newID string
	if err := tx.QueryRow(ctx,
		`insert into public.duels (player_one, item_ids) values ($1, $2) returning id::text`,
		userID, itemIDs,
	).Scan(&newID); err != nil {
		return State{}, err
	}

	if err := tx.Commit(ctx); err != nil {
		return State{}, err
	}
	return s.DuelState(ctx, userID, newID)
}

type duelRow struct {
	ID            string
	PlayerOne     string
	PlayerTwo     *string
	ItemIDs       []string
	RoundCount    int
	CurrentRound  int
	Status        string
	RoundDeadline *time.Time
	ScoreOne      int
	ScoreTwo      int
	Winner        *string
}

func (s *Service) loadDuel(ctx context.Context, q queryer, duelID string) (duelRow, error) {
	var d duelRow
	err := q.QueryRow(ctx, `
		select id::text, player_one::text, player_two::text, item_ids::text[], round_count, current_round,
		       status, round_deadline, score_one, score_two, winner::text
		from public.duels where id = $1
	`, duelID).Scan(&d.ID, &d.PlayerOne, &d.PlayerTwo, &d.ItemIDs, &d.RoundCount, &d.CurrentRound,
		&d.Status, &d.RoundDeadline, &d.ScoreOne, &d.ScoreTwo, &d.Winner)
	if errors.Is(err, pgx.ErrNoRows) {
		return duelRow{}, ErrNotFound
	}
	return d, err
}

// queryer is the read-only subset both *pgxpool.Pool and pgx.Tx satisfy, so
// buildState can run either against the pool directly or inside a caller's
// transaction (submit/resolve-timeout need the latter for row locking).
type queryer interface {
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
}

func (s *Service) DuelState(ctx context.Context, userID, duelID string) (State, error) {
	return s.buildState(ctx, s.pool, userID, duelID)
}

func (s *Service) buildState(ctx context.Context, q queryer, userID, duelID string) (State, error) {
	d, err := s.loadDuel(ctx, q, duelID)
	if err != nil {
		return State{}, err
	}
	if userID != d.PlayerOne && (d.PlayerTwo == nil || userID != *d.PlayerTwo) {
		return State{}, ErrNotParticipant
	}

	state := State{
		DuelID: d.ID, Status: d.Status, You: userID,
		IsPlayerOne: d.PlayerOne == userID, RoundCount: d.RoundCount,
		CurrentRound: d.CurrentRound, RoundDeadline: d.RoundDeadline, Winner: d.Winner,
	}
	if d.PlayerOne == userID {
		state.Opponent, state.YourScore, state.OpponentScore = d.PlayerTwo, d.ScoreOne, d.ScoreTwo
	} else {
		p1 := d.PlayerOne
		state.Opponent, state.YourScore, state.OpponentScore = &p1, d.ScoreTwo, d.ScoreOne
	}

	if d.Status == "active" && d.CurrentRound < d.RoundCount && d.CurrentRound < len(d.ItemIDs) {
		itemID := d.ItemIDs[d.CurrentRound]
		var rv RoundView
		var answered bool
		err := q.QueryRow(ctx, `select name, blurb, image_path, attribution from public.items where id = $1`, itemID).
			Scan(&rv.Name, &rv.Blurb, &rv.ImagePath, &rv.Attribution)
		if err == nil {
			_ = q.QueryRow(ctx,
				`select exists(select 1 from public.duel_rounds where duel_id = $1 and round_index = $2 and user_id = $3)`,
				duelID, d.CurrentRound, userID,
			).Scan(&answered)
			rv.RoundIndex, rv.ItemID, rv.Answered = d.CurrentRound, itemID, answered
			state.Round = &rv
		}
	}

	rows, err := q.Query(ctx, `
		select r.round_index, r.user_id::text, r.start_year, r.end_year, r.target_year,
		       r.score, r.bust, r.bullseye, r.timed_out, i.name
		from public.duel_rounds r
		join public.duels d on d.id = r.duel_id
		join public.items i on i.id = d.item_ids[r.round_index + 1]
		where r.duel_id = $1 and (r.user_id = $2 or r.round_index < $3)
		order by r.round_index
	`, duelID, userID, d.CurrentRound)
	if err != nil {
		return State{}, err
	}
	defer rows.Close()

	state.Rounds = []RoundEntry{}
	for rows.Next() {
		var re RoundEntry
		if err := rows.Scan(&re.RoundIndex, &re.UserID, &re.StartYear, &re.EndYear, &re.TargetYear,
			&re.Score, &re.Bust, &re.Bullseye, &re.TimedOut, &re.ItemName); err != nil {
			return State{}, err
		}
		state.Rounds = append(state.Rounds, re)
	}

	return state, nil
}
