-- Retain the deployed scoring checks and stop if its definition has changed.
DO $migration$
DECLARE
  fn text;
  before_change text;
BEGIN
  SELECT pg_get_functiondef(oid) INTO STRICT fn FROM pg_proc
    WHERE pronamespace='public'::regnamespace AND proname='rpc_score_event';
  IF position('no_ball_choice' in fn)>0 THEN RETURN; END IF;
  before_change := fn;
  fn := replace(fn,$old$v_max_wickets integer;$old$,$new$v_max_wickets integer;
  v_nb text;
  v_free boolean := false;$new$);
  IF fn=before_change THEN RAISE EXCEPTION 'Unexpected scoring function version'; END IF;
  before_change := fn;
  fn := replace(fn,$old$IF p_event_type='wicket' AND p_dismissal_type='run_out' THEN$old$,$new$IF p_event_type='no_ball' THEN
    -- Old clients send 1 in the batter field for a plain no-ball.
    v_nb := coalesce(p_runs_scored->>'no_ball_choice','0');
    IF v_nb NOT IN ('0','1','2','3','4','6','#1') THEN RAISE EXCEPTION 'Invalid no-ball runs'; END IF;
    v_free := v_nb='#1';
    p_batsman_scored_runs := CASE WHEN v_free THEN 1 ELSE v_nb::int END;
    IF p_dismissal_type IS NOT NULL AND (p_dismissal_type <> 'run_out'
      OR nullif(p_runs_scored->>'dismissed_player_id','') IS NULL)
      THEN RAISE EXCEPTION 'Select the run-out batter'; END IF;
    IF p_dismissal_type='run_out' AND v_innings.target IS NOT NULL
      AND v_innings.total_runs+1+p_batsman_scored_runs >= v_innings.target
      THEN RAISE EXCEPTION 'Target reached. Record the no-ball without a run out.'; END IF;
  ELSIF p_event_type='wicket' AND p_dismissal_type='run_out' THEN$new$);
  IF fn=before_change THEN RAISE EXCEPTION 'Unexpected scoring function version'; END IF;
  before_change := fn;
  fn := replace(fn,$old$p_dismissal_flag := p_event_type='wicket';$old$,$new$p_dismissal_flag := p_event_type='wicket' OR (p_event_type='no_ball' AND p_dismissal_type IS NOT DISTINCT FROM 'run_out');$new$);
  IF fn=before_change THEN RAISE EXCEPTION 'Unexpected scoring function version'; END IF;
  before_change := fn;
  fn := replace(fn,$old$v_added := p_batsman_scored_runs+v_extras;$old$,$new$IF v_nb IS NOT NULL THEN p_runs_scored:=p_runs_scored||jsonb_build_object('no_ball_choice',v_nb); END IF;
  v_added := p_batsman_scored_runs+v_extras;$new$);
  IF fn=before_change THEN RAISE EXCEPTION 'Unexpected scoring function version'; END IF;
  before_change := fn;
  fn := replace(fn,$old$p_boundary_flag := p_event_type IN ('four','six');$old$,$new$p_boundary_flag := p_batsman_scored_runs IN (4,6);$new$);
  IF fn=before_change THEN RAISE EXCEPTION 'Unexpected scoring function version'; END IF;
  before_change := fn;
  fn := replace(fn,$old$CASE WHEN p_event_type='free_run' THEN$old$,$new$CASE WHEN p_event_type='free_run' OR v_free THEN$new$);
  IF fn=before_change THEN RAISE EXCEPTION 'Unexpected scoring function version'; END IF;
  before_change := fn;
  fn := replace(fn,$old$= 4 AND v_legal_ball$old$,$new$= 4$new$);
  IF fn=before_change THEN RAISE EXCEPTION 'Unexpected scoring function version'; END IF;
  before_change := fn;
  fn := replace(fn,$old$= 6 AND v_legal_ball$old$,$new$= 6$new$);
  IF fn=before_change THEN RAISE EXCEPTION 'Unexpected scoring function version'; END IF;
  EXECUTE fn;
END $migration$;
