-- Keep retirement separate from dismissals and deliveries.
ALTER TABLE public.innings ADD COLUMN IF NOT EXISTS retired_hurt_ids uuid[];

CREATE OR REPLACE FUNCTION public.dpl87_return_batter()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  NEW.retired_hurt_ids := array_remove(array_remove(NEW.retired_hurt_ids, NEW.striker_id), NEW.non_striker_id);
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS dpl87_return_batter ON public.innings;
CREATE TRIGGER dpl87_return_batter BEFORE UPDATE OF striker_id, non_striker_id ON public.innings
FOR EACH ROW WHEN (NEW.retired_hurt_ids IS NOT NULL)
EXECUTE FUNCTION public.dpl87_return_batter();

CREATE OR REPLACE FUNCTION public.dpl87_retire_hurt(
  p_innings uuid, p_slot text, p_previous uuid, p_player uuid, p_version timestamptz
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  i public.innings%ROWTYPE;
  outgoing uuid;
BEGIN
  IF public.is_admin() IS NOT TRUE THEN RAISE EXCEPTION 'Admin access required'; END IF;
  SELECT * INTO i FROM public.innings WHERE id=p_innings FOR UPDATE;
  IF NOT FOUND OR i.completed_at IS NOT NULL OR i.striker_id IS NULL OR i.non_striker_id IS NULL
    OR NOT EXISTS (SELECT 1 FROM public.matches WHERE id=i.match_id AND status='live')
    THEN RAISE EXCEPTION 'Two active batters in a live innings are required'; END IF;
  outgoing := CASE p_slot WHEN 'striker' THEN i.striker_id WHEN 'non_striker' THEN i.non_striker_id END;
  IF outgoing IS NULL OR outgoing IS DISTINCT FROM p_previous OR i.updated_at IS DISTINCT FROM p_version
    THEN RAISE EXCEPTION 'Selection changed. Refresh and try again.'; END IF;
  IF p_player IS NULL OR p_player IN (i.striker_id,i.non_striker_id) OR NOT EXISTS (
    SELECT 1 FROM public.match_teams WHERE match_id=i.match_id AND team_id=i.batting_team_id
    AND playing_9 @> to_jsonb(ARRAY[p_player])
  ) OR EXISTS (
    SELECT 1 FROM public.batting WHERE innings_id=i.id AND player_id IN (outgoing,p_player) AND is_out
  ) THEN RAISE EXCEPTION 'Choose an available batter from the playing lineup'; END IF;
  UPDATE public.innings SET
    striker_id=CASE WHEN p_slot='striker' THEN p_player ELSE striker_id END,
    non_striker_id=CASE WHEN p_slot='non_striker' THEN p_player ELSE non_striker_id END,
    retired_hurt_ids=array_append(retired_hurt_ids,outgoing), updated_at=clock_timestamp()
  WHERE id=i.id;
END;
$$;
REVOKE ALL ON FUNCTION public.dpl87_retire_hurt(uuid,text,uuid,uuid,timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.dpl87_retire_hurt(uuid,text,uuid,uuid,timestamptz) TO authenticated;
