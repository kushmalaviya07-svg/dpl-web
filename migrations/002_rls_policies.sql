-- ============================================
-- DPL LIVE RLS Policies
-- Public can read, only admins can modify
-- ============================================

-- is_admin() must exist before these policies are created.
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

-- IMPORTANT: run 001 first, then this file, then 003 (seed) and 004 (RPCs).

-- Public read policies (allow true = readable by all)
CREATE POLICY "Public read" ON profiles FOR SELECT USING (true);
CREATE POLICY "Public read" ON tournaments FOR SELECT USING (true);
CREATE POLICY "Public read" ON teams FOR SELECT USING (true);
CREATE POLICY "Public read" ON players FOR SELECT USING (true);
CREATE POLICY "Public read" ON team_players FOR SELECT USING (true);
CREATE POLICY "Public read" ON matches FOR SELECT USING (true);
CREATE POLICY "Public read" ON match_teams FOR SELECT USING (true);
CREATE POLICY "Public read" ON innings FOR SELECT USING (true);
CREATE POLICY "Public read" ON batting FOR SELECT USING (true);
CREATE POLICY "Public read" ON bowling FOR SELECT USING (true);
CREATE POLICY "Public read" ON ball_by_ball FOR SELECT USING (true);
CREATE POLICY "Public read" ON gully_chances FOR SELECT USING (true);
CREATE POLICY "Public read" ON substitutions FOR SELECT USING (true);
CREATE POLICY "Public read" ON extras FOR SELECT USING (true);
CREATE POLICY "Public read" ON points_table FOR SELECT USING (true);
CREATE POLICY "Public read" ON tournament_stats FOR SELECT USING (true);
CREATE POLICY "Public read" ON announcements FOR SELECT USING (true);
CREATE POLICY "Public read" ON sponsors FOR SELECT USING (true);
CREATE POLICY "Public read" ON audit_logs FOR SELECT USING (true);

-- Admin-only write policies (using is_admin() function)
CREATE POLICY "Admin write" ON profiles FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "Admin write" ON tournaments FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "Admin write" ON teams FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "Admin write" ON players FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "Admin write" ON team_players FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "Admin write" ON matches FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "Admin write" ON match_teams FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "Admin write" ON innings FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "Admin write" ON batting FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "Admin write" ON bowling FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "Admin write" ON ball_by_ball FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "Admin write" ON gully_chances FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "Admin write" ON substitutions FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "Admin write" ON extras FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "Admin write" ON points_table FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "Admin write" ON tournament_stats FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "Admin write" ON announcements FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "Admin write" ON sponsors FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "Admin write" ON audit_logs FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- ============================================================
-- Explicit table privileges
-- RLS filters ROWS; GRANTs allow the OPERATION. Both are needed.
-- - anon (public spectators): SELECT only, on all tables
-- - authenticated admins: full DML on operational tables
-- - scoring-critical tables: writes ONLY via RPCs (see 004/005),
--   so direct INSERT/UPDATE/DELETE is revoked and RPCs re-granted
-- ============================================================
GRANT SELECT ON ALL TABLES IN SCHEMA public TO anon;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO authenticated;

GRANT INSERT, UPDATE, DELETE ON
  players, team_players, teams, tournaments, announcements, sponsors, tournament_stats
TO authenticated;

-- The following stay RPC-only for authenticated (revoked in 004):
--   ball_by_ball, innings, matches, match_teams, substitutions, gully_chances, batting, bowling, points_table
