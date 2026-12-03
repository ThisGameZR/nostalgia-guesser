import type { GameMode } from "./constants";

export type RoundInfo = {
  round_index: number;
  item_id: string;
  name: string;
  blurb: string | null;
  image_path: string;
  category: string;
  attribution: string | null;
  source_url: string | null;
};

export type RoundResult = {
  round_index: number;
  item_id: string;
  name: string;
  image_path: string;
  attribution: string | null;
  source_url: string | null;
  start_year: number;
  end_year: number;
  target_year: number;
  score: number;
  bust: boolean;
  bullseye: boolean;
};

export type SessionState = {
  session_id: string;
  mode: GameMode;
  puzzle_date: string | null;
  puzzle_number: number | null;
  era_filter: string | null;
  round_count: number;
  current_round: number;
  total_score: number;
  max_width: number | null;
  busted: boolean;
  completed: boolean;
  rounds: RoundInfo[];
  results: RoundResult[];
};

export type GuessResponse = {
  target_year: number;
  score: number;
  bust: boolean;
  bullseye: boolean;
  item: {
    id: string;
    name: string;
    blurb: string | null;
    image_path: string;
    attribution: string | null;
    source_url: string | null;
  };
  session: SessionState;
};

export type DuelRound = {
  round_index: number;
  user_id: string;
  start_year: number | null;
  end_year: number | null;
  target_year: number;
  score: number;
  bust: boolean;
  bullseye: boolean;
  timed_out: boolean;
  item_name: string;
};

export type DuelState = {
  duel_id: string;
  status: "waiting" | "active" | "complete" | "abandoned";
  you: string;
  opponent: string | null;
  is_player_one: boolean;
  round_count: number;
  current_round: number;
  round_deadline: string | null;
  your_score: number;
  opponent_score: number;
  winner: string | null;
  round: {
    round_index: number;
    item_id: string;
    name: string;
    blurb: string | null;
    image_path: string;
    attribution: string | null;
    answered: boolean;
  } | null;
  rounds: DuelRound[];
};
