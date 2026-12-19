-- DPL Update 072/073: use the actual playing lineup for all-out wicket margins and NRR.
BEGIN;

CREATE OR REPLACE FUNCTION public.rpc_finish_match(p_match_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  m matches%ROWTYPE;
  a innings%ROWTYPE;
  b innings%ROWTYPE;
  win_id uuid;
  mt text;
  mv integer;
  msg text;
  team_name text;
  quota integer;
  max_wickets integer;
BEGIN
  IF NOT coalesce(public.is_admin(),false) THEN RAISE EXCEPTION 'Admin required'; END IF;
  SELECT * INTO STRICT m FROM matches WHERE id=p_match_id FOR UPDATE;
  IF m.status='completed' THEN RETURN coalesce(m.result,'Match completed'); END IF;
  IF m.status<>'live' THEN RAISE EXCEPTION 'Match is not live'; END IF;
  SELECT * INTO STRICT a FROM innings WHERE match_id=m.id AND inning_number=1;
  SELECT * INTO STRICT b FROM innings WHERE match_id=m.id AND inning_number=2;
  SELECT overs_per_innings INTO STRICT quota FROM tournaments WHERE id=m.tournament_id;
  SELECT greatest(coalesce(nullif(jsonb_array_length(playing_9),0)-1,9),1)
    INTO max_wickets
    FROM match_teams
    WHERE match_id=m.id AND team_id=b.batting_team_id;
  max_wickets:=coalesce(max_wickets,9);
  IF a.completed_at IS NULL OR b.completed_at IS NULL
     OR b.target IS DISTINCT FROM a.total_runs+1
     OR a.batting_team_id IS DISTINCT FROM b.bowling_team_id
     OR a.bowling_team_id IS DISTINCT FROM b.batting_team_id
     OR a.batting_team_id IS NULL OR b.batting_team_id IS NULL
  THEN RAISE EXCEPTION 'Both valid innings must be complete'; END IF;
  IF b.total_runs < b.target AND b.wickets_fall<max_wickets AND b.legal_balls<quota*6
  THEN RAISE EXCEPTION 'Chase is not complete'; END IF;
  IF b.total_runs>a.total_runs THEN
    win_id:=b.batting_team_id;
    mt:='wickets';
    mv:=greatest(0,max_wickets-b.wickets_fall);
  ELSIF b.total_runs<a.total_runs THEN
    win_id:=a.batting_team_id;
    mt:='runs';
    mv:=a.total_runs-b.total_runs;
  ELSE
    msg:='Match tied';
    IF m.match_type<>'league' THEN RAISE EXCEPTION 'Tied playoff: use existing tie resolution workflow'; END IF;
  END IF;
  IF win_id IS NOT NULL THEN
    SELECT short_name INTO STRICT team_name FROM teams WHERE id=win_id;
    msg:=team_name||' won by '||mv||' '||mt;
  END IF;
  UPDATE matches
  SET status='completed',winner=win_id,margin_type=mt,margin_value=mv,result=msg,
      first_innings_total=a.total_runs,second_innings_total=b.total_runs,updated_at=now()
  WHERE id=m.id;
  IF m.match_type='league' THEN PERFORM public.rpc_update_points_table(m.tournament_id); END IF;
  RETURN msg;
END
$function$;

CREATE OR REPLACE FUNCTION public.rpc_update_points_table(p_tournament_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE cfg jsonb; m record;
BEGIN
  SELECT points_config INTO STRICT cfg FROM tournaments WHERE id=p_tournament_id FOR UPDATE;
  DELETE FROM points_table WHERE tournament_id=p_tournament_id;
  INSERT INTO points_table(tournament_id,team_id)
    SELECT p_tournament_id,id FROM teams WHERE tournament_id=p_tournament_id;
  FOR m IN
    SELECT mt.team_id,ma.winner,ma.result
    FROM matches ma JOIN match_teams mt ON mt.match_id=ma.id
    WHERE ma.tournament_id=p_tournament_id AND ma.status='completed' AND ma.match_type='league'
  LOOP
    UPDATE points_table SET
      matches_played=matches_played+1,
      won=won+CASE WHEN m.winner=m.team_id THEN 1 ELSE 0 END,
      lost=lost+CASE WHEN m.winner IS NOT NULL AND m.winner<>m.team_id THEN 1 ELSE 0 END,
      tied=tied+CASE WHEN m.winner IS NULL AND lower(coalesce(m.result,'')) IN ('match tied','tie','tied') THEN 1 ELSE 0 END,
      no_result=no_result+CASE WHEN m.winner IS NULL AND lower(coalesce(m.result,'')) NOT IN ('match tied','tie','tied') THEN 1 ELSE 0 END
    WHERE tournament_id=p_tournament_id AND team_id=m.team_id;
  END LOOP;
  UPDATE points_table SET
    points=won*coalesce((cfg->>'win')::int,2)
          +lost*coalesce((cfg->>'loss')::int,0)
          +tied*coalesce((cfg->>'tie')::int,1)
          +no_result*coalesce((cfg->>'no_result')::int,1)
  WHERE tournament_id=p_tournament_id;

  WITH innings_data AS (
    SELECT i.*,
      CASE
        WHEN i.wickets_fall >= greatest(coalesce(nullif(jsonb_array_length(mt.playing_9),0)-1,9),1)
        THEN tr.overs_per_innings*6
        ELSE i.legal_balls
      END AS effective_balls
    FROM innings i
    JOIN matches ma ON ma.id=i.match_id
    JOIN tournaments tr ON tr.id=ma.tournament_id
    JOIN match_teams mt ON mt.match_id=i.match_id AND mt.team_id=i.batting_team_id
    WHERE ma.tournament_id=p_tournament_id
      AND ma.status='completed'
      AND ma.match_type='league'
      AND (ma.winner IS NOT NULL OR lower(coalesce(ma.result,'')) IN ('match tied','tie','tied'))
  ),
  totals AS (
    SELECT team_id,sum(rf) rf,sum(bf) bf,sum(ra) ra,sum(ba) ba
    FROM (
      SELECT batting_team_id team_id,total_runs rf,effective_balls bf,0 ra,0 ba FROM innings_data
      UNION ALL
      SELECT bowling_team_id,0,0,total_runs,effective_balls FROM innings_data
    ) s
    GROUP BY team_id
  )
  UPDATE points_table pt
  SET nrr=round(
    coalesce(6.0*totals.rf/nullif(totals.bf,0),0)
    -coalesce(6.0*totals.ra/nullif(totals.ba,0),0),3)
  FROM totals
  WHERE pt.team_id=totals.team_id AND pt.tournament_id=p_tournament_id;
END
$function$;

-- Recalculate historical wicket margins from each chasing team's saved lineup.
WITH corrected AS (
  SELECT m.id,t.short_name,
         greatest(coalesce(nullif(jsonb_array_length(mt.playing_9),0)-1,9)-b.wickets_fall,0) AS margin
  FROM matches m
  JOIN innings b ON b.match_id=m.id AND b.inning_number=2
  JOIN match_teams mt ON mt.match_id=m.id AND mt.team_id=b.batting_team_id
  JOIN teams t ON t.id=b.batting_team_id
  WHERE m.status='completed' AND m.margin_type='wickets'
    AND b.total_runs>(SELECT a.total_runs FROM innings a WHERE a.match_id=m.id AND a.inning_number=1)
)
UPDATE matches m
SET margin_value=c.margin,
    result=c.short_name||' won by '||c.margin||' wickets',
    updated_at=now()
FROM corrected c
WHERE m.id=c.id
  AND (m.margin_value IS DISTINCT FROM c.margin
       OR m.result IS DISTINCT FROM c.short_name||' won by '||c.margin||' wickets');

SELECT public.rpc_update_points_table(id) FROM tournaments;
COMMIT;
