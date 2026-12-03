// Package game ports the solo game loop (daily/arcade/survival) that used
// to live in Postgres security-definer functions (start_session,
// submit_guess, session_state, score_range, request_hint,
// record_daily_completion) into Go. The anti-cheat guarantees that were
// DB-level (SELECT ... FOR UPDATE, the one-daily-per-user unique index, the
// (session_id, round_index) append-only primary key) are unchanged -- only
// the "who's allowed to call this" checks moved from RLS into Go.
package game

import "math"

const (
	MinYear = 1970
	MaxYear = 2025

	DailyRoundCount    = 5
	ArcadeRoundCount   = 10
	SurvivalRoundCount = 40

	SurvivalStartWidth = 20
	SurvivalWidthStep  = 2
	SurvivalMinWidth   = 1
)

// ScoreRange mirrors public.score_range exactly: 5000 * e^(-(width)/11.5),
// rounded, zero outside the range. width is end-start (not width+1). It's
// the single scoring formula shared by solo sessions and duels.
func ScoreRange(start, end, target int) (score int, bust, bullseye bool) {
	bust = target < start || target > end
	if bust {
		return 0, true, false
	}
	width := float64(end - start)
	score = int(math.Round(5000 * math.Exp(-width/11.5)))
	bullseye = start == end
	return score, false, bullseye
}
