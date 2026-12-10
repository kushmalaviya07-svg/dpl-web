-- DPL Update 052: Fix remaining UPDATE statements rejected by
-- Supabase/PostgREST database safety settings (SQLSTATE 21000).
-- Replaces the reset RPC only. Running this migration does NOT reset data.
BEGIN;

CREATE OR REPLACE FUNCTION public.rpc_reset_match_scoring_only()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_matches integer := 0;
  v_innings integer := 0;
  v_substitutions integer := 0;
  v_points integer := 0;
  v_tournament_id uuid;
BEGIN
  IF NOT coalesce(public.is_admin(), false) THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  PERFORM id FROM public.matches ORDER BY id FOR UPDATE;

  SELECT count(*) INTO v_matches FROM public.matches;
  SELECT count(*) INTO v_innings FROM public.innings;
  SELECT count(*) INTO v_substitutions FROM public.substitutions;

  -- Explicit WHERE clauses are required by this database's safety setting.
  DELETE FROM public.innings WHERE true;
  DELETE FROM public.substitutions WHERE true;

  UPDATE public.match_teams
  SET playing_9 = '[]'::jsonb,
      substitute_id = NULL,
      batting_first = true,
      declared = false
  WHERE match_id IN (SELECT id FROM public.matches);

  UPDATE public.matches
  SET status = 'upcoming',
      toss_winner = NULL,
      toss_decision = NULL,
      first_innings_total = NULL,
      second_innings_total = NULL,
      result = NULL,
      winner = NULL,
      margin_type = NULL,
      margin_value = NULL,
      player_of_match = NULL,
      updated_at = now()
  WHERE true;

  UPDATE public.points_table
  SET matches_played = 0,
      won = 0,
      lost = 0,
      tied = 0,
      no_result = 0,
      points = 0,
      nrr = 0,
      updated_at = now()
  WHERE true;
  GET DIAGNOSTICS v_points = ROW_COUNT;

  SELECT id INTO v_tournament_id
  FROM public.tournaments
  ORDER BY created_at DESC
  LIMIT 1;

  INSERT INTO public.audit_logs(tournament_id, admin_id, action, target_type, payload_json)
  VALUES (
    v_tournament_id,
    auth.uid(),
    'dpl049_reset_match_scoring_only',
    'tournament_matches',
    jsonb_build_object(
      'matches_reset', v_matches,
      'innings_deleted', v_innings,
      'substitutions_deleted', v_substitutions,
      'points_rows_reset', v_points,
      'preserved', jsonb_build_array(
        'auction', 'teams', 'players', 'team_players',
        'auction_candidates', 'auction_bids', 'auction_payments',
        'fixture_schedule'
      )
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'matches_reset', v_matches,
    'innings_deleted', v_innings,
    'substitutions_deleted', v_substitutions,
    'points_rows_reset', v_points,
    'message', 'All match scoring has been reset. Auction results, squads and fixture schedule are preserved.'
  );
END;
$fn$;

REVOKE ALL ON FUNCTION public.rpc_reset_match_scoring_only() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_reset_match_scoring_only() TO authenticated;

COMMIT;
