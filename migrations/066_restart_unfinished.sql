-- Old cached dashboards must not erase published matches.
DO $guard$
DECLARE original text;
BEGIN
  SELECT pg_get_functiondef('public.rpc_reset_match_scoring_only()'::regprocedure) INTO original;
  IF position('Published results are protected' in original)=0 THEN
    IF position('PERFORM id FROM public.matches ORDER BY id FOR UPDATE;' in original)=0 THEN
      RAISE EXCEPTION 'Unexpected reset function. Review before installing.';
    END IF;
    EXECUTE replace(original,'PERFORM id FROM public.matches ORDER BY id FOR UPDATE;',
      $body$PERFORM id FROM public.matches ORDER BY id FOR UPDATE;
      IF EXISTS (SELECT 1 FROM public.matches WHERE status='completed' OR result IS NOT NULL OR winner IS NOT NULL) THEN
        RAISE EXCEPTION 'Published results are protected. Refresh and choose Restart unfinished match.';
      END IF;$body$);
  END IF;
END $guard$;

-- A null confirmation only returns the preview. Recheck the exact state on confirmation.
CREATE OR REPLACE FUNCTION public.dpl66_restart_match(p_match uuid,p_confirm text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE
  m public.matches%ROWTYPE;
  token text;
  summary jsonb;
BEGIN
  IF public.is_admin() IS NOT TRUE THEN RAISE EXCEPTION 'Admin access required'; END IF;
  SELECT * INTO m FROM public.matches WHERE id=p_match FOR UPDATE;
  IF NOT FOUND OR m.status IS DISTINCT FROM 'live' OR m.result IS NOT NULL OR m.winner IS NOT NULL THEN
    RAISE EXCEPTION 'Only an unfinished live match can be restarted. Refresh the match list.';
  END IF;
  PERFORM id FROM public.innings WHERE match_id=m.id ORDER BY id FOR UPDATE;
  SELECT coalesce(jsonb_agg(jsonb_build_object('number',i.inning_number,'runs',i.total_runs,
    'wickets',i.wickets_fall,'balls',i.legal_balls) ORDER BY i.inning_number),'[]'::jsonb)
  INTO summary FROM public.innings i WHERE i.match_id=m.id;
  SELECT md5(jsonb_build_array(to_jsonb(m),
    (SELECT jsonb_agg(to_jsonb(i) ORDER BY i.id) FROM public.innings i WHERE i.match_id=m.id),
    (SELECT jsonb_agg(to_jsonb(b) ORDER BY b.id) FROM public.ball_by_ball b JOIN public.innings i ON i.id=b.innings_id WHERE i.match_id=m.id),
    (SELECT jsonb_agg(to_jsonb(t) ORDER BY t.team_id) FROM public.match_teams t WHERE t.match_id=m.id),
    (SELECT jsonb_agg(to_jsonb(s) ORDER BY s.id) FROM public.substitutions s WHERE s.match_id=m.id)
  )::text) INTO token;
  IF p_confirm IS NULL THEN
    RETURN jsonb_build_object('number',m.match_number,'token',token,'innings',summary);
  END IF;
  IF p_confirm IS DISTINCT FROM token THEN
    RAISE EXCEPTION 'Match changed since preview. Review the latest score before restarting.';
  END IF;
  DELETE FROM public.innings WHERE match_id=m.id;
  DELETE FROM public.substitutions WHERE match_id=m.id;
  UPDATE public.match_teams SET playing_9='[]'::jsonb,substitute_id=NULL,batting_first=true,declared=false
    WHERE match_id=m.id;
  UPDATE public.matches SET status='upcoming',toss_winner=NULL,toss_decision=NULL,
    first_innings_total=NULL,second_innings_total=NULL,margin_type=NULL,margin_value=NULL,
    player_of_match=NULL,pom_confirmed_at=NULL,updated_at=now()
    WHERE id=m.id AND status='live' AND result IS NULL AND winner IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Restart cancelled. Match is no longer live.'; END IF;
  INSERT INTO public.audit_logs(tournament_id,admin_id,action,target_type,payload_json)
    VALUES(m.tournament_id,auth.uid(),'dpl066_restart_unfinished','match',
      jsonb_build_object('match_id',m.id,'match_number',m.match_number,'innings',summary));
  RETURN jsonb_build_object('success',true,'number',m.match_number);
END $$;
REVOKE ALL ON FUNCTION public.dpl66_restart_match(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.dpl66_restart_match(uuid,text) TO authenticated;
