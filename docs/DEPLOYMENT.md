# DPL LIVE — Free Deployment Guide

Deploy the public website free on **Cloudflare Pages** with **Supabase Free** as backend.
Total cost: ₹0. No credit card required for either service.

## Part A — Supabase (backend)

Already done during installation (docs/WINDOWS_INSTALL.md steps 4–8).

**Free tier limits to know:**
- 500 MB database, 1 GB file storage — more than enough for 4 teams / 40 players / photos
- 50,000 monthly active users — far beyond expected spectators
- Realtime included — live scores work
- ⚠️ **Inactivity pause**: free projects pause after ~1 week of no dashboard activity. During the season (Dec 18–20), open the Supabase dashboard at least once every few days so the project stays awake. A paused project restores in ~1 minute from the dashboard.

## Part B — Cloudflare Pages (frontend)

### 1. Push the code to GitHub

```powershell
cd $env:USERPROFILE\dpl-live
git init
git add .
git commit -m "DPL LIVE initial release"
```

Create a free account at https://github.com, then create a new **empty** repository named `dpl-live` (do NOT add a README or license — keep it empty), then:

```powershell
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/dpl-live.git
git push -u origin main
```

> Make sure `.env` is NOT committed — the included `.gitignore` prevents this. Verify with `git status` before pushing.

### 2. Create the Cloudflare Pages project

1. Go to **https://dash.cloudflare.com** → sign up free
2. Left menu: **Workers & Pages** → **Create** → **Pages** tab → **Connect to Git**
3. Authorize GitHub, select the `dpl-live` repository → **Begin setup**

### 3. Build settings

| Setting | Value |
|---|---|
| Project name | `dpl-live` (this becomes your URL: `dpl-live.pages.dev`) |
| Production branch | `main` |
| Framework preset | **Vite** (or None) |
| Build command | `npm run build` |
| Build output directory | `dist` |

### 4. Environment variables

Expand **Environment variables (advanced)** and add BOTH production and preview:

| Variable name | Value |
|---|---|
| `VITE_SUPABASE_URL` | `https://xxxxx.supabase.co` (your Project URL) |
| `VITE_SUPABASE_ANON_KEY` | your anon key (`eyJ...`) |

Click **Save and Deploy**. First build takes ~2 minutes.

Your live URL: **https://dpl-live.pages.dev** (free, HTTPS, global CDN)

### 5. SPA routing (already configured)

The file `public/_redirects` is included in the project:

```
/* /index.html 200
```

This makes routes like `/live/xxx` and `/admin` work on direct visits and refreshes. It is deployed automatically with the build.

## Part C — Post-deployment checklist

- [ ] Visit `https://dpl-live.pages.dev` — home page loads with DPL logo and 4 teams
- [ ] `/admin` — admin login works
- [ ] Register a test player in admin → verify it appears on the public Teams page
- [ ] Start a test match (you may delete its data afterward) → verify live score updates on a second device/phone **without refreshing**
- [ ] Open `https://dpl-live.pages.dev/overlay/obs?match=<MATCH_ID>` — transparent scoreboard for OBS

## Part D — Using the OBS overlay

For recording/streaming with OBS Studio (free, https://obsproject.com):

1. In OBS: Sources → **+** → **Browser**
2. URL: `https://dpl-live.pages.dev/overlay/obs?match=YOUR-MATCH-ID`
   (find the match ID in the admin dashboard under Match Schedule, or from a live match URL)
3. Width: `1920`, Height: `1080`
4. ✅ Check **Shutdown source when not visible** and **Refresh browser when scene becomes active**
5. The overlay has a transparent background — position it over your stream/stadium feed
6. It updates in real time automatically — never refresh needed during the match

## Updating the site

Any `git push` to `main` automatically rebuilds and redeploys (~1 min):

```powershell
git add .
git commit -m "update"
git push
```

## Honest limitations (free tiers)

| Limitation | Impact | Mitigation |
|---|---|---|
| Supabase project pauses after ~1 week idle | Site temporarily offline | Open dashboard weekly; especially during match days |
| Supabase 500 MB DB / 1 GB storage | Plenty for this tournament | Archive after season via backup (docs/BACKUP_RESTORE.md) |
| Cloudflare 500 builds/month | ~16 per day | Fine for normal updates |
| Realtime connection limits | Free tier supports hundreds of concurrent viewers | Expected spectator count is well within limits |
