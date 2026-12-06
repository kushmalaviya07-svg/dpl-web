-- Run in Supabase SQL Editor BEFORE adding test players or starting auction.
BEGIN;
SET LOCAL lock_timeout = '10s';
CREATE SCHEMA IF NOT EXISTS dpl_final_backup_028;
REVOKE ALL ON SCHEMA dpl_final_backup_028 FROM PUBLIC, anon, authenticated;
CREATE TABLE IF NOT EXISTS dpl_final_backup_028.snapshot (
  table_name text PRIMARY KEY, rows jsonb NOT NULL, columns_signature jsonb NOT NULL,
  saved_at timestamptz NOT NULL DEFAULT transaction_timestamp()
);
ALTER TABLE dpl_final_backup_028.snapshot ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON dpl_final_backup_028.snapshot FROM PUBLIC, anon, authenticated;
DO $$
DECLARE
  names text[] := ARRAY['tournaments','teams','players','team_players','matches','match_teams','innings','batting','bowling','ball_by_ball','gully_chances','substitutions','extras','points_table','tournament_stats','announcements','sponsors','audit_logs','auction_state','auction_candidates','auction_bids','auction_payments','auction_setup_memberships','dpl028_corrections','dpl028_votes'];
  n text; data jsonb; sig jsonb; targets text;
BEGIN
  LOCK TABLE dpl_final_backup_028.snapshot IN ACCESS EXCLUSIVE MODE;
  IF EXISTS (SELECT 1 FROM dpl_final_backup_028.snapshot) THEN RAISE EXCEPTION 'Restore point already exists; refusing to overwrite'; END IF;
  SELECT string_agg(format('public.%I', x), ', ') INTO targets FROM unnest(names) x;
  EXECUTE 'LOCK TABLE ' || targets || ' IN ACCESS EXCLUSIVE MODE';
  IF NOT EXISTS (SELECT 1 FROM public.auction_state WHERE id=1 AND status='setup' AND current_id IS NULL) OR EXISTS (SELECT 1 FROM public.auction_bids) OR EXISTS (SELECT 1 FROM public.matches WHERE status IS DISTINCT FROM 'upcoming') THEN
    RAISE EXCEPTION 'Expected pre-auction setup, zero bids and no started matches';
  END IF;
  IF EXISTS (SELECT 1 FROM public.team_players tp WHERE NOT EXISTS (SELECT 1 FROM public.auction_candidates ac WHERE ac.player_id=tp.player_id AND ac.team_id=tp.team_id AND ac.kind IN ('owner','retained'))) THEN
    RAISE EXCEPTION 'Unmatched scoring roster membership; clean before saving official restore point';
  END IF;
  FOREACH n IN ARRAY names LOOP
    EXECUTE format('SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)), ''[]''::jsonb) FROM public.%I t', n) INTO data;
    SELECT jsonb_agg(jsonb_build_array(attname, atttypid::regtype::text, atttypmod, attgenerated, attidentity) ORDER BY attnum) INTO sig FROM pg_attribute WHERE attrelid=to_regclass(format('public.%I',n)) AND attnum>0 AND NOT attisdropped;
    INSERT INTO dpl_final_backup_028.snapshot(table_name,rows,columns_signature) VALUES(n,data,sig);
  END LOOP;
END $$;
COMMIT;
SELECT table_name, jsonb_array_length(rows) AS saved_rows, saved_at FROM dpl_final_backup_028.snapshot ORDER BY table_name;
