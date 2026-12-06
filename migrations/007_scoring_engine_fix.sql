BEGIN;
DO $$ BEGIN IF EXISTS(SELECT 1 FROM public.ball_by_ball) THEN RAISE EXCEPTION 'Migration requires no existing deliveries; review historical scores first'; END IF; END $$;
CREATE OR REPLACE FUNCTION public.rpc_score_event(p_innings_id uuid, p_over_number integer, p_ball_number integer, p_batsman_id uuid, p_non_striker_id uuid, p_bowler_id uuid, p_runs_scored jsonb, p_batsman_scored_runs integer, p_boundary_flag boolean DEFAULT false, p_dismissal_flag boolean DEFAULT false, p_dismissal_type dismissal_type DEFAULT NULL::dismissal_type, p_fielder_involved uuid DEFAULT NULL::uuid, p_strike_rotated boolean DEFAULT false, p_over_complete boolean DEFAULT false, p_event_type event_type DEFAULT 'dot'::event_type, p_idempotency_key uuid DEFAULT NULL::uuid)
 RETURNS ball_by_ball
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  v_t tournaments%ROWTYPE;
  v_match_status match_status;
  v_count integer;
  v_extras integer;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  -- Idempotency: same key returns the original committed event (no double count)
  PERFORM 1 FROM innings WHERE id=p_innings_id FOR UPDATE;
  IF p_idempotency_key IS NOT NULL THEN
    SELECT * INTO v_existing FROM ball_by_ball WHERE idempotency_key = p_idempotency_key AND innings_id=p_innings_id;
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

  SELECT t.* INTO v_t FROM tournaments t JOIN matches m ON m.tournament_id=t.id WHERE m.id=v_innings.match_id;
  SELECT status INTO v_match_status FROM matches WHERE id=v_innings.match_id;
  IF v_match_status IS DISTINCT FROM 'live' OR v_innings.legal_balls >= v_t.overs_per_innings*6 THEN RAISE EXCEPTION 'Innings not open'; END IF;
  IF p_batsman_id IS DISTINCT FROM v_innings.striker_id OR p_non_striker_id IS DISTINCT FROM v_innings.non_striker_id OR p_bowler_id IS DISTINCT FROM v_innings.current_bowler_id THEN RAISE EXCEPTION 'Stale player selection; refresh'; END IF;
  IF p_over_number <> v_innings.legal_balls/6+1 OR p_ball_number <> v_innings.legal_balls%6+1 THEN RAISE EXCEPTION 'Stale ball; refresh'; END IF;
  -- GUARD: no scoring until striker, non-striker and bowler are all selected
  IF v_innings.striker_id IS NULL OR v_innings.non_striker_id IS NULL OR v_innings.current_bowler_id IS NULL THEN
    RAISE EXCEPTION 'Select the next player before scoring';
  END IF;

  -- server-side authority: ball/over positions come from the innings, not the client
  v_new_over := FLOOR(v_innings.legal_balls / 6) + 1;

  IF p_event_type NOT IN ('dot','one','two','three','four','six','wide','no_ball','bye','leg_bye','wicket','gully_chance') THEN RAISE EXCEPTION 'Unsupported delivery'; END IF;
  SELECT count(*) INTO v_count FROM ball_by_ball WHERE innings_id=p_innings_id AND bowler_id=v_innings.current_bowler_id AND event_type NOT IN ('wide','no_ball','strike_swap');
  IF v_count >= v_t.bowler_max_overs*6 THEN RAISE EXCEPTION 'Bowler limit reached'; END IF;
  IF v_innings.legal_balls>0 AND v_innings.legal_balls%6=0 AND EXISTS(SELECT 1 FROM ball_by_ball WHERE innings_id=p_innings_id AND over_number=v_new_over-1 AND bowler_id=v_innings.current_bowler_id AND event_type NOT IN ('wide','no_ball','strike_swap')) THEN RAISE EXCEPTION 'Select next bowler'; END IF;
  v_legal_ball := p_event_type NOT IN ('wide','no_ball');
  p_over_complete := v_legal_ball AND v_innings.legal_balls%6=5;
  p_batsman_scored_runs := CASE p_event_type WHEN 'one' THEN 1 WHEN 'two' THEN 2 WHEN 'three' THEN 3 WHEN 'four' THEN 4 WHEN 'six' THEN 6 ELSE 0 END;
  v_extras := CASE WHEN p_event_type IN ('wide','no_ball','bye','leg_bye') THEN 1 ELSE 0 END;
  p_dismissal_flag := p_event_type='wicket';
  IF p_dismissal_flag AND (p_dismissal_type IS NULL OR p_dismissal_type NOT IN ('simple_out','run_out','gully_out')) THEN RAISE EXCEPTION 'Invalid dismissal'; END IF;
  IF NOT p_dismissal_flag THEN p_dismissal_type := NULL; END IF;
  IF p_event_type='gully_chance' OR p_dismissal_type='gully_out' THEN
    SELECT count(*)+1 INTO v_count FROM gully_chances g JOIN ball_by_ball b ON b.id=g.ball_by_ball_id WHERE b.innings_id=p_innings_id AND g.batter_id=v_innings.striker_id;
    IF v_count>3 OR (v_count=3) IS DISTINCT FROM p_dismissal_flag THEN RAISE EXCEPTION 'Invalid gully count'; END IF;
  ELSE v_count:=0; END IF;
  p_runs_scored := jsonb_build_object('legal_balls',p_batsman_scored_runs,'extras',v_extras,'wides',CASE WHEN p_event_type='wide' THEN 1 ELSE 0 END,'no_balls',CASE WHEN p_event_type='no_ball' THEN 1 ELSE 0 END,'byes',CASE WHEN p_event_type='bye' THEN 1 ELSE 0 END,'leg_byes',CASE WHEN p_event_type='leg_bye' THEN 1 ELSE 0 END);
  v_added := p_batsman_scored_runs+v_extras;
  p_boundary_flag := p_event_type IN ('four','six');
  p_strike_rotated := ((p_batsman_scored_runs + CASE WHEN p_event_type IN ('bye','leg_bye') THEN 1 ELSE 0 END)%2=1) <> p_over_complete;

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

  IF v_count>0 THEN INSERT INTO gully_chances(ball_by_ball_id,batter_id,chance_number,is_out) VALUES(v_existing.id,v_innings.striker_id,v_count,p_dismissal_flag); END IF;
  v_total_runs := v_innings.total_runs + v_added;

  -- Strike rotation (odd completed runs, or explicit over-end rotation)
  v_new_striker := v_innings.striker_id;
  v_new_non_striker := v_innings.non_striker_id;
  IF p_dismissal_flag THEN v_new_striker := NULL; END IF;
  IF p_strike_rotated THEN
    v_new_striker := v_innings.non_striker_id;
    v_new_non_striker := CASE WHEN p_dismissal_flag THEN NULL ELSE v_innings.striker_id END;
  END IF;

  UPDATE innings SET
    overs_bowled = (v_innings.legal_balls + CASE WHEN v_legal_ball THEN 1 ELSE 0 END)/6,
    legal_balls   = v_innings.legal_balls + (CASE WHEN v_legal_ball THEN 1 ELSE 0 END),
    wickets_fall  = v_innings.wickets_fall + (CASE WHEN p_dismissal_flag THEN 1 ELSE 0 END),
    total_runs    = v_total_runs,
    extras_total  = v_innings.extras_total + COALESCE((p_runs_scored->>'extras')::int, 0),
    striker_id        = v_new_striker,
    non_striker_id    = v_new_non_striker,
    current_bowler_id = v_innings.current_bowler_id,
    completed_at  = CASE
      -- ALL OUT AT 8 WICKETS (9 playing players)
      WHEN v_innings.wickets_fall + (CASE WHEN p_dismissal_flag THEN 1 ELSE 0 END) >= 8 THEN now()
      -- overs exhausted
      WHEN v_innings.legal_balls + (CASE WHEN v_legal_ball THEN 1 ELSE 0 END) >= v_t.overs_per_innings*6 THEN now()
      WHEN v_innings.target IS NOT NULL AND v_total_runs >= v_innings.target THEN now()
      ELSE v_innings.completed_at
    END,
    updated_at = now()
  WHERE id = p_innings_id;

  -- Derived snapshots (exactly reversible by rpc_undo_full)
  v_is_four := (p_batsman_scored_runs = 4 AND v_legal_ball);
  v_is_six  := (p_batsman_scored_runs = 6 AND v_legal_ball);

  PERFORM public.rpc_apply_batting(
    p_innings_id, v_innings.striker_id,
    CASE WHEN p_event_type IN ('wide','bye','leg_bye') THEN 0 ELSE GREATEST(0, p_batsman_scored_runs) END,
    v_legal_ball, v_is_four, v_is_six
  );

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

  PERFORM public.rpc_apply_bowling(
    p_innings_id, v_innings.current_bowler_id, CASE WHEN p_event_type IN ('bye','leg_bye') THEN 0 ELSE v_added END, v_legal_ball,
    p_dismissal_flag AND (p_dismissal_type = 'simple_out' OR p_dismissal_type = 'gully_out'),
    v_is_four, v_is_six
  );

  RETURN v_existing;
END;
$function$;

CREATE OR REPLACE FUNCTION public.rpc_record_gully_chance(p_innings_id uuid,p_batter_id uuid,p_idempotency_key uuid DEFAULT NULL) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE i innings%ROWTYPE; n integer; e ball_by_ball%ROWTYPE;
BEGIN
 IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admin access required'; END IF;
 SELECT * INTO i FROM innings WHERE id=p_innings_id FOR UPDATE;
 IF p_idempotency_key IS NOT NULL THEN SELECT g.chance_number INTO n FROM gully_chances g JOIN ball_by_ball b ON b.id=g.ball_by_ball_id WHERE b.idempotency_key=p_idempotency_key AND b.innings_id=p_innings_id; IF FOUND THEN RETURN n; END IF; END IF;
 IF i.id IS NULL OR p_batter_id IS DISTINCT FROM i.striker_id THEN RAISE EXCEPTION 'Select current striker'; END IF;
 SELECT count(*)+1 INTO n FROM gully_chances g JOIN ball_by_ball b ON b.id=g.ball_by_ball_id WHERE b.innings_id=p_innings_id AND g.batter_id=p_batter_id;
 e:=public.rpc_score_event(i.id,i.legal_balls/6+1,i.legal_balls%6+1,i.striker_id,i.non_striker_id,i.current_bowler_id,'{}'::jsonb,0,p_dismissal_flag=>n=3,p_dismissal_type=>CASE WHEN n=3 THEN 'gully_out'::dismissal_type ELSE NULL END,p_event_type=>CASE WHEN n=3 THEN 'wicket'::event_type ELSE 'gully_chance'::event_type END,p_idempotency_key=>p_idempotency_key);
 RETURN n;
END; $$;

CREATE OR REPLACE FUNCTION public.rpc_select_next_bowler(p_innings_id uuid, p_bowler_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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

  IF v_innings.completed_at IS NOT NULL OR v_innings.legal_balls=0 OR v_innings.legal_balls%6<>0 THEN RAISE EXCEPTION 'Bowler changes only between overs'; END IF;
  IF NOT EXISTS(SELECT 1 FROM ball_by_ball WHERE innings_id=p_innings_id AND over_number=v_innings.legal_balls/6 AND bowler_id=v_innings.current_bowler_id AND event_type NOT IN ('wide','no_ball','strike_swap')) THEN RAISE EXCEPTION 'Next bowler already selected'; END IF;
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
  SELECT count(*) INTO v_bowler_overs
  FROM ball_by_ball
  WHERE innings_id = p_innings_id AND bowler_id = p_bowler_id
    AND event_type NOT IN ('wide', 'no_ball','strike_swap');

  IF v_bowler_overs + 6 > v_max_overs * 6 THEN
    RAISE EXCEPTION 'Bowler has reached the maximum of % overs', v_max_overs;
  END IF;

  UPDATE innings SET current_bowler_id = p_bowler_id, updated_at = now()
  WHERE id = p_innings_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.rpc_undo_full(p_match_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  v_limit integer;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  IF EXISTS(SELECT 1 FROM matches WHERE id=p_match_id AND status='completed') THEN RAISE EXCEPTION 'Cannot undo confirmed result'; END IF;
  PERFORM 1 FROM innings WHERE match_id=p_match_id ORDER BY inning_number FOR UPDATE;
  SELECT b.* INTO v_event
  FROM ball_by_ball b
  JOIN innings i ON i.id = b.innings_id
  WHERE i.match_id = p_match_id
  ORDER BY b.created_at DESC
  LIMIT 1
  FOR UPDATE OF b;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No events to undo';
  END IF;

  SELECT * INTO v_innings FROM innings WHERE id = v_event.innings_id FOR UPDATE;

  IF EXISTS(SELECT 1 FROM innings WHERE match_id=p_match_id AND inning_number>v_innings.inning_number) THEN RAISE EXCEPTION 'Cannot undo across innings'; END IF;
  SELECT t.overs_per_innings*6 INTO v_limit FROM tournaments t JOIN matches m ON m.tournament_id=t.id WHERE m.id=p_match_id;
  v_legal := (v_event.event_type NOT IN ('wide', 'no_ball','strike_swap'));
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

  IF v_event.event_type <> 'strike_swap' THEN
  PERFORM public.rpc_undo_batting(
    v_event.innings_id, v_event.batsman_id, v_bat_runs, v_legal, v_was_four, v_was_six
  );

  -- Undo bowling snapshot (wides/no-balls: bowler concedes the extra run)
  PERFORM public.rpc_undo_bowling(
    v_event.innings_id, v_event.bowler_id, CASE WHEN v_event.event_type IN ('bye','leg_bye') THEN 0 ELSE v_added END, v_legal,
    v_event.dismissal_flag AND (v_event.dismissal_type = 'simple_out' OR v_event.dismissal_type = 'gully_out'),
    v_event.over_complete, v_event.over_number
  );

  END IF;
  -- Restore innings totals AND live state (striker/non-striker/bowler)
  UPDATE innings SET
    overs_bowled = GREATEST(0,v_innings.legal_balls - CASE WHEN v_legal THEN 1 ELSE 0 END)/6,
    legal_balls       = GREATEST(0, v_innings.legal_balls - (CASE WHEN v_legal THEN 1 ELSE 0 END)),
    wickets_fall      = GREATEST(0, v_new_wickets),
    total_runs        = GREATEST(0, v_innings.total_runs - v_added),
    extras_total      = GREATEST(0, v_innings.extras_total - COALESCE((v_event.runs_scored->>'extras')::int,0)),
    striker_id        = v_event.batsman_id,
    non_striker_id    = v_event.non_striker_id,
    current_bowler_id = v_event.bowler_id,
    completed_at      = CASE
      WHEN v_innings.completed_at IS NOT NULL AND v_new_wickets < 8
        AND GREATEST(0, v_innings.legal_balls - (CASE WHEN v_legal THEN 1 ELSE 0 END)) < v_limit
      THEN NULL
      ELSE v_innings.completed_at
    END,
    updated_at = now()
  WHERE id = v_event.innings_id;

  -- Undo the dismissal mark in the batting snapshot
  IF v_event.dismissal_flag THEN
    UPDATE batting SET is_out = false, dismissal_type = NULL
    WHERE innings_id = v_event.innings_id
      AND player_id = v_event.batsman_id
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
$function$;

CREATE OR REPLACE FUNCTION public.rpc_set_openers(p_match_id uuid, p_striker uuid, p_non_striker uuid, p_bowler uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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

  IF EXISTS(SELECT 1 FROM innings WHERE match_id=p_match_id AND inning_number=2) OR EXISTS(SELECT 1 FROM innings WHERE match_id=p_match_id AND completed_at IS NULL) THEN RAISE EXCEPTION 'Openers already selected'; END IF;
  IF EXISTS(SELECT 1 FROM innings WHERE match_id=p_match_id AND inning_number=1) THEN
    SELECT bowling_team_id,batting_team_id INTO v_batting_team,v_bowling_team FROM innings WHERE match_id=p_match_id AND inning_number=1;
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
                         striker_id, non_striker_id, current_bowler_id,target)
    VALUES (p_match_id, v_inning_no, v_batting_team, v_bowling_team, now(),
            p_striker, p_non_striker, p_bowler,CASE WHEN v_inning_no=2 THEN (SELECT total_runs+1 FROM innings WHERE match_id=p_match_id AND inning_number=1) ELSE NULL END)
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
$function$;
REVOKE ALL ON FUNCTION public.rpc_record_gully_chance(uuid,uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rpc_record_gully_chance(uuid,uuid,uuid) TO authenticated;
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
  IF m.status <> 'upcoming' THEN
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

  IF team_a IS NULL OR team_b IS NULL OR p_toss_winner IS NULL OR p_toss_winner NOT IN (team_a,team_b) THEN RAISE EXCEPTION 'Invalid match teams or toss'; END IF;
  PERFORM public.rpc_set_playing9(p_match_id,team_a,p_playing_a,p_sub_a);
  PERFORM public.rpc_set_playing9(p_match_id,team_b,p_playing_b,p_sub_b);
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
CREATE OR REPLACE FUNCTION public.rpc_apply_bowling(p_innings_id uuid, p_bowler_id uuid, p_runs_conceded integer, p_is_legal boolean, p_is_wicket boolean, p_is_four boolean, p_is_six boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
      CASE WHEN b.event_type IN ('bye','leg_bye','strike_swap') THEN 0 ELSE COALESCE((b.runs_scored->>'legal_balls')::int,0) + COALESCE((b.runs_scored->>'extras')::int,0) END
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
$function$
;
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
      CASE WHEN b.event_type IN ('bye','leg_bye','strike_swap') THEN 0 ELSE COALESCE((b.runs_scored->>'legal_balls')::int,0) + COALESCE((b.runs_scored->>'extras')::int,0) END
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
GRANT EXECUTE ON FUNCTION public.is_admin() TO anon;
COMMIT;
