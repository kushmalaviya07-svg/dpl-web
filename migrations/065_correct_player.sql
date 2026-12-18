-- Correct a selection before it is used, without rewriting any delivery.
CREATE OR REPLACE FUNCTION public.dpl65_correct_player(
  p_innings uuid, p_slot text, p_previous uuid, p_player uuid, p_version timestamptz
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  i public.innings%ROWTYPE;
  old_id uuid;
  is_bowler boolean := p_slot='bowler';
BEGIN
  IF public.is_admin() IS NOT TRUE THEN RAISE EXCEPTION 'Admin access required'; END IF;
  SELECT * INTO i FROM public.innings WHERE id=p_innings FOR UPDATE;
  IF NOT FOUND OR i.completed_at IS NOT NULL OR NOT EXISTS (
    SELECT 1 FROM public.matches WHERE id=i.match_id AND status='live'
  ) THEN RAISE EXCEPTION 'Only an active innings can be edited'; END IF;

  old_id := CASE p_slot WHEN 'striker' THEN i.striker_id WHEN 'non_striker' THEN i.non_striker_id
                        WHEN 'bowler' THEN i.current_bowler_id END;
  IF old_id IS NULL OR old_id IS DISTINCT FROM p_previous OR i.updated_at IS DISTINCT FROM p_version
    THEN RAISE EXCEPTION 'Selection changed. Refresh and try again.'; END IF;
  IF p_player IS NULL OR p_player=old_id OR NOT EXISTS (
    SELECT 1 FROM public.match_teams WHERE match_id=i.match_id
    AND team_id=CASE WHEN is_bowler THEN i.bowling_team_id ELSE i.batting_team_id END
    AND playing_9 @> to_jsonb(ARRAY[p_player])
  ) THEN RAISE EXCEPTION 'Choose another player from the correct lineup'; END IF;

  IF is_bowler THEN
    IF mod(i.legal_balls,6)<>0 OR EXISTS (
      SELECT 1 FROM public.ball_by_ball WHERE innings_id=i.id AND event_type<>'strike_swap'
      AND over_number>i.legal_balls/6
    ) THEN RAISE EXCEPTION 'This over has started. Undo the affected deliveries first.'; END IF;
    IF EXISTS (
      SELECT 1 FROM public.ball_by_ball WHERE innings_id=i.id AND event_type<>'strike_swap'
      AND over_number=i.legal_balls/6 AND bowler_id IN (p_player,old_id)
    ) THEN RAISE EXCEPTION 'Choose a different bowler from the previous over'; END IF;
    IF i.legal_balls=0 THEN
      UPDATE public.innings SET current_bowler_id=p_player,updated_at=now() WHERE id=i.id;
    ELSE
      PERFORM public.rpc_select_next_bowler(i.id,p_player);
    END IF;
  ELSE
    IF p_player=i.striker_id OR p_player=i.non_striker_id OR EXISTS (
      SELECT 1 FROM public.batting WHERE innings_id=i.id AND player_id IN (old_id,p_player)
      AND (is_out OR balls>0 OR runs>0)
    ) OR EXISTS (
      SELECT 1 FROM public.ball_by_ball WHERE innings_id=i.id AND event_type<>'strike_swap'
      AND (batsman_id IN (old_id,p_player) OR non_striker_id IN (old_id,p_player))
    ) THEN RAISE EXCEPTION 'Batter already involved in play. Undo the affected deliveries first.'; END IF;
    UPDATE public.innings SET
      striker_id=CASE WHEN p_slot='striker' THEN p_player ELSE striker_id END,
      non_striker_id=CASE WHEN p_slot='non_striker' THEN p_player ELSE non_striker_id END,
      updated_at=now() WHERE id=i.id;
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.dpl65_correct_player(uuid,text,uuid,uuid,timestamptz) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.dpl65_correct_player(uuid,text,uuid,uuid,timestamptz) TO authenticated;
