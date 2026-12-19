-- DPL Update 075: transactionally capture an application recovery point after every completed over.
-- These snapshots complement, but do not replace, Supabase database backups/PITR.
BEGIN;

CREATE TABLE IF NOT EXISTS public.match_over_checkpoints (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id uuid NOT NULL,
  innings_id uuid NOT NULL,
  inning_number integer NOT NULL,
  over_number integer NOT NULL,
  source_delivery_id uuid NOT NULL,
  snapshot jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (innings_id, over_number)
);
CREATE INDEX IF NOT EXISTS match_over_checkpoints_match_idx
  ON public.match_over_checkpoints(match_id, inning_number, over_number DESC);

ALTER TABLE public.match_over_checkpoints ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins can read over checkpoints" ON public.match_over_checkpoints;
CREATE POLICY "Admins can read over checkpoints"
  ON public.match_over_checkpoints
  FOR SELECT TO authenticated
  USING (public.is_admin() IS TRUE);
REVOKE ALL ON public.match_over_checkpoints FROM anon, authenticated;
GRANT SELECT ON public.match_over_checkpoints TO authenticated;

CREATE OR REPLACE FUNCTION public.dpl75_capture_over_checkpoint()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog','public'
AS $function$
DECLARE
  v_match_id uuid;
  v_inning_number integer;
  v_snapshot jsonb;
BEGIN
  IF NEW.over_complete IS DISTINCT FROM true THEN RETURN NEW; END IF;
  SELECT i.match_id,i.inning_number INTO STRICT v_match_id,v_inning_number
  FROM public.innings i WHERE i.id=NEW.innings_id;

  SELECT jsonb_build_object(
    'match',(SELECT to_jsonb(m) FROM public.matches m WHERE m.id=v_match_id),
    'innings',coalesce((SELECT jsonb_agg(to_jsonb(i) ORDER BY i.inning_number) FROM public.innings i WHERE i.match_id=v_match_id),'[]'::jsonb),
    'batting',coalesce((SELECT jsonb_agg(to_jsonb(b) ORDER BY b.innings_id,b.player_id) FROM public.batting b JOIN public.innings i ON i.id=b.innings_id WHERE i.match_id=v_match_id),'[]'::jsonb),
    'bowling',coalesce((SELECT jsonb_agg(to_jsonb(b) ORDER BY b.innings_id,b.bowler_id) FROM public.bowling b JOIN public.innings i ON i.id=b.innings_id WHERE i.match_id=v_match_id),'[]'::jsonb),
    'deliveries',coalesce((SELECT jsonb_agg(to_jsonb(b) ORDER BY i.inning_number,b.created_at,b.id) FROM public.ball_by_ball b JOIN public.innings i ON i.id=b.innings_id WHERE i.match_id=v_match_id),'[]'::jsonb),
    'match_teams',coalesce((SELECT jsonb_agg(to_jsonb(mt) ORDER BY mt.team_id) FROM public.match_teams mt WHERE mt.match_id=v_match_id),'[]'::jsonb),
    'substitutions',coalesce((SELECT jsonb_agg(to_jsonb(s) ORDER BY s.id) FROM public.substitutions s WHERE s.match_id=v_match_id),'[]'::jsonb),
    'gully_chances',coalesce((SELECT jsonb_agg(to_jsonb(g) ORDER BY g.ball_by_ball_id) FROM public.gully_chances g JOIN public.ball_by_ball b ON b.id=g.ball_by_ball_id JOIN public.innings i ON i.id=b.innings_id WHERE i.match_id=v_match_id),'[]'::jsonb)
  ) INTO v_snapshot;

  INSERT INTO public.match_over_checkpoints
    (match_id,innings_id,inning_number,over_number,source_delivery_id,snapshot,created_at)
  VALUES (v_match_id,NEW.innings_id,v_inning_number,NEW.over_number,NEW.id,v_snapshot,now())
  ON CONFLICT (innings_id,over_number) DO UPDATE
    SET source_delivery_id=EXCLUDED.source_delivery_id,
        snapshot=EXCLUDED.snapshot,
        created_at=EXCLUDED.created_at;
  RETURN NEW;
END
$function$;
REVOKE ALL ON FUNCTION public.dpl75_capture_over_checkpoint() FROM PUBLIC,anon,authenticated;

DROP TRIGGER IF EXISTS dpl75_checkpoint_after_over ON public.ball_by_ball;
CREATE CONSTRAINT TRIGGER dpl75_checkpoint_after_over
AFTER INSERT ON public.ball_by_ball
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
WHEN (NEW.over_complete IS TRUE)
EXECUTE FUNCTION public.dpl75_capture_over_checkpoint();

CREATE OR REPLACE FUNCTION public.dpl75_list_checkpoints(p_match_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog','public'
AS $function$
BEGIN
  IF public.is_admin() IS NOT TRUE THEN RAISE EXCEPTION 'Admin required'; END IF;
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object(
      'id',c.id,'inning_number',c.inning_number,'over_number',c.over_number,
      'created_at',c.created_at,'score',c.snapshot->'innings',
      'delivery_count',jsonb_array_length(coalesce(c.snapshot->'deliveries','[]'::jsonb))
    ) ORDER BY c.inning_number,c.over_number DESC)
    FROM public.match_over_checkpoints c WHERE c.match_id=p_match_id
  ),'[]'::jsonb);
END
$function$;
REVOKE ALL ON FUNCTION public.dpl75_list_checkpoints(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.dpl75_list_checkpoints(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.dpl75_get_checkpoint(p_checkpoint_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog','public'
AS $function$
DECLARE result jsonb;
BEGIN
  IF public.is_admin() IS NOT TRUE THEN RAISE EXCEPTION 'Admin required'; END IF;
  SELECT snapshot INTO result FROM public.match_over_checkpoints WHERE id=p_checkpoint_id;
  IF result IS NULL THEN RAISE EXCEPTION 'Checkpoint not found'; END IF;
  RETURN result;
END
$function$;
REVOKE ALL ON FUNCTION public.dpl75_get_checkpoint(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.dpl75_get_checkpoint(uuid) TO authenticated;

COMMENT ON TABLE public.match_over_checkpoints IS
  'Immutable over-end recovery snapshots for DPL match state. Separate from Supabase disaster-recovery backups.';
COMMIT;
