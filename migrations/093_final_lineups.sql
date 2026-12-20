CREATE OR REPLACE FUNCTION public.rpc_start_match_10(p_match_id uuid, p_toss_winner uuid, p_toss_decision text, p_replacements jsonb DEFAULT '[]'::jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(p_replacements) x GROUP BY (x->>'out_id')::uuid HAVING count(*)>1) OR EXISTS(SELECT 1 FROM jsonb_array_elements(p_replacements) x GROUP BY (x->>'in_id')::uuid HAVING count(*)>1) THEN RAISE EXCEPTION 'Duplicate replacement'; END IF;
 FOR r IN SELECT * FROM jsonb_array_elements(p_replacements) LOOP
   IF NOT EXISTS(SELECT 1 FROM auction_candidates ac JOIN match_teams mt ON mt.team_id=ac.team_id WHERE mt.match_id=m.id AND ac.id=(r->>'out_id')::uuid AND ac.kind IN ('owner','retained','sold')) THEN RAISE EXCEPTION 'Invalid outgoing player'; END IF;
   SELECT * INTO STRICT incoming FROM auction_candidates WHERE id=(r->>'in_id')::uuid FOR UPDATE;
   IF incoming.kind='candidate' AND incoming.team_id IS NULL THEN
     NULL; -- Existing unassigned reserve pool
   ELSIF m.match_type='final' AND incoming.kind IN ('owner','retained','sold')
     AND incoming.player_id IS NOT NULL AND EXISTS (
       SELECT 1 FROM teams s WHERE s.id=incoming.team_id AND s.tournament_id=m.tournament_id
     ) AND NOT EXISTS (
       SELECT 1 FROM match_teams mt WHERE mt.match_id=m.id AND mt.team_id=incoming.team_id
     ) THEN
     NULL; -- Final-only guest, retaining their original player ID
   ELSE RAISE EXCEPTION 'Choose a player outside the two match squads'; END IF;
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
       IF EXISTS(SELECT 1 FROM team_players tp WHERE tp.player_id=pid AND
           (m.match_type IS DISTINCT FROM 'final' OR incoming.team_id IS DISTINCT FROM tp.team_id))
          OR EXISTS(SELECT 1 FROM auction_candidates ac JOIN match_teams mt ON mt.team_id=ac.team_id
              WHERE mt.match_id=m.id AND ac.player_id=pid AND ac.kind IN ('owner','retained','sold'))
       THEN RAISE EXCEPTION 'Player already belongs to a competing squad'; END IF;
       INSERT INTO substitutions(match_id,team_id,player_out_id,player_in_id,over_number,ball_number) VALUES(m.id,t.team_id,c.player_id,pid,NULL,NULL);
     END IF;
     IF pid=ANY(used) THEN RAISE EXCEPTION 'Player cannot appear twice in a match'; END IF;
     used:=array_append(used,pid); ids:=array_append(ids,pid);
   END LOOP;
   IF n<>10 THEN RAISE EXCEPTION 'Each team needs exactly ten auction-assigned players'; END IF;
   UPDATE match_teams SET playing_9=to_jsonb(ids),substitute_id=NULL WHERE match_id=m.id AND team_id=t.team_id;
 END LOOP;
 UPDATE matches SET toss_winner=p_toss_winner,toss_decision=p_toss_decision,status='live',updated_at=now() WHERE id=m.id;
END $function$;
