-- DPL 078: capture extras and restore a selected match from a safe over-end checkpoint.
-- This migration complements Supabase disaster-recovery backups; it is not a substitute for PITR.
BEGIN;
CREATE OR REPLACE FUNCTION public.dpl75_capture_over_checkpoint()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog','public'
AS $function$
DECLARE v_match_id uuid; v_inning_number integer; v_snapshot jsonb;
BEGIN
 IF NEW.over_complete IS DISTINCT FROM true THEN RETURN NEW; END IF;
 SELECT i.match_id,i.inning_number INTO STRICT v_match_id,v_inning_number FROM public.innings i WHERE i.id=NEW.innings_id;
 SELECT jsonb_build_object(
  'match',(SELECT to_jsonb(m) FROM public.matches m WHERE m.id=v_match_id),
  'innings',coalesce((SELECT jsonb_agg(to_jsonb(i) ORDER BY i.inning_number) FROM public.innings i WHERE i.match_id=v_match_id),'[]'::jsonb),
  'batting',coalesce((SELECT jsonb_agg(to_jsonb(b) ORDER BY b.innings_id,b.player_id) FROM public.batting b JOIN public.innings i ON i.id=b.innings_id WHERE i.match_id=v_match_id),'[]'::jsonb),
  'bowling',coalesce((SELECT jsonb_agg(to_jsonb(b) ORDER BY b.innings_id,b.bowler_id) FROM public.bowling b JOIN public.innings i ON i.id=b.innings_id WHERE i.match_id=v_match_id),'[]'::jsonb),
  'extras',coalesce((SELECT jsonb_agg(to_jsonb(e) ORDER BY e.innings_id,e.kind) FROM public.extras e JOIN public.innings i ON i.id=e.innings_id WHERE i.match_id=v_match_id),'[]'::jsonb),
  'deliveries',coalesce((SELECT jsonb_agg(to_jsonb(b) ORDER BY i.inning_number,b.created_at,b.id) FROM public.ball_by_ball b JOIN public.innings i ON i.id=b.innings_id WHERE i.match_id=v_match_id),'[]'::jsonb),
  'match_teams',coalesce((SELECT jsonb_agg(to_jsonb(mt) ORDER BY mt.team_id) FROM public.match_teams mt WHERE mt.match_id=v_match_id),'[]'::jsonb),
  'substitutions',coalesce((SELECT jsonb_agg(to_jsonb(s) ORDER BY s.id) FROM public.substitutions s WHERE s.match_id=v_match_id),'[]'::jsonb),
  'gully_chances',coalesce((SELECT jsonb_agg(to_jsonb(g) ORDER BY g.ball_by_ball_id) FROM public.gully_chances g JOIN public.ball_by_ball b ON b.id=g.ball_by_ball_id JOIN public.innings i ON i.id=b.innings_id WHERE i.match_id=v_match_id),'[]'::jsonb)
 ) INTO v_snapshot;
 INSERT INTO public.match_over_checkpoints(match_id,innings_id,inning_number,over_number,source_delivery_id,snapshot,created_at)
 VALUES(v_match_id,NEW.innings_id,v_inning_number,NEW.over_number,NEW.id,v_snapshot,now())
 ON CONFLICT(innings_id,over_number) DO UPDATE SET source_delivery_id=EXCLUDED.source_delivery_id,snapshot=EXCLUDED.snapshot,created_at=EXCLUDED.created_at;
 RETURN NEW;
END $function$;
CREATE OR REPLACE FUNCTION public.dpl75_restore_checkpoint(p_checkpoint_id uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog','public'
AS $function$
DECLARE c public.match_over_checkpoints%ROWTYPE; v_match jsonb; v_match_id uuid;
BEGIN
 IF public.is_admin() IS NOT TRUE THEN RAISE EXCEPTION 'Admin required'; END IF;
 SELECT * INTO STRICT c FROM public.match_over_checkpoints WHERE id=p_checkpoint_id;
 v_match_id:=c.match_id; PERFORM 1 FROM public.matches WHERE id=v_match_id FOR UPDATE;
 v_match:=c.snapshot->'match';
 IF v_match IS NULL OR v_match->>'id' IS DISTINCT FROM v_match_id::text OR c.snapshot->'extras' IS NULL THEN RAISE EXCEPTION 'Checkpoint is incomplete or predates the safe restore format.'; END IF;
 DELETE FROM public.gully_chances g USING public.ball_by_ball b,public.innings i WHERE g.ball_by_ball_id=b.id AND b.innings_id=i.id AND i.match_id=v_match_id;
 DELETE FROM public.ball_by_ball b USING public.innings i WHERE b.innings_id=i.id AND i.match_id=v_match_id;
 DELETE FROM public.batting b USING public.innings i WHERE b.innings_id=i.id AND i.match_id=v_match_id;
 DELETE FROM public.bowling b USING public.innings i WHERE b.innings_id=i.id AND i.match_id=v_match_id;
 DELETE FROM public.extras e USING public.innings i WHERE e.innings_id=i.id AND i.match_id=v_match_id;
 DELETE FROM public.substitutions WHERE match_id=v_match_id;
 DELETE FROM public.innings WHERE match_id=v_match_id;
 DELETE FROM public.match_teams WHERE match_id=v_match_id;
 INSERT INTO public.match_teams SELECT * FROM jsonb_populate_recordset(NULL::public.match_teams,c.snapshot->'match_teams');
 INSERT INTO public.innings SELECT * FROM jsonb_populate_recordset(NULL::public.innings,c.snapshot->'innings');
 INSERT INTO public.ball_by_ball SELECT * FROM jsonb_populate_recordset(NULL::public.ball_by_ball,c.snapshot->'deliveries');
 INSERT INTO public.batting(id,innings_id,player_id,runs,balls,fours,sixes,is_striker,is_out,dismissal_type,minutes,created_at,updated_at)
 SELECT x.id,x.innings_id,x.player_id,x.runs,x.balls,x.fours,x.sixes,x.is_striker,x.is_out,x.dismissal_type,x.minutes,x.created_at,x.updated_at
 FROM jsonb_populate_recordset(NULL::public.batting,c.snapshot->'batting') x;
 INSERT INTO public.bowling SELECT * FROM jsonb_populate_recordset(NULL::public.bowling,c.snapshot->'bowling');
 INSERT INTO public.extras SELECT * FROM jsonb_populate_recordset(NULL::public.extras,c.snapshot->'extras');
 INSERT INTO public.substitutions SELECT * FROM jsonb_populate_recordset(NULL::public.substitutions,c.snapshot->'substitutions');
 INSERT INTO public.gully_chances SELECT * FROM jsonb_populate_recordset(NULL::public.gully_chances,c.snapshot->'gully_chances');
 UPDATE public.matches SET status=(v_match->>'status')::public.match_status,toss_winner=nullif(v_match->>'toss_winner','')::uuid,toss_decision=v_match->>'toss_decision',first_innings_total=nullif(v_match->>'first_innings_total','')::integer,second_innings_total=nullif(v_match->>'second_innings_total','')::integer,result=v_match->>'result',winner=nullif(v_match->>'winner','')::uuid,margin_type=v_match->>'margin_type',margin_value=nullif(v_match->>'margin_value','')::integer,player_of_match=nullif(v_match->>'player_of_match','')::uuid,pom_confirmed_at=nullif(v_match->>'pom_confirmed_at','')::timestamptz,updated_at=now() WHERE id=v_match_id;
 DELETE FROM public.match_over_checkpoints WHERE match_id=v_match_id AND (inning_number>c.inning_number OR (inning_number=c.inning_number AND over_number>c.over_number));
 RETURN 'Match restored to innings '||c.inning_number||', over '||c.over_number||'. Verify the live scoreboard before continuing.';
END $function$;
REVOKE ALL ON FUNCTION public.dpl75_restore_checkpoint(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.dpl75_restore_checkpoint(uuid) TO authenticated;
COMMIT;