-- ============================================================
-- DPL LIVE — Complete scoring, stats, team edit & playoff RPCs
-- All-out at 8 wickets. Undo restores ALL derived state.
-- ============================================================

-- ============ TEAM EDITING (name, sponsor, accent, logo) ============
-- Identity (short_name) is NOT editable; the 4 team identities stay fixed.
CREATE OR REPLACE FUNCTION public.rpc_update_team(
  p_team_id UUID,
  p_full_name TEXT,
  p_sponsor TEXT,
  p_accent_color TEXT,
  p_description TEXT DEFAULT NULL
)
RETURNS teams
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_team teams%ROWTYPE;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  SELECT * INTO v_team FROM teams WHERE id = p_team_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Team not found';
  END IF;

  IF p_full_name IS NULL OR length(trim(p_full_name)) < 2 THEN
    RAISE EXCEPTION 'Team name must be at least 2 characters';
  END IF;

  IF p_accent_color IS NOT NULL AND p_accent_color !~ '^#[0-9A-Fa-f]{6}$' THEN
    RAISE EXCEPTION 'Accent color must be a hex value like #FF6B35';
  END IF;

  UPDATE teams SET
    full_name = trim(p_full_name),
    sponsor = p_sponsor,
    accent_color = COALESCE(p_accent_color, v_team.accent_color),
    description = COALESCE(p_description, v_team.description),
    updated_at = now()
  WHERE id = p_team_id
  RETURNING * INTO v_team;

  RETURN v_team;
END;
$$;

-- Team logo upload: admin uploads bytes to storage via app, then sets URL here
CREATE OR REPLACE FUNCTION public.rpc_set_team_logo(
  p_team_id UUID,
  p_logo_url TEXT
)
RETURNS teams
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;
  UPDATE teams SET logo_url = p_logo_url, updated_at = now()
  WHERE id = p_team_id
  RETURNING *;
END;
$$;

-- ============ BATTING APPLY / UNDO ============
-- Called by rpc_score_event-side wrapper AFTER a ball commit; keeps batting
-- rows as a derived snapshot that undo can exactly reverse.
CREATE OR REPLACE FUNCTION public.rpc_apply_batting(
  p_innings_id UUID,
  p_batsman_id UUID,
  p_runs INTEGER,
  p_is_legal BOOLEAN,
  p_is_four BOOLEAN,
  p_is_six BOOLEAN
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  INSERT INTO batting (innings_id, player_id, runs, balls, fours, sixes)
  VALUES (p_innings_id, p_batsman_id, GREATEST(0, p_runs), (CASE WHEN p_is_legal THEN 1 ELSE 0 END),
          (CASE WHEN p_is_four THEN 1 ELSE 0 END), (CASE WHEN p_is_six THEN 1 ELSE 0 END))
  ON CONFLICT (innings_id, player_id) DO UPDATE SET
    runs   = batting.runs + GREATEST(0, p_runs),
    balls  = batting.balls + (CASE WHEN p_is_legal THEN 1 ELSE 0 END),
    fours  = batting.fours + (CASE WHEN p_is_four THEN 1 ELSE 0 END),
    sixes  = batting.sixes + (CASE WHEN p_is_six THEN 1 ELSE 0 END),
    updated_at = now();
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_undo_batting(
  p_innings_id UUID,
  p_batsman_id UUID,
  p_runs INTEGER,
  p_is_legal BOOLEAN,
  p_is_four BOOLEAN,
  p_is_six BOOLEAN
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  UPDATE batting SET
    runs  = GREATEST(0, runs - GREATEST(0, p_runs)),
    balls = GREATEST(0, balls - (CASE WHEN p_is_legal THEN 1 ELSE 0 END)),
    fours = GREATEST(0, fours - (CASE WHEN p_is_four THEN 1 ELSE 0 END)),
    sixes = GREATEST(0, sixes - (CASE WHEN p_is_six THEN 1 ELSE 0 END)),
    updated_at = now()
  WHERE innings_id = p_innings_id AND player_id = p_batsman_id;
END;
$$;

-- ============ BOWLING APPLY / UNDO ============
CREATE OR REPLACE FUNCTION public.rpc_apply_bowling(
  p_innings_id UUID,
  p_bowler_id UUID,
  p_runs_conceded INTEGER,
  p_is_legal BOOLEAN,
  p_is_wicket BOOLEAN,
  p_is_four BOOLEAN,
  p_is_six BOOLEAN
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_before_maiden BOOLEAN;
  v_after_maiden BOOLEAN;
  v_dots INTEGER;
  v_balls INTEGER;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  INSERT INTO bowling (innings_id, bowler_id, legal_balls, runs_conceded, wickets, dot_balls)
  VALUES (p_innings_id, p_bowler_id, (CASE WHEN p_is_legal THEN 1 ELSE 0 END),
          GREATEST(0, p_runs_conceded), (CASE WHEN p_is_wicket THEN 1 ELSE 0 END),
          (CASE WHEN p_is_legal AND p_runs_conceded = 0 THEN 1 ELSE 0 END))
  ON CONFLICT (innings_id, bowler_id) DO UPDATE SET
    legal_balls   = bowling.legal_balls + (CASE WHEN p_is_legal THEN 1 ELSE 0 END),
    runs_conceded = bowling.runs_conceded + GREATEST(0, p_runs_conceded),
    wickets       = bowling.wickets + (CASE WHEN p_is_wicket THEN 1 ELSE 0 END),
    dot_balls     = bowling.dot_balls + (CASE WHEN p_is_legal AND p_runs_conceded = 0 THEN 1 ELSE 0 END),
    updated_at = now();

  -- Maiden detection: over just completed by this bowler with 0 runs in it
  SELECT legal_balls INTO v_balls FROM bowling
  WHERE innings_id = p_innings_id AND bowler_id = p_bowler_id;

  IF p_is_legal AND v_balls % 6 = 0 THEN
    -- this over just finished; check runs conceded in that over via ball_by_ball
    SELECT COALESCE(SUM(
      COALESCE((b.runs_scored->>'legal_balls')::int,0) + COALESCE((b.runs_scored->>'extras')::int,0)
    ), 0) INTO v_dots
    FROM ball_by_ball b
    WHERE b.innings_id = p_innings_id
      AND b.bowler_id = p_bowler_id
      AND b.over_number = (SELECT MAX(over_number) FROM ball_by_ball WHERE innings_id = p_innings_id);

    IF v_dots = 0 THEN
      UPDATE bowling SET maidens = maidens + 1
      WHERE innings_id = p_innings_id AND bowler_id = p_bowler_id;
    END IF;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_undo_bowling(
  p_innings_id UUID,
  p_bowler_id UUID,
  p_runs_conceded INTEGER,
  p_is_legal BOOLEAN,
  p_is_wicket BOOLEAN,
  p_was_over_complete BOOLEAN DEFAULT false,
  p_over_number INTEGER DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_balls INTEGER;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  UPDATE bowling SET
    legal_balls   = GREATEST(0, legal_balls - (CASE WHEN p_is_legal THEN 1 ELSE 0 END)),
    runs_conceded = GREATEST(0, runs_conceded - GREATEST(0, p_runs_conceded)),
    wickets       = GREATEST(0, wickets - (CASE WHEN p_is_wicket THEN 1 ELSE 0 END)),
    dot_balls     = GREATEST(0, dot_balls - (CASE WHEN p_is_legal AND p_runs_conceded = 0 THEN 1 ELSE 0 END)),
    updated_at = now()
  WHERE innings_id = p_innings_id AND bowler_id = p_bowler_id;

  -- Undo maiden granted when the completed over is being reversed
  IF p_was_over_complete AND p_is_legal AND p_over_number IS NOT NULL THEN
    SELECT legal_balls INTO v_balls FROM bowling
    WHERE innings_id = p_innings_id AND bowler_id = p_bowler_id;

    SELECT COALESCE(SUM(
      COALESCE((b.runs_scored->>'legal_balls')::int,0) + COALESCE((b.runs_scored->>'extras')::int,0)
    ), 0) INTO v_balls
    FROM ball_by_ball b
    WHERE b.innings_id = p_innings_id
      AND b.bowler_id = p_bowler_id
      AND b.over_number = p_over_number;

    IF v_balls = 0 THEN
      UPDATE bowling SET maidens = GREATEST(0, maidens - 1)
      WHERE innings_id = p_innings_id AND bowler_id = p_bowler_id;
    END IF;
  END IF;
END;
$$;

-- ============ FULL UNDO: restores EVERYTHING ============
-- Reverses the latest event: innings totals, striker/non-striker/bowler state,
-- batting snapshot, bowling snapshot, gully chances, dismissal rows.
-- Returns the undone event so the caller can restore UI selections.
CREATE OR REPLACE FUNCTION public.rpc_undo_full(p_match_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_event ball_by_ball%ROWTYPE;
  v_innings innings%ROWTYPE;
  v_new_wickets INTEGER;
  v_legal BOOLEAN;
  v_added INTEGER;
  v_bat_runs INTEGER;
  v_was_four BOOLEAN;
  v_was_six BOOLEAN;
  v_result JSONB;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  SELECT b.* INTO v_event
  FROM ball_by_ball b
  JOIN innings i ON i.id = b.innings_id
  WHERE i.match_id = p_match_id
  ORDER BY b.created_at DESC
  LIMIT 1
  FOR UPDATE OF b SKIP LOCKED;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No events to undo';
  END IF;

  SELECT * INTO v_innings FROM innings WHERE id = v_event.innings_id FOR UPDATE;

  v_legal := (v_event.event_type NOT IN ('wide', 'no_ball'));
  v_added := COALESCE((v_event.runs_scored->>'legal_balls')::int,0)
           + COALESCE((v_event.runs_scored->>'extras')::int,0);
  v_new_wickets := v_innings.wickets_fall - (CASE WHEN v_event.dismissal_flag THEN 1 ELSE 0 END);

  -- Undo batting snapshot (credited runs go to the faced batsman)
  v_bat_runs := CASE
    WHEN v_event.event_type IN ('wide','strike_swap') THEN 0      -- wide/extras or non-delivery
    WHEN v_event.event_type IN ('bye','leg_bye') THEN 0           -- byes not credited to bat
    ELSE COALESCE((v_event.runs_scored->>'legal_balls')::int,0)
  END;
  v_was_four := (v_bat_runs = 4);
  v_was_six  := (v_bat_runs = 6);

  PERFORM public.rpc_undo_batting(
    v_event.innings_id, v_event.batsman_id, v_bat_runs, v_legal, v_was_four, v_was_six
  );

  -- Undo bowling snapshot (wides/no-balls: bowler concedes the extra run)
  PERFORM public.rpc_undo_bowling(
    v_event.innings_id, v_event.bowler_id, v_added, v_legal,
    v_event.dismissal_flag AND (v_event.dismissal_type = 'simple_out' OR v_event.dismissal_type = 'gully_out'),
    v_event.over_complete, v_event.over_number
  );

  -- Restore innings totals AND live state (striker/non-striker/bowler)
  UPDATE innings SET
    legal_balls       = GREATEST(0, v_innings.legal_balls - (CASE WHEN v_legal THEN 1 ELSE 0 END)),
    wickets_fall      = GREATEST(0, v_new_wickets),
    total_runs        = GREATEST(0, v_innings.total_runs - v_added),
    extras_total      = GREATEST(0, v_innings.extras_total - COALESCE((v_event.runs_scored->>'extras')::int,0)),
    striker_id        = v_event.batsman_id,
    non_striker_id    = v_event.non_striker_id,
    current_bowler_id = v_event.bowler_id,
    completed_at      = CASE
      WHEN v_innings.completed_at IS NOT NULL AND v_new_wickets < 8
        AND GREATEST(0, v_innings.legal_balls - (CASE WHEN v_legal THEN 1 ELSE 0 END)) < 120
      THEN NULL
      ELSE v_innings.completed_at
    END,
    updated_at = now()
  WHERE id = v_event.innings_id;

  -- Undo the dismissal mark in the batting snapshot
  IF v_event.dismissal_flag THEN
    UPDATE batting SET is_out = false, dismissal_type = NULL
    WHERE innings_id = v_event.innings_id
      AND player_id IN (v_event.batsman_id, v_innings.striker_id)
      AND is_out;
    -- If this was the all-out wicket and a next batter was already picked into the
    -- cleared slots, undo restores the dismissed pair via striker_id above.
  END IF;

  -- Undo gully chance linkage
  DELETE FROM gully_chances WHERE ball_by_ball_id = v_event.id;

  DELETE FROM ball_by_ball WHERE id = v_event.id;

  -- For strike_swap the event row stores the ORIGINAL (pre-swap) pair, so restoring
  -- batsman_id/non_striker_id reverses the swap exactly.
  v_result := jsonb_build_object(
    'undone_event_id', v_event.id,
    'event_type', v_event.event_type,
    'restored_striker', v_event.batsman_id,
    'restored_non_striker', v_event.non_striker_id,
    'restored_bowler', v_event.bowler_id,
    'runs_removed', v_added,
    'wickets_removed', (CASE WHEN v_event.dismissal_flag THEN 1 ELSE 0 END)
  );

  RETURN v_result;
END;
$$;

-- ============ SEASON STATISTICS (from actual match records) ============
-- All leaders computed from real committed data only (completed + live matches,
-- tagged so the UI can distinguish live vs final).
CREATE OR REPLACE FUNCTION public.rpc_get_season_stats(p_tournament_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_result JSONB;
BEGIN
  -- Readable by everyone (broadcast leaderboards), so no admin gate;
  -- SECURITY DEFINER + STABLE, read-only aggregates only.

  WITH bat AS (
    SELECT b.player_id, p.full_name, p.initials, p.photo_url, t.short_name AS team,
           SUM(b.runs) AS runs, SUM(b.balls) AS balls, SUM(b.fours) AS fours,
           SUM(b.sixes) AS sixes,
           COUNT(DISTINCT i.match_id) AS inns,
           MAX(b.runs) AS hs,
           SUM(CASE WHEN i.completed_at IS NULL AND i.started_at IS NOT NULL THEN 1 ELSE 0 END) AS live_inns
    FROM batting b
    JOIN innings i ON i.id = b.innings_id
    JOIN matches m ON m.id = i.match_id
    JOIN team_players tp ON tp.player_id = b.player_id
    JOIN teams t ON t.id = tp.team_id
    JOIN players p ON p.id = b.player_id
    WHERE m.tournament_id = p_tournament_id AND m.status IN ('live','completed')
    GROUP BY b.player_id, p.full_name, p.initials, p.photo_url, t.short_name
  ),
  bowl AS (
    SELECT w.bowler_id AS player_id, p.full_name, p.initials, p.photo_url, t.short_name AS team,
           SUM(w.wickets) AS wickets, SUM(w.legal_balls) AS balls, SUM(w.runs_conceded) AS runs,
           SUM(w.maidens) AS maidens,
           CASE WHEN SUM(w.legal_balls) > 0
                THEN ROUND(SUM(w.runs_conceded)::numeric * 6 / SUM(w.legal_balls), 2) ELSE 0 END AS economy,
           CASE WHEN SUM(w.legal_balls) > 0
                THEN ROUND(SUM(w.wickets)::numeric * 6 / SUM(w.legal_balls), 2) ELSE 0 END AS strike_rate
    FROM bowling w
    JOIN innings i ON i.id = w.innings_id
    JOIN matches m ON m.id = i.match_id
    JOIN team_players tp ON tp.player_id = w.bowler_id
    JOIN teams t ON t.id = tp.team_id
    JOIN players p ON p.id = w.bowler_id
    WHERE m.tournament_id = p_tournament_id AND m.status IN ('live','completed')
    GROUP BY w.bowler_id, p.full_name, p.initials, p.photo_url, t.short_name
  )
  SELECT jsonb_build_object(
    'most_runs', (
      SELECT COALESCE(json_agg(x ORDER BY x.runs DESC, x.balls ASC), '[]'::json)
      FROM (SELECT player_id, full_name, initials, photo_url, team, runs, balls, fours, sixes, hs, live_inns FROM bat WHERE runs > 0 LIMIT 10) x
    ),
    'most_wickets', (
      SELECT COALESCE(json_agg(x ORDER BY x.wickets DESC, x.economy ASC), '[]'::json)
      FROM (SELECT player_id, full_name, initials, photo_url, team, wickets, balls, runs, economy, maidens, strike_rate FROM bowl WHERE wickets > 0 LIMIT 10) x
    ),
    'highest_scores', (
      SELECT COALESCE(json_agg(x ORDER BY x.hs DESC), '[]'::json)
      FROM (SELECT player_id, full_name, initials, photo_url, team, hs, runs FROM bat WHERE hs > 0 LIMIT 10) x
    ),
    'best_economy', (
      SELECT COALESCE(json_agg(x ORDER BY x.economy ASC), '[]'::json)
      FROM (SELECT player_id, full_name, initials, photo_url, team, economy, wickets FROM bowl WHERE balls >= 12 LIMIT 10) x
    ),
    'most_fours', (
      SELECT COALESCE(json_agg(x ORDER BY x.fours DESC), '[]'::json)
      FROM (SELECT player_id, full_name, initials, photo_url, team, fours FROM bat WHERE fours > 0 LIMIT 10) x
    ),
    'most_sixes', (
      SELECT COALESCE(json_agg(x ORDER BY x.sixes DESC), '[]'::json)
      FROM (SELECT player_id, full_name, initials, photo_url, team, sixes FROM bat WHERE sixes > 0 LIMIT 10) x
    ),
    'strike_rates', (
      SELECT COALESCE(json_agg(x ORDER BY x.sr DESC), '[]'::json)
      FROM (SELECT player_id, full_name, initials, photo_url, team,
                   ROUND(runs::numeric * 100 / NULLIF(balls,0), 2) AS sr, runs, balls
            FROM bat WHERE balls >= 10 LIMIT 10) x
    ),
    'pom', (
      SELECT COALESCE(json_agg(x ORDER BY x.awards DESC), '[]'::json)
      FROM (
        SELECT m.player_of_match AS player_id, p.full_name, p.initials, p.photo_url,
               COUNT(*) AS awards
        FROM matches m JOIN players p ON p.id = m.player_of_match
        WHERE m.tournament_id = p_tournament_id AND m.status = 'completed' AND m.player_of_match IS NOT NULL
        GROUP BY m.player_of_match, p.full_name, p.initials, p.photo_url
        LIMIT 10
      ) x
    )
  ) INTO v_result;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_get_season_stats(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_get_season_stats(UUID) TO anon, authenticated;

-- ============ PLAYOFF GENERATION & ADVANCEMENT ============
-- Q1: rank1 vs rank2 ; E1: rank3 vs rank4 ; Q2: Q1 loser vs E1 winner ; Final: Q1 winner vs Q2 winner

CREATE OR REPLACE FUNCTION public.rpc_generate_playoffs(p_tournament_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_confirmed BOOLEAN;
  v_completed INTEGER;
  v_r1 UUID; v_r2 UUID; v_r3 UUID; v_r4 UUID;
  v_mq1 UUID; v_me1 UUID; v_mq2 UUID; v_mfinal UUID;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  SELECT league_confirmed INTO v_confirmed FROM tournaments WHERE id = p_tournament_id;
  IF NOT v_confirmed THEN
    RAISE EXCEPTION 'Confirm the league stage before generating playoffs';
  END IF;

  SELECT count(*) INTO v_completed FROM matches
  WHERE tournament_id = p_tournament_id AND match_type = 'league' AND status = 'completed';
  IF v_completed <> 6 THEN
    RAISE EXCEPTION 'All 6 league matches must be completed first (% done)', v_completed;
  END IF;

  -- Final standings: points DESC, then NRR DESC
  SELECT team_id INTO v_r1 FROM points_table WHERE tournament_id = p_tournament_id
  ORDER BY points DESC, nrr DESC, won DESC OFFSET 0 LIMIT 1;
  SELECT team_id INTO v_r2 FROM points_table WHERE tournament_id = p_tournament_id
  ORDER BY points DESC, nrr DESC, won DESC OFFSET 1 LIMIT 1;
  SELECT team_id INTO v_r3 FROM points_table WHERE tournament_id = p_tournament_id
  ORDER BY points DESC, nrr DESC, won DESC OFFSET 2 LIMIT 1;
  SELECT team_id INTO v_r4 FROM points_table WHERE tournament_id = p_tournament_id
  ORDER BY points DESC, nrr DESC, won DESC OFFSET 3 LIMIT 1;

  IF v_r1 IS NULL OR v_r2 IS NULL OR v_r3 IS NULL OR v_r4 IS NULL THEN
    RAISE EXCEPTION 'Standings incomplete — run the points table update first';
  END IF;

  -- Idempotent: never touch completed playoff matches; regenerate only unstarted ones
  DELETE FROM matches
  WHERE tournament_id = p_tournament_id
    AND match_type IN ('qualifier1','eliminator','qualifier2','final')
    AND status = 'upcoming'
    AND NOT EXISTS (SELECT 1 FROM innings WHERE innings.match_id = matches.id);

  INSERT INTO matches (tournament_id, match_number, status, match_type, venue)
  VALUES (p_tournament_id, 7, 'upcoming', 'qualifier1', 'Playoffs')
  RETURNING id INTO v_mq1;
  INSERT INTO match_teams (match_id, team_id) VALUES (v_mq1, v_r1), (v_mq1, v_r2);

  INSERT INTO matches (tournament_id, match_number, status, match_type, venue)
  VALUES (p_tournament_id, 8, 'upcoming', 'eliminator', 'Playoffs')
  RETURNING id INTO v_me1;
  INSERT INTO match_teams (match_id, team_id) VALUES (v_me1, v_r3), (v_me1, v_r4);

  INSERT INTO matches (tournament_id, match_number, status, match_type, venue)
  VALUES (p_tournament_id, 9, 'upcoming', 'qualifier2', 'Playoffs')
  RETURNING id INTO v_mq2;

  INSERT INTO matches (tournament_id, match_number, status, match_type, venue)
  VALUES (p_tournament_id, 10, 'upcoming', 'final', 'Playoffs')
  RETURNING id INTO v_mfinal;
END;
$$;

-- Resolve tied playoff matches: admin records a super-over / boundary-count result
CREATE OR REPLACE FUNCTION public.rpc_resolve_tied_playoff(
  p_match_id UUID,
  p_winner_id UUID,
  p_method TEXT
)
RETURNS matches
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  UPDATE matches SET
    winner = p_winner_id,
    margin_type = NULL,
    margin_value = NULL,
    result = 'Tie resolved: ' || p_method,
    status = 'completed',
    updated_at = now()
  WHERE id = p_match_id
    AND match_type IN ('qualifier1','eliminator','qualifier2','final')
  RETURNING *;
END;
$$;

-- After each playoff result is confirmed, fill the dependent slots
CREATE OR REPLACE FUNCTION public.rpc_advance_playoffs(p_match_id UUID)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  m matches%ROWTYPE;
  v_other UUID;
  v_winner UUID;
  v_loser UUID;
  v_q1 UUID; v_e1 UUID; v_q2 UUID; v_final UUID;
  v_q1_winner UUID; v_q1_loser UUID; v_e1_winner UUID;
  v_q2_winner UUID;
  v_msg TEXT;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  SELECT * INTO m FROM matches WHERE id = p_match_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Match not found';
  END IF;
  IF m.status <> 'completed' OR m.winner IS NULL THEN
    RAISE EXCEPTION 'Confirm the result before advancing';
  END IF;

  SELECT team_id INTO v_other FROM match_teams WHERE match_id = m.id AND team_id <> m.winner;
  v_winner := m.winner;
  v_loser := v_other;

  SELECT id INTO v_q1 FROM matches WHERE tournament_id = m.tournament_id AND match_type = 'qualifier1';
  SELECT id INTO v_e1 FROM matches WHERE tournament_id = m.tournament_id AND match_type = 'eliminator';
  SELECT id INTO v_q2 FROM matches WHERE tournament_id = m.tournament_id AND match_type = 'qualifier2';
  SELECT id INTO v_final FROM matches WHERE tournament_id = m.tournament_id AND match_type = 'final';

  IF m.match_type = 'qualifier1' THEN
    -- Q1 winner -> Final ; Q1 loser -> Q2
    INSERT INTO match_teams (match_id, team_id)
    SELECT v_final, v_winner
    WHERE NOT EXISTS (SELECT 1 FROM match_teams WHERE match_id = v_final AND team_id = v_winner);

    DELETE FROM match_teams WHERE match_id = v_q2;
    INSERT INTO match_teams (match_id, team_id) VALUES (v_q2, v_loser);
    v_msg := 'Q1 winner advanced to Final; Q1 loser awaits Q2';

  ELSIF m.match_type = 'eliminator' THEN
    -- E1 winner -> Q2
    INSERT INTO match_teams (match_id, team_id)
    SELECT v_q2, v_winner
    WHERE NOT EXISTS (SELECT 1 FROM match_teams WHERE match_id = v_q2 AND team_id = v_winner);
    v_msg := 'Eliminator winner advanced to Q2';

  ELSIF m.match_type = 'qualifier2' THEN
    -- Q2 winner -> Final
    INSERT INTO match_teams (match_id, team_id)
    SELECT v_final, v_winner
    WHERE NOT EXISTS (SELECT 1 FROM match_teams WHERE match_id = v_final AND team_id = v_winner);
    v_msg := 'Q2 winner advanced to Final';

  ELSIF m.match_type = 'final' THEN
    v_msg := 'Final complete — champion: ' || v_winner::text;
  END IF;

  RETURN v_msg;
END;
$$;

-- Confirm the league stage (gate for playoff generation)
CREATE OR REPLACE FUNCTION public.rpc_confirm_league(p_tournament_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_completed INTEGER;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  SELECT count(*) INTO v_completed FROM matches
  WHERE tournament_id = p_tournament_id AND match_type = 'league' AND status = 'completed';

  IF v_completed < 6 THEN
    RAISE EXCEPTION 'Only % of 6 league matches completed', v_completed;
  END IF;

  UPDATE tournaments SET league_confirmed = true, updated_at = now() WHERE id = p_tournament_id;
END;
$$;

-- ============ FIXTURE EDITING (date/time/venue, upcoming only) ============
CREATE OR REPLACE FUNCTION public.rpc_update_fixture(
  p_match_id UUID,
  p_date DATE DEFAULT NULL,
  p_time TIME DEFAULT NULL,
  p_venue TEXT DEFAULT NULL
)
RETURNS matches
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_match matches%ROWTYPE;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  SELECT * INTO v_match FROM matches WHERE id = p_match_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Match not found';
  END IF;
  IF v_match.status <> 'upcoming' THEN
    RAISE EXCEPTION 'Cannot reschedule a live or completed match';
  END IF;

  UPDATE matches SET
    date  = COALESCE(p_date, v_match.date),
    time  = COALESCE(p_time, v_match.time),
    venue = COALESCE(p_venue, v_match.venue),
    updated_at = now()
  WHERE id = p_match_id
  RETURNING * INTO v_match;

  RETURN v_match;
END;
$$;

-- ============ PERMISSIONS ============
GRANT EXECUTE ON FUNCTION public.rpc_update_team(UUID, TEXT, TEXT, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_set_team_logo(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_apply_batting(UUID, UUID, INTEGER, BOOLEAN, BOOLEAN, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_undo_batting(UUID, UUID, INTEGER, BOOLEAN, BOOLEAN, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_apply_bowling(UUID, UUID, INTEGER, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_undo_bowling(UUID, UUID, INTEGER, BOOLEAN, BOOLEAN, BOOLEAN, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_undo_full(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_generate_playoffs(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_resolve_tied_playoff(UUID, UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_advance_playoffs(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_confirm_league(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_update_fixture(UUID, DATE, TIME, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.rpc_update_team(UUID, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_set_team_logo(UUID, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_undo_full(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_generate_playoffs(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_advance_playoffs(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_confirm_league(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_update_fixture(UUID, DATE, TIME, TEXT) FROM PUBLIC, anon;
