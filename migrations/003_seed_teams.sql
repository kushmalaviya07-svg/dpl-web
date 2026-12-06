-- ============================================
-- DPL LIVE Seed Data
-- 4 fixed teams with real logos and sponsors
-- Zero default players - admin must manually register all 40
-- ============================================

-- Insert tournament
-- Tournament dates: Friday 18 - Sunday 20 December 2026 (editable per-match timings in admin)
INSERT INTO tournaments (name, logo_url, season, overs_per_innings, match_format, start_date, end_date, description, points_config, status, created_by)
VALUES (
  'Devjinagar Premier League - Season 2',
  '/assets/images/dpl/DPL LOGO.png',
  '2026',
  20,
  'limited_overs',
  DATE '2026-12-18',
  DATE '2026-12-20',
  'DPL Season 2 Cricket Tournament - Organized by Devadhira Yuva Mandal',
  '{"win": 2, "loss": 0, "tie": 1, "no_result": 1}'::jsonb,
  'upcoming',
  NULL
) RETURNING id;

-- Insert the four fixed teams with real logos
INSERT INTO teams (short_name, full_name, sponsor, description, logo_url, accent_color, tournament_id)
VALUES
  ('RCB', 'Rasayano Challengers B', 'RASAYANO', 'Managed by Rasayano - Bond With Chemistry', '/assets/images/teams/rcb.png', '#FF6B35', (SELECT id FROM tournaments WHERE name = 'Devjinagar Premier League - Season 2')),
  ('KKR', 'Korian Knight Riders', 'KORIAN CHEMICAL', 'Managed by Korian Chemical', '/assets/images/teams/kkr.png', '#000020', (SELECT id FROM tournaments WHERE name = 'Devjinagar Premier League - Season 2')),
  ('RR', 'Rupali Royals', 'RUPALI CREATION', 'Managed by Rupali Creation', '/assets/images/teams/rr.png', '#e00060', (SELECT id FROM tournaments WHERE name = 'Devjinagar Premier League - Season 2')),
  ('PMW', 'PM Warriors', 'PM ANGADIYA', 'Managed by PM Angadiya', '/assets/images/teams/pmw.png', '#e0a020', (SELECT id FROM tournaments WHERE name = 'Devjinagar Premier League - Season 2'));

-- Insert sponsors with real logos
INSERT INTO sponsors (name, tagline, logo_url, sort_order, tournament_id)
VALUES
  ('DEVADHIRA YUVA MANDAL', 'Organizing Body', '/assets/images/managed-by/devadhi.jpg', 0, (SELECT id FROM tournaments WHERE name = 'Devjinagar Premier League - Season 2')),
  ('RASAYANO', 'Bond With Chemistry', '/assets/images/sponsors/rasayano.jpg', 1, (SELECT id FROM tournaments WHERE name = 'Devjinagar Premier League - Season 2')),
  ('KORIAN CHEMICAL', 'Official Team Sponsor', '/assets/images/sponsors/korian.jpg', 2, (SELECT id FROM tournaments WHERE name = 'Devjinagar Premier League - Season 2')),
  ('RUPALI CREATION', 'Official Team Sponsor', '/assets/images/sponsors/rupali.jpg', 3, (SELECT id FROM tournaments WHERE name = 'Devjinagar Premier League - Season 2')),
  ('PM ANGADIYA', 'Official Team Sponsor', '/assets/images/sponsors/pmw.jpg', 4, (SELECT id FROM tournaments WHERE name = 'Devjinagar Premier League - Season 2'));

-- Zero default players - admin must manually register all 40 players
-- No INSERT INTO players statements here
