# DPL Season 2 — Complete Visual Refresh & Quiz Admin Restoration

## Included changes

### Public experience
- Reworked the shared public masthead into a compact broadcast-style header with organizer strip, DPL brand lockup, active navigation treatment, drawer and mobile navigation.
- Reworked the homepage stadium hero presentation: larger editorial title, contained DPL crest, stadium lighting, animated ring treatment, match feature panel and gold broadcast controls.
- Added a shared visual language across public pages: deep navy stadium surfaces, gold accent system, atmospheric light sweeps, refined panels, table styling, focus states and reduced-motion support.
- Existing public routes and data-driven page components remain in place.

### Admin control arena
- Added a dedicated **Quiz Championship** command-navigation entry.
- Mounted the existing `FanAdmin036` quiz director in the admin portal. It was present in source but was not connected to an admin navigation destination.
- Restyled the desktop command arena, navigation, metric cards, operations panels, logo lockup and background atmosphere.
- Added direct admin navigation to Fun Activity / Fan Zone, Legacy & Memories, and Legacy Control.

### Quiz functionality restored in admin UI
- Separate date selector for 18, 19 and 20 December.
- Each date has its own **Publish Quiz — [date] December** action.
- Per-day question review/edit (10 questions, four answers, correct answer selector), duration control, publish and close actions.
- Daily leaderboard and combined 300-point championship leaderboard, with completion-time tie-break.
- Existing Digital Award Ceremony preview and Publish Result control retained; published champion popup is designed to appear on Home for five minutes.
- Existing Gujarati question set from migration `043_legends.sql` is retained. No replacement questions have been invented.

## Important database note
The quiz UI calls the existing Supabase RPCs `dpl38_active`, `dpl38_start`, `dpl38_submit`, `dpl38_admin`, `dpl38_edit`, `dpl38_publish`, `dpl38_close` and `dpl43_award_control`. The migrations `038_quiz_championship.sql` and `043_legends.sql` are included for reference. **Do not re-run these migrations against a live database if they have already been applied.** No database reset or data deletion is included.

## Install / test on Windows
1. Extract the ZIP.
2. Copy the `.env` file from your existing working project into the extracted `DPL-LIVE-FINAL` folder. The ZIP intentionally excludes real environment secrets.
3. Open PowerShell in that folder.
4. Run:
   ```powershell
   npm ci
   npm run build
   npm run dev
   ```
5. Test `/`, `/matches`, `/teams`, `/points`, `/leaders`, `/fans`, `/legacy`, `/auction`, `/admin`, `/admin/auction`, `/admin/control`.
6. Sign in as admin, open **Quiz Championship**, and confirm the 18 / 19 / 20 selectors, daily results and combined leaderboard load.

## Deploy
Only after the local build and functional checks pass, commit/push the source to the GitHub repository connected to Cloudflare. Confirm the Cloudflare deployment succeeds before sharing the public URL.

## Verification status
Source edits are applied. A clean production build could not be confirmed in this environment: dependency installation timed out and the uploaded archive's `node_modules` contained incomplete package directories. Run `npm ci` on the Windows development PC and resolve any build output before deployment.
