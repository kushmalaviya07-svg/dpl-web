-- Read-only: run after 028 migration. Compare counts to your pre-install values.
SELECT
 (SELECT count(*) FROM public.auction_candidates) AS registered_players,
 (SELECT count(*) FROM public.auction_candidates WHERE kind='owner') AS owners,
 (SELECT count(*) FROM public.auction_candidates WHERE kind='retained') AS retained,
 (SELECT count(*) FROM public.auction_candidates WHERE kind='candidate') AS candidates,
 (SELECT count(*) FROM public.auction_candidates WHERE kind='sold') AS sold,
 (SELECT count(*) FROM public.auction_bids) AS auction_bids,
 (SELECT count(*) FROM public.ball_by_ball) AS recorded_events,
 (SELECT count(*) FROM public.matches WHERE status='completed') AS completed_matches,
 (SELECT count(*) FROM public.matches WHERE status='live') AS live_matches,
 (SELECT status FROM public.auction_state WHERE id=1) AS auction_status,
 (SELECT scheduled_at AT TIME ZONE 'Asia/Kolkata' FROM public.auction_state WHERE id=1) AS auction_time_ist,
 (SELECT count(*) FROM public.team_players tp WHERE NOT EXISTS(SELECT 1 FROM public.auction_candidates ac WHERE ac.player_id=tp.player_id AND ac.team_id=tp.team_id AND ac.kind IN ('owner','retained','sold'))) AS unmatched_memberships;
SELECT name,overs_per_innings,all_out_wickets FROM public.tournaments;
SELECT c.relname,c.relrowsecurity AS rls_enabled FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname IN ('dpl028_votes','dpl028_corrections');
