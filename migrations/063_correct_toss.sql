-- Serialize with rpc_set_openers. Installation does not update any rows.
CREATE OR REPLACE FUNCTION public.dpl63_correct_toss(
 p_match uuid, p_previous uuid, p_old_decision text, p_winner uuid, p_decision text
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE m public.matches%ROWTYPE;
BEGIN
 IF public.is_admin() IS NOT TRUE THEN RAISE EXCEPTION 'Admin access required'; END IF;
 SELECT * INTO m FROM public.matches WHERE id=p_match FOR UPDATE;
 IF NOT FOUND OR m.status IS DISTINCT FROM 'live' OR
    EXISTS (SELECT 1 FROM public.innings WHERE match_id=p_match) THEN
   RAISE EXCEPTION 'Toss locked. Only live matches before opener confirmation can be edited.';
 END IF;
 IF m.toss_winner IS DISTINCT FROM p_previous OR m.toss_decision IS DISTINCT FROM p_old_decision THEN
   RAISE EXCEPTION 'Toss already changed. Refresh and check again.';
 END IF;
 IF p_decision IS NULL OR p_decision NOT IN ('bat_first','bowl_first')
    OR (SELECT count(DISTINCT team_id) FROM public.match_teams WHERE match_id=p_match) <> 2
    OR NOT EXISTS (SELECT 1 FROM public.match_teams WHERE match_id=p_match AND team_id=p_winner) THEN
   RAISE EXCEPTION 'Choose a match team and a valid decision.';
 END IF;
 UPDATE public.matches SET toss_winner=p_winner, toss_decision=p_decision WHERE id=p_match;
END $$;
REVOKE ALL ON FUNCTION public.dpl63_correct_toss(uuid,uuid,text,uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.dpl63_correct_toss(uuid,uuid,text,uuid,text) TO authenticated;
