package duel

import "time"

// JSON tags are snake_case to match src/lib/game/types.ts's DuelState.

type State struct {
	DuelID        string       `json:"duel_id"`
	Status        string       `json:"status"`
	You           string       `json:"you"`
	Opponent      *string      `json:"opponent"`
	IsPlayerOne   bool         `json:"is_player_one"`
	RoundCount    int          `json:"round_count"`
	CurrentRound  int          `json:"current_round"`
	RoundDeadline *time.Time   `json:"round_deadline"`
	YourScore     int          `json:"your_score"`
	OpponentScore int          `json:"opponent_score"`
	Winner        *string      `json:"winner"`
	Round         *RoundView   `json:"round"`
	Rounds        []RoundEntry `json:"rounds"`
}

type RoundView struct {
	RoundIndex  int     `json:"round_index"`
	ItemID      string  `json:"item_id"`
	Name        string  `json:"name"`
	Blurb       *string `json:"blurb"`
	ImagePath   string  `json:"image_path"`
	Attribution *string `json:"attribution"`
	Answered    bool    `json:"answered"`
}

type RoundEntry struct {
	RoundIndex int    `json:"round_index"`
	UserID     string `json:"user_id"`
	StartYear  *int   `json:"start_year"`
	EndYear    *int   `json:"end_year"`
	TargetYear int    `json:"target_year"`
	Score      int    `json:"score"`
	Bust       bool   `json:"bust"`
	Bullseye   bool   `json:"bullseye"`
	TimedOut   bool   `json:"timed_out"`
	ItemName   string `json:"item_name"`
}

type GuessResponse struct {
	TargetYear int   `json:"target_year"`
	Score      int   `json:"score"`
	Bust       bool  `json:"bust"`
	Bullseye   bool  `json:"bullseye"`
	Duel       State `json:"duel"`
}
