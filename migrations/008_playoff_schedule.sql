BEGIN;
-- Install once on DPL Season 2; preserve existing fixtures on rerun.
DO $$
DECLARE tid uuid := '5812b552-587d-4b6a-a1be-3ec727e77d01'; r record;
BEGIN
 IF NOT EXISTS (SELECT 1 FROM public.tournaments WHERE id=tid) THEN RAISE EXCEPTION 'DPL tournament not found'; END IF;
 FOR r IN SELECT * FROM (VALUES (7,'qualifier1','00:30'::time),(8,'eliminator','20:30'::time),(9,'qualifier2','21:45'::time),(10,'final','23:15'::time)) AS v(n,k,tm) LOOP
  IF EXISTS (SELECT 1 FROM public.matches WHERE tournament_id=tid AND ((match_number=r.n AND match_type<>r.k) OR (match_type=r.k AND match_number<>r.n))) OR (SELECT count(*) FROM public.matches WHERE tournament_id=tid AND match_type=r.k)>1 THEN RAISE EXCEPTION 'Conflicting playoff fixture %',r.k; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.matches WHERE tournament_id=tid AND match_type=r.k) THEN
   INSERT INTO public.matches(tournament_id,match_number,match_type,status,date,time,venue) VALUES(tid,r.n,r.k,'upcoming','2026-12-20',r.tm,'DEVJINAGAR SOC. - 1');
  ELSE
   UPDATE public.matches SET date=coalesce(date,'2026-12-20'),time=coalesce(time,r.tm),venue=coalesce(venue,'DEVJINAGAR SOC. - 1') WHERE tournament_id=tid AND match_type=r.k AND status='upcoming';
  END IF;
 END LOOP;
END $$;
CREATE OR REPLACE FUNCTION public.dpl_sync_playoff_slot(mid uuid, desired uuid[]) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE st match_status; actual uuid[];
BEGIN
 IF mid IS NULL THEN RAISE EXCEPTION 'Missing playoff fixture'; END IF;
 SELECT status INTO st FROM matches WHERE id=mid FOR UPDATE;
 SELECT coalesce(array_agg(team_id ORDER BY team_id),ARRAY[]::uuid[]) INTO actual FROM match_teams WHERE match_id=mid;
 SELECT coalesce(array_agg(DISTINCT x ORDER BY x),ARRAY[]::uuid[]) INTO desired FROM unnest(desired) x WHERE x IS NOT NULL;
 IF actual=desired THEN RETURN; END IF;
 IF st IS DISTINCT FROM 'upcoming' OR EXISTS(SELECT 1 FROM innings WHERE match_id=mid) OR EXISTS(SELECT 1 FROM match_teams WHERE match_id=mid AND declared) THEN RAISE EXCEPTION 'Cannot change started or declared playoff fixture'; END IF;
 DELETE FROM match_teams WHERE match_id=mid AND NOT(team_id=ANY(desired));
 INSERT INTO match_teams(match_id,team_id) SELECT mid,x FROM unnest(desired) x ON CONFLICT(match_id,team_id) DO NOTHING;
END $$;
CREATE OR REPLACE FUNCTION public.dpl_sync_playoffs(tid uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE ranks uuid[]; q1 matches%ROWTYPE; e matches%ROWTYPE; q2 matches%ROWTYPE; f matches%ROWTYPE; loser uuid; w1 uuid; we uuid; w2 uuid;
BEGIN
 PERFORM 1 FROM tournaments WHERE id=tid FOR UPDATE;
 IF NOT EXISTS(SELECT 1 FROM tournaments WHERE id=tid AND league_confirmed) THEN RETURN; END IF;
 IF (SELECT count(*) FROM matches WHERE tournament_id=tid AND match_type='league' AND status='completed')<>6 THEN RAISE EXCEPTION 'Six completed league matches required'; END IF;
 SELECT array_agg(team_id ORDER BY points DESC,nrr DESC,won DESC) INTO ranks FROM points_table WHERE tournament_id=tid;
 IF coalesce(cardinality(ranks),0)<>4 OR (SELECT count(DISTINCT team_id) FROM points_table WHERE tournament_id=tid)<>4 THEN RAISE EXCEPTION 'Four distinct standings required'; END IF;
 IF EXISTS(SELECT 1 FROM points_table WHERE tournament_id=tid GROUP BY points,nrr,won HAVING count(*)>1) THEN RAISE EXCEPTION 'Exact standings tie: resolve ranking before qualification'; END IF;
 SELECT * INTO STRICT q1 FROM matches WHERE tournament_id=tid AND match_type='qualifier1';
 SELECT * INTO STRICT e FROM matches WHERE tournament_id=tid AND match_type='eliminator';
 SELECT * INTO STRICT q2 FROM matches WHERE tournament_id=tid AND match_type='qualifier2';
 SELECT * INTO STRICT f FROM matches WHERE tournament_id=tid AND match_type='final';
 PERFORM dpl_sync_playoff_slot(q1.id,ranks[1:2]); PERFORM dpl_sync_playoff_slot(e.id,ranks[3:4]);
 IF q1.status='completed' AND q1.winner IS NOT NULL THEN
  IF NOT q1.winner=ANY(ranks[1:2]) THEN RAISE EXCEPTION 'Invalid Q1 winner'; END IF;
  w1:=q1.winner; loser:=CASE WHEN w1=ranks[1] THEN ranks[2] ELSE ranks[1] END;
 END IF;
 IF e.status='completed' AND e.winner IS NOT NULL THEN IF NOT e.winner=ANY(ranks[3:4]) THEN RAISE EXCEPTION 'Invalid eliminator winner'; END IF; we:=e.winner; END IF;
 PERFORM dpl_sync_playoff_slot(q2.id,ARRAY[loser,we]);
 IF q2.status='completed' AND q2.winner IS NOT NULL THEN IF loser IS NULL OR we IS NULL OR q2.winner NOT IN(loser,we) THEN RAISE EXCEPTION 'Invalid Q2 winner'; END IF; w2:=q2.winner; END IF;
 PERFORM dpl_sync_playoff_slot(f.id,ARRAY[w1,w2]);
END $$;
CREATE OR REPLACE FUNCTION public.rpc_generate_playoffs(p_tournament_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN IF NOT coalesce(public.is_admin(),false) THEN RAISE EXCEPTION 'Admin required'; END IF; PERFORM dpl_sync_playoffs(p_tournament_id); END $$;
CREATE OR REPLACE FUNCTION public.rpc_advance_playoffs(p_match_id uuid) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE m matches%ROWTYPE; BEGIN IF NOT coalesce(public.is_admin(),false) THEN RAISE EXCEPTION 'Admin required'; END IF; SELECT * INTO STRICT m FROM matches WHERE id=p_match_id; IF m.status<>'completed' OR m.winner IS NULL OR m.match_type='league' THEN RAISE EXCEPTION 'Confirmed playoff winner required'; END IF; PERFORM dpl_sync_playoffs(m.tournament_id); RETURN 'Playoff qualification synchronized'; END $$;
CREATE OR REPLACE FUNCTION public.dpl_playoff_result_trigger() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN IF NEW.match_type<>'league' AND NEW.status='completed' AND NEW.winner IS NOT NULL THEN IF NOT EXISTS(SELECT 1 FROM match_teams WHERE match_id=NEW.id AND team_id=NEW.winner) THEN RAISE EXCEPTION 'Winner must participate'; END IF; PERFORM dpl_sync_playoffs(NEW.tournament_id); END IF; RETURN NEW; END $$;
DROP TRIGGER IF EXISTS dpl_playoff_result ON public.matches;
CREATE TRIGGER dpl_playoff_result AFTER UPDATE OF status,winner ON public.matches FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status OR OLD.winner IS DISTINCT FROM NEW.winner) EXECUTE FUNCTION public.dpl_playoff_result_trigger();
CREATE OR REPLACE FUNCTION public.dpl_league_confirm_trigger() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN PERFORM dpl_sync_playoffs(NEW.id); RETURN NEW; END $$;
DROP TRIGGER IF EXISTS dpl_league_confirm ON public.tournaments;
CREATE TRIGGER dpl_league_confirm AFTER UPDATE OF league_confirmed ON public.tournaments FOR EACH ROW WHEN (NEW.league_confirmed AND NOT OLD.league_confirmed) EXECUTE FUNCTION public.dpl_league_confirm_trigger();
REVOKE ALL ON FUNCTION public.dpl_sync_playoff_slot(uuid,uuid[]),public.dpl_sync_playoffs(uuid),public.dpl_playoff_result_trigger(),public.dpl_league_confirm_trigger() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.rpc_generate_playoffs(uuid),public.rpc_advance_playoffs(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rpc_generate_playoffs(uuid),public.rpc_advance_playoffs(uuid) TO authenticated;
CREATE OR REPLACE FUNCTION public.rpc_start_match(
  p_match_id UUID,
  p_playing_a UUID[],
  p_sub_a UUID,
  p_playing_b UUID[],
  p_sub_b UUID,
  p_toss_winner UUID,
  p_toss_decision TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  m RECORD;
  team_a UUID;
  team_b UUID;
BEGIN
  IF NOT coalesce(public.is_admin(),false) THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  SELECT * INTO m FROM matches WHERE id = p_match_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Match not found';
  END IF;
  -- Scheduled date/time are informational only. Never gate start by clock.
  IF m.status IS DISTINCT FROM 'upcoming' THEN
    RAISE EXCEPTION 'Match already completed';
  END IF;

  IF p_toss_decision IS NULL OR p_toss_decision NOT IN ('bat_first', 'bowl_first') THEN
    RAISE EXCEPTION 'Invalid toss decision';
  END IF;

  IF cardinality(p_playing_a) IS DISTINCT FROM 9 OR cardinality(p_playing_b) IS DISTINCT FROM 9 THEN
    RAISE EXCEPTION 'Each team must have exactly 9 playing players';
  END IF;

  IF p_sub_a IS NULL OR p_sub_b IS NULL THEN
    RAISE EXCEPTION 'Each team must designate 1 reserve (substitute)';
  END IF;

  IF (SELECT count(*) FROM match_teams WHERE match_id=p_match_id) <> 2 THEN RAISE EXCEPTION 'Two qualified teams required'; END IF;
  SELECT team_id INTO team_a FROM match_teams WHERE match_id = p_match_id ORDER BY team_id LIMIT 1;
  SELECT team_id INTO team_b FROM match_teams WHERE match_id = p_match_id AND team_id <> team_a;

  IF team_a IS NULL OR team_b IS NULL OR p_toss_winner IS NULL OR p_toss_winner NOT IN (team_a,team_b) THEN RAISE EXCEPTION 'Invalid match teams or toss'; END IF;
  PERFORM public.rpc_set_playing9(p_match_id,team_a,p_playing_a,p_sub_a);
  PERFORM public.rpc_set_playing9(p_match_id,team_b,p_playing_b,p_sub_b);
  -- a player cannot be both playing and reserve
  IF p_sub_a = ANY(p_playing_a) OR p_sub_b = ANY(p_playing_b) THEN
    RAISE EXCEPTION 'Reserve player cannot also be in the playing 9';
  END IF;

  UPDATE match_teams SET playing_9 = to_jsonb(p_playing_a), substitute_id = p_sub_a
  WHERE match_id = p_match_id AND team_id = team_a;

  UPDATE match_teams SET playing_9 = to_jsonb(p_playing_b), substitute_id = p_sub_b
  WHERE match_id = p_match_id AND team_id = team_b;

  UPDATE matches SET
    toss_winner = p_toss_winner,
    toss_decision = p_toss_decision,
    status = 'live',
    updated_at = now()
  WHERE id = p_match_id;
END;
$$;
CREATE OR REPLACE FUNCTION public.rpc_update_fixture(p_match_id uuid,p_date date DEFAULT NULL,p_time time DEFAULT NULL,p_venue text DEFAULT NULL) RETURNS matches LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_match matches%ROWTYPE;
BEGIN
 IF NOT coalesce(public.is_admin(),false) THEN RAISE EXCEPTION 'Admin access required'; END IF;
 -- Schedule metadata only; never alter status, innings, scores or qualification.
 UPDATE matches SET date=coalesce(p_date,date),time=coalesce(p_time,time),venue=coalesce(p_venue,venue),updated_at=now() WHERE id=p_match_id RETURNING * INTO v_match;
 IF NOT FOUND THEN RAISE EXCEPTION 'Match not found'; END IF;
 RETURN v_match;
END $$;
REVOKE ALL ON FUNCTION public.rpc_start_match(uuid,uuid[],uuid,uuid[],uuid,uuid,text),public.rpc_update_fixture(uuid,date,time,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rpc_start_match(uuid,uuid[],uuid,uuid[],uuid,uuid,text),public.rpc_update_fixture(uuid,date,time,text) TO authenticated;

COMMIT;
