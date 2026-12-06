-- DPL LIVE Season 2 Database Schema
-- Exactly 4 teams fixed, 9 playing + 1 reserve per team, 8-wicket all-out
-- Zero default players - admin must manually register all 40 players

CREATE TYPE team_role AS ENUM ('batsman', 'bowler', 'allrounder', 'wicketkeeper');
CREATE TYPE match_status AS ENUM ('upcoming', 'live', 'completed');
CREATE TYPE tournament_status AS ENUM ('upcoming', 'active', 'completed');
CREATE TYPE event_type AS ENUM ('dot', 'one', 'two', 'three', 'four', 'six', 'wide', 'no_ball', 'bye', 'leg_bye', 'penalty', 'dead_ball', 'gully_chance', 'strike_swap', 'wicket', 'over_complete', 'innings_break', 'fifty', 'hundred', 'match_won', 'final_champion');
CREATE TYPE dismissal_type AS ENUM ('simple_out', 'run_out', 'gully_out');

CREATE TABLE profiles (
  id UUID REFERENCES auth.users ON DELETE CASCADE PRIMARY KEY,
  role TEXT NOT NULL DEFAULT 'admin' CHECK (role IN ('admin', 'viewer')),
  avatar_url TEXT,
  initials TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE tournaments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  logo_url TEXT,
  season TEXT NOT NULL DEFAULT '2026',
  overs_per_innings INTEGER NOT NULL DEFAULT 20,
  match_format TEXT DEFAULT 'limited_overs',
  start_date DATE,
  end_date DATE,
  description TEXT,
  points_config JSONB NOT NULL DEFAULT '{"win": 2, "loss": 0, "tie": 1, "no_result": 1}'::jsonb,
  all_out_wickets INTEGER NOT NULL DEFAULT 8 CHECK (all_out_wickets = 8),
  bowler_max_overs INTEGER NOT NULL DEFAULT 4,
  league_confirmed BOOLEAN NOT NULL DEFAULT false,
  status tournament_status DEFAULT 'upcoming',
  -- Tournament dates (DPL Season 2: 18-20 December 2026)
  CONSTRAINT valid_dates CHECK (start_date IS NULL OR end_date IS NULL OR start_date <= end_date),
  created_by UUID REFERENCES auth.users ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE teams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  short_name TEXT NOT NULL UNIQUE CHECK (short_name IN ('RCB', 'KKR', 'RR', 'PMW')),
  full_name TEXT NOT NULL,
  sponsor TEXT,
  description TEXT,
  logo_url TEXT,
  accent_color TEXT DEFAULT '#FF6B35',
  tournament_id UUID REFERENCES tournaments ON DELETE CASCADE NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Team-limit enforcement (trigger-based; PostgreSQL CHECK cannot contain subqueries)
CREATE OR REPLACE FUNCTION public.enforce_team_limits()
RETURNS TRIGGER AS $fn$
DECLARE
  v_team_count INTEGER;
  v_player_count INTEGER;
BEGIN
  IF TG_TABLE_NAME = 'teams' THEN
    SELECT count(*) INTO v_team_count FROM teams WHERE tournament_id = COALESCE(NEW.tournament_id, OLD.tournament_id);
    IF v_team_count > 4 THEN
      RAISE EXCEPTION 'Maximum 4 teams per tournament';
    END IF;
  END IF;

  IF TG_TABLE_NAME = 'team_players' THEN
    SELECT count(*) INTO v_player_count FROM team_players WHERE team_id = NEW.team_id;
    IF v_player_count > 10 THEN
      RAISE EXCEPTION 'Maximum 10 players per team (9 playing + 1 reserve)';
    END IF;
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$fn$ LANGUAGE plpgsql;

CREATE TRIGGER trg_team_limits_teams
AFTER INSERT OR UPDATE ON teams
FOR EACH ROW EXECUTE FUNCTION public.enforce_team_limits();

CREATE TRIGGER trg_team_limits_players
AFTER INSERT OR UPDATE ON team_players
FOR EACH ROW EXECUTE FUNCTION public.enforce_team_limits();

CREATE TABLE players (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name TEXT NOT NULL,
  role team_role NOT NULL DEFAULT 'batsman',
  jersey_number INTEGER CHECK (jersey_number BETWEEN 1 AND 99),
  photo_url TEXT,
  initials TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE team_players (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID REFERENCES teams ON DELETE CASCADE NOT NULL,
  player_id UUID REFERENCES players ON DELETE CASCADE NOT NULL,
  position INTEGER NOT NULL CHECK (position BETWEEN 1 AND 10),
  is_playing BOOLEAN DEFAULT false,
  is_substitute BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE (team_id, player_id)
);

CREATE TABLE matches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID REFERENCES tournaments ON DELETE CASCADE NOT NULL,
  match_number INTEGER NOT NULL,
  status match_status DEFAULT 'upcoming',
  match_type TEXT NOT NULL DEFAULT 'league' CHECK (match_type IN ('league', 'qualifier1', 'eliminator', 'qualifier2', 'final')),
  date DATE,
  time TIME,
  venue TEXT,
  toss_winner UUID REFERENCES teams,
  toss_decision TEXT CHECK (toss_decision IN ('bat_first', 'bowl_first')),
  first_innings_total INTEGER,
  second_innings_total INTEGER,
  result TEXT,
  winner UUID REFERENCES teams,
  margin_type TEXT CHECK (margin_type IN ('runs', 'wickets')),
  margin_value INTEGER,
  player_of_match UUID REFERENCES players,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE match_teams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID REFERENCES matches ON DELETE CASCADE NOT NULL,
  team_id UUID REFERENCES teams ON DELETE CASCADE NOT NULL,
  playing_9 JSONB DEFAULT '[]'::jsonb,
  substitute_id UUID REFERENCES players,
  batting_first BOOLEAN DEFAULT true,
  declared BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE (match_id, team_id)
);

CREATE TABLE innings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID REFERENCES matches ON DELETE CASCADE NOT NULL,
  inning_number INTEGER NOT NULL CHECK (inning_number IN (1, 2)),
  batting_team_id UUID REFERENCES teams,
  bowling_team_id UUID REFERENCES teams,
  overs_bowled INTEGER DEFAULT 0,
  legal_balls INTEGER DEFAULT 0,
  wickets_fall INTEGER DEFAULT 0,
  total_runs INTEGER DEFAULT 0,
  target INTEGER,
  declared BOOLEAN DEFAULT false,
  -- Live match state (restored on refresh/reconnect, reversed on undo)
  striker_id UUID REFERENCES players,
  non_striker_id UUID REFERENCES players,
  current_bowler_id UUID REFERENCES players,
  extras_total INTEGER DEFAULT 0,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE batting (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  innings_id UUID REFERENCES innings ON DELETE CASCADE NOT NULL,
  player_id UUID REFERENCES players,
  runs INTEGER DEFAULT 0,
  balls INTEGER DEFAULT 0,
  fours INTEGER DEFAULT 0,
  sixes INTEGER DEFAULT 0,
  is_striker BOOLEAN DEFAULT true,
  is_out BOOLEAN NOT NULL DEFAULT false,
  dismissal_type dismissal_type,
  minutes INTEGER DEFAULT 0,
  strike_rate DECIMAL(5,2) GENERATED ALWAYS AS (
    CASE WHEN balls > 0 THEN ROUND((runs::numeric / balls) * 100, 2) ELSE 0 END
  ) STORED,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE (innings_id, player_id)
);

CREATE TABLE bowling (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  innings_id UUID REFERENCES innings ON DELETE CASCADE NOT NULL,
  bowler_id UUID REFERENCES players,
  legal_balls INTEGER DEFAULT 0,
  maidens INTEGER DEFAULT 0,
  runs_conceded INTEGER DEFAULT 0,
  wickets INTEGER DEFAULT 0,
  dot_balls INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE (innings_id, bowler_id)
);

CREATE TABLE ball_by_ball (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  innings_id UUID REFERENCES innings ON DELETE CASCADE NOT NULL,
  over_number INTEGER NOT NULL CHECK (over_number >= 1),
  ball_number INTEGER NOT NULL CHECK (ball_number BETWEEN 1 AND 6),
  batsman_id UUID REFERENCES players,
  non_striker_id UUID REFERENCES players,
  bowler_id UUID REFERENCES players,
  runs_scored JSONB DEFAULT '{"legal_balls": 0, "wides": 0, "no_balls": 0, "byes": 0, "leg_byes": 0, "penalty": 0, "extras": 0}'::jsonb,
  batsman_scored_runs INTEGER DEFAULT 0,
  boundary_flag BOOLEAN DEFAULT false,
  dismissal_flag BOOLEAN DEFAULT false,
  dismissal_type dismissal_type,
  fielder_involved UUID REFERENCES players,
  strike_rotated BOOLEAN DEFAULT false,
  over_complete BOOLEAN DEFAULT false,
  all_out BOOLEAN DEFAULT false,
  event_type event_type DEFAULT 'dot',
  idempotency_key UUID UNIQUE,
  created_at TIMESTAMPTZ DEFAULT now(),
  version INTEGER DEFAULT 1
);

CREATE TABLE gully_chances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ball_by_ball_id UUID REFERENCES ball_by_ball ON DELETE CASCADE,
  batter_id UUID REFERENCES players,
  chance_number INTEGER NOT NULL CHECK (chance_number BETWEEN 1 AND 3),
  is_out BOOLEAN DEFAULT false,
  registered_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE substitutions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID REFERENCES matches ON DELETE CASCADE NOT NULL,
  team_id UUID REFERENCES teams ON DELETE CASCADE NOT NULL,
  player_out_id UUID REFERENCES players,
  player_in_id UUID REFERENCES players,
  over_number INTEGER,
  ball_number INTEGER,
  registered_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE extras (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  innings_id UUID REFERENCES innings ON DELETE CASCADE NOT NULL,
  kind TEXT NOT NULL,
  count INTEGER DEFAULT 1,
  described TEXT,
  added_runs INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE points_table (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID REFERENCES tournaments ON DELETE CASCADE NOT NULL,
  team_id UUID REFERENCES teams ON DELETE CASCADE NOT NULL,
  matches_played INTEGER DEFAULT 0,
  won INTEGER DEFAULT 0,
  lost INTEGER DEFAULT 0,
  tied INTEGER DEFAULT 0,
  no_result INTEGER DEFAULT 0,
  points INTEGER DEFAULT 0,
  nrr NUMERIC(6,3) DEFAULT 0,
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE tournament_stats (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID REFERENCES tournaments ON DELETE CASCADE NOT NULL,
  stat_type TEXT NOT NULL,
  player_id UUID REFERENCES players,
  value INTEGER DEFAULT 0,
  season TEXT DEFAULT '2026',
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE announcements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID REFERENCES tournaments ON DELETE CASCADE NOT NULL,
  title TEXT NOT NULL,
  body TEXT,
  type TEXT DEFAULT 'info',
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT now(),
  expires_at TIMESTAMPTZ
);

CREATE TABLE sponsors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID REFERENCES tournaments ON DELETE CASCADE NOT NULL,
  name TEXT NOT NULL,
  tagline TEXT,
  logo_url TEXT,
  sort_order INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID REFERENCES tournaments ON DELETE SET NULL,
  admin_id UUID REFERENCES auth.users,
  action TEXT NOT NULL,
  target_type TEXT,
  target_id UUID,
  payload_json JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE tournaments ENABLE ROW LEVEL SECURITY;
ALTER TABLE teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE players ENABLE ROW LEVEL SECURITY;
ALTER TABLE team_players ENABLE ROW LEVEL SECURITY;
ALTER TABLE matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE match_teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE innings ENABLE ROW LEVEL SECURITY;
ALTER TABLE batting ENABLE ROW LEVEL SECURITY;
ALTER TABLE bowling ENABLE ROW LEVEL SECURITY;
ALTER TABLE ball_by_ball ENABLE ROW LEVEL SECURITY;
ALTER TABLE extras ENABLE ROW LEVEL SECURITY;
ALTER TABLE gully_chances ENABLE ROW LEVEL SECURITY;
ALTER TABLE substitutions ENABLE ROW LEVEL SECURITY;
ALTER TABLE points_table ENABLE ROW LEVEL SECURITY;
ALTER TABLE tournament_stats ENABLE ROW LEVEL SECURITY;
ALTER TABLE announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE sponsors ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
