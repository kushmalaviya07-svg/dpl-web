BEGIN;
-- Install between matches. Existing nine-player match history remains valid.
DO $$ BEGIN IF EXISTS(SELECT 1 FROM matches WHERE status='live') OR EXISTS(SELECT 1 FROM auction_state WHERE status='live') THEN RAISE EXCEPTION 'Finish or restore trial activity before installing 025'; END IF; END $$;
ALTER TABLE tournaments DROP CONSTRAINT IF EXISTS tournaments_all_out_wickets_check;
ALTER TABLE tournaments ADD CONSTRAINT tournaments_all_out_wickets_check CHECK(all_out_wickets IN (8,9));
ALTER TABLE tournaments ALTER COLUMN all_out_wickets SET DEFAULT 9;
UPDATE tournaments SET all_out_wickets=9;
UPDATE team_players SET is_playing=true,is_substitute=false;
ALTER TABLE auction_state ALTER COLUMN scheduled_at SET DEFAULT '2026-12-08 21:00:00+05:30';
UPDATE auction_state SET scheduled_at='2026-12-08 21:00:00+05:30',version=version+1 WHERE id=1 AND status='setup';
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
  p_batsman_scored_runs := CASE p_event_type WHEN 'one' THEN 1 WHEN 'two' THEN 2 WHEN 'three' THEN 3 WHEN 'four' THEN 4 WHEN 'six' THEN 6 ELSE 0 END;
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
      WHEN v_innings.completed_at IS NOT NULL AND v_new_wickets < coalesce((SELECT nullif(jsonb_array_length(playing_9),0)-1 FROM match_teams WHERE match_id=v_innings.match_id AND team_id=v_innings.batting_team_id),9)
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
      AND player_id = coalesce(nullif(v_event.runs_scored->>'dismissed_player_id','')::uuid,v_event.batsman_id)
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

CREATE OR REPLACE FUNCTION public.rpc_start_match_10(p_match_id uuid,p_toss_winner uuid,p_toss_decision text,p_replacements jsonb DEFAULT '[]'::jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE m matches%rowtype; t record; c auction_candidates%rowtype; incoming auction_candidates%rowtype; r jsonb; ids uuid[]; pid uuid; used uuid[]:=ARRAY[]::uuid[]; n int;
BEGIN
 IF NOT coalesce(public.is_admin(),false) THEN RAISE EXCEPTION 'Admin required'; END IF;
 PERFORM 1 FROM auction_state WHERE id=1 AND status='complete' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Complete auction first'; END IF;
 SELECT * INTO STRICT m FROM matches WHERE id=p_match_id FOR UPDATE;
 IF m.status<>'upcoming' OR EXISTS(SELECT 1 FROM innings WHERE match_id=m.id) THEN RAISE EXCEPTION 'Match must be upcoming'; END IF;
 IF EXISTS(SELECT 1 FROM matches WHERE status='live') THEN RAISE EXCEPTION 'Finish current live match first'; END IF;
 IF p_toss_decision NOT IN ('bat_first','bowl_first') OR p_toss_decision IS NULL OR p_toss_winner IS NULL OR NOT EXISTS(SELECT 1 FROM match_teams WHERE match_id=m.id AND team_id=p_toss_winner) THEN RAISE EXCEPTION 'Invalid toss'; END IF;
 IF (SELECT count(*) FROM match_teams WHERE match_id=m.id)<>2 THEN RAISE EXCEPTION 'Need two teams'; END IF;
 IF jsonb_typeof(p_replacements) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Invalid replacement list'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(p_replacements) x GROUP BY x->>'out_id' HAVING count(*)>1) OR EXISTS(SELECT 1 FROM jsonb_array_elements(p_replacements) x GROUP BY x->>'in_id' HAVING count(*)>1) THEN RAISE EXCEPTION 'Duplicate replacement'; END IF;
 FOR r IN SELECT * FROM jsonb_array_elements(p_replacements) LOOP
   IF NOT EXISTS(SELECT 1 FROM auction_candidates ac JOIN match_teams mt ON mt.team_id=ac.team_id WHERE mt.match_id=m.id AND ac.id=(r->>'out_id')::uuid AND ac.kind IN ('owner','retained','sold')) THEN RAISE EXCEPTION 'Invalid outgoing player'; END IF;
   IF NOT EXISTS(SELECT 1 FROM auction_candidates WHERE id=(r->>'in_id')::uuid AND kind='candidate' AND team_id IS NULL) THEN RAISE EXCEPTION 'Replacement must be unassigned auction candidate'; END IF;
 END LOOP;
 FOR t IN SELECT team_id FROM match_teams WHERE match_id=m.id ORDER BY team_id LOOP
   ids:=ARRAY[]::uuid[]; n:=0;
   FOR c IN SELECT * FROM auction_candidates WHERE team_id=t.team_id AND kind IN ('owner','retained','sold') ORDER BY name,id LOOP
     n:=n+1; pid:=c.player_id;
     IF pid IS NULL THEN RAISE EXCEPTION 'Publish auction squads before match'; END IF;
     SELECT x INTO r FROM jsonb_array_elements(p_replacements) x WHERE (x->>'out_id')::uuid=c.id;
     IF FOUND THEN
       SELECT * INTO STRICT incoming FROM auction_candidates WHERE id=(r->>'in_id')::uuid FOR UPDATE;
       pid:=incoming.player_id;
       IF pid IS NULL THEN
         INSERT INTO players(full_name,role,photo_url) VALUES(incoming.name,'allrounder',incoming.photo_url) RETURNING id INTO pid;
         UPDATE auction_candidates SET player_id=pid WHERE id=incoming.id;
       END IF;
       IF EXISTS(SELECT 1 FROM team_players WHERE player_id=pid) THEN RAISE EXCEPTION 'Replacement already belongs to a scoring squad'; END IF;
       INSERT INTO substitutions(match_id,team_id,player_out_id,player_in_id,over_number,ball_number) VALUES(m.id,t.team_id,c.player_id,pid,NULL,NULL);
     END IF;
     IF pid=ANY(used) THEN RAISE EXCEPTION 'Player cannot appear twice in a match'; END IF;
     used:=array_append(used,pid); ids:=array_append(ids,pid);
   END LOOP;
   IF n<>10 THEN RAISE EXCEPTION 'Each team needs exactly ten auction-assigned players'; END IF;
   UPDATE match_teams SET playing_9=to_jsonb(ids),substitute_id=NULL WHERE match_id=m.id AND team_id=t.team_id;
 END LOOP;
 UPDATE matches SET toss_winner=p_toss_winner,toss_decision=p_toss_decision,status='live',updated_at=now() WHERE id=m.id;
END $$;
REVOKE ALL ON FUNCTION public.rpc_start_match_10(uuid,uuid,text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rpc_start_match_10(uuid,uuid,text,jsonb) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.rpc_start_match(uuid,uuid[],uuid,uuid[],uuid,uuid,text) FROM PUBLIC,anon,authenticated;
REVOKE EXECUTE ON FUNCTION public.rpc_set_playing9(uuid,uuid,uuid[],uuid) FROM PUBLIC,anon,authenticated;
REVOKE EXECUTE ON FUNCTION public.rpc_substitute_player_v2(uuid,uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
REVOKE EXECUTE ON FUNCTION public.rpc_substitute_player(uuid,uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.rpc_update_points_table(p_tournament_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE cfg jsonb; t record; m record;
BEGIN
 SELECT points_config INTO STRICT cfg FROM tournaments WHERE id=p_tournament_id FOR UPDATE;
 DELETE FROM points_table WHERE tournament_id=p_tournament_id;
 INSERT INTO points_table(tournament_id,team_id) SELECT p_tournament_id,id FROM teams WHERE tournament_id=p_tournament_id;
 FOR m IN SELECT mt.team_id, ma.winner,ma.result FROM matches ma JOIN match_teams mt ON mt.match_id=ma.id WHERE ma.tournament_id=p_tournament_id AND ma.status='completed' AND ma.match_type='league' LOOP
 UPDATE points_table SET matches_played=matches_played+1,
 won=won+CASE WHEN m.winner=m.team_id THEN 1 ELSE 0 END,
 lost=lost+CASE WHEN m.winner IS NOT NULL AND m.winner<>m.team_id THEN 1 ELSE 0 END,
 tied=tied+CASE WHEN m.winner IS NULL AND lower(coalesce(m.result,'')) IN ('match tied','tie','tied') THEN 1 ELSE 0 END,
 no_result=no_result+CASE WHEN m.winner IS NULL AND lower(coalesce(m.result,'')) NOT IN ('match tied','tie','tied') THEN 1 ELSE 0 END
 WHERE tournament_id=p_tournament_id AND team_id=m.team_id;
 END LOOP;
 UPDATE points_table SET points=won*coalesce((cfg->>'win')::int,2)+lost*coalesce((cfg->>'loss')::int,0)+tied*coalesce((cfg->>'tie')::int,1)+no_result*coalesce((cfg->>'no_result')::int,1) WHERE tournament_id=p_tournament_id;
 WITH innings_data AS (SELECT i.*, CASE WHEN i.wickets_fall>=coalesce((SELECT nullif(jsonb_array_length(playing_9),0)-1 FROM match_teams WHERE match_id=i.match_id AND team_id=i.batting_team_id),8) THEN tr.overs_per_innings*6 ELSE i.legal_balls END AS effective_balls FROM innings i JOIN matches ma ON ma.id=i.match_id JOIN tournaments tr ON tr.id=ma.tournament_id WHERE ma.tournament_id=p_tournament_id AND ma.status='completed' AND ma.match_type='league' AND (ma.winner IS NOT NULL OR lower(coalesce(ma.result,'')) IN ('match tied','tie','tied'))), totals AS (SELECT team_id,sum(rf) rf,sum(bf) bf,sum(ra) ra,sum(ba) ba FROM (SELECT batting_team_id team_id,total_runs rf,effective_balls bf,0 ra,0 ba FROM innings_data UNION ALL SELECT bowling_team_id,0,0,total_runs,effective_balls FROM innings_data) s GROUP BY team_id)
 UPDATE points_table pt SET nrr=round(coalesce(6.0*totals.rf/nullif(totals.bf,0),0)-coalesce(6.0*totals.ra/nullif(totals.ba,0),0),3) FROM totals WHERE pt.team_id=totals.team_id AND pt.tournament_id=p_tournament_id;
END $$;
-- Restrict recalculation to privileged server routines / SQL editor.
REVOKE ALL ON FUNCTION public.rpc_update_points_table(uuid) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.rpc_finish_match(p_match_id uuid) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE m matches%ROWTYPE; a innings%ROWTYPE; b innings%ROWTYPE; win_id uuid; mt text; mv integer; msg text; team_name text; quota integer; max_wickets integer;
BEGIN
 IF NOT coalesce(public.is_admin(),false) THEN RAISE EXCEPTION 'Admin required'; END IF;
 SELECT * INTO STRICT m FROM matches WHERE id=p_match_id FOR UPDATE;
 IF m.status='completed' THEN RETURN coalesce(m.result,'Match completed'); END IF;
 IF m.status<>'live' THEN RAISE EXCEPTION 'Match is not live'; END IF;
 SELECT * INTO STRICT a FROM innings WHERE match_id=m.id AND inning_number=1;
 SELECT * INTO STRICT b FROM innings WHERE match_id=m.id AND inning_number=2;
 SELECT overs_per_innings INTO STRICT quota FROM tournaments WHERE id=m.tournament_id;
 IF a.completed_at IS NULL OR b.completed_at IS NULL OR b.target IS DISTINCT FROM a.total_runs+1 OR a.batting_team_id IS DISTINCT FROM b.bowling_team_id OR a.bowling_team_id IS DISTINCT FROM b.batting_team_id OR a.batting_team_id IS NULL OR b.batting_team_id IS NULL THEN RAISE EXCEPTION 'Both valid innings must be complete'; END IF;
 SELECT coalesce(nullif(jsonb_array_length(playing_9),0)-1,8) INTO max_wickets FROM match_teams WHERE match_id=m.id AND team_id=b.batting_team_id;
 max_wickets:=coalesce(max_wickets,8);
 IF b.total_runs < b.target AND b.wickets_fall<max_wickets AND b.legal_balls<quota*6 THEN RAISE EXCEPTION 'Chase is not complete'; END IF;
 IF b.total_runs>a.total_runs THEN win_id:=b.batting_team_id; mt:='wickets'; mv:=max_wickets-b.wickets_fall;
 ELSIF b.total_runs<a.total_runs THEN win_id:=a.batting_team_id; mt:='runs'; mv:=a.total_runs-b.total_runs;
 ELSE msg:='Match tied'; IF m.match_type<>'league' THEN RAISE EXCEPTION 'Tied playoff: use existing tie resolution workflow'; END IF; END IF;
 IF win_id IS NOT NULL THEN SELECT short_name INTO STRICT team_name FROM teams WHERE id=win_id; msg:=team_name||' won by '||mv||' '||mt; END IF;
 UPDATE matches SET status='completed',winner=win_id,margin_type=mt,margin_value=mv,result=msg,first_innings_total=a.total_runs,second_innings_total=b.total_runs,updated_at=now() WHERE id=m.id;
 IF m.match_type='league' THEN PERFORM public.rpc_update_points_table(m.tournament_id); END IF;
 RETURN msg;
END $$;
REVOKE ALL ON FUNCTION public.rpc_finish_match(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rpc_finish_match(uuid) TO authenticated;
-- Initialize or rebuild standings from existing completed league matches.
DO $$ DECLARE t record; BEGIN FOR t IN SELECT id FROM tournaments LOOP PERFORM public.rpc_update_points_table(t.id); END LOOP; END $$;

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
    SELECT b.player_id, p.full_name, p.initials, p.photo_url, string_agg(DISTINCT t.short_name, ' / ' ORDER BY t.short_name) AS team,
           SUM(b.runs) AS runs, SUM(b.balls) AS balls, SUM(b.fours) AS fours,
           SUM(b.sixes) AS sixes,
           COUNT(DISTINCT i.match_id) AS inns,
           MAX(b.runs) AS hs,
           SUM(CASE WHEN i.completed_at IS NULL AND i.started_at IS NOT NULL THEN 1 ELSE 0 END) AS live_inns
    FROM batting b
    JOIN innings i ON i.id = b.innings_id
    JOIN matches m ON m.id = i.match_id
    JOIN teams t ON t.id = i.batting_team_id
    JOIN players p ON p.id = b.player_id
    WHERE m.tournament_id = p_tournament_id AND m.status IN ('live','completed')
    GROUP BY b.player_id, p.full_name, p.initials, p.photo_url
  ),
  bowl AS (
    SELECT w.bowler_id AS player_id, p.full_name, p.initials, p.photo_url, string_agg(DISTINCT t.short_name, ' / ' ORDER BY t.short_name) AS team,
           SUM(w.wickets) AS wickets, SUM(w.legal_balls) AS balls, SUM(w.runs_conceded) AS runs,
           SUM(w.maidens) AS maidens,
           CASE WHEN SUM(w.legal_balls) > 0
                THEN ROUND(SUM(w.runs_conceded)::numeric * 6 / SUM(w.legal_balls), 2) ELSE 0 END AS economy,
           CASE WHEN SUM(w.legal_balls) > 0
                THEN ROUND(SUM(w.wickets)::numeric * 6 / SUM(w.legal_balls), 2) ELSE 0 END AS strike_rate
    FROM bowling w
    JOIN innings i ON i.id = w.innings_id
    JOIN matches m ON m.id = i.match_id
    JOIN teams t ON t.id = i.bowling_team_id
    JOIN players p ON p.id = w.bowler_id
    WHERE m.tournament_id = p_tournament_id AND m.status IN ('live','completed')
    GROUP BY w.bowler_id, p.full_name, p.initials, p.photo_url
  )
  SELECT jsonb_build_object(
    'most_runs', (
      SELECT COALESCE(json_agg(x ORDER BY x.runs DESC, x.balls ASC), '[]'::json)
      FROM (SELECT player_id, full_name, initials, photo_url, team, runs, balls, fours, sixes, hs, live_inns FROM bat WHERE runs > 0 ORDER BY runs DESC, balls ASC, player_id LIMIT 5) x
    ),
    'most_wickets', (
      SELECT COALESCE(json_agg(x ORDER BY x.wickets DESC, x.economy ASC), '[]'::json)
      FROM (SELECT player_id, full_name, initials, photo_url, team, wickets, balls, runs, economy, maidens, strike_rate FROM bowl WHERE wickets > 0 ORDER BY wickets DESC, economy ASC, player_id LIMIT 5) x
    ),
    'highest_scores', (
      SELECT COALESCE(json_agg(x ORDER BY x.hs DESC), '[]'::json)
      FROM (SELECT player_id, full_name, initials, photo_url, team, hs, runs FROM bat WHERE hs > 0 ORDER BY hs DESC, player_id LIMIT 5) x
    ),
    'best_economy', (
      SELECT COALESCE(json_agg(x ORDER BY x.economy ASC), '[]'::json)
      FROM (SELECT player_id, full_name, initials, photo_url, team, economy, wickets FROM bowl WHERE balls >= 12 ORDER BY economy ASC, player_id LIMIT 5) x
    ),
    'most_fours', (
      SELECT COALESCE(json_agg(x ORDER BY x.fours DESC), '[]'::json)
      FROM (SELECT player_id, full_name, initials, photo_url, team, fours FROM bat WHERE fours > 0 ORDER BY fours DESC, player_id LIMIT 5) x
    ),
    'most_sixes', (
      SELECT COALESCE(json_agg(x ORDER BY x.sixes DESC), '[]'::json)
      FROM (SELECT player_id, full_name, initials, photo_url, team, sixes FROM bat WHERE sixes > 0 ORDER BY sixes DESC, player_id LIMIT 5) x
    ),
    'strike_rates', (
      SELECT COALESCE(json_agg(x ORDER BY x.sr DESC), '[]'::json)
      FROM (SELECT player_id, full_name, initials, photo_url, team,
                   ROUND(runs::numeric * 100 / NULLIF(balls,0), 2) AS sr, runs, balls
            FROM bat WHERE balls >= 10 ORDER BY sr DESC, player_id LIMIT 5) x
    ),
    'pom', (
      SELECT COALESCE(json_agg(x ORDER BY x.awards DESC), '[]'::json)
      FROM (
        SELECT m.player_of_match AS player_id, p.full_name, p.initials, p.photo_url,
               COUNT(*) AS awards
        FROM matches m JOIN players p ON p.id = m.player_of_match
        WHERE m.tournament_id = p_tournament_id AND m.status = 'completed' AND m.player_of_match IS NOT NULL
        GROUP BY m.player_of_match, p.full_name, p.initials, p.photo_url
        ORDER BY awards DESC, player_id LIMIT 5
      ) x
    )
  ) INTO v_result;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_get_season_stats(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_get_season_stats(UUID) TO anon, authenticated;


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
  -- must be in the bowling team's match lineup
  IF NOT EXISTS (
    SELECT 1 FROM match_teams mt
    WHERE mt.match_id = v_innings.match_id AND mt.team_id = v_innings.bowling_team_id
      AND mt.playing_9 @> to_jsonb(ARRAY[p_bowler_id])
  ) THEN
    RAISE EXCEPTION 'Bowler must be from the bowling team''s match lineup';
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
  -- both batters must be in the batting team's match lineup
  SELECT count(*) INTO v_valid FROM match_teams
  WHERE match_id = p_match_id AND team_id = v_batting_team
    AND playing_9 @> to_jsonb(ARRAY[p_striker, p_non_striker]);
  IF v_valid = 0 THEN
    RAISE EXCEPTION 'Opening batters must be in the batting team''s match lineup';
  END IF;

  -- bowler must be in the bowling team's match lineup
  SELECT count(*) INTO v_valid FROM match_teams
  WHERE match_id = p_match_id AND team_id = v_bowling_team
    AND playing_9 @> to_jsonb(ARRAY[p_bowler]);
  IF v_valid = 0 THEN
    RAISE EXCEPTION 'Opening bowler must be in the bowling team''s match lineup';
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

  -- new batter must be from the match lineup
  SELECT count(*) INTO v_valid FROM match_teams
  WHERE match_id = v_innings.match_id AND team_id = v_batting_team
    AND playing_9 @> to_jsonb(ARRAY[p_batter_id]);
  IF v_valid = 0 THEN
    RAISE EXCEPTION 'Next batter must be from the match lineup';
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


COMMIT;
