# DPL LIVE — Testing Status & Instructions

## Honesty statement

The npm registry is blocked in the environment where this project was generated, so
`npm install`, `npm test`, `npm run build` and browser testing could **not** be executed
here. The scoring engine unit tests below are written and ready to run, but their
"passing" status is **NOT yet verified**. Everything requiring local verification is
clearly marked in the checklist at the bottom.

## What you must run locally before trusting the build

```powershell
npm install
npm test        # scoring engine unit tests
npm run build   # TypeScript check + production build
npm run dev     # manual browser testing
```

If `npm test` reports failures, do NOT use the app for real scoring until fixed.

## 1. Automated scoring-engine tests (written, needs local run)

File: `src/engine/__tests__/scoringEngine.test.ts`
Run: `npm test`

Covers:
- ✅ All-out constant = **8 wickets** (9 playing players)
- ✅ Playing 9 = 9, squad = 10, tournament = 40
- ✅ Overs formatting: 14 balls → "2.2", 6 → "1.0", 120 → "20.0"
- ✅ CRR / RRR from legal balls only
- ✅ Innings ends at 8 wickets or overs exhausted; NOT at 7 wickets
- ✅ Target reached at equal score
- ✅ Win margins: by wickets (8 − wickets lost), by runs; tie → null
- ✅ Strike rotation on odd runs only
- ✅ applyBall: legal ball counting, wides/no-balls NOT legal, wicket increments, all-out at 8
- ✅ Over completes on 6th legal ball
- ✅ Playing 9 validation (9 valid; 8 and 10 invalid)
- ✅ Gully chances: 1→not out, 2→not out, 3→OUT; new batter resets independently
- ✅ NRR incl. full-quota treatment for all-out innings
- ✅ Points config (win 2 / loss 0 / tie 1 / NR 1)

## 2. Integration tests (SQL, run manually in Supabase SQL Editor)

Paste each block into SQL Editor and verify the expected result.

### 2.1 RLS: anonymous cannot write
```sql
-- As anon role, this must FAIL / return 0 rows:
SELECT count(*) FROM ball_by_ball;  -- read ok (returns number)
-- Attempt write via SQL Editor signed out will not be possible in dashboard;
-- verify instead from the app: log out, then attempt scoring -> must be blocked.
```

### 2.2 Playing 9 validation
```sql
-- Must raise 'must have exactly 9 playing players':
SELECT public.rpc_start_match(
  '00000000-0000-0000-0000-000000000000'::uuid,
  '[1,2,3,4,5,6,7,8]'::jsonb,       -- only 8 -> must fail
  NULL, '[1,2,3,4,5,6,7,8,9]'::jsonb, NULL,
  NULL, 'bat_first');
```

### 2.3 One substitution per team
```sql
-- Call rpc_substitute_player twice for same match+team.
-- Second call must raise 'Only one substitution per team per match allowed'.
```

### 2.4 Points table recalculates on result confirmation
```sql
SELECT public.rpc_confirm_result('<match-id>', '<winner-team-id>', 'runs', 15, NULL);
SELECT * FROM points_table ORDER BY points DESC;
-- winner must show matches_played=1, won=1, points=2; loser lost=1, points=0
```

## 3. Manual browser test matrix (requires local run)

| # | Test | How | Expected |
|---|---|---|---|
| 1 | Zero players at start | Open `/teams` | 4 teams, all show "No players registered yet" |
| 2 | 10-player cap | Try adding an 11th player to a team | Rejected with error |
| 3 | 40-player total | Fill all teams, try 41st | Rejected |
| 4 | Duplicate membership | Add same player to two teams | Rejected |
| 5 | Live score cross-device | Open admin on PC, public live page on phone | Phone updates within ~2s without refresh |
| 6 | Refresh recovery | Score 3 balls, refresh public page | Same score shown; no VFX replay of old events |
| 7 | VFX on new events only | Score a 4 on admin device | FOUR animation on public device once; no animation on its own refresh |
| 8 | Undo | Score 4, then undo | Score returns to previous; strikers restored |
| 9 | Wides/no-balls | Score a wide | +1 run, legal ball count unchanged |
| 10 | Gully 3rd chance | Click gully button 3× for same batter | 3rd shows OUT, wicket incremented |
| 11 | All-out at 8 | Get 8 wickets in an innings | Innings auto-ends; target equation correct |
| 12 | Reduced motion | Enable Windows "Show animations" off, load site | Animations minimal/off, scores still work |
| 13 | OBS overlay | Add browser source per DEPLOYMENT.md Part D | Transparent scorebug over video, live-updating |
| 14 | VFX Preview Studio | Admin → VFX Preview Studio → click buttons | Animations preview; match data unchanged (verify ball-by-ball count in DB) |
| 15 | Mobile 360–430px | Chrome DevTools responsive mode at 360/390/430px | Scoring buttons reachable without horizontal scroll |
| 16 | Unauthorized write | Open public live page console, attempt `supabase.from('ball_by_ball').insert(...)` as anon | Rejected by RLS |
| 17 | Exports | Complete a match, download CSV/XLSX/PDF/JSON | Files download and open correctly |
| 18 | Photo upload | Upload player photo | Shows with consent prompt; initials avatar when absent; remove works |
| 19 | Team editing | Admin → Teams → edit name/sponsor/color/logo | Saves via rpc_update_team; short_name unchanged; logo uploads to storage |
| 20 | Playoff gate | Click Generate Playoffs before league complete | Rejected: "Confirm the league stage" |
| 21 | Playoff generation | Complete 6 matches, confirm league, generate | Q1 = ranks 1v2, E1 = ranks 3v4 from real points table |
| 22 | Playoff advancement | Confirm Q1 result, click Advance | Q1 winner appears in Final; Q1 loser appears in Q2 |
| 23 | Eliminator advance | Confirm E1 result, advance | E1 winner joins Q2 alongside Q1 loser |
| 24 | Tie resolution | Tie a playoff match | Yellow tie banner; click team to resolve; then Advance |
| 25 | Season stats | After completed matches | Statistics page shows real leaders from match records |
| 26 | Full undo restore | Score 4 runs (striker rotates), then undo | Runs, balls, strike rotation, striker/non-striker/bowler all restored exactly |
| 27 | Undo wicket | Take a wicket, then undo | Wickets count, batter's dismissal state, bowler's wickets all restored |
| 28 | Admin registration works | Signed-in admin registers players | INSERT on players/team_players succeeds (GRANTed, RLS admin policy) |
| 29 | Anon blocked | Signed-out user attempts scoring via console | Rejected by RLS + revoked table grants |
| 30 | Playing 9 manual | Admin → Live Scoring → tap team → select 9 + reserve | Only manual taps select; save requires exactly 9+1; server validates membership |
| 31 | Playing 9 locked | Try changing playing 9 after match start | Rejected: "Cannot change the playing 9 after the match has started" |
| 32 | Openers staged | Start match → SELECT OPENERS | 3-step dialog (striker → non-striker → bowler); no defaults; START INNINGS enabled only when all 3 picked |
| 33 | Openers validation | Try picking same player twice / wrong-team bowler | Taken players disabled; server rejects out-of-playing-9 picks |
| 34 | Scoring blocked pre-selection | Try scoring before openers set | Buttons disabled client-side AND server raises "Select the next player before scoring" |
| 35 | Next batter dialog | Take a wicket | Red gate appears; run buttons disabled; dialog lists only eligible (not out, not at crease) batters |
| 36 | Next batter blocks | Attempt scoring while gate open | Client disables; even via console the RPC guard rejects (striker NULL) |
| 37 | Next bowler dialog | Complete an over | Blue "Over complete" prompt; list shows figures; last bowler marked "LAST OVER"; capped bowlers marked "LIMIT" |
| 38 | Consecutive overs | Try same bowler next over | Server raises "The same bowler cannot bowl consecutive overs" |
| 39 | Bowler limit | Bowler reaches bowler_max_overs (default 4) | Marked LIMIT, rejected server-side |
| 40 | Swap strike | Tap SWAP STRIKE | Striker/non-striker swap; event history shows strike_swap with 0 runs, 0 legal balls |
| 41 | Undo swap | Undo after a swap | Pre-swap pair restored exactly |
| 42 | Refresh persistence | Score some balls, refresh admin page | Striker, non-striker, bowler restored from server innings row |
| 43 | Public player updates | Swap striker on admin device | Public live page shows updated names within ~2s via realtime |
| 44 | Substitution flow | SUBSTITUTION → pick out → confirm reserve | One per team enforced; stats preserved (records keyed by player_id) |
| 45 | Spectator stats read | Open /leaders signed out | Season leaders load via rpc_get_season_stats (granted to anon, read-only) |

## 4. Known unverified items

- Vite production build success (blocked on npm here)
- Realtime latency on Supabase free tier
- Photo upload end-to-end (Storage bucket policy behavior)
- Real match-day load behavior
