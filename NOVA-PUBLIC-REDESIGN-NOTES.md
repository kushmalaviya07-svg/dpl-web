# DPL NOVA Public Experience

This update replaces the previous repeated navy-and-gold public homepage concept with a new electric-stadium visual direction.

## Visual direction
- Electric cyan, ultraviolet and acid-lime palette (no repeated navy/gold hero treatment).
- New custom homepage layout: technical league masthead, oversized editorial hero, animated DPL crest stage, scrolling league ticker, match feed, universe directory, franchise cards, organizer story and sponsor wall.
- Animated aurora, orbit rings, stadium beams, floating particles, perspective grid and light sweeps.
- Public navigation and footer restyled to match the new identity.
- Responsive layout and reduced-motion accessibility support.
- Existing routes, Supabase data hooks, match fixtures, live-score components, teams and partner data remain wired to their existing sources.

## Install
1. Extract the ZIP.
2. Copy the existing `.env` file from the current working project into this folder. It is deliberately excluded from the archive.
3. In PowerShell, run `npm ci`, then `npm run build`, then `npm run dev`.
4. Check the homepage and the Matches, Teams, Standings, Stats, Fan Zone and Legacy routes before publishing.

## Verification
The build was attempted, but the supplied `node_modules` directory contained incomplete type packages. A fresh `npm ci` timed out in this execution environment. Therefore this source update is not build-verified here. Run the install and build commands locally before pushing to GitHub/Cloudflare.
