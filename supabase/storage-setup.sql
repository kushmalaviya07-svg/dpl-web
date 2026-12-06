-- NOTE: this file depends on public.is_admin() (created in 002_rls_policies.sql).
-- If running standalone, ensure 002 has been executed first.

-- ============================================
-- DPL LIVE Storage Buckets & Policies
-- Run in Supabase Dashboard -> Storage, or SQL editor
-- ============================================

INSERT INTO storage.buckets (id, name, public) VALUES ('player-photos', 'player-photos', true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO storage.buckets (id, name, public) VALUES ('team-logos', 'team-logos', true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO storage.buckets (id, name, public) VALUES ('sponsor-logos', 'sponsor-logos', true)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Public read player photos" ON storage.objects
  FOR SELECT USING (bucket_id = 'player-photos');

CREATE POLICY "Admin write player photos" ON storage.objects
  FOR ALL USING (bucket_id = 'player-photos' AND public.is_admin())
  WITH CHECK (bucket_id = 'player-photos' AND public.is_admin());

CREATE POLICY "Public read team logos" ON storage.objects
  FOR SELECT USING (bucket_id = 'team-logos');

CREATE POLICY "Admin write team logos" ON storage.objects
  FOR ALL USING (bucket_id = 'team-logos' AND public.is_admin())
  WITH CHECK (bucket_id = 'team-logos' AND public.is_admin());

CREATE POLICY "Public read sponsor logos" ON storage.objects
  FOR SELECT USING (bucket_id = 'sponsor-logos');

CREATE POLICY "Admin write sponsor logos" ON storage.objects
  FOR ALL USING (bucket_id = 'sponsor-logos' AND public.is_admin())
  WITH CHECK (bucket_id = 'sponsor-logos' AND public.is_admin());
