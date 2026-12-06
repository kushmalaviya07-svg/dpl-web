BEGIN;
-- No changes to registrations, assignments, scoring rules, or existing restore points.
CREATE TABLE IF NOT EXISTS public.dpl028_corrections (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), admin_id uuid NOT NULL,
 action text NOT NULL, target_id uuid, payload_json jsonb NOT NULL DEFAULT '{}'::jsonb,
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.dpl028_corrections ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.dpl028_corrections FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.dpl028_corrections TO authenticated;
DROP POLICY IF EXISTS dpl028_admin_history ON public.dpl028_corrections;
CREATE POLICY dpl028_admin_history ON public.dpl028_corrections FOR SELECT TO authenticated USING (public.is_admin());

-- Automatic award on finalization. Existing manual awards are preserved.
CREATE OR REPLACE FUNCTION public.dpl028_auto_pom() RETURNS trigger LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
BEGIN
 IF NEW.status='completed' AND OLD.status IS DISTINCT FROM NEW.status AND NEW.player_of_match IS NULL THEN
  SELECT player_id INTO NEW.player_of_match FROM (
   SELECT player_id,sum(score) AS score FROM (
    SELECT b.player_id,coalesce(b.runs,0)::bigint AS score FROM batting b JOIN innings i ON i.id=b.innings_id WHERE i.match_id=NEW.id
    UNION ALL SELECT b.bowler_id,25*coalesce(b.wickets,0)::bigint FROM bowling b JOIN innings i ON i.id=b.innings_id WHERE i.match_id=NEW.id
   ) s WHERE player_id IS NOT NULL GROUP BY player_id HAVING sum(score)>0 ORDER BY score DESC,player_id LIMIT 1
  ) best;
 END IF; RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS dpl028_auto_pom ON public.matches;
CREATE TRIGGER dpl028_auto_pom BEFORE UPDATE OF status ON public.matches FOR EACH ROW EXECUTE FUNCTION public.dpl028_auto_pom();
CREATE OR REPLACE FUNCTION public.dpl028_set_pom(mid uuid,pid uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF NOT coalesce(public.is_admin(),false) THEN RAISE EXCEPTION 'Admin required'; END IF;
 IF NOT EXISTS (SELECT 1 FROM match_teams WHERE match_id=mid AND playing_9 @> jsonb_build_array(pid::text)) THEN RAISE EXCEPTION 'Player did not participate in this match'; END IF;
 UPDATE matches SET player_of_match=pid,updated_at=now() WHERE id=mid AND status='completed';
 IF NOT FOUND THEN RAISE EXCEPTION 'Completed match required'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.dpl028_set_pom(uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.dpl028_set_pom(uuid,uuid) TO authenticated;
-- Record corrections made by the authenticated scoring RPC; skip SQL Editor restore operations.
CREATE OR REPLACE FUNCTION public.dpl028_score_audit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE entry ball_by_ball%ROWTYPE; detail jsonb;
BEGIN
 IF auth.uid() IS NULL THEN RETURN NULL; END IF;
 IF TG_OP='DELETE' THEN entry:=OLD; detail:=to_jsonb(OLD);
 ELSIF TG_OP='UPDATE' THEN
  IF NEW IS NOT DISTINCT FROM OLD THEN RETURN NULL; END IF;
  entry:=NEW; detail:=jsonb_build_object('before',to_jsonb(OLD),'after',to_jsonb(NEW));
 ELSE
  IF NEW.event_type IS DISTINCT FROM 'strike_swap' THEN RETURN NULL; END IF;
  entry:=NEW; detail:=to_jsonb(NEW);
 END IF;
 INSERT INTO dpl028_corrections(admin_id,action,target_id,payload_json) VALUES(auth.uid(),'dpl028_score_correction',entry.id,jsonb_build_object('operation',TG_OP,'innings_id',entry.innings_id,'over',entry.over_number,'ball',entry.ball_number,'event',entry.event_type,'runs',entry.batsman_scored_runs,'detail',detail));
 RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS dpl028_score_audit ON public.ball_by_ball;
CREATE TRIGGER dpl028_score_audit AFTER INSERT OR UPDATE OR DELETE ON public.ball_by_ball FOR EACH ROW EXECUTE FUNCTION public.dpl028_score_audit();
CREATE OR REPLACE FUNCTION public.dpl028_bid_audit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF auth.uid() IS NOT NULL AND OLD.active AND NOT NEW.active THEN
 INSERT INTO dpl028_corrections(admin_id,action,target_id,payload_json) VALUES(auth.uid(),'dpl028_bid_undo',OLD.candidate_id,jsonb_build_object('bid_id',OLD.id,'team_id',OLD.team_id,'price',OLD.price));
 END IF; RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS dpl028_bid_audit ON public.auction_bids;
CREATE TRIGGER dpl028_bid_audit AFTER UPDATE OF active ON public.auction_bids FOR EACH ROW EXECUTE FUNCTION public.dpl028_bid_audit();
REVOKE ALL ON FUNCTION public.dpl028_score_audit(),public.dpl028_bid_audit(),public.dpl028_auto_pom() FROM PUBLIC,anon,authenticated;
-- Fan polls are casual, device-token-based, not official awards or verified elections.
-- No FK to existing tournament tables, so legacy restore scripts can still run.
-- For a full 028 restore use the included NEW 25-table backup scripts instead.
CREATE TABLE IF NOT EXISTS public.dpl028_votes (
 poll_kind text NOT NULL CHECK (poll_kind IN ('winner','audience_pom','fan_favourite')),
 scope_id uuid NOT NULL, voter_token uuid NOT NULL, choice_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(poll_kind,scope_id,voter_token)
);
ALTER TABLE public.dpl028_votes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.dpl028_votes FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.dpl028_poll_options(k text,sid uuid)
RETURNS TABLE(choice_id uuid,label text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT t.id,t.short_name FROM teams t JOIN match_teams mt ON mt.team_id=t.id JOIN matches m ON m.id=mt.match_id WHERE k='winner' AND m.id=sid
 UNION ALL
 SELECT DISTINCT p.id,p.full_name FROM players p JOIN match_teams mt ON mt.playing_9 @> jsonb_build_array(p.id::text) JOIN matches m ON m.id=mt.match_id WHERE k='audience_pom' AND m.id=sid AND m.status='completed'
 UNION ALL
 SELECT a.id,a.name FROM auction_candidates a JOIN teams t ON t.id=a.team_id WHERE k='fan_favourite' AND t.tournament_id=sid AND a.kind IN ('owner','retained','sold')
$$;
CREATE OR REPLACE FUNCTION public.dpl028_poll_results(k text,sid uuid,token uuid)
RETURNS TABLE(choice_id uuid,label text,votes bigint,chosen boolean) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT o.choice_id,o.label,count(v.voter_token),coalesce(bool_or(v.voter_token=token),false)
 FROM public.dpl028_poll_options(k,sid) o LEFT JOIN dpl028_votes v ON v.poll_kind=k AND v.scope_id=sid AND v.choice_id=o.choice_id GROUP BY o.choice_id,o.label ORDER BY count(v.voter_token) DESC,o.label
$$;
CREATE OR REPLACE FUNCTION public.dpl028_cast_vote(k text,sid uuid,token uuid,pick uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF token IS NULL OR pick IS NULL OR sid IS NULL OR k IS NULL OR k NOT IN ('winner','audience_pom','fan_favourite') THEN RAISE EXCEPTION 'Invalid vote'; END IF;
 IF k='winner' AND NOT EXISTS(SELECT 1 FROM matches WHERE id=sid AND status IN ('upcoming','live') AND NOT EXISTS(SELECT 1 FROM innings WHERE match_id=sid AND inning_number=2 AND completed_at IS NOT NULL)) THEN RAISE EXCEPTION 'Voting closed'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.dpl028_poll_options(k,sid) o WHERE o.choice_id=pick) THEN RAISE EXCEPTION 'Invalid poll choice'; END IF;
 INSERT INTO dpl028_votes(poll_kind,scope_id,voter_token,choice_id) VALUES(k,sid,token,pick) ON CONFLICT(poll_kind,scope_id,voter_token) DO NOTHING;
END $$;
REVOKE ALL ON FUNCTION public.dpl028_poll_options(text,uuid),public.dpl028_poll_results(text,uuid,uuid),public.dpl028_cast_vote(text,uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.dpl028_poll_results(text,uuid,uuid),public.dpl028_cast_vote(text,uuid,uuid,uuid) TO anon,authenticated;
COMMIT;
