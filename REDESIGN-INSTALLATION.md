# DPL Cinematic Redesign — Installation

This archive contains the updated DPL Live source project.

## What changed
- Added a cohesive cinematic broadcast visual system across public pages, admin pages, login, auction surfaces, live match, standings, teams, statistics, fan zone and legacy pages.
- Added layered ambient lighting, animated stadium linework, polished panels, responsive navigation and motion-safe fallbacks.
- Fixed admin brand logo containment: DPL and Devadhiraj logos are constrained within their frames and no longer inherit orbit/scale animation.
- Restored admin navigation entries for Fun Activity (`/fans`), Legacy & Memories (`/legacy`) and Legacy Control (`/admin/control`).
- Preserved existing React routes, Supabase data calls, scoring logic, auction logic, sound deck and controls.

## Install on Windows
1. Extract this archive.
2. Open the extracted `DPL-LIVE-FINAL` folder.
3. Copy your existing `.env` file from your current project into this folder. It is intentionally not included in this archive because it contains private Supabase credentials.
4. Open PowerShell in this folder and run:
   `npm ci`
   `npm run build`
   `npm run dev`
5. Test `/`, `/admin`, `/admin/auction`, `/fans`, `/legacy` and `/admin/control`.

## Deployment
After local testing, commit and push the updated source to the GitHub repository connected to Cloudflare Pages/Workers. Check the production deployment log before sharing the site.

## Verification note
The source archive was inspected and the changes were applied. A production build could not be verified in this environment because dependency installation timed out and left incomplete `node_modules`; run `npm ci` on your Windows PC before building.
