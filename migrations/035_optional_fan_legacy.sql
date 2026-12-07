-- Optional additive features. No changes to auction, match, or scoring tables.
BEGIN;
CREATE TABLE IF NOT EXISTS public.dpl35_quiz_entries (
 token uuid PRIMARY KEY, nickname text NOT NULL CHECK (char_length(nickname) BETWEEN 2 AND 24),
 score integer NOT NULL CHECK(score BETWEEN 0 AND 5), created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.dpl35_quiz_entries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.dpl35_quiz_entries FROM anon, authenticated;
CREATE OR REPLACE FUNCTION public.dpl35_submit_quiz(p_token uuid,p_name text,p_answers integer[]) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE s integer; existing integer; answer_key integer[]:=ARRAY[1,2,1,2,2];
BEGIN
 IF p_token IS NULL OR p_name IS NULL OR char_length(trim(p_name)) NOT BETWEEN 2 AND 24 OR p_answers IS NULL OR array_length(p_answers,1) IS DISTINCT FROM 5 OR array_lower(p_answers,1) IS DISTINCT FROM 1 OR EXISTS(SELECT 1 FROM unnest(p_answers) a WHERE a IS NULL OR a NOT BETWEEN 0 AND 3) THEN RAISE EXCEPTION 'Invalid quiz response'; END IF;
 SELECT count(*) INTO s FROM generate_series(1,5) i WHERE p_answers[i]=answer_key[i];
 INSERT INTO public.dpl35_quiz_entries(token,nickname,score) VALUES(p_token,trim(p_name),s) ON CONFLICT(token) DO NOTHING;
 SELECT score INTO existing FROM public.dpl35_quiz_entries WHERE token=p_token;
 RETURN existing;
END $$;
REVOKE ALL ON FUNCTION public.dpl35_submit_quiz(uuid,text,integer[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.dpl35_submit_quiz(uuid,text,integer[]) TO anon,authenticated;
CREATE OR REPLACE FUNCTION public.dpl35_quiz_leaderboard() RETURNS TABLE(nickname text,score integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$ SELECT e.nickname,e.score FROM public.dpl35_quiz_entries e ORDER BY e.score DESC,e.created_at ASC,e.token LIMIT 30 $$;
REVOKE ALL ON FUNCTION public.dpl35_quiz_leaderboard() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.dpl35_quiz_leaderboard() TO anon,authenticated;
CREATE TABLE IF NOT EXISTS public.dpl35_memories(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),caption text NOT NULL CHECK(char_length(caption) BETWEEN 1 AND 120),image_url text NOT NULL CHECK(image_url ~ '^https://' AND char_length(image_url)<=2000),created_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE public.dpl35_memories ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS dpl35_memory_read ON public.dpl35_memories;
CREATE POLICY dpl35_memory_read ON public.dpl35_memories FOR SELECT TO anon,authenticated USING(true);
DROP POLICY IF EXISTS dpl35_memory_admin ON public.dpl35_memories;
CREATE POLICY dpl35_memory_admin ON public.dpl35_memories FOR ALL TO authenticated USING(public.is_admin()) WITH CHECK(public.is_admin());
REVOKE ALL ON public.dpl35_memories FROM anon,authenticated;
GRANT SELECT ON public.dpl35_memories TO anon,authenticated;
GRANT INSERT,DELETE ON public.dpl35_memories TO authenticated;
COMMIT;
