-- ============================================================
-- DPL LIVE — Player selection, strike swap, scoring guards
-- Manual selection only: playing 9, openers, next batter,
-- next bowler, strike swap, substitution. All persisted & audited.
-- ============================================================

-- ============ PLAYING 9 SELECTION (manual, never auto) ============
-- Admin selects exactly 9 playing + 1 reserve per team from the 10 registered.
-- Called twice per match (once per team) BEFORE rpc_start_match, or standalone.
CREATE OR REPLACE FUNCTION public.rpc_set_playing9(
  p_match_id UUID,
  p_team_id UUID,
  p_playing UUID[],
  p_reserve UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_valid INTEGER;
  v_dup INTEGER;
  v_match INTEGER;
  v_team_count INTEGER;
  v_innings_started BOOLEAN;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  -- team must belong to this match
  SELECT count(*) INTO v_match FROM match_teams
  WHERE match_id = p_match_id AND team_id = p_team_id;
  IF v_match = 0 THEN
    RAISE EXCEPTION 'Team is not part of this match';
  END IF;

  -- cannot change once the match has innings underway
  SELECT EXISTS(SELECT 1 FROM innings WHERE match_id = p_match_id) INTO v_innings_started;
  IF v_innings_started THEN
    RAISE EXCEPTION 'Cannot change the playing 9 after the match has started';
  END IF;

  IF array_length(p_playing, 1) <> 9 THEN
    RAISE EXCEPTION 'Select exactly 9 playing players (got %)', COALESCE(array_length(p_playing,1),0);
  END IF;

  IF p_reserve IS NULL THEN
    RAISE EXCEPTION 'Select exactly 1 reserve player';
  END IF;

  -- all 10 must be registered members of the team, no duplicates, reserve not in playing
  SELECT count(*) INTO v_valid FROM team_players
  WHERE team_id = p_team_id AND (player_id = ANY(p_playing) OR player_id = p_reserve);
  IF v_valid <> 10 THEN
    RAISE EXCEPTION 'All 10 selected players must be registered members of this team';
  END IF;

  SELECT count(DISTINCT x) INTO v_dup FROM (SELECT unnest(p_playing) AS x) u;
  IF v_dup <> 9 THEN
    RAISE EXCEPTION 'Duplicate players in the playing 9';
  END IF;

  IF p_reserve = ANY(p_playing) THEN
    RAISE EXCEPTION 'Reserve player cannot also be in the playing 9';
  END IF;

  -- persist in match_teams AND mark roles in team_players
  UPDATE match_teams SET
    playing_9 = to_jsonb(p_playing),
    substitute_id = p_reserve
  WHERE match_id = p_match_id AND team_id = p_team_id;

  UPDATE team_players SET is_playing = false, is_substitute = false
  WHERE team_id = p_team_id;

  UPDATE team_players SET is_playing = true
  WHERE team_id = p_team_id AND player_id = ANY(p_playing);

  UPDATE team_players SET is_substitute = true
  WHERE team_id = p_team_id AND player_id = p_reserve;
END;
$$;

-- ============ OPENING STRIKER / NON-STRIKER / BOWLER ============
-- Creates the innings row when first called (inning 1), or updates an existing
-- not-yet-started innings. Manual selection is mandatory — no defaults.
CREATE OR REPLACE FUNCTION public.rpc_set_openers(
  p_match_id UUID,
  p_striker UUID,
  p_non_striker UUID,
  p_bowler UUID
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  m matches%ROWTYPE;
  v_innings_id UUID;
  v_batting_team UUID;
  v_bowling_team UUID;
  v_inning_no INTEGER;
  v_valid INTEGER;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  SELECT * INTO m FROM matches WHERE id = p_match_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Match not found';
  END IF;
  IF m.status <> 'live' THEN
    RAISE EXCEPTION 'Start the match (toss) before selecting openers';
  END IF;

  IF p_striker = p_non_striker THEN
    RAISE EXCEPTION 'Striker and non-striker must be different players';
  END IF;

  -- resolve batting team from toss
  IF m.toss_decision = 'bat_first' THEN
    v_batting_team := m.toss_winner;
    SELECT team_id INTO v_bowling_team FROM match_teams
    WHERE match_id = p_match_id AND team_id <> m.toss_winner;
  ELSE
    SELECT team_id INTO v_batting_team FROM match_teams
    WHERE match_id = p_match_id AND team_id <> m.toss_winner;
    v_bowling_team := m.toss_winner;
  END IF;

  -- both batters must be in the batting team's playing 9
  SELECT count(*) INTO v_valid FROM match_teams
  WHERE match_id = p_match_id AND team_id = v_batting_team
    AND playing_9 @> to_jsonb(ARRAY[p_striker, p_non_striker]);
  IF v_valid = 0 THEN
    RAISE EXCEPTION 'Opening batters must be in the batting team''s playing 9';
  END IF;

  -- bowler must be in the bowling team's playing 9
  SELECT count(*) INTO v_valid FROM match_teams
  WHERE match_id = p_match_id AND team_id = v_bowling_team
    AND playing_9 @> to_jsonb(ARRAY[p_bowler]);
  IF v_valid = 0 THEN
    RAISE EXCEPTION 'Opening bowler must be in the bowling team''s playing 9';
  END IF;

  -- find or create the innings for this side
  SELECT id, inning_number INTO v_innings_id, v_inning_no
  FROM innings WHERE match_id = p_match_id AND batting_team_id = v_batting_team;

  IF v_innings_id IS NULL THEN
    SELECT COALESCE(MAX(inning_number), 0) + 1 INTO v_inning_no
    FROM innings WHERE match_id = p_match_id;

    INSERT INTO innings (match_id, inning_number, batting_team_id, bowling_team_id, started_at,
                         striker_id, non_striker_id, current_bowler_id)
    VALUES (p_match_id, v_inning_no, v_batting_team, v_bowling_team, now(),
            p_striker, p_non_striker, p_bowler)
    RETURNING id INTO v_innings_id;
  ELSE
    UPDATE innings SET
      striker_id = p_striker,
      non_striker_id = p_non_striker,
      current_bowler_id = p_bowler,
      started_at = COALESCE(started_at, now()),
      updated_at = now()
    WHERE id = v_innings_id;
  END IF;

  RETURN v_innings_id;
END;
$$;

-- ============ NEXT BATTER (after a wicket) ============
CREATE OR REPLACE FUNCTION public.rpc_select_next_batter(
  p_innings_id UUID,
  p_batter_id UUID,
  p_as_striker BOOLEAN DEFAULT true
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_innings innings%ROWTYPE;
  v_playing JSONB;
  v_batting_team UUID;
  v_valid INTEGER;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  SELECT * INTO v_innings FROM innings WHERE id = p_innings_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Innings not found';
  END IF;
  IF v_innings.completed_at IS NOT NULL THEN
    RAISE EXCEPTION 'Innings already completed';
  END IF;
  IF v_innings.striker_id IS NOT NULL AND v_innings.non_striker_id IS NOT NULL THEN
    RAISE EXCEPTION 'Two batters are already at the crease';
  END IF;

  SELECT mt.playing_9, mt.team_id INTO v_playing, v_batting_team
  FROM match_teams mt
  WHERE mt.match_id = v_innings.match_id AND mt.team_id = v_innings.batting_team_id;

  -- new batter must be from the playing 9
  SELECT count(*) INTO v_valid FROM match_teams
  WHERE match_id = v_innings.match_id AND team_id = v_batting_team
    AND playing_9 @> to_jsonb(ARRAY[p_batter_id]);
  IF v_valid = 0 THEN
    RAISE EXCEPTION 'Next batter must be from the playing 9';
  END IF;

  -- must not already be dismissed in this innings
  IF EXISTS (SELECT 1 FROM batting WHERE innings_id = p_innings_id AND player_id = p_batter_id AND is_out) THEN
    RAISE EXCEPTION 'Player is already dismissed in this innings';
  END IF;

  -- must not already be at the crease
  IF p_batter_id = v_innings.striker_id OR p_batter_id = v_innings.non_striker_id THEN
    RAISE EXCEPTION 'Player is already at the crease';
  END IF;

  IF p_as_striker OR v_innings.striker_id IS NULL THEN
    UPDATE innings SET striker_id = p_batter_id, updated_at = now() WHERE id = p_innings_id;
  ELSE
    UPDATE innings SET non_striker_id = p_batter_id, updated_at = now() WHERE id = p_innings_id;
  END IF;
END;
$$;

-- ============ NEXT BOWLER (after every completed over) ============
-- Enforces: playing 9 membership, no consecutive overs, per-bowler limit.
CREATE OR REPLACE FUNCTION public.rpc_select_next_bowler(
  p_innings_id UUID,
  p_bowler_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_innings innings%ROWTYPE;
  v_t tournaments%ROWTYPE;
  v_last_bowler UUID;
  v_bowler_overs INTEGER;
  v_max_overs INTEGER;
  v_max_total INTEGER;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  SELECT * INTO v_innings FROM innings WHERE id = p_innings_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Innings not found';
  END IF;

  SELECT * INTO v_t FROM tournaments
  WHERE id = (SELECT tournament_id FROM matches WHERE id = v_innings.match_id);

  v_max_overs := v_t.bowler_max_overs;
  v_max_total := v_t.overs_per_innings;

  -- must be in the bowling team's playing 9
  IF NOT EXISTS (
    SELECT 1 FROM match_teams mt
    WHERE mt.match_id = v_innings.match_id AND mt.team_id = v_innings.bowling_team_id
      AND mt.playing_9 @> to_jsonb(ARRAY[p_bowler_id])
  ) THEN
    RAISE EXCEPTION 'Bowler must be from the bowling team''s playing 9';
  END IF;

  -- no consecutive overs
  SELECT current_bowler_id INTO v_last_bowler FROM innings WHERE id = p_innings_id;
  IF v_last_bowler = p_bowler_id THEN
    RAISE EXCEPTION 'The same bowler cannot bowl consecutive overs';
  END IF;

  -- per-bowler limit
  SELECT COALESCE(SUM(legal_balls), 0) INTO v_bowler_overs
  FROM ball_by_ball
  WHERE innings_id = p_innings_id AND bowler_id = p_bowler_id
    AND event_type NOT IN ('wide', 'no_ball');

  IF v_bowler_overs + 6 > v_max_overs * 6 THEN
    RAISE EXCEPTION 'Bowler has reached the maximum of % overs', v_max_overs;
  END IF;

  UPDATE innings SET current_bowler_id = p_bowler_id, updated_at = now()
  WHERE id = p_innings_id;
END;
$$;

-- ============ MANUAL STRIKE SWAP ============
-- Not a delivery: 0 runs, 0 legal balls. Recorded in event history (audited).
-- Undo via rpc_undo_full restores the previous pair exactly.
CREATE OR REPLACE FUNCTION public.rpc_swap_strike(p_innings_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_innings innings%ROWTYPE;
  v_tmp UUID;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  SELECT * INTO v_innings FROM innings WHERE id = p_innings_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Innings not found';
  END IF;
  IF v_innings.completed_at IS NOT NULL THEN
    RAISE EXCEPTION 'Innings already completed';
  END IF;
  IF v_innings.striker_id IS NULL OR v_innings.non_striker_id IS NULL THEN
    RAISE EXCEPTION 'Both batters must be at the crease to swap strike';
  END IF;

  v_tmp := v_innings.striker_id;

  UPDATE innings SET
    striker_id = v_innings.non_striker_id,
    non_striker_id = v_tmp,
    updated_at = now()
  WHERE id = p_innings_id;

  -- audit trail entry: not a delivery, 0 runs, 0 legal balls
  INSERT INTO ball_by_ball (
    innings_id, over_number, ball_number,
    batsman_id, non_striker_id, bowler_id,
    runs_scored, batsman_scored_runs,
    event_type, over_complete
  ) VALUES (
    p_innings_id,
    (SELECT COALESCE(MAX(over_number), 1) FROM ball_by_ball WHERE innings_id = p_innings_id),
    1,
    v_innings.striker_id,
    v_innings.non_striker_id,
    v_innings.current_bowler_id,
    '{"legal_balls":0,"extras":0}'::jsonb,
    0,
    'strike_swap',
    false
  );
END;
$$;

-- ============ SUBSTITUTION (manual, one per team, stats preserved) ============
-- Statistics stay attached to individual player_ids — substitution never merges
-- or resets records. Outgoing player must be playing; incoming must be the reserve.
CREATE OR REPLACE FUNCTION public.rpc_substitute_player_v2(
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
  v_innings_open BOOLEAN;
  v_out_in_playing BOOLEAN;
  v_in_is_reserve BOOLEAN;
  v_over INTEGER;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  SELECT count(*) INTO v_sub_count FROM substitutions
  WHERE match_id = p_match_id AND team_id = p_team_id;
  IF v_sub_count >= 1 THEN
    RAISE EXCEPTION 'Only one substitution per team per match allowed';
  END IF;

  SELECT EXISTS(SELECT 1 FROM innings WHERE match_id = p_match_id AND completed_at IS NULL) INTO v_innings_open;
  IF NOT v_innings_open THEN
    RAISE EXCEPTION 'Substitution is only possible during a live innings';
  END IF;

  SELECT playing_9 @> to_jsonb(ARRAY[p_player_out]) INTO v_out_in_playing
  FROM match_teams WHERE match_id = p_match_id AND team_id = p_team_id;
  IF NOT v_out_in_playing THEN
    RAISE EXCEPTION 'Outgoing player must be in the playing 9';
  END IF;

  SELECT substitute_id = p_player_in INTO v_in_is_reserve
  FROM match_teams WHERE match_id = p_match_id AND team_id = p_team_id;
  IF NOT v_in_is_reserve THEN
    RAISE EXCEPTION 'Incoming player must be the registered reserve';
  END IF;

  -- a dismissed batter cannot be substituted out mid-innings (they are already out)
  IF EXISTS (
    SELECT 1 FROM batting b
    JOIN innings i ON i.id = b.innings_id
    WHERE i.match_id = p_match_id AND b.player_id = p_player_out AND b.is_out
  ) THEN
    RAISE EXCEPTION 'A dismissed player cannot be substituted';
  END IF;

  SELECT COALESCE(MAX(over_number), 0) INTO v_over
  FROM ball_by_ball b JOIN innings i ON i.id = b.innings_id
  WHERE i.match_id = p_match_id;

  INSERT INTO substitutions (match_id, team_id, player_out_id, player_in_id, over_number)
  VALUES (p_match_id, p_team_id, p_player_out, p_player_in, v_over)
  RETURNING *;
END;
$$;

-- ============ SCORING GUARD: block scoring when a selection is pending ============
-- rpc_score_event must refuse to score if the innings lacks striker/non-striker/bowler.
-- Patched into 004's function via CREATE OR REPLACE below (same signature).
CREATE OR REPLACE FUNCTION public.rpc_score_event(
  p_innings_id UUID,
  p_over_number INTEGER,
  p_ball_number INTEGER,
  p_batsman_id UUID,
  p_non_striker_id UUID,
  p_bowler_id UUID,
  p_runs_scored JSONB,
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
  v_new_over INTEGER;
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

  -- GUARD: no scoring until striker, non-striker and bowler are all selected
  IF v_innings.striker_id IS NULL OR v_innings.non_striker_id IS NULL OR v_innings.current_bowler_id IS NULL THEN
    RAISE EXCEPTION 'Select the next player before scoring';
  END IF;

  -- server-side authority: ball/over positions come from the innings, not the client
  v_new_over := FLOOR(v_innings.legal_balls / 6) + 1;

  -- A wide / no-ball is never a legal delivery and never completes an over
  v_legal_ball := (p_event_type NOT IN ('wide', 'no_ball'));
  IF p_event_type IN ('wide', 'no_ball') THEN
    p_over_complete := false;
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
    p_innings_id, v_new_over, (v_innings.legal_balls % 6) + 1,
    v_innings.striker_id, v_innings.non_striker_id, v_innings.current_bowler_id,
    p_runs_scored, p_batsman_scored_runs,
    p_boundary_flag, p_dismissal_flag, p_dismissal_type, p_fielder_involved,
    p_strike_rotated, p_over_complete,
    p_event_type, p_idempotency_key
  ) RETURNING * INTO v_existing;

  v_total_runs := v_innings.total_runs + v_added;

  -- Strike rotation (odd completed runs, or explicit over-end rotation)
  v_new_striker := v_innings.striker_id;
  v_new_non_striker := v_innings.non_striker_id;
  IF p_strike_rotated THEN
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
    current_bowler_id = v_innings.current_bowler_id,
    completed_at  = CASE
      -- ALL OUT AT 8 WICKETS (9 playing players)
      WHEN v_innings.wickets_fall + (CASE WHEN p_dismissal_flag THEN 1 ELSE 0 END) >= 8 THEN now()
      -- overs exhausted
      WHEN v_innings.legal_balls + (CASE WHEN v_legal_ball THEN 1 ELSE 0 END) >= 120 THEN now()
      ELSE v_innings.completed_at
    END,
    updated_at = now()
  WHERE id = p_innings_id;

  -- Mark dismissed batter out in the batting snapshot
  IF p_dismissal_flag THEN
    UPDATE batting SET is_out = true, dismissal_type = p_dismissal_type
    WHERE innings_id = p_innings_id AND player_id = v_innings.striker_id;
    -- if striker_id was NULL (run-out on the other end), mark the named batsman
    IF v_innings.striker_id IS NULL THEN
      UPDATE batting SET is_out = true, dismissal_type = p_dismissal_type
      WHERE innings_id = p_innings_id AND player_id = p_batsman_id AND NOT is_out;
    END IF;
  END IF;

  -- Derived snapshots (exactly reversible by rpc_undo_full)
  v_is_four := (p_batsman_scored_runs = 4 AND v_legal_ball);
  v_is_six  := (p_batsman_scored_runs = 6 AND v_legal_ball);

  PERFORM public.rpc_apply_batting(
    p_innings_id, v_innings.striker_id,
    CASE WHEN p_event_type IN ('wide','bye','leg_bye') THEN 0 ELSE GREATEST(0, p_batsman_scored_runs) END,
    v_legal_ball, v_is_four, v_is_six
  );

  PERFORM public.rpc_apply_bowling(
    p_innings_id, v_innings.current_bowler_id, v_added, v_legal_ball,
    p_dismissal_flag AND (p_dismissal_type = 'simple_out' OR p_dismissal_type = 'gully_out'),
    v_is_four, v_is_six
  );

  RETURN v_existing;
END;
$$;

-- ============ HELPERS for the selection UI (read-only) ============
-- Eligible next batters: playing 9, not dismissed, not at crease
CREATE OR REPLACE FUNCTION public.rpc_get_eligible_batters(p_innings_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_innings innings%ROWTYPE;
BEGIN
  SELECT * INTO v_innings FROM innings WHERE id = p_innings_id;
  IF NOT FOUND THEN RETURN '[]'::jsonb; END IF;

  RETURN (
    SELECT COALESCE(json_agg(jsonb_build_object(
      'player_id', p.id, 'full_name', p.full_name, 'initials', p.initials,
      'photo_url', p.photo_url, 'role', p.role,
      'is_out', COALESCE(b.is_out, false),
      'runs', COALESCE(b.runs, 0), 'balls', COALESCE(b.balls, 0)
    ) ORDER BY p.full_name), '[]'::jsonb)
    FROM match_teams mt,
         jsonb_array_elements_text(mt.playing_9) AS pid,
         players p
    LEFT JOIN batting b ON b.innings_id = p_innings_id AND b.player_id = p.id
    WHERE mt.match_id = v_innings.match_id
      AND mt.team_id = v_innings.batting_team_id
      AND p.id::text = pid
      AND p.id <> COALESCE(v_innings.striker_id, '00000000-0000-0000-0000-000000000000'::uuid)
      AND p.id <> COALESCE(v_innings.non_striker_id, '00000000-0000-0000-0000-000000000000'::uuid)
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.rpc_get_eligible_batters(UUID) TO anon, authenticated;

-- Eligible next bowlers: playing 9, not the last bowler, with their figures
CREATE OR REPLACE FUNCTION public.rpc_get_eligible_bowlers(p_innings_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_innings innings%ROWTYPE;
  v_max_overs INTEGER;
BEGIN
  SELECT * INTO v_innings FROM innings WHERE id = p_innings_id;
  IF NOT FOUND THEN RETURN '[]'::jsonb; END IF;

  SELECT bowler_max_overs INTO v_max_overs FROM tournaments
  WHERE id = (SELECT tournament_id FROM matches WHERE id = v_innings.match_id);

  RETURN (
    SELECT COALESCE(json_agg(jsonb_build_object(
      'player_id', p.id, 'full_name', p.full_name, 'initials', p.initials,
      'photo_url', p.photo_url, 'role', p.role,
      'overs', ROUND(COALESCE(w.legal_balls,0) / 6.0, 1),
      'runs', COALESCE(w.runs_conceded, 0), 'wickets', COALESCE(w.wickets, 0),
      'economy', CASE WHEN COALESCE(w.legal_balls,0) > 0
                      THEN ROUND(w.runs_conceded::numeric * 6 / w.legal_balls, 2) ELSE NULL END,
      'is_consecutive', (p.id = v_innings.current_bowler_id),
      'limit_reached', (COALESCE(w.legal_balls,0) >= v_max_overs * 6)
    ) ORDER BY p.full_name), '[]'::jsonb)
    FROM match_teams mt,
         jsonb_array_elements_text(mt.playing_9) AS pid,
         players p
    LEFT JOIN bowling w ON w.innings_id = p_innings_id AND w.bowler_id = p.id
    WHERE mt.match_id = v_innings.match_id
      AND mt.team_id = v_innings.bowling_team_id
      AND p.id::text = pid
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.rpc_get_eligible_bowlers(UUID) TO anon, authenticated;

-- ============ PERMISSIONS ============
GRANT EXECUTE ON FUNCTION public.rpc_set_playing9(UUID, UUID, UUID[], UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_set_openers(UUID, UUID, UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_select_next_batter(UUID, UUID, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_select_next_bowler(UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_swap_strike(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_substitute_player_v2(UUID, UUID, UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_score_event(UUID, INTEGER, INTEGER, UUID, UUID, UUID, JSONB, INTEGER, BOOLEAN, BOOLEAN, dismissal_type, UUID, BOOLEAN, BOOLEAN, event_type, UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.rpc_set_playing9(UUID, UUID, UUID[], UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_set_openers(UUID, UUID, UUID, UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_select_next_batter(UUID, UUID, BOOLEAN) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_select_next_bowler(UUID, UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_swap_strike(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_substitute_player_v2(UUID, UUID, UUID, UUID) FROM PUBLIC, anon;
