package game

// JSON tags are snake_case to match the existing frontend types
// (src/lib/game/types.ts), which mirrored the old Postgres RPC JSON
// output. Keeping the wire shape unchanged means only the transport layer
// (supabase.rpc -> fetch) needs to change on the frontend, not every
// consuming component.

type SessionState struct {
	SessionID    string         `json:"session_id"`
	Mode         string         `json:"mode"`
	PuzzleDate   *string        `json:"puzzle_date"`
	PuzzleNumber *int           `json:"puzzle_number"`
	EraFilter    *string        `json:"era_filter"`
	RoundCount   int            `json:"round_count"`
	CurrentRound int            `json:"current_round"`
	TotalScore   int            `json:"total_score"`
	MaxWidth     *int           `json:"max_width"`
	Busted       bool           `json:"busted"`
	Completed    bool           `json:"completed"`
	Rounds       []RoundPreview `json:"rounds"`
	Results      []RoundResult  `json:"results"`
}

type RoundPreview struct {
	RoundIndex  int     `json:"round_index"`
	ItemID      string  `json:"item_id"`
	Name        string  `json:"name"`
	Blurb       *string `json:"blurb"`
	ImagePath   string  `json:"image_path"`
	Category    string  `json:"category"`
	Attribution *string `json:"attribution"`
	SourceURL   *string `json:"source_url"`
}

type RoundResult struct {
	RoundIndex  int     `json:"round_index"`
	ItemID      string  `json:"item_id"`
	Name        string  `json:"name"`
	ImagePath   string  `json:"image_path"`
	Attribution *string `json:"attribution"`
	SourceURL   *string `json:"source_url"`
	StartYear   int     `json:"start_year"`
	EndYear     int     `json:"end_year"`
	TargetYear  int     `json:"target_year"`
	Score       int     `json:"score"`
	Bust        bool    `json:"bust"`
	Bullseye    bool    `json:"bullseye"`
	Hinted      bool    `json:"hinted"`
}

type GuessResponse struct {
	TargetYear int          `json:"target_year"`
	Score      int          `json:"score"`
	Bust       bool         `json:"bust"`
	Bullseye   bool         `json:"bullseye"`
	Hinted     bool         `json:"hinted"`
	Item       ItemPreview  `json:"item"`
	Session    SessionState `json:"session"`
}

type ItemPreview struct {
	ID          string  `json:"id"`
	Name        string  `json:"name"`
	Blurb       *string `json:"blurb"`
	ImagePath   string  `json:"image_path"`
	Attribution *string `json:"attribution"`
	SourceURL   *string `json:"source_url"`
}

type HintResponse struct {
	From int `json:"from"`
	To   int `json:"to"`
}

type PlayerStats struct {
	GamesPlayed      int                    `json:"games_played"`
	TotalScore       int                    `json:"total_score"`
	BestScore        int                    `json:"best_score"`
	AverageScore     int                    `json:"average_score"`
	Bullseyes        int                    `json:"bullseyes"`
	Busts            int                    `json:"busts"`
	CurrentStreak    int                    `json:"current_streak"`
	LongestStreak    int                    `json:"longest_streak"`
	RepairableStreak int                    `json:"repairable_streak"`
	RepairCredits    int                    `json:"repair_credits"`
	AccuracyByDecade map[string]DecadeStats `json:"accuracy_by_decade"`
}

type DecadeStats struct {
	Rounds   int `json:"rounds"`
	Hits     int `json:"hits"`
	AvgScore int `json:"avg_score"`
}

type LeaderboardEntry struct {
	UserID      string  `json:"user_id"`
	Username    *string `json:"username"`
	DisplayName string  `json:"display_name"`
	Score       int     `json:"score"`
	Bullseyes   int     `json:"bullseyes"`
	Busts       int     `json:"busts"`
	IsPro       bool    `json:"is_pro"`
	Rank        int     `json:"rank"`
}
