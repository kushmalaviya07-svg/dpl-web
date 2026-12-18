-- Keep previous awards intact. Only explicit admin confirmations enter the home feed.
BEGIN;
SET LOCAL lock_timeout='3s';
DROP TRIGGER IF EXISTS dpl028_auto_pom ON public.matches;
ALTER TABLE public.matches ADD COLUMN IF NOT EXISTS pom_confirmed_at timestamptz;
CREATE OR REPLACE FUNCTION public.dpl060_award_stamp() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
BEGIN
  IF NEW.player_of_match IS NULL OR NEW.status <> 'completed' THEN
    NEW.pom_confirmed_at:=NULL;
  ELSIF OLD.status='completed' AND public.is_admin() IS TRUE THEN
    NEW.pom_confirmed_at:=now();
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS dpl060_award_stamp ON public.matches;
CREATE TRIGGER dpl060_award_stamp BEFORE UPDATE OF player_of_match ON public.matches
FOR EACH ROW EXECUTE FUNCTION public.dpl060_award_stamp();
NOTIFY pgrst,'reload schema';
COMMIT;
