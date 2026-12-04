import React, { useEffect, useState } from "react";
import { supabase } from "../../hooks/useSupabase";
import { PlayerPhotoManager } from "../../components/admin/PlayerPhotoManager";

interface TeamPlayer {
  id: string;
  full_name: string;
  role: string;
  jersey_number: number | null;
  photo_url: string | null;
  initials: string;
}

interface Team {
  id: string;
  short_name: string;
  full_name: string;
  accent_color: string;
}

const ROLES = ["batsman", "bowler", "allrounder", "wicketkeeper"] as const;

// Manual player registration — starts at ZERO, admin enters every real player.
// Max 10 per team (9 playing + 1 reserve), 40 total. No dummy data anywhere.
export const RosterManagement: React.FC = () => {
  const [teams, setTeams] = useState<Team[]>([]);
  const [selectedTeam, setSelectedTeam] = useState<string | null>(null);
  const [teamPlayers, setTeamPlayers] = useState<TeamPlayer[]>([]);
  const [name, setName] = useState("");
  const [role, setRole] = useState<string>("batsman");
  const [jersey, setJersey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);

  useEffect(() => {
    supabase.from("teams").select("id, short_name, full_name, accent_color").then(({ data }) => setTeams(data || []));
  }, []);

  useEffect(() => {
    if (!selectedTeam) { setTeamPlayers([]); return; }
    supabase
      .from("team_players")
      .select("position, player:players(id, full_name, role, jersey_number, photo_url, initials)")
      .eq("team_id", selectedTeam)
      .order("position")
      .then(({ data }) => setTeamPlayers((data || []).map((r: any) => r.player)));
  }, [selectedTeam]);

  const initialsOf = (n: string) =>
    n.trim().split(/\s+/).map((w) => w[0]).join("").toUpperCase().slice(0, 2) || "?";

  const registerPlayer = async () => {
    setError(null);
    if (!name.trim()) { setError("Player name is required."); return; }
    if (!selectedTeam) { setError("Select a team first."); return; }
    setBusy(true);
    try {
      // 1. create player
      const { data: player, error: pErr } = await supabase
        .from("players")
        .insert({
          full_name: name.trim(),
          role,
          jersey_number: jersey ? Number(jersey) : null,
          initials: initialsOf(name),
        })
        .select()
        .single();
      if (pErr) throw pErr;

      // 2. assign to team at first free slot (transactional cap enforced by DB trigger)
      const position = teamPlayers.length + 1;
      const { error: tpErr } = await supabase
        .from("team_players")
        .insert({ team_id: selectedTeam, player_id: player.id, position });
      if (tpErr) {
        await supabase.from("players").delete().eq("id", player.id);
        throw tpErr;
      }

      setName(""); setJersey("");
      const { data } = await supabase
        .from("team_players")
        .select("position, player:players(id, full_name, role, jersey_number, photo_url, initials)")
        .eq("team_id", selectedTeam)
        .order("position");
      setTeamPlayers((data || []).map((r: any) => r.player));
    } catch (e) {
      setError((e as Error).message.includes("Maximum 10")
        ? "This team already has 10 players (9 playing + 1 reserve)."
        : "Registration failed: " + (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const saveEdit = async () => {
    if (!editingId) return;
    setBusy(true);
    try {
      const { error } = await supabase.from("players").update({
        full_name: name.trim(),
        role,
        jersey_number: jersey ? Number(jersey) : null,
        initials: initialsOf(name),
      }).eq("id", editingId);
      if (error) throw error;
      setEditingId(null); setName(""); setJersey("");
      const { data } = await supabase
        .from("team_players")
        .select("position, player:players(id, full_name, role, jersey_number, photo_url, initials)")
        .eq("team_id", selectedTeam)
        .order("position");
      setTeamPlayers((data || []).map((r: any) => r.player));
    } catch (e) {
      setError("Update failed: " + (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const startEdit = (p: TeamPlayer) => {
    setEditingId(p.id);
    setName(p.full_name);
    setRole(p.role);
    setJersey(p.jersey_number ? String(p.jersey_number) : "");
  };

  return (
    <div className="max-w-4xl mx-auto p-4">
      <h1 className="font-display text-3xl font-bold text-white mb-2">Player Registration</h1>
      <p className="text-white/50 text-sm mb-6">
        Register real players manually — up to 10 per team (9 playing + 1 reserve), 40 total.
        Teams start with zero players.
      </p>

      {/* Team selector */}
      <div className="grid grid-cols-4 gap-2 mb-6">
        {teams.map((t) => (
          <button
            key={t.id}
            onClick={() => setSelectedTeam(t.id)}
            className={`py-3 rounded-xl border font-display font-bold transition-all ${
              selectedTeam === t.id
                ? "bg-ember/20 text-ember border-ember/50"
                : "bg-white/5 text-white/60 border-white/10 hover:text-white"
            }`}
          >
            {t.short_name}
          </button>
        ))}
      </div>

      {selectedTeam && (
        <>
          {/* Registration form */}
          <div className="bg-graphite/50 border border-white/10 rounded-2xl p-4 mb-6">
            <h2 className="text-white/60 text-sm font-semibold mb-3">
              {editingId ? "EDIT PLAYER" : "REGISTER NEW PLAYER"} ({teamPlayers.length}/10 slots filled)
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <input
                placeholder="Full name (English or Gujarati)"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="py-2 px-3 bg-white/5 border border-white/10 rounded-lg text-white placeholder-white/30 md:col-span-2"
              />
              <select value={role} onChange={(e) => setRole(e.target.value)}
                className="py-2 px-3 bg-white/5 border border-white/10 rounded-lg text-white">
                {ROLES.map((r) => (
                  <option key={r} value={r} className="bg-graphite">
                    {r.charAt(0).toUpperCase() + r.slice(1)}
                  </option>
                ))}
              </select>
              <input
                type="number" min={1} max={99} placeholder="Jersey # (optional)"
                value={jersey}
                onChange={(e) => setJersey(e.target.value)}
                className="py-2 px-3 bg-white/5 border border-white/10 rounded-lg text-white placeholder-white/30"
              />
            </div>
            {error && <p className="text-red-400 text-sm mt-2">{error}</p>}
            <div className="flex gap-2 mt-3">
              <button onClick={editingId ? saveEdit : registerPlayer} disabled={busy}
                className="px-6 py-2 bg-ember hover:bg-ember/80 disabled:opacity-50 text-white rounded-lg font-semibold transition-colors">
                {editingId ? "Save Changes" : "Register Player"}
              </button>
              {editingId && (
                <button onClick={() => { setEditingId(null); setName(""); setJersey(""); }}
                  className="px-4 py-2 bg-white/5 text-white/70 rounded-lg font-semibold">Cancel</button>
              )}
            </div>
          </div>

          {/* Roster slots — empty slots stay empty, never faked */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            {Array.from({ length: 10 }, (_, i) => {
              const p = teamPlayers[i];
              return (
                <div key={i}
                  className={`rounded-xl border p-3 flex flex-col items-center gap-2 ${
                    p ? "bg-white/5 border-white/10" : "bg-transparent border-dashed border-white/15"
                  }`}>
                  {p ? (
                    <>
                      <PlayerPhotoManager
                        playerId={p.id}
                        playerName={p.full_name}
                        currentPhotoUrl={p.photo_url}
                        initials={p.initials}
                        onPhotoChange={(url) => {
                          setTeamPlayers((tp) => tp.map((x) => (x.id === p.id ? { ...x, photo_url: url } : x)));
                        }}
                      />
                      <div className="text-center">
                        <div className="text-white text-sm font-medium leading-tight">{p.full_name}</div>
                        <div className="text-white/40 text-xs">
                          {p.role}{p.jersey_number ? ` · #${p.jersey_number}` : ""}
                        </div>
                      </div>
                      <button onClick={() => startEdit(p)}
                        className="text-ember text-xs font-semibold hover:underline">Edit</button>
                    </>
                  ) : (
                    <div className="h-24 flex items-center text-white/25 text-xs">Empty slot</div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
};
