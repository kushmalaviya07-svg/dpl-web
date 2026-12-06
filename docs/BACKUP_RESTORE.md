# DPL LIVE — Backup & Restore Guide

## Automatic JSON backup (recommended, built into the app)

**Match Records/Exports** in the admin dashboard → **Download JSON Backup**.
This produces a complete JSON snapshot of a match (summary, innings, batting, bowling, ball-by-ball, extras, substitutions).

Do this after every completed match and before any bulk correction.

## Full tournament backup (SQL)

In Supabase → SQL Editor:

```sql
-- Save the output of each query as a .json file
SELECT json_agg(t) FROM tournaments t;
SELECT json_agg(t) FROM teams t;
SELECT json_agg(p) FROM players p;
SELECT json_agg(m) FROM matches m;
SELECT json_agg(i) FROM innings i;
SELECT json_agg(b) FROM ball_by_ball b ORDER BY b.created_at;
SELECT json_agg(pt) FROM points_table pt;
```

Store the results together with the JSON match backups.

## Restore procedure (new project)

1. Create the new Supabase project and run all 5 migration files
2. Re-create the admin user and profiles row
3. Restore data via SQL inserts generated from your JSON backups, or re-run `003_seed_teams.sql` for the standard 4 teams + sponsors
4. Re-upload player photos to Storage (they are not in SQL backups — keep the downloaded photo files separately)

## Rules

- Backups are admin-only (RLS enforced)
- Validate any import: never paste event rows with mismatched match IDs
- Historical snapshots are never overwritten by restore — restore into a fresh project
