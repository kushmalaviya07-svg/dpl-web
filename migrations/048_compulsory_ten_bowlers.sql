-- DPL 048: 12-over bowling rotation for a 10-player playing XI.
-- Rule: overs 1-10 must be bowled by 10 different players, one over each.
-- Over 11: any of those 10 except the over-10 bowler.
-- Over 12: any of those 10 except the over-11 bowler (the over-10 bowler IS eligible).
-- Therefore exactly two different players bowl a second over; no consecutive overs.
-- No existing match, ball, player, auction or result data is modified.

CREATE OR REPLACE FUNCTION public.rpc_get_eligible_bowlers(p_innings_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_innings innings%ROWTYPE;
  v_next_over INTEGER;
  v_unique_bowlers INTEGER;
BEGIN
  SELECT * INTO v_innings FROM innings WHERE id = p_innings_id;
  IF NOT FOUND THEN RETURN '[]'::jsonb; END IF;

  v_next_over := COALESCE(FLOOR(v_innings.legal_balls::numeric / 6), 0)::integer + 1;
  SELECT COUNT(DISTINCT b.bowler_id)::integer INTO v_unique_bowlers
  FROM ball_by_ball b
  WHERE b.innings_id = p_innings_id AND b.bowler_id IS NOT NULL
    AND b.event_type <> 'strike_swap';

  RETURN (
    SELECT COALESCE(json_agg(jsonb_build_object(
      'player_id', p.id,
      'full_name', p.full_name,
      'initials', p.initials,
      'photo_url', p.photo_url,
      'role', p.role,
      'overs', ROUND(COALESCE(w.legal_balls,0) / 6.0, 1),
      'runs', COALESCE(w.runs_conceded, 0),
      'wickets', COALESCE(w.wickets, 0),
      'economy', CASE WHEN COALESCE(w.legal_balls,0) > 0
                      THEN ROUND(w.runs_conceded::numeric * 6 / w.legal_balls, 2) ELSE NULL END,
      'is_consecutive', (p.id = v_innings.current_bowler_id),
      'limit_reached', CASE
        WHEN v_next_over BETWEEN 2 AND 10 THEN EXISTS (
          SELECT 1 FROM ball_by_ball bx
          WHERE bx.innings_id = p_innings_id AND bx.bowler_id = p.id
            AND bx.event_type <> 'strike_swap'
        )
        WHEN v_next_over = 11 THEN
          (v_unique_bowlers < 10) OR NOT EXISTS (
            SELECT 1 FROM ball_by_ball bx
            WHERE bx.innings_id = p_innings_id AND bx.bowler_id = p.id
              AND bx.event_type <> 'strike_swap'
          )
        WHEN v_next_over = 12 THEN
          NOT EXISTS (
            SELECT 1 FROM ball_by_ball bx
            WHERE bx.innings_id = p_innings_id AND bx.bowler_id = p.id
              AND bx.event_type <> 'strike_swap'
          ) OR (
            SELECT COUNT(DISTINCT bx.over_number)
            FROM ball_by_ball bx
            WHERE bx.innings_id = p_innings_id AND bx.bowler_id = p.id
              AND bx.event_type <> 'strike_swap'
          ) >= 2
        ELSE TRUE
      END
    ) ORDER BY p.full_name), '[]'::json)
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

CREATE OR REPLACE FUNCTION public.rpc_select_next_bowler(
  p_innings_id UUID,
  p_bowler_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_innings innings%ROWTYPE;
  v_next_over INTEGER;
  v_unique_bowlers INTEGER;
  v_player_overs INTEGER;
  v_roster_count INTEGER;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  SELECT * INTO v_innings FROM innings WHERE id = p_innings_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Innings not found'; END IF;
  IF v_innings.completed_at IS NOT NULL THEN RAISE EXCEPTION 'Innings already completed'; END IF;
  IF v_innings.legal_balls <= 0 OR MOD(v_innings.legal_balls, 6) <> 0 THEN
    RAISE EXCEPTION 'Select the next bowler only after a completed over';
  END IF;

  v_next_over := (v_innings.legal_balls / 6) + 1;
  IF v_next_over > 12 THEN RAISE EXCEPTION 'The innings is limited to 12 overs'; END IF;

  IF NOT EXISTS (
    SELECT 1 FROM match_teams mt
    WHERE mt.match_id = v_innings.match_id
      AND mt.team_id = v_innings.bowling_team_id
      AND mt.playing_9 @> to_jsonb(ARRAY[p_bowler_id])
  ) THEN
    RAISE EXCEPTION 'Bowler must be one of the 10 playing players';
  END IF;

  IF p_bowler_id = v_innings.current_bowler_id THEN
    RAISE EXCEPTION 'The same bowler cannot bowl consecutive overs';
  END IF;

  SELECT COUNT(DISTINCT b.bowler_id)::integer INTO v_unique_bowlers
  FROM ball_by_ball b
  WHERE b.innings_id = p_innings_id AND b.bowler_id IS NOT NULL
    AND b.event_type <> 'strike_swap';

  SELECT COUNT(*) INTO v_roster_count
  FROM match_teams mt, jsonb_array_elements_text(mt.playing_9) pid
  WHERE mt.match_id = v_innings.match_id
    AND mt.team_id = v_innings.bowling_team_id;
  IF v_roster_count <> 10 THEN
    RAISE EXCEPTION 'The bowling team must have exactly 10 playing players for this rule';
  END IF;

  SELECT COUNT(DISTINCT b.over_number)::integer INTO v_player_overs
  FROM ball_by_ball b
  WHERE b.innings_id = p_innings_id AND b.bowler_id = p_bowler_id
    AND b.event_type <> 'strike_swap';

  IF v_next_over BETWEEN 2 AND 10 THEN
    IF v_player_overs > 0 THEN
      RAISE EXCEPTION 'Overs 1-10 must be bowled by 10 different players. Select a player who has not bowled yet.';
    END IF;
  ELSIF v_next_over = 11 THEN
    IF v_unique_bowlers <> 10 THEN
      RAISE EXCEPTION 'All 10 players must complete their first over before over 11';
    END IF;
    IF v_player_overs = 0 THEN
      RAISE EXCEPTION 'Over 11 must be bowled by one of the 10 players who has already bowled';
    END IF;
    IF v_player_overs >= 2 THEN
      RAISE EXCEPTION 'Only two different players may bowl a second over';
    END IF;
  ELSIF v_next_over = 12 THEN
    IF v_unique_bowlers <> 10 THEN
      RAISE EXCEPTION 'All 10 players must complete their first over before over 12';
    END IF;
    IF v_player_overs = 0 THEN
      RAISE EXCEPTION 'Over 12 must be bowled by one of the 10 players who has already bowled';
    END IF;
    IF v_player_overs >= 2 THEN
      RAISE EXCEPTION 'The over-11 bowler cannot bowl over 12; choose another player who has already bowled once';
    END IF;
  END IF;

  UPDATE innings
  SET current_bowler_id = p_bowler_id, updated_at = now()
  WHERE id = p_innings_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.rpc_select_next_bowler(UUID, UUID) TO authenticated;
