# DPL LIVE — Match-Day Checklist

## Pre-match (day before / morning)

- [ ] Supabase dashboard opened recently (free project not paused)
- [ ] Both teams' Playing 9 + reserve selected in admin
- [ ] Toss arrangement agreed
- [ ] Phone/tablet for scoring is charged, on stable internet
- [ ] Public site opens on a second device (spectator check)
- [ ] OBS overlay configured if recording (DEPLOYMENT.md Part D)
- [ ] Announcements published if any

## Match start

- [ ] Select opening striker, non-striker, bowler
- [ ] START MATCH → verify public page shows LIVE within a few seconds
- [ ] Score the first ball and verify it appears on the second device WITHOUT refresh

## During the match

- [ ] Watch the connection indicator on the scoring screen ("Live / Reconnecting / Offline")
- [ ] If a tap doesn't register: WAIT — the button is disabled while saving, then retries with the same idempotency key. Do NOT force-close during "Saving..."
- [ ] After each over: pick the next bowler (no consecutive overs)
- [ ] Use GULLY LIFE button for gully-rule incidents (3rd = out)
- [ ] Use UNDO immediately for mistakes — it fully reverses the last event
- [ ] Substitution: max 1 per team, record it when it happens

## Innings break

- [ ] Confirm first-innings total; target = total + 1 auto-set
- [ ] Select new opening batters and bowler for the chase
- [ ] Verify the public equation ("NEED X FROM Y BALLS")

## End of match

- [ ] Verify final scorecards (batting, bowling, extras, fall of wickets)
- [ ] Confirm result: winner, margin, Player of the Match
- [ ] Points table updated automatically — check it
- [ ] Download match records (CSV / XLSX / PDF / JSON)

## Recovery instructions

| Situation | Action |
|---|---|
| Admin device crashed mid-match | Reopen `/admin`, sign in, resume scoring — match state is server-side and recovers |
| Internet lost while scoring | Keep the app open; it holds the pending action and retries. Check the sync indicator before the next ball |
| Duplicate score visible | Use UNDO once — events are idempotent, so retries never double-count |
| Supabase paused (site down) | Open the Supabase dashboard, click Restore; the site recovers in ~1 minute |
| Wrong player recorded | UNDO the event, then re-enter with the correct player |
