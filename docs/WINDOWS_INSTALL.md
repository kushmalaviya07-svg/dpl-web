# DPL LIVE — Windows Installation Guide

Complete setup from scratch on Windows 10/11 using PowerShell.

## Step 1 — Install Node.js

Open **PowerShell** (press Start, type "PowerShell", press Enter) and run:

```powershell
winget install OpenJS.NodeJS.LTS
```

Close and reopen PowerShell, then verify:

```powershell
node --version   # should print v18.x or newer
npm --version
```

> If `winget` is not available, download the installer from https://nodejs.org and run it manually.

## Step 2 — Extract the project

If you received `DPL-LIVE-FINAL.zip`, extract it:

```powershell
Expand-Archive -Path "$env:USERPROFILE\Downloads\DPL-LIVE-FINAL.zip" -DestinationPath "$env:USERPROFILE\dpl-live"
cd $env:USERPROFILE\dpl-live
```

## Step 3 — Install dependencies

```powershell
npm install
```

This takes 1–3 minutes. If you see errors, try:

```powershell
npm cache clean --force
npm install
```

## Step 4 — Create a free Supabase account and project

1. Go to **https://supabase.com** and click **Start your project** → sign up free (no credit card needed)
2. Click **New Project**
3. Fill in:
   - Name: `dpl-live`
   - Database Password: choose a strong password (save it somewhere safe)
   - Region: **Mumbai (ap-south-1)** — closest to India
4. Click **Create new project** and wait ~2 minutes

## Step 5 — Run the database migrations

1. In your Supabase project, click **SQL Editor** in the left sidebar
2. Click **New query**
3. For each file below, in this exact order:
   - Open the file in Notepad (they are in the `migrations/` folder of the project)
   - Select All (Ctrl+A), Copy (Ctrl+C)
   - Paste into the SQL Editor (Ctrl+V)
   - Click **Run** (or press Ctrl+Enter)
   - Wait for "Success. No rows returned"

Run in this order:

```
migrations/001_initial_schema.sql
migrations/002_rls_policies.sql
migrations/003_seed_teams.sql
migrations/004_rpc_functions.sql
migrations/005_complete_scoring_rpc.sql
migrations/006_player_selection_rpc.sql
supabase/storage-setup.sql
```

4. Verify: click **Table Editor** in the sidebar — you should see 19 tables.
   Open the `teams` table — it should show exactly 4 rows: RCB, KKR, RR, PMW.
   Open the `players` table — it should be **empty (0 rows)**. This is correct!

## Step 6 — Get your API keys

1. In Supabase, click the ⚙️ **Project Settings** (gear icon, bottom left)
2. Click **API** in the menu
3. Copy two values:
   - **Project URL** (looks like `https://abcdefghijklmnop.supabase.co`)
   - **anon public** key (a long `eyJ...` string under "Project API Keys")

> ⚠️ Copy the **anon** key only — NEVER the `service_role` key into the app. The service_role key bypasses all security.

## Step 7 — Configure the app

```powershell
Copy-Item .env.example .env
notepad .env
```

Replace the placeholder values:

```
VITE_SUPABASE_URL=https://abcdefghijklmnop.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGciOi...your-actual-key...
```

Save (Ctrl+S) and close Notepad.

## Step 8 — Create your admin account

1. In Supabase, click **Authentication** (left sidebar) → **Users**
2. Click **Add user** → **Create new user**
3. Enter your email and a password
4. Check **Auto Confirm User** ✅
5. Click **Create user**
6. Copy the **UID** shown in the users list (a UUID like `550e8400-e29b-41d4-...`)

Now link it as admin — in Supabase → **SQL Editor** → New query:

```sql
INSERT INTO profiles (id, role) VALUES ('PASTE-YOUR-UID-HERE', 'admin');
```

Click **Run**.

## Step 9 — Start the app

```powershell
npm run dev
```

Open in your browser:

- **Public website**: http://localhost:5173
- **Admin login**: http://localhost:5173/admin — sign in with the email/password from Step 8

## Step 10 — First-time tournament setup (in the admin dashboard)

1. **Players** — register all 40 players (10 per team): name, role, jersey number, optional photo
2. **Match Schedule** — click *Generate Fixtures* to create the 6 league matches
3. Set dates, times, and venue for each match
4. Before each match: select Playing 9 + reserve for both teams, record the toss, and start scoring

## Troubleshooting

| Problem | Fix |
|---|---|
| `npm install` fails with EACCES | Run PowerShell as Administrator, or run `npm config set cache "$env:USERPROFILE\npm-cache"` |
| Blank page at localhost:5173 | Check `.env` exists and has correct values; restart `npm run dev` |
| "Admin access required" after login | Did Step 8's SQL insert? Verify with `SELECT * FROM profiles;` in SQL Editor |
| Realtime not updating | Supabase free tier pauses inactive projects — open the dashboard to wake it |
| Port 5173 busy | `npm run dev -- --port 3000` |

## Daily workflow

```powershell
cd $env:USERPROFILE\dpl-live
npm run dev
```

Stop the server any time with **Ctrl+C** in PowerShell.
