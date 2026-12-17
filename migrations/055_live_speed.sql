-- Run once in Supabase SQL Editor before deploying the frontend.
BEGIN;
SET LOCAL lock_timeout = '3s';
CREATE INDEX IF NOT EXISTS dpl55_ball_order ON public.ball_by_ball(innings_id,created_at,id);
CREATE INDEX IF NOT EXISTS dpl55_innings_match ON public.innings(match_id,inning_number);
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['innings','matches'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime'
                   AND schemaname='public' AND tablename=t) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
    END IF;
  END LOOP;
END $$;

-- One consistent read. A cursor is valid only while the ordered prefix still matches.
-- Undo, reset and re-score automatically rebase clients onto the authoritative history.
CREATE OR REPLACE FUNCTION public.dpl55_state(p_match uuid, p_count integer DEFAULT 0, p_tail uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog,public AS $$
 WITH ins AS MATERIALIZED (SELECT i.* FROM public.innings i WHERE i.match_id=p_match),
 ids AS MATERIALIZED (
   SELECT b.id, row_number() OVER(ORDER BY i.inning_number,b.created_at,b.id) AS n
   FROM public.ball_by_ball b JOIN ins i ON i.id=b.innings_id
 ), cursor_ok AS (
   SELECT CASE WHEN EXISTS(SELECT 1 FROM ids WHERE n=p_count AND id=p_tail)
               THEN p_count ELSE 0 END AS retained
 )
 SELECT jsonb_build_object(
   'match',to_jsonb(m),
   'innings',coalesce((SELECT jsonb_agg(i ORDER BY i.inning_number) FROM ins i),'[]'::jsonb),
   'batting',coalesce((SELECT jsonb_agg(a) FROM public.batting a JOIN ins i ON a.innings_id=i.id),'[]'::jsonb),
   'bowling',coalesce((SELECT jsonb_agg(a) FROM public.bowling a JOIN ins i ON a.innings_id=i.id),'[]'::jsonb),
   'retained',c.retained,
   'ballByBall',coalesce((SELECT jsonb_agg(to_jsonb(b)-'idempotency_key' ORDER BY s.n)
        FROM ids s JOIN public.ball_by_ball b ON b.id=s.id WHERE s.n>c.retained),'[]'::jsonb)
 ) FROM public.matches m CROSS JOIN cursor_ok c WHERE m.id=p_match
$$;
REVOKE ALL ON FUNCTION public.dpl55_state(uuid,integer,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.dpl55_state(uuid,integer,uuid) TO anon,authenticated;

-- Preserve the existing server scoring rules and validation. Return committed state
-- in the same request. Never accept scores supplied by a spectator.
CREATE OR REPLACE FUNCTION public.dpl55_score(p_event jsonb,p_count integer DEFAULT 0,p_tail uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE
  inn public.innings%ROWTYPE;
  delivery public.ball_by_ball%ROWTYPE;
  key_id uuid := (p_event->>'p_idempotency_key')::uuid;
  f uuid := (p_event->>'p_fielder_involved')::uuid;
  award text := p_event#>>'{p_runs_scored,fielding_award_type}';
BEGIN
  IF public.is_admin() IS NOT TRUE THEN RAISE EXCEPTION 'Admin access required'; END IF;
  SELECT * INTO STRICT inn FROM public.innings WHERE id=(p_event->>'p_innings_id')::uuid FOR UPDATE;
  IF key_id IS NULL OR p_event->>'p_over_number' IS NULL OR p_event->>'p_ball_number' IS NULL
     OR p_event->>'p_event_type' IS NULL THEN RAISE EXCEPTION 'Missing delivery details'; END IF;
  IF EXISTS(SELECT 1 FROM public.ball_by_ball WHERE innings_id=inn.id AND idempotency_key=key_id) THEN
    RETURN public.dpl55_state(inn.match_id,p_count,p_tail);
  END IF;
  IF award IS NOT NULL AND (
    award NOT IN ('catch','stumping') OR p_event->>'p_event_type' IS DISTINCT FROM 'wicket'
    OR p_event->>'p_dismissal_type' IS DISTINCT FROM 'simple_out'
    OR (p_event#>>'{p_runs_scored,dismissed_player_id}')::uuid IS DISTINCT FROM inn.striker_id
    OR f IS NULL OR NOT EXISTS(SELECT 1 FROM public.match_teams mt WHERE mt.match_id=inn.match_id
      AND mt.team_id=inn.bowling_team_id AND mt.playing_9 @> to_jsonb(ARRAY[f]))
  ) THEN RAISE EXCEPTION 'Check striker and eligible fielder'; END IF;
  delivery := public.rpc_score_event(
    p_innings_id=>inn.id,p_over_number=>(p_event->>'p_over_number')::int,
    p_ball_number=>(p_event->>'p_ball_number')::int,p_batsman_id=>(p_event->>'p_batsman_id')::uuid,
    p_non_striker_id=>(p_event->>'p_non_striker_id')::uuid,p_bowler_id=>(p_event->>'p_bowler_id')::uuid,
    p_runs_scored=>p_event->'p_runs_scored',p_batsman_scored_runs=>(p_event->>'p_batsman_scored_runs')::int,
    p_dismissal_type=>(p_event->>'p_dismissal_type')::public.dismissal_type,p_fielder_involved=>f,
    p_event_type=>(p_event->>'p_event_type')::public.event_type,p_idempotency_key=>key_id);
  IF award IS NOT NULL THEN
    UPDATE public.ball_by_ball SET fielder_involved=f,
      runs_scored=runs_scored||jsonb_build_object('fielding_award_type',award)
      WHERE id=delivery.id AND innings_id=inn.id AND idempotency_key=key_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Fielding credit not saved'; END IF;
  END IF;
  RETURN public.dpl55_state(inn.match_id,p_count,p_tail);
END $$;
REVOKE ALL ON FUNCTION public.dpl55_score(jsonb,integer,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.dpl55_score(jsonb,integer,uuid) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
