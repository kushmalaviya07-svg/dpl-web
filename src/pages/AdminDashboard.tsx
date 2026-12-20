import { FinalLineups, type FinalSetup, type Swap } from "../components/admin/FinalLineups";
import { Connection } from '../components/028/Connection';
import "./adminControlArena.css";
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
import { FanAdmin036 } from "./Quiz036";
import { MatchExportComponent } from "../components/exports/matchExport";
import { OperationsCentre } from "./admin/OperationsCentre";
import {
  LayoutDashboard, Trophy, Users, CalendarDays, Zap, BarChart3,
  FileDown, Settings, Wand2, LogOut, Activity, Flag, Radio, ShieldCheck, ChevronRight, Sparkles, BrainCircuit,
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
  { key: "operations", label: "Operations & Recovery", icon: ShieldCheck },
  { key: "quiz", label: "Quiz Championship", icon: BrainCircuit },
  { key: "settings", label: "Settings", icon: Settings },
] as const;

type NavKey = (typeof NAV)[number]["key"];

export const AdminDashboard: React.FC = () => {
  const { user, loading, signOut } = useAuth();
  const [active, setActive] = useState<NavKey>("dashboard");
  const [matches, setMatches] = useState<any[]>([]);
  const [teams, setTeams] = useState<any[]>([]);
  const [playerCount, setPlayerCount] = useState<number | null>(null);
  const [registeredCount, setRegisteredCount] = useState<number | null>(null);
  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(null);
  const [tossForm, setTossForm] = useState<{ [matchId: string]: { winner: string; decision: string } }>({});
  const [busy, setBusy] = useState(false);

  const loadAll = React.useCallback(async () => {
    const [{ data: m }, { data: t }, { count: assignedCount, error: assignedError }, { count: totalCount, error: totalError }] = await Promise.all([
      supabase.from("matches").select("*, match_teams(team_id)").order("match_number"),
      supabase.from("teams").select("id, short_name, full_name, accent_color, logo_url"),
      supabase.from("auction_candidates").select("id", { count: "exact", head: true }).in("kind", ["owner", "retained", "sold"]).not("team_id", "is", null),
      supabase.from("auction_candidates").select("id", { count: "exact", head: true }),
    ]);
    setMatches(m || []);
    setTeams(t || []);
    setPlayerCount(assignedError ? null : assignedCount);
    setRegisteredCount(totalError ? null : totalCount);
  }, []);

  React.useEffect(() => {
    if (!user) return;
    void loadAll();
    if (active !== "dashboard" && active !== "settings") return;
    const timer = setInterval(loadAll, 3000);
    return () => clearInterval(timer);
  }, [user, active, loadAll]);

  // ---- Toss + start match (real functionality for pre-match setup) ----
  const [finalSetup,setFinalSetup]=useState<FinalSetup|null>(null);
  async function publishLineups(matchId:string,form:{winner:string;decision:string},replacements:Swap[]){
      const {error}=await supabase.rpc('rpc_start_match_10',{p_match_id:matchId,p_toss_winner:form.winner,p_toss_decision:form.decision,p_replacements:replacements});
      if (error) throw error;

      setFinalSetup(null);
      await loadAll();
      setSelectedMatchId(matchId);
      setActive("scoring");
  }
  async function startFinal(swaps:Swap[]){
    if(!finalSetup||busy)return;
    setBusy(true);
    try {await publishLineups(finalSetup.matchId,finalSetup,swaps);}
    catch(e){alert((e as Error).message);}
    finally{setBusy(false);}
  }

  const startMatch = async (matchId: string) => {
    const form = tossForm[matchId];
    if (!form?.winner || !form.decision) return;
    setBusy(true);
    try {
      const {data: mts,error: mtError}=await supabase.from('match_teams').select('team_id').eq('match_id',matchId).order('team_id');
      if(mtError || !mts || mts.length!==2) throw new Error(mtError?.message || 'Match teams not found');
      const {data: candidates,error: poolError}=await supabase.from('auction_candidates').select('id,name,kind,team_id,player_id').order('name');
      if(poolError) throw poolError;
      if(matches.find(m=>m.id===matchId)?.match_type==='final'){
        const finalists=mts.map(t=>t.team_id);
        const list=candidates||[];
        if(finalists.some(id=>list.filter(p=>p.team_id===id&&['owner','retained','sold'].includes(p.kind)).length!==10))
          throw Error('Each finalist needs 10 auction-assigned players');
        setFinalSetup({matchId,...form,finalists,candidates:list});
        return;
      }
      const pool=(candidates||[]).filter(c=>c.kind==='candidate'&&!c.team_id);
      const replacements: {out_id:string,in_id:string}[]=[];
      for(const {team_id:tid} of mts){
        const squad=(candidates||[]).filter(c=>c.team_id===tid&&['owner','retained','sold'].includes(c.kind));
        if(squad.length!==10) throw new Error('Each team must have 10 auction-assigned players');
        const teamName=teams.find(t=>t.id===tid)?.short_name||tid;
        const used=new Set<string>();
        while(window.confirm(`Emergency replacement for ${teamName}? Select OK to replace an unavailable player, Cancel to confirm lineup.`)){
          const remaining=squad.filter(c=>!used.has(c.id));
          const available=pool.filter(c=>!replacements.some(r=>r.in_id===c.id));
          if(!remaining.length||!available.length){alert('No more eligible replacements');break;}
          const pick=window.prompt('Unavailable player (enter number):\\n'+remaining.map((c,i)=>`${i+1}. ${c.name}`).join('\\n'));
          if(pick===null) return;
          const outgoing=remaining[Number(pick)-1];if(!outgoing) throw new Error('Invalid player selection');
          const choice=window.prompt('Emergency replacement pool (enter number):\\n'+available.map((c,i)=>`${i+1}. ${c.name}`).join('\\n'));
          if(choice===null) return;
          const incoming=available[Number(choice)-1];if(!incoming) throw new Error('Invalid replacement selection');
          replacements.push({out_id:outgoing.id,in_id:incoming.id});used.add(outgoing.id);
        }
        const names=squad.map(c=>{const r=replacements.find(x=>x.out_id===c.id);return r?pool.find(x=>x.id===r.in_id)?.name+' (replacement for '+c.name+')':c.name});
        if(!window.confirm(`Confirm Playing 10 — ${teamName}:\\n${names.join('\\n')}`)) return;
      }
      await publishLineups(matchId,form,replacements);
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
    <div className="min-h-screen text-white dpl-control-arena">
      <div className="arena-backdrop" aria-hidden="true">
        <div className="arena-scanline" />
        <div className="arena-light arena-light-a" />
        <div className="arena-light arena-light-b" />
        <div className="arena-orbit arena-orbit-a" />
        <div className="arena-orbit arena-orbit-b" />
        <div className="arena-pitch-grid" />
        <div className="arena-particles"><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/></div>
      </div>
      <header className="arena-topbar">
        <div className="arena-brand-lockup">
          <div className="arena-brand-logos">
            <img src="/assets/images/dpl/DPL%20LOGO.png" alt="DPL" />
            <span />
            <img src="/assets/images/managed-by/devadhi.jpg" alt="Devadhiraj" />
          </div>
          <div className="arena-brand-copy"><strong>DEVADHIRAJ</strong><span>PREMIER LEAGUE <b>·</b> CONTROL ARENA</span></div>
        </div>
        <div className="arena-topbar-center"><span className="arena-live-pulse" /> SEASON 02 <i /> TOURNAMENT OPERATIONS</div>
        <div className="arena-topbar-actions"><Connection/><a href="/admin/auction" className="arena-auction-link"><Trophy size={15}/> AUCTION STUDIO <ChevronRight size={14}/></a><a href="/admin/control" className="arena-control-link">CONTROL TOOLS</a><span className="arena-user-email">{user.email}</span><button onClick={() => signOut()} className="arena-signout"><LogOut size={15}/> SIGN OUT</button></div>
      </header>

      <div className="arena-shell">
        <aside className="arena-sidebar">
          <div className="arena-side-caption">COMMAND NAVIGATION <span>01 — 13</span></div>
          <nav>
            {NAV.map(({ key, label, icon: Icon }, index) => (
              <button key={key} onClick={() => setActive(key)} className={`arena-nav-item ${active === key ? "is-active" : ""}`}>
                <span className="arena-nav-index">{String(index + 1).padStart(2, "0")}</span><span className="arena-nav-icon"><Icon size={17}/></span><span className="arena-nav-label">{label}</span><ChevronRight className="arena-nav-arrow" size={14}/>
              </button>
            ))}
            <div className="arena-nav-divider">COMMUNITY & ARCHIVE</div>
            <a href="/fans" className="arena-nav-item arena-nav-anchor"><span className="arena-nav-index">13</span><span className="arena-nav-icon">✦</span><span className="arena-nav-label">Fun Activity / Fan Zone</span><ChevronRight className="arena-nav-arrow" size={14}/></a>
            <a href="/legacy" className="arena-nav-item arena-nav-anchor"><span className="arena-nav-index">14</span><span className="arena-nav-icon">◈</span><span className="arena-nav-label">Legacy & Memories</span><ChevronRight className="arena-nav-arrow" size={14}/></a>
            <a href="/admin/control" className="arena-nav-item arena-nav-anchor"><span className="arena-nav-index">15</span><span className="arena-nav-icon">⌘</span><span className="arena-nav-label">Legacy Control</span><ChevronRight className="arena-nav-arrow" size={14}/></a>
          </nav>
          <div className="arena-sidebar-bottom"><div className="arena-secure-mark"><ShieldCheck size={15}/><span>SECURE ADMIN SESSION</span></div><small>DPL OPERATIONS SYSTEM <b>v2.0</b></small></div>
        </aside>

        <main className="arena-main">
          {finalSetup&&<FinalLineups setup={finalSetup} teams={teams} busy={busy}
            close={()=>setFinalSetup(null)} start={startFinal}/>}
          <div className="arena-pagebar"><div><span>CONTROL ARENA</span><b>/</b><strong>{NAV.find(n => n.key === active)?.label.toUpperCase()}</strong></div><div className="arena-pagebar-right"><span><i/> DATABASE LINK ACTIVE</span><small>LIVE SYNC · 3 SEC</small></div></div>
          {active === "dashboard" && (
            <div className="arena-dashboard">
              <section className="arena-hero-panel">
                <div className="arena-hero-copy"><div className="arena-kicker"><Sparkles size={13}/> THE TOURNAMENT COMMAND CENTRE</div><p className="arena-hero-overline">WELCOME BACK, ADMINISTRATOR</p><h1>THE GAME<br/><em>IS IN YOUR</em> HANDS<span>.</span></h1><p className="arena-hero-description">Every match. Every player. Every moment.<br/>One command centre for DPL Season 02.</p><div className="arena-hero-actions"><button onClick={() => setActive("scoring")}><Radio size={16}/> OPEN LIVE SCORING <ChevronRight size={15}/></button><button onClick={() => setActive("schedule")}>VIEW FIXTURES <ChevronRight size={15}/></button></div></div>
                <div className="arena-hero-art"><div className="arena-hero-ring ring-one"/><div className="arena-hero-ring ring-two"/><div className="arena-hero-ring ring-three"/><div className="arena-hero-logo-wrap"><img src="/assets/images/dpl/DPL%20LOGO.png" alt="Devadhiraj Premier League logo"/></div><div className="arena-hero-stamp">DPL <b>02</b><small>SEASON</small></div><div className="arena-hero-orbit-label">DEVADHIRAJ · SURAT</div></div>
                <div className="arena-hero-foot"><span>01 / TOURNAMENT OVERVIEW</span><span>BUILT FOR THE LOVE OF THE GAME <b>✦</b></span></div>
              </section>
              <div className="arena-section-heading"><div><span>LIVE INTELLIGENCE</span><h2>TOURNAMENT PULSE</h2></div><div className="arena-updated"><i/> AUTO REFRESH ENABLED</div></div>
              <div className="arena-metric-grid">
                {[
                  { label: "FRANCHISES", value: teams.length, unit: "TEAMS", icon: Trophy, tone: "gold", note: "COMPETING UNITS" },
                  { label: "PLAYER POOL", value: registeredCount ?? "—", unit: "PLAYERS", icon: Users, tone: "blue", note: "REGISTERED ATHLETES" },
                  { label: "SQUAD STATUS", value: playerCount === null ? "—" : `${playerCount}/40`, unit: "ASSIGNED", icon: ShieldCheck, tone: "lime", note: "AUCTION ALLOCATION" },
                  { label: "LIVE MATCHES", value: liveMatches.length, unit: "ON AIR", icon: Radio, tone: "red", note: "LIVE RIGHT NOW" },
                  { label: "COMPLETED", value: matches.filter((m) => m.status === "completed").length, unit: "MATCHES", icon: Flag, tone: "violet", note: "FINAL RESULTS" },
                ].map((metric, index) => { const MetricIcon = metric.icon; return <div key={metric.label} className={`arena-metric-card tone-${metric.tone}`} style={{ animationDelay: `${index * 75}ms` }}><div className="arena-metric-top"><span>{metric.label}</span><MetricIcon size={18}/></div><div className="arena-metric-value">{metric.value}<small>{metric.unit}</small></div><div className="arena-metric-bottom"><span>{metric.note}</span><b>0{index + 1}</b></div><div className="arena-metric-glow"/></div>; })}
              </div>
              {playerCount !== null && playerCount < 40 && <div className="arena-roster-alert"><span>!</span><div><strong>{40 - playerCount} SQUAD POSITIONS REMAINING</strong><small>Complete team allocations to reach the 40-player tournament target.</small></div><button onClick={() => setActive("players")}>MANAGE PLAYERS <ChevronRight size={14}/></button></div>}
              <div className="arena-lower-grid"><section className="arena-operations-panel"><div className="arena-panel-heading"><div><span>01 / MATCH OPERATIONS</span><h3>LIVE ARENA</h3></div><button onClick={() => setActive("scoring")}>ALL MATCHES <ChevronRight size={14}/></button></div>{liveMatches.length ? liveMatches.map(m => <button key={m.id} onClick={() => { setSelectedMatchId(m.id); setActive("scoring"); }} className="arena-live-match"><span className="arena-live-tag"><i/> LIVE</span><strong>MATCH {m.match_number}</strong><small>{m.match_type || "LEAGUE FIXTURE"}</small><b>OPEN SCORING <ChevronRight size={14}/></b></button>) : <div className="arena-empty-state"><div className="arena-empty-icon"><Radio size={23}/></div><strong>NO MATCH CURRENTLY ON AIR</strong><span>When a match goes live, its control panel will appear here.</span><button onClick={() => setActive("schedule")}>CHECK MATCH SCHEDULE <ChevronRight size={13}/></button></div>}</section>
                <section className="arena-operations-panel upcoming-panel"><div className="arena-panel-heading"><div><span>02 / NEXT ON THE CALENDAR</span><h3>UPCOMING FIXTURES</h3></div><button onClick={() => setActive("schedule")}>SCHEDULE <ChevronRight size={14}/></button></div>{upcomingMatches.slice(0, 4).length ? upcomingMatches.slice(0,4).map(m => { const mt = teams.filter(t => (m.match_teams || []).some((x:any) => x.team_id === t.id)); return <div className="arena-upcoming-row" key={m.id}><span className="arena-match-number">{String(m.match_number).padStart(2,"0")}</span><div className="arena-match-teams">{mt.map(t => <span key={t.id}>{t.short_name}</span>).reduce((a:any,b:any,i:number) => i ? [...a,<i key={`vs-${i}`}>VS</i>,b] : [b],[])}</div><span className="arena-upcoming-status">UPCOMING</span></div>; }) : <div className="arena-empty-state compact"><strong>NO UPCOMING FIXTURES</strong><span>Fixtures will appear here once scheduled.</span></div>}</section></div>
              <footer className="arena-dashboard-footer"><div className="arena-footer-brand"><img src="/assets/images/managed-by/devadhi.jpg" alt="Devadhiraj"/><span>ORGANISED BY <b>DEVADHIRAJ</b></span></div><span>DPL SEASON 02 · OFFICIAL ADMINISTRATION SYSTEM</span><span>PLAY WITH PRIDE <b>✦</b></span></footer>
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
                  {matches.filter(m=>m.status==="completed").map(m=>
                    <button key={m.id} className="mb-2 mr-2 p-3 border rounded-xl text-amber-200 border-amber-200/30"
                      onClick={()=>setSelectedMatchId(m.id)}>
                      Match {m.match_number} · {m.pom_confirmed_at?"Review award":"Man of the Match"}
                    </button>)}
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
                            {m.match_type==='final'?'REVIEW FINAL LINEUPS':'START MATCH'}
                          </button>
                        </div>
                        <p className="text-white/30 text-xs">
                          {m.match_type==='final'?'Optional DPL replacements · Review both teams before starting.':'Requires 10 auction-assigned players per team. Optional emergency replacements before match.'}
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

          {active === "operations" && <OperationsCentre />}

          {active === "quiz" && <FanAdmin036 />}

          {active === "settings" && <SettingsPanel matches={matches} onRestart={async()=>{
            setSelectedMatchId(null);setTossForm({});await loadAll();
          }} />}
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
      .select("*, team:teams(short_name, accent_color, logo_url)")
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
            <td className="px-3 py-2.5"><span className="inline-flex items-center gap-2 rounded-lg bg-white/10 px-3 py-1 font-bold text-white"><img src={r.team?.logo_url} alt="" className="w-7 h-7 object-contain"/>{r.team?.short_name}</span></td>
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
type RestartPreview = {
  id:string; number:number; token:string;
  innings:{number:number;runs:number;wickets:number;balls:number}[];
};

function RestartMatch({matches,onRestart}:{matches:any[];onRestart:()=>Promise<void>}) {
  const [preview,setPreview]=useState<RestartPreview|null>(null);
  const [phrase,setPhrase]=useState("");
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const protectedMatches=matches.filter(m=>m.status==="completed"||m.result!=null||m.winner!=null);
  const live=matches.filter(m=>m.status==="live"&&m.result==null&&m.winner==null);
  const next=matches.find(m=>m.status==="upcoming");
  const required=preview?"RESTART "+preview.number:"";
  const selected=preview&&live.some(m=>m.id===preview.id);
  async function review(id:string){
    setBusy(true);setMessage("");setPreview(null);setPhrase("");
    try {
      const {data,error}=await supabase.rpc("dpl66_restart_match",{p_match:id,p_confirm:null});
      if(error)throw error;
      if(!data?.token)throw Error("Preview unavailable. Try again.");
      setPreview({...data,id});
    }catch(e){setMessage((e as Error).message);}
    finally{setBusy(false);}
  }
  async function restart(){
    if(!preview||!selected||busy||phrase!==required)return;
    if(!window.confirm(`Erase unfinished Match ${preview.number} only? This permanently clears its toss, lineup, substitutions and deliveries. Published results will stay unchanged.`))return;
    setBusy(true);setMessage("");
    try {
      const {data,error}=await supabase.rpc("dpl66_restart_match",{p_match:preview.id,p_confirm:preview.token});
      if(error)throw error;
      if(!data?.success)throw Error("Restart unconfirmed. Refresh to check match status.");
      setMessage(`Match ${data.number} is upcoming again. Open Live Scoring and select the toss to restart.`);
      await onRestart();
    }catch(e){setMessage((e as Error).message);}
    finally{setBusy(false);setPreview(null);setPhrase("");}
  }
  return <section className="rounded-2xl border border-lime-300/30 bg-white/5 p-5 space-y-3 text-sm">
    <h2 className="text-lg font-bold">Restart unfinished match</h2>
    <p className="font-bold text-lime-300">Protected results · {protectedMatches.length}</p>
    <div className="space-y-1">{protectedMatches.map(m=>
      <p key={m.id}>Match {m.match_number} · {m.result||"Completed"}</p>
    )}</div>
    <p className="text-white/75">Each published result is protected automatically. Completed scorecards, points, squads and the schedule stay unchanged.</p>
    {!live.length&&<p>No unfinished live match to erase.{next?" Next up · Match "+next.match_number:""}</p>}
    {live.map(m=><button type="button" key={m.id} disabled={busy} onClick={()=>review(m.id)}
      className="w-full rounded-xl border border-amber-300/60 p-3 text-amber-200 font-bold">
      Review restart · Match {m.match_number}
    </button>)}
    {preview&&selected&&<div className="space-y-3 rounded-xl border border-red-400/40 p-4">
      <strong>Only Match {preview.number} will return to Upcoming.</strong>
      {preview.innings.length===0?<p>No innings started.</p>:preview.innings.map(i=>
        <p key={i.number}>Innings {i.number} · {i.runs}/{i.wickets} ({Math.floor(i.balls/6)}.{i.balls%6} overs)</p>)}
      <p className="text-red-200">The toss, playing lineup, substitutions, deliveries and player figures for this match will be permanently erased.</p>
      <label className="block">Type <strong>{required}</strong> to confirm
        <input className="mt-2 w-full rounded-lg bg-black/40 p-3 text-white" value={phrase} disabled={busy}
          autoComplete="off" onChange={e=>setPhrase(e.target.value)}/>
      </label>
      <div className="flex gap-3">
        <button type="button" disabled={busy} onClick={()=>setPreview(null)} className="p-3">Cancel</button>
        <button type="button" disabled={busy||phrase!==required} onClick={restart}
          className="rounded-lg bg-red-600 p-3 font-bold disabled:opacity-40">Restart Match {preview.number}</button>
      </div>
    </div>}
    {busy&&<p role="status">Checking match…</p>}
    {message&&<p role="status" className="text-amber-200">{message}</p>}
  </section>;
}

function SettingsPanel({matches,onRestart}:{matches:any[];onRestart:()=>Promise<void>}) {
  const [t, setT] = useState<any>(null);
  const [resetPhrase, setResetPhrase] = useState("");
  const [resetBusy, setResetBusy] = useState(false);
  const [resetMessage, setResetMessage] = useState("");
  const [resetError, setResetError] = useState(false);
  React.useEffect(() => {
    supabase.from("tournaments").select("*").limit(1).then(({ data }) => setT(data?.[0] || null));
  }, []);
  const resetMatchScoring = async () => {
    if (resetPhrase !== "RESET MATCH DATA") return;
    const confirmed = window.confirm("FINAL WARNING: This permanently deletes all innings, ball-by-ball scoring, batting/bowling figures, substitutions and match results for ALL fixtures. Auction results, team squads, players and fixture schedule will remain. Continue?");
    if (!confirmed) return;
    setResetBusy(true);
    setResetMessage("");
    setResetError(false);
    try {
      const { data, error } = await supabase.rpc("rpc_reset_match_scoring_only");
      if (error) throw error;
      if (!data?.success) throw new Error(data?.message || "Reset was not confirmed by the database.");
      setResetMessage(`Reset complete: ${data.matches_reset} fixtures returned to Upcoming; ${data.innings_deleted} innings and ${data.substitutions_deleted} substitutions deleted. Auction, squads and schedule preserved.`);
      setResetPhrase("");
    } catch (e: any) {
      // Supabase PostgrestError is a plain object in some client versions,
      // so `e instanceof Error` can be false and hide the real database error.
      console.error("[DPL reset match scoring] RPC failed:", e);
      const message =
        (typeof e?.message === "string" && e.message) ||
        (typeof e?.details === "string" && e.details) ||
        (typeof e?.hint === "string" && e.hint) ||
        (typeof e === "string" && e) ||
        "Unknown error. Open browser DevTools → Console for [DPL reset match scoring] details.";
      const code = typeof e?.code === "string" ? ` (code: ${e.code})` : "";
      setResetError(true);
      setResetMessage(`${message}${code}`);
    } finally {
      setResetBusy(false);
    }
  };
  if (!t) return <div className="text-white/40 text-sm">Loading settings…</div>;
  return (
    <div className="max-w-2xl space-y-5">
      <h1 className="font-display text-2xl font-bold mb-4">Tournament Settings</h1>
      <div className="bg-white/5 border border-white/10 rounded-2xl p-5 space-y-2.5 text-sm">
        <div className="flex justify-between"><span className="text-white/40">Tournament</span><span className="text-white">{t.name}</span></div>
        <div className="flex justify-between"><span className="text-white/40">Season</span><span className="text-white">{t.season}</span></div>
        <div className="flex justify-between"><span className="text-white/40">Dates</span>
          <span className="text-white">{t.start_date} → {t.end_date}</span></div>
        <div className="flex justify-between"><span className="text-white/40">Overs per innings</span><span className="text-white">{t.overs_per_innings}</span></div>
        <div className="flex justify-between"><span className="text-white/40">All-out wickets</span><span className="text-ember font-bold">{t.all_out_wickets} (10 playing players)</span></div>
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

      <RestartMatch matches={matches.filter(m=>m.tournament_id===t.id)} onRestart={onRestart}/>
      {matches.length>0 && matches.every(m=>m.status!=="completed"&&m.result==null&&m.winner==null) &&
      <section className="rounded-2xl border border-red-500/40 bg-red-950/20 p-5 space-y-3">
        <div>
          <p className="text-red-300 text-xs font-bold tracking-widest uppercase">Danger zone</p>
          <h2 className="text-white text-lg font-bold mt-1">Reset match scoring</h2>
          <p className="text-white/65 text-sm mt-2">Returns every fixture to Upcoming so the tournament can start from the post-auction state.</p>
        </div>
        <div className="text-xs text-white/70 space-y-1">
          <p className="text-green-300 font-semibold">Will be preserved: auction results and bids, team squads, player registrations, team identities, and fixture schedule.</p>
          <p className="text-red-200">Will be permanently cleared: tosses, match lineups, innings, ball-by-ball events, batting/bowling figures, substitutions, results, Player of the Match and points-table totals.</p>
        </div>
        <label className="block text-xs text-white/70" htmlFor="dpl-reset-phrase">Type RESET MATCH DATA to enable the reset</label>
        <input id="dpl-reset-phrase" value={resetPhrase} onChange={e => setResetPhrase(e.target.value)} autoComplete="off" className="w-full rounded-lg border border-white/20 bg-black/40 px-3 py-2 text-white" placeholder="RESET MATCH DATA" />
        <button type="button" disabled={resetPhrase !== "RESET MATCH DATA" || resetBusy} onClick={resetMatchScoring} className="w-full rounded-lg bg-red-600 px-4 py-3 font-bold text-white disabled:cursor-not-allowed disabled:opacity-40">
          {resetBusy ? "Resetting match data…" : "Reset all match scoring"}
        </button>
        {resetMessage && <p role="status" className={`text-sm ${resetError ? "text-red-300" : "text-green-300"}`}>{resetMessage}</p>}
      </section>}
    </div>
  );
};
