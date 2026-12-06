BEGIN;
CREATE OR REPLACE FUNCTION public.rpc_get_eligible_batters(p_innings_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_innings innings%ROWTYPE;
BEGIN
  SELECT * INTO v_innings FROM innings WHERE id = p_innings_id;
  IF NOT FOUND THEN RETURN '[]'::jsonb; END IF;

  RETURN (
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'player_id', p.id, 'full_name', p.full_name, 'initials', p.initials,
      'photo_url', p.photo_url, 'role', p.role,
      'is_out', COALESCE(b.is_out, false),
      'runs', COALESCE(b.runs, 0), 'balls', COALESCE(b.balls, 0)
    ) ORDER BY p.full_name), '[]'::jsonb)
    FROM match_teams mt,
         jsonb_array_elements_text(mt.playing_9) AS pid,
         players p
    LEFT JOIN batting b ON b.innings_id = p_innings_id AND b.player_id = p.id
    WHERE mt.match_id = v_innings.match_id
      AND mt.team_id = v_innings.batting_team_id
      AND p.id::text = pid
      AND p.id <> COALESCE(v_innings.striker_id, '00000000-0000-0000-0000-000000000000'::uuid)
      AND p.id <> COALESCE(v_innings.non_striker_id, '00000000-0000-0000-0000-000000000000'::uuid)
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.rpc_get_eligible_batters(UUID) TO anon, authenticated;

-- Eligible next bowlers: playing 9, not the last bowler, with their figures
CREATE OR REPLACE FUNCTION public.rpc_get_eligible_bowlers(p_innings_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_innings innings%ROWTYPE;
  v_max_overs INTEGER;
BEGIN
  SELECT * INTO v_innings FROM innings WHERE id = p_innings_id;
  IF NOT FOUND THEN RETURN '[]'::jsonb; END IF;

  SELECT bowler_max_overs INTO v_max_overs FROM tournaments
  WHERE id = (SELECT tournament_id FROM matches WHERE id = v_innings.match_id);

  RETURN (
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'player_id', p.id, 'full_name', p.full_name, 'initials', p.initials,
      'photo_url', p.photo_url, 'role', p.role,
      'overs', ROUND(COALESCE(w.legal_balls,0) / 6.0, 1),
      'runs', COALESCE(w.runs_conceded, 0), 'wickets', COALESCE(w.wickets, 0),
      'economy', CASE WHEN COALESCE(w.legal_balls,0) > 0
                      THEN ROUND(w.runs_conceded::numeric * 6 / w.legal_balls, 2) ELSE NULL END,
      'is_consecutive', (p.id = v_innings.current_bowler_id),
      'limit_reached', (COALESCE(w.legal_balls,0) >= v_max_overs * 6)
    ) ORDER BY p.full_name), '[]'::jsonb)
    FROM match_teams mt,
         jsonb_array_elements_text(mt.playing_9) AS pid,
         players p
    LEFT JOIN bowling w ON w.innings_id = p_innings_id AND w.bowler_id = p.id
    WHERE mt.match_id = v_innings.match_id
      AND mt.team_id = v_innings.bowling_team_id
      AND p.id::text = pid
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.rpc_get_eligible_bowlers(UUID) TO anon, authenticated;


COMMIT;
