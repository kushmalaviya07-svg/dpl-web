-- DPL Update 077: transactional playoff progression test.
-- Run only as an admin in a safe pre-playoff window. All simulated data is rolled back.
BEGIN;
DO $test$
DECLARE tid uuid; ranked uuid[]; q1_id uuid; elim_id uuid; q2_id uuid; final_id uuid; actual uuid[];
BEGIN
  SELECT id INTO STRICT tid FROM public.tournaments ORDER BY created_at LIMIT 1;
  SELECT array_agg(team_id ORDER BY points DESC,nrr DESC,won DESC) INTO ranked
    FROM public.points_table WHERE tournament_id=tid;
  IF cardinality(ranked)<>4 THEN RAISE EXCEPTION 'Expected exactly four teams'; END IF;

  UPDATE public.matches SET status='completed'
    WHERE tournament_id=tid AND match_type='league';
  UPDATE public.points_table SET
    points=CASE team_id WHEN ranked[1] THEN 8 WHEN ranked[2] THEN 6 WHEN ranked[3] THEN 4 ELSE 2 END,
    nrr=CASE team_id WHEN ranked[1] THEN 3.0 WHEN ranked[2] THEN 2.0 WHEN ranked[3] THEN 1.0 ELSE 0.0 END,
    won=CASE team_id WHEN ranked[1] THEN 4 WHEN ranked[2] THEN 3 WHEN ranked[3] THEN 2 ELSE 1 END
    WHERE tournament_id=tid;
  UPDATE public.tournaments SET league_confirmed=true WHERE id=tid;

  SELECT id INTO STRICT q1_id FROM public.matches WHERE tournament_id=tid AND match_type='qualifier1';
  SELECT id INTO STRICT elim_id FROM public.matches WHERE tournament_id=tid AND match_type='eliminator';
  SELECT id INTO STRICT q2_id FROM public.matches WHERE tournament_id=tid AND match_type='qualifier2';
  SELECT id INTO STRICT final_id FROM public.matches WHERE tournament_id=tid AND match_type='final';

  SELECT array_agg(team_id ORDER BY team_id) INTO actual FROM public.match_teams WHERE match_id=q1_id;
  IF cardinality(actual)<>2 OR NOT (actual @> ARRAY[ranked[1],ranked[2]] AND actual <@ ARRAY[ranked[1],ranked[2]]) THEN RAISE EXCEPTION 'Q1 test failed'; END IF;
  SELECT array_agg(team_id ORDER BY team_id) INTO actual FROM public.match_teams WHERE match_id=elim_id;
  IF cardinality(actual)<>2 OR NOT (actual @> ARRAY[ranked[3],ranked[4]] AND actual <@ ARRAY[ranked[3],ranked[4]]) THEN RAISE EXCEPTION 'Eliminator test failed'; END IF;

  UPDATE public.matches SET status='completed',winner=ranked[1],result='Test Q1 winner' WHERE id=q1_id;
  UPDATE public.matches SET status='completed',winner=ranked[3],result='Test Eliminator winner' WHERE id=elim_id;
  PERFORM public.dpl_sync_playoffs(tid);
  SELECT array_agg(team_id ORDER BY team_id) INTO actual FROM public.match_teams WHERE match_id=q2_id;
  IF cardinality(actual)<>2 OR NOT (actual @> ARRAY[ranked[2],ranked[3]] AND actual <@ ARRAY[ranked[2],ranked[3]]) THEN RAISE EXCEPTION 'Q2 test failed'; END IF;

  UPDATE public.matches SET status='completed',winner=ranked[2],result='Test Q2 winner' WHERE id=q2_id;
  PERFORM public.dpl_sync_playoffs(tid);
  SELECT array_agg(team_id ORDER BY team_id) INTO actual FROM public.match_teams WHERE match_id=final_id;
  IF cardinality(actual)<>2 OR NOT (actual @> ARRAY[ranked[1],ranked[2]] AND actual <@ ARRAY[ranked[1],ranked[2]]) THEN RAISE EXCEPTION 'Final test failed'; END IF;
END
$test$;
ROLLBACK;
