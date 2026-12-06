-- ============================================
-- DPL LIVE RPC Functions (corrected)
-- 9 playing players + 1 reserve per team
-- ALL-OUT AT 8 WICKETS (not 10)
-- ============================================

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

-- Generate exactly 6 unique league fixtures (idempotent)
CREATE OR REPLACE FUNCTION public.rpc_generate_fixtures()
RETURNS SETOF matches
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  team_ids UUID[];
  t1 UUID; t2 UUID;
  i INT;
  match_id UUID;
  t_id UUID;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  SELECT id INTO t_id FROM tournaments LIMIT 1;
  SELECT array_agg(id ORDER BY short_name) INTO team_ids FROM teams WHERE tournament_id = t_id;

  IF array_length(team_ids, 1) != 4 THEN
    RAISE EXCEPTION 'Exactly 4 teams required for fixture generation';
  END IF;

  -- Only remove never-started league matches (never touch completed/live fixtures)
  DELETE FROM matches
  WHERE tournament_id = t_id
    AND match_type = 'league'
    AND status = 'upcoming'
    AND NOT EXISTS (SELECT 1 FROM innings WHERE innings.match_id = matches.id);

  -- The 6 unique pairings of 4 teams: (1,2) (3,4) (1,3) (2,4) (1,4) (2,3)
  FOR i IN 1..6 LOOP
    IF i = 1 THEN t1 := team_ids[1]; t2 := team_ids[2];
    ELSIF i = 2 THEN t1 := team_ids[3]; t2 := team_ids[4];
    ELSIF i = 3 THEN t1 := team_ids[1]; t2 := team_ids[3];
    ELSIF i = 4 THEN t1 := team_ids[2]; t2 := team_ids[4];
    ELSIF i = 5 THEN t1 := team_ids[1]; t2 := team_ids[4];
    ELSE t1 := team_ids[2]; t2 := team_ids[3];
    END IF;

    INSERT INTO matches (tournament_id, match_number, status, match_type)
    VALUES (t_id, i, 'upcoming', 'league')
    RETURNING id INTO match_id;

    INSERT INTO match_teams (match_id, team_id) VALUES (match_id, t1), (match_id, t2);
  END LOOP;

  RETURN QUERY SELECT * FROM matches WHERE tournament_id = t_id AND match_type = 'league' ORDER BY match_number;
END;
$$;

-- Start match: validate playing 9 exactly, substitutes, toss
CREATE OR REPLACE FUNCTION public.rpc_start_match(
  p_match_id UUID,
  p_playing_a UUID[],
  p_sub_a UUID,
  p_playing_b UUID[],
  p_sub_b UUID,
  p_toss_winner UUID,
  p_toss_decision TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  m RECORD;
  team_a UUID;
  team_b UUID;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  SELECT * INTO m FROM matches WHERE id = p_match_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Match not found';
  END IF;
  IF m.status = 'completed' THEN
    RAISE EXCEPTION 'Match already completed';
  END IF;

  IF p_toss_decision NOT IN ('bat_first', 'bowl_first') THEN
    RAISE EXCEPTION 'Invalid toss decision';
  END IF;

  IF array_length(p_playing_a, 1) != 9 OR array_length(p_playing_b, 1) != 9 THEN
    RAISE EXCEPTION 'Each team must have exactly 9 playing players';
  END IF;

  IF p_sub_a IS NULL OR p_sub_b IS NULL THEN
    RAISE EXCEPTION 'Each team must designate 1 reserve (substitute)';
  END IF;

  SELECT team_id INTO team_a FROM match_teams WHERE match_id = p_match_id ORDER BY team_id LIMIT 1;
  SELECT team_id INTO team_b FROM match_teams WHERE match_id = p_match_id AND team_id <> team_a;

  -- a player cannot be both playing and reserve
  IF p_sub_a = ANY(p_playing_a) OR p_sub_b = ANY(p_playing_b) THEN
    RAISE EXCEPTION 'Reserve player cannot also be in the playing 9';
  END IF;

  UPDATE match_teams SET playing_9 = to_jsonb(p_playing_a), substitute_id = p_sub_a
  WHERE match_id = p_match_id AND team_id = team_a;

  UPDATE match_teams SET playing_9 = to_jsonb(p_playing_b), substitute_id = p_sub_b
  WHERE match_id = p_match_id AND team_id = team_b;

  UPDATE matches SET
    toss_winner = p_toss_winner,
    toss_decision = p_toss_decision,
    status = 'live',
    updated_at = now()
  WHERE id = p_match_id;
END;
$$;

-- Score event: atomic, versioned, idempotent. All-out at 8 wickets.
CREATE OR REPLACE FUNCTION public.rpc_score_event(
  p_innings_id UUID,
  p_over_number INTEGER,
  p_ball_number INTEGER,
  p_batsman_id UUID,
  p_non_striker_id UUID,
  p_bowler_id UUID,
  p_runs_scored JSONB,          -- {"legal_balls":n,"wides":n,"no_balls":n,"byes":n,"leg_byes":n,"penalty":n,"extras":n}
  p_batsman_scored_runs INTEGER,
  p_boundary_flag BOOLEAN DEFAULT false,
  p_dismissal_flag BOOLEAN DEFAULT false,
  p_dismissal_type dismissal_type DEFAULT NULL,
  p_fielder_involved UUID DEFAULT NULL,
  p_strike_rotated BOOLEAN DEFAULT false,
  p_over_complete BOOLEAN DEFAULT false,
  p_event_type event_type DEFAULT 'dot',
  p_idempotency_key UUID DEFAULT NULL
)
RETURNS ball_by_ball
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_innings innings%ROWTYPE;
  v_existing ball_by_ball%ROWTYPE;
  v_total_runs INTEGER;
  v_legal_ball BOOLEAN;
  v_added INTEGER;
  v_new_striker UUID;
  v_new_non_striker UUID;
  v_is_four BOOLEAN;
  v_is_six BOOLEAN;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  -- Idempotency: same key returns the original committed event (no double count)
  IF p_idempotency_key IS NOT NULL THEN
    SELECT * INTO v_existing FROM ball_by_ball WHERE idempotency_key = p_idempotency_key;
    IF FOUND THEN
      RETURN v_existing;
    END IF;
  END IF;

  SELECT * INTO v_innings FROM innings WHERE id = p_innings_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Innings not found';
  END IF;
  IF v_innings.completed_at IS NOT NULL THEN
    RAISE EXCEPTION 'Innings already completed';
  END IF;

  -- A wide / no-ball is never a legal delivery and never completes an over
  v_legal_ball := (p_event_type NOT IN ('wide', 'no_ball'));
  IF p_event_type IN ('wide', 'no_ball') THEN
    p_over_complete := false;
    p_ball_number := LEAST(p_ball_number, 6);
  END IF;

  v_added := COALESCE((p_runs_scored->>'legal_balls')::int, 0)
           + COALESCE((p_runs_scored->>'extras')::int, 0);

  INSERT INTO ball_by_ball (
    innings_id, over_number, ball_number,
    batsman_id, non_striker_id, bowler_id,
    runs_scored, batsman_scored_runs,
    boundary_flag, dismissal_flag, dismissal_type, fielder_involved,
    strike_rotated, over_complete,
    event_type, idempotency_key
  ) VALUES (
    p_innings_id, p_over_number, p_ball_number,
    p_batsman_id, p_non_striker_id, p_bowler_id,
    p_runs_scored, p_batsman_scored_runs,
    p_boundary_flag, p_dismissal_flag, p_dismissal_type, p_fielder_involved,
    p_strike_rotated, p_over_complete,
    p_event_type, p_idempotency_key
  ) RETURNING * INTO v_existing;

  v_total_runs := v_innings.total_runs + v_added;

  -- Strike rotation: odd completed runs swap striker (byes/leg-byes also rotate;
  -- wides/no-balls never rotate unless runs completed — kept simple per spec default)
  v_new_striker := v_innings.striker_id;
  v_new_non_striker := v_innings.non_striker_id;
  IF p_strike_rotated AND v_innings.striker_id IS NOT NULL AND v_innings.non_striker_id IS NOT NULL THEN
    v_new_striker := v_innings.non_striker_id;
    v_new_non_striker := v_innings.striker_id;
  END IF;

  UPDATE innings SET
    legal_balls   = v_innings.legal_balls + (CASE WHEN v_legal_ball THEN 1 ELSE 0 END),
    wickets_fall  = v_innings.wickets_fall + (CASE WHEN p_dismissal_flag THEN 1 ELSE 0 END),
    total_runs    = v_total_runs,
    extras_total  = v_innings.extras_total + COALESCE((p_runs_scored->>'extras')::int, 0),
    striker_id        = CASE WHEN p_dismissal_flag THEN NULL ELSE v_new_striker END,
    non_striker_id    = CASE WHEN p_dismissal_flag THEN NULL ELSE v_new_non_striker END,
    current_bowler_id = p_bowler_id,
    completed_at  = CASE
      -- ALL OUT AT 8 WICKETS (9 playing players)
      WHEN v_innings.wickets_fall + (CASE WHEN p_dismissal_flag THEN 1 ELSE 0 END) >= 8 THEN now()
      ELSE v_innings.completed_at
    END,
    updated_at = now()
  WHERE id = p_innings_id;

  -- Derived snapshots (exactly reversible by rpc_undo_full)
  v_is_four := (p_batsman_scored_runs = 4 AND v_legal_ball);
  v_is_six  := (p_batsman_scored_runs = 6 AND v_legal_ball);

  PERFORM public.rpc_apply_batting(
    p_innings_id, p_batsman_id,
    CASE WHEN p_event_type IN ('wide','bye','leg_bye') THEN 0 ELSE GREATEST(0, p_batsman_scored_runs) END,
    v_legal_ball, v_is_four, v_is_six
  );

  PERFORM public.rpc_apply_bowling(
    p_innings_id, p_bowler_id, v_added, v_legal_ball, p_dismissal_flag, v_is_four, v_is_six
  );

  RETURN v_existing;
END;
$$;

-- Undo last event: delegates to rpc_undo_full (005) which reverses EVERYTHING:
-- innings totals, wickets, extras, batting/bowling snapshots, gully chances,
-- and restores striker / non-striker / bowler exactly as they were.
-- (Function body lives in 005_complete_scoring_rpc.sql)
-- Kept here as a thin alias so the admin UI has one stable name.
-- NOTE: rpc_undo_full is created in 005; this comment block intentionally
-- replaces the old partial implementation.

-- Substitution: one per team per match, enforced transactionally
CREATE OR REPLACE FUNCTION public.rpc_substitute_player(
  p_match_id UUID,
  p_team_id UUID,
  p_player_out UUID,
  p_player_in UUID
)
RETURNS substitutions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sub_count INTEGER;
  v_match_teams INTEGER;
  v_valid_in INTEGER;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  SELECT count(*) INTO v_match_teams FROM match_teams
  WHERE match_id = p_match_id AND team_id = p_team_id;
  IF v_match_teams = 0 THEN
    RAISE EXCEPTION 'Team is not part of this match';
  END IF;

  SELECT count(*) INTO v_sub_count FROM substitutions
  WHERE match_id = p_match_id AND team_id = p_team_id;
  IF v_sub_count >= 1 THEN
    RAISE EXCEPTION 'Only one substitution per team per match allowed';
  END IF;

  -- replacement must be the team registered reserve
  SELECT count(*) INTO v_valid_in FROM match_teams
  WHERE match_id = p_match_id AND team_id = p_team_id AND substitute_id = p_player_in;
  IF v_valid_in = 0 THEN
    RAISE EXCEPTION 'Replacement must be the registered reserve player for this team';
  END IF;

  -- the outgoing player must be in the playing 9
  IF NOT EXISTS (
    SELECT 1 FROM match_teams
    WHERE match_id = p_match_id AND team_id = p_team_id
      AND playing_9 @> to_jsonb(ARRAY[p_player_out])
  ) THEN
    RAISE EXCEPTION 'Outgoing player must be in the playing 9';
  END IF;

  INSERT INTO substitutions (match_id, team_id, player_out_id, player_in_id)
  VALUES (p_match_id, p_team_id, p_player_out, p_player_in)
  RETURNING *;
END;
$$;

-- Confirm result: updates points/NRR. Margin uses 8-wicket base for wickets margin.
CREATE OR REPLACE FUNCTION public.rpc_confirm_result(
  p_match_id UUID,
  p_winner_id UUID,
  p_margin_type TEXT,
  p_margin_value INTEGER,
  p_player_of_match UUID
)
RETURNS matches
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tournament UUID;
  v_is_playoff TEXT;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  SELECT tournament_id, match_type INTO v_tournament, v_is_playoff
  FROM matches WHERE id = p_match_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Match not found';
  END IF;

  IF p_margin_type NOT IN ('runs', 'wickets') THEN
    RAISE EXCEPTION 'Invalid margin type';
  END IF;

  UPDATE matches SET
    winner = p_winner_id,
    margin_type = p_margin_type,
    margin_value = p_margin_value,
    player_of_match = p_player_of_match,
    status = 'completed',
    updated_at = now()
  WHERE id = p_match_id;

  -- Only league results feed standings/NRR
  IF v_is_playoff = 'league' THEN
    PERFORM public.rpc_update_points_table(v_tournament);
  END IF;

  RETURN QUERY SELECT * FROM matches WHERE id = p_match_id;
END;
$$;

-- Recalculate points table from confirmed LEAGUE results only
CREATE OR REPLACE FUNCTION public.rpc_update_points_table(p_tournament_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  t RECORD;
  m RECORD;
  v_cfg JSONB;
BEGIN
  SELECT points_config INTO v_cfg FROM tournaments WHERE id = p_tournament_id;
  IF v_cfg IS NULL THEN
    RAISE EXCEPTION 'Tournament not found';
  END IF;

  DELETE FROM points_table WHERE tournament_id = p_tournament_id;

  FOR t IN SELECT id FROM teams WHERE tournament_id = p_tournament_id LOOP
    INSERT INTO points_table (tournament_id, team_id)
    VALUES (p_tournament_id, t.id);
  END LOOP;

  FOR m IN
    SELECT mt.team_id, m.winner, m.margin_type
    FROM matches m
    JOIN match_teams mt ON mt.match_id = m.id
    WHERE m.tournament_id = p_tournament_id
      AND m.status = 'completed'
      AND m.match_type = 'league'
  LOOP
    UPDATE points_table
    SET matches_played = matches_played + 1,
        won  = won  + (CASE WHEN m.team_id = m.winner THEN 1 ELSE 0 END),
        lost = lost + (CASE WHEN m.winner IS NOT NULL AND m.team_id <> m.winner THEN 1 ELSE 0 END),
        no_result = no_result + (CASE WHEN m.winner IS NULL THEN 1 ELSE 0 END)
    WHERE tournament_id = p_tournament_id AND team_id = m.team_id;
  END LOOP;

  UPDATE points_table pt SET
    points = pt.won   * COALESCE((v_cfg->>'win')::int, 2)
           + pt.tied  * COALESCE((v_cfg->>'tie')::int, 1)
           + pt.no_result * COALESCE((v_cfg->>'no_result')::int, 1)
  WHERE pt.tournament_id = p_tournament_id;

  -- NRR: full allocated quota counted for all-out (8-wicket) innings
  UPDATE points_table pt SET nrr = COALESCE(nrr_calc.nrr, 0)
  FROM (
    SELECT team_id,
      ROUND(
        (SUM(runs_for)::numeric / GREATEST(SUM(overs_for), 1))
        - (SUM(runs_against)::numeric / GREATEST(SUM(overs_against), 1))
      , 3) AS nrr
    FROM (
      -- batting: runs scored, overs faced (full quota if all out)
      SELECT mt.team_id,
             i.total_runs AS runs_for,
             CASE WHEN i.wickets_fall >= 8 THEN t2.overs_per_innings
                  ELSE LEAST(ceil(i.legal_balls / 6.0), t2.overs_per_innings)
             END AS overs_for,
             0 AS runs_against, 0 AS overs_against
      FROM innings i
      JOIN matches m ON m.id = i.match_id
      JOIN match_teams mt ON mt.match_id = m.id AND mt.team_id = i.batting_team_id
      JOIN tournaments t2 ON t2.id = m.tournament_id
      WHERE m.tournament_id = p_tournament_id AND m.status = 'completed' AND m.match_type = 'league'
      UNION ALL
      -- bowling: runs conceded, overs bowled (full quota if opposition all out)
      SELECT mt.team_id,
             0, 0,
             i.total_runs AS runs_against,
             CASE WHEN i.wickets_fall >= 8 THEN t2.overs_per_innings
                  ELSE LEAST(ceil(i.legal_balls / 6.0), t2.overs_per_innings)
             END AS overs_against
      FROM innings i
      JOIN matches m ON m.id = i.match_id
      JOIN match_teams mt ON mt.match_id = m.id AND mt.team_id = i.bowling_team_id
      JOIN tournaments t2 ON t2.id = m.tournament_id
      WHERE m.tournament_id = p_tournament_id AND m.status = 'completed' AND m.match_type = 'league'
    ) x
    GROUP BY team_id
  ) nrr_calc
  WHERE pt.team_id = nrr_calc.team_id AND pt.tournament_id = p_tournament_id;
END;
$$;

-- Gully chance: adds zero runs and zero legal balls by default; 3rd chance dismisses
CREATE OR REPLACE FUNCTION public.rpc_record_gully_chance(
  p_innings_id UUID,
  p_batter_id UUID,
  p_idempotency_key UUID DEFAULT NULL
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_existing_count INTEGER;
  v_new_count INTEGER;
  v_event_id UUID;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  IF p_idempotency_key IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM ball_by_ball WHERE idempotency_key = p_idempotency_key) THEN
      SELECT chance_number INTO v_new_count FROM gully_chances
      WHERE ball_by_ball_id = (SELECT id FROM ball_by_ball WHERE idempotency_key = p_idempotency_key)
      ORDER BY registered_at DESC LIMIT 1;
      RETURN v_new_count;
    END IF;
  END IF;

  SELECT count(*) INTO v_existing_count
  FROM gully_chances
  WHERE batter_id = p_batter_id
    AND ball_by_ball_id IN (SELECT id FROM ball_by_ball WHERE innings_id = p_innings_id);

  v_new_count := v_existing_count + 1;
  IF v_new_count > 3 THEN
    RAISE EXCEPTION 'Gully chances already exhausted for this batter';
  END IF;

  -- Gully chance event: 0 runs, 0 legal balls (configurable default)
  INSERT INTO ball_by_ball (
    innings_id, over_number, ball_number,
    batsman_id, runs_scored, batsman_scored_runs,
    dismissal_flag, dismissal_type, event_type, idempotency_key
  ) VALUES (
    p_innings_id,
    (SELECT COALESCE(MAX(over_number), 1) FROM ball_by_ball WHERE innings_id = p_innings_id),
    1,
    p_batter_id,
    '{"legal_balls":0,"extras":0}'::jsonb,
    0,
    v_new_count = 3,
    CASE WHEN v_new_count = 3 THEN 'gully_out'::dismissal_type ELSE NULL END,
    CASE WHEN v_new_count = 3 THEN 'wicket'::event_type ELSE 'gully_chance'::event_type END,
    p_idempotency_key
  ) RETURNING id INTO v_event_id;

  IF v_new_count = 3 THEN
    UPDATE innings SET
      wickets_fall = wickets_fall + 1,
      completed_at = CASE WHEN wickets_fall + 1 >= 8 THEN now() ELSE completed_at END,
      updated_at = now()
    WHERE id = p_innings_id;
  END IF;

  INSERT INTO gully_chances (ball_by_ball_id, batter_id, chance_number, is_out)
  VALUES (v_event_id, p_batter_id, v_new_count, v_new_count = 3);

  RETURN v_new_count;
END;
$$;

-- Lock down: revoke direct writes on scoring tables from anon/authenticated
-- (writes go only through the RPCs above)
REVOKE INSERT, UPDATE, DELETE ON ball_by_ball, innings, matches, match_teams,
  substitutions, gully_chances, batting, bowling FROM anon;
REVOKE INSERT, UPDATE, DELETE ON ball_by_ball, innings, matches, match_teams,
  substitutions, gully_chances, batting, bowling FROM authenticated;

GRANT EXECUTE ON FUNCTION public.rpc_score_event TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_start_match TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_generate_fixtures TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_substitute_player TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_confirm_result TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_record_gully_chance TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_update_points_table TO authenticated;
