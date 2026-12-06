# DPL LIVE — Admin Setup Guide

For tournament administrators. Assumes the app is installed and running (docs/WINDOWS_INSTALL.md).

## 1. Logging in

1. Open the site → click **Admin** (top right) or go to `/admin`
2. Sign in with the email/password created during setup
3. The dashboard sidebar shows: Dashboard, Tournaments, Teams, Players, Match Schedule, Live Scoring, Points Table, Statistics, Match Records/Exports, Settings, VFX Preview Studio

Only accounts added to the `profiles` table with `role = 'admin'` can write anything. Spectators are read-only — there is no public signup anywhere.

## 2. Registering the 40 players

The database starts with **zero players**. Register every real player:

1. Sidebar → **Players**
2. Select a team (RCB, KKR, RR, or PMW)
3. For each player enter:
   - **Full name** (Gujarati or English both work)
   - **Role**: Batsman / Bowler / All-rounder / Wicketkeeper
   - **Jersey number** (optional)
   - **Photo** (optional) — you will be asked to confirm publishing permission (required for minors). Photos are auto-compressed to WebP and metadata stripped.
4. Each team accepts **maximum 10 players**. 9 will play, 1 is the reserve.
5. To fix a mistake: use **Edit** on the player card. To remove a photo: use **Remove** (player keeps initials avatar).

Progress indicator shows X/10 per team. All 40 players (4 × 10) must be registered before tournament activation.

## 3. Scheduling the league matches

1. Sidebar → **Match Schedule**
2. Click **Generate Fixtures** — creates exactly 6 unique pairings:
   RCB–KKR, RR–PMW, RCB–RR, KKR–PMW, RCB–PMW, KKR–RR
   (Regenerating is safe/idempotent — it never creates duplicates and never touches completed matches.)
3. For each match set **date, time, venue**. Matches default to "upcoming".

## 4. Match-day: before the match

Read `MATCH_DAY_CHECKLIST.md` and complete the pre-match readiness list.

1. **Playing 9**: select exactly 9 playing + 1 reserve per team
2. **Toss**: record toss winner and decision (bat first / bowl first)
3. **Opening players**: choose opening striker, non-striker, and opening bowler
4. Click **START MATCH** — the match goes LIVE on the public site instantly

## 5. Match-day: scoring

Large touch-optimized buttons:

| Button | Effect |
|---|---|
| 0–3 | Dot / runs; odd runs swap striker automatically |
| 4 | FOUR broadcast animation everywhere |
| 6 | SIX broadcast animation everywhere |
| WIDE | +1 run, NOT a legal ball, no free hit (ever) |
| NO BALL | +1 run, NOT a legal ball, no free hit (ever) |
| SIMPLE OUT | Select dismissed batter → wicket recorded → pick next batter |
| RUN OUT | Select dismissed batter (+ optional fielder) → correct non-bowler attribution |
| GULLY LIFE | Chance 1/3 → 2/3 → 3/3 = OUT (tracked per batter per innings) |
| Byes / Leg byes / Penalty | Expanded extras menu |
| UNDO | Reverses the last event completely (audit-safe, not deleted silently) |

**Safety behaviors:**
- Buttons disable while a save is pending — double taps can't double-count
- If the internet drops, the pending action is held and retried with the same idempotency key; the scoreboard shows "offline" until reconciled
- End of over: you're prompted for the next bowler; the same bowler can't bowl consecutive overs
- 8 wickets = all out (9 playing players); innings ends
- After the 1st innings: target auto-set to first-innings total + 1; equation ("NEED X FROM Y") is public

## 6. Substitutions

During a live match: **Substitute** → choose the player leaving and the reserve entering → confirm.
One substitution per team per match, enforced in the database. Individual records stay attached to the correct players.

## 7. Finishing a match

1. **END INNINGS / END MATCH** as appropriate
2. Confirm the **result**: winner, margin type (runs/wickets), margin value, Player of the Match
3. Points table and NRR update automatically from confirmed results only
4. Download records: **Match Records/Exports** → CSV / Excel (10 sheets) / PDF / JSON backup

## 8. Playoffs (after all 6 league matches)

1. Confirm the league stage is complete in admin
2. Standings finalize: Qualifier 1 (1st vs 2nd), Eliminator (3rd vs 4th), then Qualifier 2 (Q1 loser vs E1 winner) and the Final
3. Playoff slots can remain TBD until results are confirmed; tied playoff matches must be resolved before advancing
4. The champion presentation appears on the public site only after the final result is published

## 9. VFX Preview Studio

Sidebar → **VFX Preview Studio** — click any event (FOUR, SIX, WICKET, GULLY, TOSS, TEAM VS TEAM, INNINGS BREAK, VICTORY...) to preview its broadcast animation.
**Previews are fully isolated**: they never write match data and never trigger effects on public viewers.

## 10. OBS overlay for recording

Public overlay URL: `/overlay/obs?match=<match-id>` — see DEPLOYMENT.md Part D.
The overlay is read-only; it never shows admin controls.
