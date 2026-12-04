import React, { useEffect, useState } from "react";
import { supabase } from "../../hooks/useSupabase";
import { Trophy, RefreshCw, CheckCircle2, AlertTriangle } from "lucide-react";

interface PlayoffMatch {
  id: string;
  match_type: string;
  match_number: number;
  status: string;
  winner: string | null;
  teams: { team_id: string; short_name: string; accent_color: string }[];
}

const TYPE_LABELS: Record<string, { label: string; desc: string }> = {
  qualifier1: { label: "Qualifier 1", desc: "Rank 1 vs Rank 2 — winner to Final, loser to Q2" },
  eliminator: { label: "Eliminator", desc: "Rank 3 vs Rank 4 — winner to Q2, loser eliminated" },
  qualifier2: { label: "Qualifier 2", desc: "Q1 loser vs Eliminator winner — winner to Final" },
  final: { label: "FINAL", desc: "Q1 winner vs Q2 winner — season champion" },
};

const ORDER = ["qualifier1", "eliminator", "qualifier2", "final"];

// Automatic playoff management:
// 1. Confirm league (requires 6 completed league matches)
// 2. Generate playoffs from real standings (Q1: 1v2, E1: 3v4)
// 3. After each playoff result: advance winners/losers to the next slot
export const PlayoffsAdmin: React.FC = () => {
  const [leagueConfirmed, setLeagueConfirmed] = useState(false);
  const [leagueDone, setLeagueDone] = useState(0);
  const [playoffs, setPlayoffs] = useState<PlayoffMatch[]>([]);
  const [teams, setTeams] = useState<any[]>([]);
  const [standings, setStandings] = useState<any[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    const [{ data: tournaments }, { data: matches }, { data: tms }, { data: pts }] = await Promise.all([
      supabase.from("tournaments").select("id, league_confirmed").limit(1),
      supabase.from("matches").select("*").order("match_number"),
      supabase.from("teams").select("id, short_name, full_name, accent_color"),
      supabase.from("points_table").select("*, team:teams(id, short_name, accent_color)").order("points", { ascending: false }).order("nrr", { ascending: false }),
    ]);

    const tid = tournaments?.[0]?.id;
    setLeagueConfirmed(!!tournaments?.[0]?.league_confirmed);
    setTeams(tms || []);
    setStandings(pts || []);
    setLeagueDone((matches || []).filter((m: any) => m.match_type === "league" && m.status === "completed").length);

    if (tid) {
      const { data: mt } = await supabase
        .from("match_teams")
        .select("match_id, team_id, team:teams(short_name, accent_color)");
      const teamMap: Record<string, any> = {};
      (mt || []).forEach((r: any) => { teamMap[r.match_id] = teamMap[r.match_id] || []; teamMap[r.match_id].push(r); });

      const po: PlayoffMatch[] = (matches || [])
        .filter((m: any) => ["qualifier1", "eliminator", "qualifier2", "final"].includes(m.match_type))
        .map((m: any) => ({
          id: m.id,
          match_type: m.match_type,
          match_number: m.match_number,
          status: m.status,
          winner: m.winner,
          teams: (teamMap[m.id] || []).map((r: any) => ({
            team_id: r.team_id,
            short_name: r.team?.short_name || "TBD",
            accent_color: r.team?.accent_color || "#888",
          })),
        }));
      setPlayoffs(po);
    }
  };

  useEffect(() => { load(); }, []);

  const confirmLeague = async () => {
    setBusy(true); setError(null); setMessage(null);
    try {
      const { data: tournaments } = await supabase.from("tournaments").select("id").limit(1);
      const { error } = await supabase.rpc("rpc_confirm_league", { p_tournament_id: tournaments![0].id });
      if (error) throw error;
      setMessage("League stage confirmed. You can now generate playoffs.");
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const generatePlayoffs = async () => {
    setBusy(true); setError(null); setMessage(null);
    try {
      const { data: tournaments } = await supabase.from("tournaments").select("id").limit(1);
      const { error } = await supabase.rpc("rpc_generate_playoffs", { p_tournament_id: tournaments![0].id });
      if (error) throw error;
      setMessage("Playoffs generated from final standings: Q1 (1 vs 2), Eliminator (3 vs 4).");
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const advance = async (matchId: string) => {
    setBusy(true); setError(null); setMessage(null);
    try {
      const { data, error } = await supabase.rpc("rpc_advance_playoffs", { p_match_id: matchId });
      if (error) throw error;
      setMessage(String(data));
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const resolveTie = async (matchId: string, winnerId: string) => {
    setBusy(true); setError(null); setMessage(null);
    try {
      const { data, error } = await supabase.rpc("rpc_resolve_tied_playoff", {
        p_match_id: matchId, p_winner_id: winnerId, p_method: "super over / agreed method",
      });
      if (error) throw error;
      setMessage("Tie resolved. Now click Advance.");
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const teamName = (id: string | null) => teams.find((t) => t.id === id)?.short_name || "—";

  return (
    <div className="max-w-3xl">
      <h1 className="font-display text-2xl font-bold mb-1">Playoffs</h1>
      <p className="text-white/40 text-sm mb-6">
        Qualifier 1: 1st vs 2nd · Eliminator: 3rd vs 4th · Q2: Q1 loser vs Eliminator winner · Final: Q1 winner vs Q2 winner.
        Teams fill in automatically as results are confirmed.
      </p>

      {message && <div className="bg-green-500/10 border border-green-500/30 text-green-300 rounded-lg p-3 mb-4 text-sm">{message}</div>}
      {error && <div className="bg-red-500/10 border border-red-500/30 text-red-300 rounded-lg p-3 mb-4 text-sm">{error}</div>}

      {/* Step 1: league confirmation */}
      <div className="bg-white/5 border border-white/10 rounded-2xl p-5 mb-6">
        <div className="flex items-center justify-between">
          <div>
            <div className="font-semibold text-white mb-0.5">League stage</div>
            <div className="text-white/40 text-sm">
              {leagueDone}/6 league matches completed
              {leagueConfirmed ? " · confirmed" : " · confirmation required before playoffs"}
            </div>
          </div>
          {leagueConfirmed ? (
            <span className="flex items-center gap-1.5 text-green-400 text-sm font-semibold">
              <CheckCircle2 className="h-4 w-4" /> Confirmed
            </span>
          ) : (
            <button onClick={confirmLeague} disabled={busy || leagueDone < 6}
              className="px-4 py-2 bg-ember disabled:opacity-40 hover:bg-ember/80 text-white rounded-lg text-sm font-semibold">
              Confirm League
            </button>
          )}
        </div>

        {/* Current standings */}
        {standings.length > 0 && (
          <div className="mt-4 pt-4 border-t border-white/10">
            <div className="text-white/40 text-xs mb-2">CURRENT STANDINGS</div>
            {standings.map((s: any, i: number) => (
              <div key={s.team_id} className="flex items-center gap-3 py-1.5 text-sm">
                <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${
                  i === 0 ? "bg-amber-500/30 text-amber-300" :
                  i === 1 ? "bg-white/15 text-white" :
                  i === 2 ? "bg-orange-700/40 text-orange-300" :
                  "bg-white/5 text-white/50"
                }`}>{i + 1}</span>
                <span className="font-medium text-white">{s.team?.short_name}</span>
                <span className="text-white/40">{s.points} pts · NRR {Number(s.nrr).toFixed(3)}</span>
              </div>
            ))}
          </div>
        )}

        {!leagueConfirmed && leagueDone >= 6 && (
          <button onClick={generatePlayoffs} disabled={busy}
            className="mt-4 w-full py-3 bg-ember hover:bg-ember/80 disabled:opacity-50 text-white rounded-xl font-semibold flex items-center justify-center gap-2">
            <Trophy className="h-4 w-4" /> Generate Playoffs from Standings
          </button>
        )}
      </div>

      {/* Playoff bracket */}
      {playoffs.length === 0 ? (
        <div className="bg-white/5 border border-dashed border-white/15 rounded-2xl p-8 text-center text-white/40">
          <Trophy className="h-8 w-8 mx-auto mb-3 opacity-50" />
          Playoffs appear here after the league is confirmed and generated.
        </div>
      ) : (
        <div className="space-y-4">
          {ORDER.map((type) => {
            const m = playoffs.find((p) => p.match_type === type);
            if (!m) return null;
            const meta = TYPE_LABELS[type];
            const isTie = m.status === "completed" && !m.winner;
            return (
              <div key={m.id} className="bg-white/5 border border-white/10 rounded-2xl p-5">
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <div className="font-display font-bold text-lg" style={{ color: type === "final" ? "#FFD43B" : "#FF6B35" }}>
                      {meta.label}
                    </div>
                    <div className="text-white/40 text-xs">{meta.desc}</div>
                  </div>
                  <span className={`text-xs px-2 py-1 rounded-full ${
                    m.status === "completed" ? "bg-white/10 text-white/60" :
                    m.status === "live" ? "bg-red-500/20 text-red-300" : "bg-blue-500/20 text-blue-300"
                  }`}>{m.status}</span>
                </div>

                <div className="flex items-center gap-3">
                  {m.teams.length === 0 ? (
                    <div className="text-white/30 italic text-sm">Awaiting teams from earlier results…</div>
                  ) : (
                    <>
                      {m.teams.map((t, i) => (
                        <React.Fragment key={t.team_id + i}>
                          {i > 0 && <span className="font-display font-bold text-white/40">VS</span>}
                          <button
                            onClick={() => m.status === "completed" && !m.winner && resolveTie(m.id, t.team_id)}
                            className={`flex-1 py-3 rounded-xl border font-semibold text-center transition-colors ${
                              m.winner === t.team_id
                                ? "bg-green-500/15 border-green-500/40 text-green-300"
                                : "bg-white/5 border-white/10 text-white hover:bg-white/10"
                            } ${isTie ? "cursor-pointer" : ""}`}
                            style={m.winner !== t.team_id ? { borderColor: t.accent_color + "55" } : undefined}
                            title={isTie ? "Click to resolve tie in favor of this team" : undefined}
                          >
                            {t.short_name}
                            {m.winner === t.team_id && " ✓"}
                          </button>
                        </React.Fragment>
                      ))}
                    </>
                  )}
                </div>

                {isTie && (
                  <div className="mt-3 flex items-center gap-2 bg-yellow-500/10 border border-yellow-500/30 rounded-lg p-2.5 text-yellow-300 text-sm">
                    <AlertTriangle className="h-4 w-4" />
                    Tie — click a team above to resolve, then advance.
                  </div>
                )}

                {m.status === "completed" && m.winner && (
                  <button onClick={() => advance(m.id)} disabled={busy}
                    className="mt-3 w-full py-2.5 bg-ember/20 hover:bg-ember/30 disabled:opacity-50 text-ember rounded-lg text-sm font-semibold flex items-center justify-center gap-2">
                    <RefreshCw className="h-4 w-4" /> Advance {teamName(m.winner)} to next stage
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
