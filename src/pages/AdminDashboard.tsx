import React, { useState } from "react";
import { useAuth } from "../hooks/useAuth";
import { supabase } from "../hooks/useSupabase";
import { LiveScoring } from "../components/admin/LiveScoring";
import { RosterManagement } from "./admin/RosterManagement";
import { MatchSchedule } from "./admin/MatchSchedule";
import { TeamsEditor } from "./admin/TeamsEditor";
import { PlayoffsAdmin } from "./admin/PlayoffsAdmin";
import { StatisticsAdmin } from "./admin/StatisticsAdmin";
import { VFXPreviewStudio } from "./admin/VFXPreviewStudio";
import { MatchExportComponent } from "../components/exports/matchExport";
import {
  LayoutDashboard, Trophy, Users, CalendarDays, Zap, BarChart3,
  FileDown, Settings, Wand2, LogOut, Activity, Flag,
} from "lucide-react";

const NAV = [
  { key: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { key: "teams", label: "Teams", icon: Trophy },
  { key: "players", label: "Players", icon: Users },
  { key: "schedule", label: "Match Schedule", icon: CalendarDays },
  { key: "scoring", label: "Live Scoring", icon: Zap },
  { key: "playoffs", label: "Playoffs", icon: Flag },
  { key: "points", label: "Points Table", icon: BarChart3 },
  { key: "stats", label: "Statistics", icon: Activity },
  { key: "exports", label: "Match Records / Exports", icon: FileDown },
  { key: "vfx", label: "VFX Preview Studio", icon: Wand2 },
  { key: "settings", label: "Settings", icon: Settings },
] as const;

type NavKey = (typeof NAV)[number]["key"];

export const AdminDashboard: React.FC = () => {
  const { user, loading, signOut } = useAuth();
  const [active, setActive] = useState<NavKey>("dashboard");
  const [matches, setMatches] = useState<any[]>([]);
  const [teams, setTeams] = useState<any[]>([]);
  const [playerCount, setPlayerCount] = useState(0);
  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(null);
  const [tossForm, setTossForm] = useState<{ [matchId: string]: { winner: string; decision: string } }>({});
  const [busy, setBusy] = useState(false);

  const loadAll = React.useCallback(async () => {
    const [{ data: m }, { data: t }, { count: tpCount }] = await Promise.all([
      supabase.from("matches").select("*, match_teams(team_id)").order("match_number"),
      supabase.from("teams").select("id, short_name, full_name, accent_color, logo_url"),
      supabase.from("team_players").select("id", { count: "exact", head: true }),
    ]);
    setMatches(m || []);
    setTeams(t || []);
    setPlayerCount(tpCount ?? 0);
  }, []);

  React.useEffect(() => {
    if (!user) return;
    loadAll();
  }, [user, active, loadAll]);

  // ---- Toss + start match (real functionality for pre-match setup) ----
  const startMatch = async (matchId: string) => {
    const form = tossForm[matchId];
    if (!form?.winner || !form.decision) return;
    setBusy(true);
    try {
      // Fetch playing 9 for both teams from team_players (9 playing = first 9 by position,
      // 10th slot = reserve). Requires 10 registered players per team.
      const { data: mts } = await supabase.from("match_teams").select("team_id").eq("match_id", matchId).order("team_id");
      if (!mts || mts.length !== 2) throw new Error("Match teams not found");
      const teamIds = mts.map((m) => m.team_id);

      const payload: any = {};
      for (const tid of teamIds) {
        const { data: tps } = await supabase
          .from("team_players")
          .select("player_id, position, player:players(full_name)")
          .eq("team_id", tid)
          .order("position");
        if (!tps || tps.length !== 10) {
          throw new Error(
            `${teams.find((t) => t.id === tid)?.short_name || "A team"} needs exactly 10 registered players (9 playing + 1 reserve) before starting.`
          );
        }
        const names=tps.map((p:any,i:number)=>`${i+1}. ${p.player?.full_name || p.player_id}`).join("\n");
        const choice=window.prompt(`Select the reserve for ${teams.find(t=>t.id===tid)?.short_name}: enter 1–10.\n${names}`);
        if(choice===null) return;
        const idx=Number(choice)-1;
        if(!Number.isInteger(idx)||idx<0||idx>=10) throw new Error("Invalid reserve selection");
        const playing=tps.filter((_,i)=>i!==idx);
        if(!window.confirm(`Confirm Playing 9:\n${playing.map((p:any)=>p.player?.full_name||p.player_id).join("\n")}\nReserve: ${(tps[idx] as any).player?.full_name}`)) return;
        payload[tid]={playing:playing.map(p=>p.player_id),reserve:tps[idx].player_id};
      }

      if(!teamIds.includes(form.winner)) throw new Error("Toss winner must be a match team");
      const { error } = await supabase.rpc("rpc_start_match", {
        p_match_id: matchId,
        p_playing_a: payload[teamIds[0]].playing,
        p_sub_a: payload[teamIds[0]].reserve,
        p_playing_b: payload[teamIds[1]].playing,
        p_sub_b: payload[teamIds[1]].reserve,
        p_toss_winner: form.winner,
        p_toss_decision: form.decision,
      });
      if (error) throw error;

      await loadAll();
      setSelectedMatchId(matchId);
      setActive("scoring");
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <div className="min-h-screen bg-graphite text-white/60 p-8">Loading…</div>;

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-graphite px-4">
        <div className="text-center">
          <h1 className="font-display text-3xl font-bold text-white mb-2">Admin Access Required</h1>
          <p className="text-white/50 mb-6">Sign in with a provisioned admin account.</p>
          <a href="/admin/login" className="px-6 py-3 bg-ember text-white rounded-lg font-semibold">Go to Login</a>
        </div>
      </div>
    );
  }

  const liveMatches = matches.filter((m) => m.status === "live");
  const upcomingMatches = matches.filter((m) => m.status === "upcoming");

  return (
    <div className="min-h-screen bg-graphite text-white elite-admin">
      <header className="border-b border-white/10 px-4 py-3 flex items-center justify-between">
        <div className="font-display font-bold">DPL LIVE / CONTROL ROOM</div><a href="/admin/auction" className="px-3 py-2 bg-ember rounded">Auction Studio</a>
        <div className="flex items-center gap-3">
          <span className="text-white/40 text-sm hidden md:inline">{user.email}</span>
          <button onClick={() => signOut()} className="px-3 py-1.5 bg-white/5 rounded-lg text-sm flex items-center gap-1.5 hover:bg-white/10">
            <LogOut className="h-4 w-4" /> Sign Out
          </button>
        </div>
      </header>

      <div className="flex">
        <nav className="w-56 border-r border-white/10 p-3 hidden md:block">
          {NAV.map(({ key, label, icon: Icon }) => (
            <button key={key} onClick={() => setActive(key)}
              className={`w-full text-left px-3 py-2.5 rounded-lg mb-1 flex items-center gap-2.5 text-sm transition-colors ${
                active === key ? "bg-ember/20 text-ember" : "text-white/60 hover:text-white hover:bg-white/5"
              }`}>
              <Icon className="h-4 w-4" /> {label}
            </button>
          ))}
        </nav>

        <div className="md:hidden fixed bottom-0 left-0 right-0 bg-graphite border-t border-white/10 flex overflow-x-auto z-40">
          {NAV.map(({ key, label, icon: Icon }) => (
            <button key={key} onClick={() => setActive(key)}
              className={`flex-1 min-w-16 py-3 flex flex-col items-center gap-0.5 text-[10px] ${
                active === key ? "text-ember" : "text-white/50"
              }`}>
              <Icon className="h-5 w-5" />
              {label.split(" ")[0]}
            </button>
          ))}
        </div>

        <main className="flex-1 p-6 pb-24 md:pb-6">
          {active === "dashboard" && (
            <div>
              <h1 className="font-display text-2xl font-bold mb-4">Tournament Overview</h1>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {[
                  { label: "Teams", value: teams.length, fixed: true },
                  { label: "Players Registered", value: `${playerCount}/40` },
                  { label: "Live Now", value: liveMatches.length },
                  { label: "Completed", value: matches.filter((m) => m.status === "completed").length },
                ].map((s) => (
                  <div key={s.label} className="bg-white/5 border border-white/10 rounded-xl p-4">
                    <div className="text-white/40 text-xs">{s.label}</div>
                    <div className="text-2xl font-display font-bold mt-1">{s.value}</div>
                  </div>
                ))}
              </div>

              {playerCount < 40 && (
                <div className="mt-4 bg-yellow-500/10 border border-yellow-500/30 rounded-xl p-4 text-sm text-yellow-300">
                  {40 - playerCount} players still to register before tournament activation.
                  <button onClick={() => setActive("players")} className="ml-2 underline font-semibold">Register now →</button>
                </div>
              )}

              {liveMatches.length > 0 && (
                <div className="mt-6">
                  <h2 className="font-display text-lg font-bold mb-2 flex items-center gap-2">
                    <Activity className="h-5 w-5 text-ember" /> Live Now
                  </h2>
                  {liveMatches.map((m) => (
                    <button key={m.id} onClick={() => { setSelectedMatchId(m.id); setActive("scoring"); }}
                      className="w-full text-left bg-ember/10 border border-ember/30 rounded-xl p-4 mb-2 hover:bg-ember/20 transition-colors">
                      Match {m.match_number} ({m.match_type}) — open scoring →
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {active === "teams" && <TeamsEditor />}

          {active === "players" && <RosterManagement />}

          {active === "schedule" && <MatchSchedule />}

          {active === "scoring" && (
            <div>
              {!selectedMatchId ? (
                <div>
                  <h1 className="font-display text-2xl font-bold mb-4">Select a Match</h1>
                  {/* Pre-match setup for upcoming matches */}
                  {upcomingMatches.map((m) => {
                    const mt = teams.filter(t => (m.match_teams || []).some((x: any) => x.team_id === t.id));
                    return (
                      <div key={m.id} className="bg-white/5 border border-white/10 rounded-xl p-4 mb-3">
                        <div className="flex items-center justify-between mb-3">
                          <div>
                            <span className="font-semibold">Match {m.match_number}</span>
                            <span className="ml-2 text-white/40 text-sm capitalize">{m.match_type}</span>
                          </div>
                          <span className="text-xs px-2 py-1 rounded-full bg-blue-500/20 text-blue-300">{m.status}</span>
                        </div>
                        <div className="flex items-center gap-3 mb-3">
                          {mt.length === 2 ? mt.map((t, i) => <React.Fragment key={t.id}>{i > 0 && <span className="text-white/40">VS</span>}{t.logo_url && <img src={t.logo_url} alt="" className="w-9 h-9 object-contain" />}<span className="font-bold">{t.short_name}</span></React.Fragment>) : <span className="text-red-300">Match teams unavailable</span>}
                        </div>
                        {/* Toss controls */}
                        <div className="grid grid-cols-2 md:grid-cols-3 gap-2 mb-3">
                          <select
                            value={tossForm[m.id]?.winner || ""}
                            onChange={(e) => setTossForm({ ...tossForm, [m.id]: { ...tossForm[m.id], winner: e.target.value } })}
                            className="py-2 px-3 bg-white/5 border border-white/10 rounded-lg text-sm text-white"
                          >
                            <option value="" className="bg-graphite">Toss winner…</option>
                            {mt.map((t) => <option key={t.id} value={t.id} className="bg-graphite">{t.short_name}</option>)}
                          </select>
                          <select
                            value={tossForm[m.id]?.decision || ""}
                            onChange={(e) => setTossForm({ ...tossForm, [m.id]: { ...tossForm[m.id], decision: e.target.value } })}
                            className="py-2 px-3 bg-white/5 border border-white/10 rounded-lg text-sm text-white"
                          >
                            <option value="" className="bg-graphite">Decision…</option>
                            <option value="bat_first" className="bg-graphite">Bat first</option>
                            <option value="bowl_first" className="bg-graphite">Bowl first</option>
                          </select>
                          <button
                            onClick={() => startMatch(m.id)}
                            disabled={busy || mt.length !== 2 || !mt.some(t => t.id === tossForm[m.id]?.winner) || !tossForm[m.id]?.decision}
                            className="py-2 px-4 bg-ember hover:bg-ember/80 disabled:opacity-40 text-white rounded-lg text-sm font-semibold"
                          >
                            START MATCH
                          </button>
                        </div>
                        <p className="text-white/30 text-xs">
                          Requires 10 registered players per team (manually confirm Playing 9 and reserve).
                        </p>
                      </div>
                    );
                  })}
                  {/* Live matches */}
                  {liveMatches.map((m) => (
                    <button key={m.id} onClick={() => setSelectedMatchId(m.id)}
                      className="w-full text-left bg-ember/10 border border-ember/30 rounded-xl p-4 mb-3 hover:bg-ember/20 transition-colors">
                      <span className="font-semibold">Match {m.match_number}</span>
                      <span className="ml-2 text-xs px-2 py-0.5 rounded-full bg-red-500/20 text-red-300">LIVE</span>
                      <span className="float-right text-ember text-sm">Continue scoring →</span>
                    </button>
                  ))}
                </div>
              ) : (
                <div>
                  <button onClick={() => { setSelectedMatchId(null); loadAll(); }} className="text-white/50 text-sm mb-4 hover:text-white">← All matches</button>
                  <LiveScoring matchId={selectedMatchId} />
                </div>
              )}
            </div>
          )}

          {active === "playoffs" && <PlayoffsAdmin />}

          {active === "points" && (
            <div>
              <h1 className="font-display text-2xl font-bold mb-4">Points Table</h1>
              <p className="text-white/40 text-sm mb-4">
                Auto-recalculated from confirmed league results. Also public at /points.
              </p>
              <PointsTableAdmin />
            </div>
          )}

          {active === "stats" && <StatisticsAdmin />}

          {active === "exports" && (
            <div>
              <h1 className="font-display text-2xl font-bold mb-4">Match Records / Exports</h1>
              {matches.map((m) => (
                <div key={m.id} className="bg-white/5 border border-white/10 rounded-xl p-4 mb-2">
                  <div className="text-sm text-white/80 mb-2">
                    Match {m.match_number} ({m.match_type}) — {m.status}
                  </div>
                  <MatchExportComponent matchId={m.id} matchLabel={`match-${m.match_number}`} />
                </div>
              ))}
            </div>
          )}

          {active === "vfx" && <VFXPreviewStudio />}

          {active === "settings" && <SettingsPanel />}
        </main>
      </div>
    </div>
  );
};

// ---- Points table (admin view of the same public data) ----
const PointsTableAdmin: React.FC = () => {
  const [rows, setRows] = useState<any[]>([]);
  React.useEffect(() => {
    supabase
      .from("points_table")
      .select("*, team:teams(short_name, accent_color)")
      .order("points", { ascending: false })
      .order("nrr", { ascending: false })
      .then(({ data }) => setRows(data || []));
  }, []);
  if (rows.length === 0) return <div className="text-white/40 text-sm">No results recorded yet.</div>;
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="text-white/40 text-xs border-b border-white/10">
          {["Pos", "Team", "P", "W", "L", "T", "NR", "Pts", "NRR"].map((h) => (
            <th key={h} className="text-left px-3 py-2">{h}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={r.team_id} className="border-b border-white/5">
            <td className="px-3 py-2.5 text-ember font-bold">{i + 1}</td>
            <td className="px-3 py-2.5 font-medium" style={{ color: r.team?.accent_color }}>{r.team?.short_name}</td>
            <td className="px-3 py-2.5">{r.matches_played}</td>
            <td className="px-3 py-2.5 text-green-400">{r.won}</td>
            <td className="px-3 py-2.5 text-red-400">{r.lost}</td>
            <td className="px-3 py-2.5">{r.tied}</td>
            <td className="px-3 py-2.5">{r.no_result}</td>
            <td className="px-3 py-2.5 font-bold">{r.points}</td>
            <td className="px-3 py-2.5">{Number(r.nrr).toFixed(3)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
};

// ---- Settings: shows real locked tournament config ----
const SettingsPanel: React.FC = () => {
  const [t, setT] = useState<any>(null);
  React.useEffect(() => {
    supabase.from("tournaments").select("*").limit(1).then(({ data }) => setT(data?.[0] || null));
  }, []);
  if (!t) return <div className="text-white/40 text-sm">Loading settings…</div>;
  return (
    <div className="max-w-2xl">
      <h1 className="font-display text-2xl font-bold mb-4">Tournament Settings</h1>
      <div className="bg-white/5 border border-white/10 rounded-2xl p-5 space-y-2.5 text-sm">
        <div className="flex justify-between"><span className="text-white/40">Tournament</span><span className="text-white">{t.name}</span></div>
        <div className="flex justify-between"><span className="text-white/40">Season</span><span className="text-white">{t.season}</span></div>
        <div className="flex justify-between"><span className="text-white/40">Dates</span>
          <span className="text-white">{t.start_date} → {t.end_date}</span></div>
        <div className="flex justify-between"><span className="text-white/40">Overs per innings</span><span className="text-white">{t.overs_per_innings}</span></div>
        <div className="flex justify-between"><span className="text-white/40">All-out wickets</span><span className="text-ember font-bold">{t.all_out_wickets} (9 playing players)</span></div>
        <div className="flex justify-between"><span className="text-white/40">Gully chances</span><span className="text-white">3 per batter (3rd = out)</span></div>
        <div className="flex justify-between"><span className="text-white/40">Free hit</span><span className="text-white">None anywhere</span></div>
        <div className="flex justify-between"><span className="text-white/40">Points</span>
          <span className="text-white">Win {(t.points_config?.win) ?? 2} · Tie {(t.points_config?.tie) ?? 1} · NR {(t.points_config?.no_result) ?? 1}</span></div>
        <div className="flex justify-between"><span className="text-white/40">League confirmed</span>
          <span className={t.league_confirmed ? "text-green-400" : "text-white/50"}>{t.league_confirmed ? "Yes" : "No"}</span></div>
        <p className="text-white/30 text-xs pt-2 border-t border-white/10">
          Core rules are locked in the database for the season. Match timings are editable per fixture in Match Schedule.
        </p>
      </div>
    </div>
  );
};
