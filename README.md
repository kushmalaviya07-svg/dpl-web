# DPL LIVE — Season 2 Cricket Broadcast Platform

Real-time cricket tournament platform for **Devjinagar Premier League Season 2** (December 18–20, 2026), managed by **Devadhira Yuva Mandal**.

A public live-scoring website for spectators plus a private admin dashboard for tournament operations.

## Tournament Rules (Important!)

| Rule | Value |
|---|---|
| Teams | Exactly 4 fixed teams: **RCB, KKR, RR, PMW** |
| Squad size | 10 registered players per team (9 playing + 1 reserve), 40 total |
| Initial players | **ZERO** — admin registers every real player manually |
| All-out | **8 wickets** (9 playing players) |
| Extras | Wides & no-balls count +1 run, are NOT legal deliveries |
| Free hit | **None anywhere in this tournament** |
| Gully rule | 3 chances per batter per innings; 3rd chance = OUT |
| Substitutions | 1 per team per match |
| League matches | 6 (each team plays every other team once) |
| Playoffs | Qualifier 1, Eliminator, Qualifier 2, Final |

## Tech Stack

- **Frontend**: React 18 + TypeScript + Vite + Tailwind CSS
- **Animations**: Framer Motion (cinematic broadcast VFX)
- **Backend**: Supabase Free tier (Postgres, Auth, Storage, Realtime)
- **Exports**: SheetJS (XLSX), jsPDF (PDF), native CSV — all free & open source
- **Hosting**: Cloudflare Pages (free tier)

## Quick Start (Local Development)

### Prerequisites
- Node.js 18 or newer ([download](https://nodejs.org))
- A free [Supabase](https://supabase.com) account

### Steps

1. **Install dependencies**
   ```powershell
   npm install
   ```

2. **Create a Supabase project**
   - Go to https://supabase.com → New Project
   - Choose a name like `dpl-live`, a region near you (e.g., Mumbai `ap-south-1`), and set a database password
   - Wait ~2 minutes for provisioning

3. **Set up the database**
   - In Supabase Dashboard → **SQL Editor** → New query
   - Open and run each file in order (copy/paste the whole file, click **Run**):
     1. `migrations/001_initial_schema.sql`
     2. `migrations/002_rls_policies.sql`
     3. `migrations/003_seed_teams.sql`
     4. `migrations/004_rpc_functions.sql`
     5. `migrations/005_complete_scoring_rpc.sql`
     6. `migrations/006_player_selection_rpc.sql`
     7. `supabase/storage-setup.sql`
   - Verify: Table Editor should show 19 tables and 4 teams (RCB, KKR, RR, PMW) with **0 players**

4. **Configure environment**
   ```powershell
   Copy-Item .env.example .env
   ```
   Edit `.env` and paste your values from Supabase Dashboard → Project Settings → API:
   ```
   VITE_SUPABASE_URL=https://xxxxx.supabase.co
   VITE_SUPABASE_ANON_KEY=eyJ...
   ```

5. **Create your admin account**
   - Supabase Dashboard → Authentication → Users → **Add user**
   - Enter your email + password, check *Auto Confirm User*
   - Then in SQL Editor:
   ```sql
   INSERT INTO profiles (id, role) VALUES ('<paste-user-uuid-here>', 'admin');
   ```

6. **Run the app**
   ```powershell
   npm run dev
   ```
   Open http://localhost:5173 — public site. Admin dashboard: http://localhost:5173/admin

## Running Tests

```powershell
npm test
```

Runs the scoring-engine unit test suite (see `docs/TESTING.md` for the full test matrix).

## Build for Production

```powershell
npm run build      # outputs to dist/
npm run preview    # preview the production build locally
```

## Deployment (Cloudflare Pages — Free)

See **docs/DEPLOYMENT.md** for the complete step-by-step guide.

Summary:
1. Push this project to GitHub
2. Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git
3. Build command: `npm run build` · Output directory: `dist`
4. Add environment variables `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`
5. Deploy — you get a free URL like `https://dpl-live.pages.dev`

## Documentation

| Document | Purpose |
|---|---|
| docs/DEPLOYMENT.md | Cloudflare Pages + Supabase deployment guide |
| docs/ADMIN_SETUP.md | First-time admin setup walkthrough |
| docs/MATCH_DAY_CHECKLIST.md | Operational checklist for match days |
| docs/TESTING.md | Test matrix: what is tested vs. what needs local verification |
| docs/BACKUP_RESTORE.md | Export/import full tournament data |
| docs/WINDOWS_INSTALL.md | Windows PowerShell setup from scratch |

## Free Tier Limits (Important)

- **Supabase Free**: 500 MB database, 1 GB storage, 50k monthly active users, Realtime included. Projects pause after ~1 week of inactivity — visit the dashboard weekly during the season to keep it active, or upgrade if needed.
- **Cloudflare Pages Free**: 500 builds/month, unlimited bandwidth for static assets.
- No credit card is required for either service.

## Project Structure

```
dpl-live/
├── migrations/          # SQL schema (run in order)
├── supabase/            # Storage buckets & policies
├── src/
│   ├── engine/          # Deterministic scoring engine + tests
│   ├── hooks/           # Supabase client, auth, realtime match state
│   ├── components/
│   │   ├── vfx/         # Cinematic broadcast overlays
│   │   ├── admin/       # Scoring UI, photo manager
│   │   └── exports/     # XLSX / CSV / PDF / JSON exports
│   └── pages/           # Public site + admin pages
├── public/assets/images # Real DPL, team & sponsor logos
└── docs/                # Operational documentation
```

---

Managed by **Devadhira Yuva Mandal** · DPL Season 2 · December 2026
