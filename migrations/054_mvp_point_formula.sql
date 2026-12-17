-- DPL Season 2 MVP formula
-- Batting per innings: runs + 1 point per four + 2 points per six.
-- Milestone per innings: 50-99 = +20; 100+ = +40 (century replaces fifty bonus).
-- Bowling: 25 per wicket + 10 per maiden.
-- Fielding: 10 per run out / catch / stumping.
CREATE OR REPLACE FUNCTION public.dpl43_mvp_rank(p_player uuid,p_tournament uuid)
RETURNS bigint
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path=pg_catalog,public
AS $$
 WITH valid AS (
   SELECT i.id
   FROM public.innings i
   JOIN public.matches m ON m.id=i.match_id
   WHERE m.tournament_id=p_tournament AND m.status='completed'
 ),
 batting_points AS (
   SELECT b.player_id AS pid,
     SUM(COALESCE(b.runs,0)::bigint + COALESCE(b.fours,0)::bigint
       + 2*COALESCE(b.sixes,0)::bigint
       + CASE WHEN COALESCE(b.runs,0)>=100 THEN 40
              WHEN COALESCE(b.runs,0)>=50 THEN 20 ELSE 0 END) AS points
   FROM public.batting b JOIN valid v ON v.id=b.innings_id
   WHERE b.player_id IS NOT NULL GROUP BY b.player_id
 ),
 bowling_points AS (
   SELECT w.bowler_id AS pid,
     SUM(25*COALESCE(w.wickets,0)::bigint + 10*COALESCE(w.maidens,0)::bigint) AS points
   FROM public.bowling w JOIN valid v ON v.id=w.innings_id
   WHERE w.bowler_id IS NOT NULL GROUP BY w.bowler_id
 ),
 fielding_points AS (
   SELECT bb.fielder_involved AS pid,
     SUM(CASE WHEN bb.dismissal_type='run_out' THEN 10
       WHEN bb.runs_scored->>'fielding_award_type' IN ('catch','stumping') THEN 10
       ELSE 0 END)::bigint AS points
   FROM public.ball_by_ball bb JOIN valid v ON v.id=bb.innings_id
   WHERE bb.fielder_involved IS NOT NULL AND bb.dismissal_flag
   GROUP BY bb.fielder_involved
 ),
 all_points AS (
   SELECT pid,points FROM batting_points
   UNION ALL SELECT pid,points FROM bowling_points
   UNION ALL SELECT pid,points FROM fielding_points
 ),
 totals AS (
   SELECT pid,SUM(points) AS score FROM all_points GROUP BY pid HAVING SUM(points)>0
 ),
 ranks AS (SELECT pid,rank() OVER(ORDER BY score DESC) AS pos FROM totals)
 SELECT pos FROM ranks WHERE pid=p_player
$$;
