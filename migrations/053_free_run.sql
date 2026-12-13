-- Update 053: install only between matches. No existing score rows are changed.
BEGIN;
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM public.matches WHERE status='live') THEN
  RAISE EXCEPTION 'Finish the live match before installing 053';
 END IF;
END $$;
ALTER TYPE public.event_type ADD VALUE IF NOT EXISTS 'free_run';
COMMIT;
BEGIN;
DO $patch$
DECLARE d text; original text;
BEGIN
 LOCK TABLE public.matches IN SHARE MODE;
 IF EXISTS (SELECT 1 FROM public.matches WHERE status='live') THEN RAISE EXCEPTION 'Finish the live match before installing 053'; END IF;
 SELECT pg_get_functiondef('public.rpc_score_event(uuid,integer,integer,uuid,uuid,uuid,jsonb,integer,boolean,boolean,public.dismissal_type,uuid,boolean,boolean,public.event_type,uuid)'::regprocedure) INTO d;
 original := d;
 IF position($new$'dot','one','free_run','two','three','four','six','wide','no_ball','bye','leg_bye','wicket','gully_chance'$new$ in d)=0 THEN
  IF position($old$'dot','one','two','three','four','six','wide','no_ball','bye','leg_bye','wicket','gully_chance'$old$ in d)=0 THEN RAISE EXCEPTION '053: scoring function differs from expected source; stop and review'; END IF;
  d := replace(d,$old$'dot','one','two','three','four','six','wide','no_ball','bye','leg_bye','wicket','gully_chance'$old$,$new$'dot','one','free_run','two','three','four','six','wide','no_ball','bye','leg_bye','wicket','gully_chance'$new$);
 END IF;
 IF position($new$WHEN 'one' THEN 1 WHEN 'free_run' THEN 1 WHEN 'two'$new$ in d)=0 THEN
  IF position($old$WHEN 'one' THEN 1 WHEN 'two'$old$ in d)=0 THEN RAISE EXCEPTION '053: scoring function differs from expected source; stop and review'; END IF;
  d := replace(d,$old$WHEN 'one' THEN 1 WHEN 'two'$old$,$new$WHEN 'one' THEN 1 WHEN 'free_run' THEN 1 WHEN 'two'$new$);
 END IF;
 IF position($new$p_strike_rotated := CASE WHEN p_event_type='free_run' THEN p_over_complete ELSE ((p_batsman_scored_runs + CASE WHEN p_event_type IN ('bye','leg_bye') THEN 1 ELSE 0 END)%2=1) <> p_over_complete END;$new$ in d)=0 THEN
  IF position($old$p_strike_rotated := ((p_batsman_scored_runs + CASE WHEN p_event_type IN ('bye','leg_bye') THEN 1 ELSE 0 END)%2=1) <> p_over_complete;$old$ in d)=0 THEN RAISE EXCEPTION '053: scoring function differs from expected source; stop and review'; END IF;
  d := replace(d,$old$p_strike_rotated := ((p_batsman_scored_runs + CASE WHEN p_event_type IN ('bye','leg_bye') THEN 1 ELSE 0 END)%2=1) <> p_over_complete;$old$,$new$p_strike_rotated := CASE WHEN p_event_type='free_run' THEN p_over_complete ELSE ((p_batsman_scored_runs + CASE WHEN p_event_type IN ('bye','leg_bye') THEN 1 ELSE 0 END)%2=1) <> p_over_complete END;$new$);
 END IF;
 IF d IS DISTINCT FROM original THEN EXECUTE d; END IF;
END;
$patch$;
COMMIT;
