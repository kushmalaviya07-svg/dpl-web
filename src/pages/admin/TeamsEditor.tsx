import { PlayerReplacement } from "./PlayerReplacement";
import React, { useEffect, useRef, useState } from "react";
import { supabase } from "../../hooks/useSupabase";
import { RefreshCw, Upload, X } from "lucide-react";

interface Team {
  id: string;
  short_name: string;
  full_name: string;
  sponsor: string | null;
  description: string | null;
  logo_url: string | null;
  accent_color: string;
}

// Full team editing. The four team identities (RCB/KKR/RR/PMW) are fixed in the
// database — short names cannot be added, removed or renamed; everything else is editable.
export const TeamsEditor: React.FC = () => {
  const [teams, setTeams] = useState<Team[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({ full_name: "", sponsor: "", accent_color: "#FF6B35", description: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedFlash, setSavedFlash] = useState<string | null>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const [logoBusyFor, setLogoBusyFor] = useState<string | null>(null);

  const load = async () => {
    const { data, error } = await supabase.from("teams").select("*").order("short_name");
    if (error) setError("Failed to load teams: " + error.message);
    else setTeams(data || []);
  };

  useEffect(() => { load(); }, []);

  const startEdit = (t: Team) => {
    setEditingId(t.id);
    setError(null);
    setForm({
      full_name: t.full_name,
      sponsor: t.sponsor || "",
      accent_color: t.accent_color,
      description: t.description || "",
    });
  };

  const cancelEdit = () => {
    setEditingId(null);
    setError(null);
  };

  const saveTeam = async () => {
    if (!editingId) return;
    setBusy(true);
    setError(null);
    try {
      const { error } = await supabase.rpc("rpc_update_team", {
        p_team_id: editingId,
        p_full_name: form.full_name,
        p_sponsor: form.sponsor || null,
        p_accent_color: form.accent_color,
        p_description: form.description || null,
      });
      if (error) throw error;
      setSavedFlash("Team saved");
      setTimeout(() => setSavedFlash(null), 2000);
      setEditingId(null);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const uploadLogo = async (teamId: string, file: File) => {
    setError(null);
    const allowed = ["image/png", "image/jpeg", "image/webp"];
    if (!allowed.includes(file.type)) { setError("Logo must be PNG, JPG or WebP."); return; }
    if (file.size > 3 * 1024 * 1024) { setError("Logo must be under 3 MB."); return; }

    setLogoBusyFor(teamId);
    try {
      // Re-encode via canvas to strip metadata and cap size, preserving aspect ratio
      const img = new Image();
      const objectUrl = URL.createObjectURL(file);
      const blob = await new Promise<Blob>((resolve) => {
        img.onload = () => {
          const canvas = document.createElement("canvas");
          const maxDim = 512;
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          const ctx = canvas.getContext("2d");
          if (!ctx) { resolve(file); return; }
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          canvas.toBlob((b) => { URL.revokeObjectURL(objectUrl); resolve(b || file); }, "image/webp", 0.9);
        };
        img.onerror = () => { URL.revokeObjectURL(objectUrl); resolve(file); };
        img.src = objectUrl;
      });

      const path = `team-logos/${teamId}.webp`;
      const { error: upErr } = await supabase.storage
        .from("team-logos")
        .upload(path, blob, { contentType: "image/webp", upsert: true });
      if (upErr) throw upErr;

      const { data } = supabase.storage.from("team-logos").getPublicUrl(path);
      const { error: rpcErr } = await supabase.rpc("rpc_set_team_logo", {
        p_team_id: teamId,
        p_logo_url: data.publicUrl,
      });
      if (rpcErr) throw rpcErr;

      await load();
    } catch (e) {
      setError("Logo upload failed: " + (e as Error).message);
    } finally {
      setLogoBusyFor(null);
    }
  };

  return (
    <div className="max-w-4xl">
      <h1 className="font-display text-2xl font-bold mb-1">Teams</h1>
      <p className="text-white/40 text-sm mb-6">
        Four fixed identities (RCB, KKR, RR, PMW). Edit names, sponsors, accent colors and logos.
        Team identities cannot be added, removed or renamed.
      </p>

      {savedFlash && (
        <div className="bg-green-500/10 border border-green-500/30 text-green-300 rounded-lg p-2.5 mb-4 text-sm">{savedFlash}</div>
      )}
      {error && (
        <div className="bg-red-500/10 border border-red-500/30 text-red-300 rounded-lg p-2.5 mb-4 text-sm">{error}</div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {teams.map((t) => {
          const isEditing = editingId === t.id;
          return (
            <div key={t.id}
              className="bg-white/5 border rounded-2xl p-5 transition-colors"
              style={{ borderColor: isEditing ? t.accent_color : "rgba(255,255,255,0.1)" }}>

              {/* Header row: logo + short name + accent */}
              <div className="flex items-center gap-4 mb-4">
                <div className="relative">
                  <img
                    src={t.logo_url || "/assets/images/teams/" + t.short_name.toLowerCase() + ".png"}
                    alt={t.short_name}
                    className="h-16 w-16 object-contain rounded-xl bg-black/30"
                  />
                  {logoBusyFor === t.id && (
                    <div className="absolute inset-0 flex items-center justify-center bg-black/60 rounded-xl">
                      <RefreshCw className="h-5 w-5 text-white animate-spin" />
                    </div>
                  )}
                </div>
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-display text-2xl font-bold" style={{ color: t.accent_color }}>
                      {t.short_name}
                    </span>
                    <span className="h-4 w-4 rounded-full border border-white/20" style={{ background: t.accent_color }} />
                  </div>
                  <div className="text-white/50 text-sm">{t.sponsor || "No sponsor set"}</div>
                </div>
                {!isEditing && (
                  <div className="flex gap-2">
                    <button
                      onClick={() => logoInputRef.current?.click()}
                      disabled={logoBusyFor !== null}
                      className="p-2 rounded-lg bg-white/5 hover:bg-white/10 text-white/60 transition-colors"
                      title="Replace logo"
                    >
                      <Upload className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => startEdit(t)}
                      className="px-4 py-2 rounded-lg bg-ember/20 text-ember text-sm font-semibold hover:bg-ember/30 transition-colors"
                    >
                      Edit
                    </button>
                  </div>
                )}
                <input
                  ref={isEditing ? logoInputRef : undefined}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) uploadLogo(t.id, f);
                    e.target.value = "";
                  }}
                />
              </div>

              {isEditing ? (
                <div className="space-y-3">
                  <div>
                    <label className="text-white/40 text-xs">Full team name</label>
                    <input
                      value={form.full_name}
                      onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                      className="w-full mt-1 py-2 px-3 bg-white/5 border border-white/10 rounded-lg text-white"
                    />
                  </div>
                  <div>
                    <label className="text-white/40 text-xs">Sponsor</label>
                    <input
                      value={form.sponsor}
                      onChange={(e) => setForm({ ...form, sponsor: e.target.value })}
                      placeholder="e.g. RASAYANO"
                      className="w-full mt-1 py-2 px-3 bg-white/5 border border-white/10 rounded-lg text-white placeholder-white/30"
                    />
                  </div>
                  <div>
                    <label className="text-white/40 text-xs">Accent color</label>
                    <div className="flex items-center gap-2 mt-1">
                      <input
                        type="color"
                        value={form.accent_color}
                        onChange={(e) => setForm({ ...form, accent_color: e.target.value })}
                        className="h-10 w-14 rounded-lg bg-transparent cursor-pointer"
                      />
                      <input
                        value={form.accent_color}
                        onChange={(e) => setForm({ ...form, accent_color: e.target.value })}
                        className="flex-1 py-2 px-3 bg-white/5 border border-white/10 rounded-lg text-white font-mono text-sm"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="text-white/40 text-xs">Description</label>
                    <textarea
                      value={form.description}
                      onChange={(e) => setForm({ ...form, description: e.target.value })}
                      rows={2}
                      className="w-full mt-1 py-2 px-3 bg-white/5 border border-white/10 rounded-lg text-white resize-none"
                    />
                  </div>
                  <div className="flex gap-2">
                    <button onClick={saveTeam} disabled={busy}
                      className="px-5 py-2 bg-ember hover:bg-ember/80 disabled:opacity-50 text-white rounded-lg font-semibold text-sm">
                      {busy ? "Saving…" : "Save Team"}
                    </button>
                    <button onClick={cancelEdit}
                      className="px-4 py-2 bg-white/5 text-white/70 rounded-lg font-semibold text-sm">Cancel</button>
                  </div>
                </div>
              ) : (
                <div className="text-sm text-white/60 space-y-1">
                  <div className="text-white">{t.full_name}</div>
                  {t.description && <div className="text-white/40">{t.description}</div>}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <PlayerReplacement />
    </div>
  );
};
