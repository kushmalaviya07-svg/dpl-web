BEGIN;
-- Requires Update 025. Install between matches.
DO $$ BEGIN IF EXISTS (SELECT 1 FROM public.matches WHERE status='live') THEN RAISE EXCEPTION 'Finish or restore live match before installing 026'; END IF; END $$;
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
  v_dismissed uuid;
  v_max_wickets integer;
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
  IF p_event_type='wicket' AND p_dismissal_type='run_out' THEN
    IF p_batsman_scored_runs IS NULL OR p_batsman_scored_runs NOT BETWEEN 0 AND 3 THEN RAISE EXCEPTION 'Run out completed runs must be 0, 1, 2 or 3'; END IF;
  ELSE
  p_batsman_scored_runs := CASE p_event_type WHEN 'one' THEN 1 WHEN 'two' THEN 2 WHEN 'three' THEN 3 WHEN 'four' THEN 4 WHEN 'six' THEN 6 ELSE 0 END;
  END IF;
  v_extras := CASE WHEN p_event_type IN ('wide','no_ball','bye','leg_bye') THEN 1 ELSE 0 END;
  p_dismissal_flag := p_event_type='wicket';
  IF p_dismissal_flag AND (p_dismissal_type IS NULL OR p_dismissal_type NOT IN ('simple_out','run_out','gully_out')) THEN RAISE EXCEPTION 'Invalid dismissal'; END IF;
  IF NOT p_dismissal_flag THEN p_dismissal_type := NULL; END IF;
  v_dismissed:=v_innings.striker_id;
  IF p_dismissal_flag AND p_dismissal_type='run_out' THEN
    v_dismissed:=coalesce(nullif(p_runs_scored->>'dismissed_player_id','')::uuid,v_innings.striker_id);
    IF v_dismissed NOT IN (v_innings.striker_id,v_innings.non_striker_id) THEN RAISE EXCEPTION 'Dismissed batter must be at crease'; END IF;
    IF p_fielder_involved IS NULL OR NOT EXISTS(SELECT 1 FROM match_teams WHERE match_id=v_innings.match_id AND team_id=v_innings.bowling_team_id AND playing_9 @> to_jsonb(ARRAY[p_fielder_involved])) THEN RAISE EXCEPTION 'Choose an eligible fielder'; END IF;
  ELSE p_fielder_involved:=NULL; END IF;
  SELECT coalesce(nullif(jsonb_array_length(playing_9),0)-1,9) INTO v_max_wickets FROM match_teams WHERE match_id=v_innings.match_id AND team_id=v_innings.batting_team_id;
  v_max_wickets:=coalesce(v_max_wickets,9);
  IF p_event_type='gully_chance' OR p_dismissal_type='gully_out' THEN
    SELECT count(*)+1 INTO v_count FROM gully_chances g JOIN ball_by_ball b ON b.id=g.ball_by_ball_id WHERE b.innings_id=p_innings_id AND g.batter_id=v_innings.striker_id;
    IF v_count>3 OR (v_count=3) IS DISTINCT FROM p_dismissal_flag THEN RAISE EXCEPTION 'Invalid gully count'; END IF;
  ELSE v_count:=0; END IF;
  p_runs_scored := jsonb_build_object('legal_balls',p_batsman_scored_runs,'extras',v_extras,'wides',CASE WHEN p_event_type='wide' THEN 1 ELSE 0 END,'no_balls',CASE WHEN p_event_type='no_ball' THEN 1 ELSE 0 END,'byes',CASE WHEN p_event_type='bye' THEN 1 ELSE 0 END,'leg_byes',CASE WHEN p_event_type='leg_bye' THEN 1 ELSE 0 END);
  IF p_dismissal_flag THEN p_runs_scored:=p_runs_scored||jsonb_build_object('dismissed_player_id',v_dismissed); END IF;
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
  IF p_dismissal_flag THEN
    IF v_dismissed=v_new_striker THEN v_new_striker:=NULL; ELSE v_new_non_striker:=NULL; END IF;
  END IF;
  IF p_strike_rotated THEN
    v_new_striker:=CASE WHEN p_dismissal_flag AND v_dismissed=v_innings.non_striker_id THEN NULL ELSE v_innings.non_striker_id END;
    v_new_non_striker:=CASE WHEN p_dismissal_flag AND v_dismissed=v_innings.striker_id THEN NULL ELSE v_innings.striker_id END;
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
      WHEN v_innings.wickets_fall + (CASE WHEN p_dismissal_flag THEN 1 ELSE 0 END) >= v_max_wickets THEN now()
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

  IF p_dismissal_flag THEN
    INSERT INTO batting(innings_id,player_id) VALUES(p_innings_id,v_dismissed) ON CONFLICT(innings_id,player_id) DO NOTHING;
    UPDATE batting SET is_out=true,dismissal_type=p_dismissal_type WHERE innings_id=p_innings_id AND player_id=v_dismissed;
  END IF;

  PERFORM public.rpc_apply_bowling(
    p_innings_id, v_innings.current_bowler_id, CASE WHEN p_event_type IN ('bye','leg_bye') THEN 0 ELSE v_added END, v_legal_ball,
    p_dismissal_flag AND (p_dismissal_type = 'simple_out' OR p_dismissal_type = 'gully_out'),
    v_is_four, v_is_six
  );

  RETURN v_existing;
END;
$function$;
COMMIT;
