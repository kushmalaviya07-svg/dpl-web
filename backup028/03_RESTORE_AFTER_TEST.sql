-- WARNING: discards all changes to the 25 DPL tables since backup. Close all admin/scoring tabs first.
BEGIN;
SET LOCAL lock_timeout = '10s';
DO $$
DECLARE
  names text[] := ARRAY['tournaments','teams','players','team_players','matches','match_teams','innings','batting','bowling','ball_by_ball','gully_chances','substitutions','extras','points_table','tournament_stats','announcements','sponsors','audit_logs','auction_state','auction_candidates','auction_bids','auction_payments','auction_setup_memberships','dpl028_corrections','dpl028_votes'];
  n text; saved jsonb; actual jsonb; sig jsonb; oldsig jsonb; targets text; cols text;
BEGIN
  LOCK TABLE dpl_final_backup_028.snapshot IN SHARE MODE;
  IF (SELECT count(*) FROM dpl_final_backup_028.snapshot) <> cardinality(names) THEN RAISE EXCEPTION 'Missing or incomplete backup'; END IF;
  SELECT string_agg(format('public.%I', x), ', ') INTO targets FROM unnest(names) x;
  EXECUTE 'LOCK TABLE ' || targets || ' IN ACCESS EXCLUSIVE MODE';
  FOREACH n IN ARRAY names LOOP
    SELECT columns_signature INTO STRICT oldsig FROM dpl_final_backup_028.snapshot WHERE table_name=n;
    SELECT jsonb_agg(jsonb_build_array(attname, atttypid::regtype::text, atttypmod, attgenerated, attidentity) ORDER BY attnum) INTO sig FROM pg_attribute WHERE attrelid=to_regclass(format('public.%I',n)) AND attnum>0 AND NOT attisdropped;
    IF sig IS DISTINCT FROM oldsig THEN RAISE EXCEPTION 'Schema changed for %; restore stopped',n; END IF;
  END LOOP;
  -- No CASCADE: unexpected foreign-key dependencies abort the transaction.
  EXECUTE 'TRUNCATE TABLE ' || targets || ' CONTINUE IDENTITY RESTRICT';
  FOREACH n IN ARRAY names LOOP
    SELECT rows INTO STRICT saved FROM dpl_final_backup_028.snapshot WHERE table_name=n;
    SELECT string_agg(format('%I',attname),', ' ORDER BY attnum) INTO cols FROM pg_attribute WHERE attrelid=to_regclass(format('public.%I',n)) AND attnum>0 AND NOT attisdropped AND attgenerated='';
    EXECUTE format('INSERT INTO public.%I (%s) OVERRIDING SYSTEM VALUE SELECT %s FROM jsonb_populate_recordset(NULL::public.%I,$1)',n,cols,cols,n) USING saved;
  END LOOP;
  FOREACH n IN ARRAY names LOOP
    SELECT rows INTO STRICT saved FROM dpl_final_backup_028.snapshot WHERE table_name=n;
    EXECUTE format('SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)), ''[]''::jsonb) FROM public.%I t',n) INTO actual;
    IF actual IS DISTINCT FROM saved THEN RAISE EXCEPTION 'Restore verification failed for %',n; END IF;
  END LOOP;
  RAISE NOTICE 'All 25 tournament tables match the restore point';
END $$;
SELECT 'All 25 tables verified against snapshot' AS result;
COMMIT;
