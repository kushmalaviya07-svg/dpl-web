import React, { useEffect, useState } from "react";
import { supabase } from "../../hooks/useSupabase";
import { CalendarDays, RefreshCw, MapPin } from "lucide-react";

// Generates exactly 6 unique league fixtures idempotently.
// Never touches completed or live matches.
export const MatchSchedule: React.FC = () => {
  const [matches, setMatches] = useState<any[]>([]);
  const [teams, setTeams] = useState<any[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const load = async () => {
    const [{ data: m, error: me }, { data: t, error: te }] = await Promise.all([
      supabase.from("matches").select("*, match_teams(team_id)").order("match_number"),
      supabase.from("teams").select("id, short_name, logo_url"),
    ]);
    if (me || te) { setMessage("Load failed: " + (me || te)?.message); return false; }
    setMatches(m || []);
    setTeams(t || []);
    return true;
  };

  useEffect(() => { load(); const timer=setInterval(load,3000); return ()=>clearInterval(timer); }, []);

  const labels: Record<string,string> = {qualifier1:"Qualifier 1 · Rank 1 vs Rank 2", eliminator:"Eliminator · Rank 3 vs Rank 4", qualifier2:"Qualifier 2 · Q1 loser vs Eliminator winner", final:"Grand Final · Q1 winner vs Q2 winner"};
  const teamName = (id: string) => teams.find((t) => t.id === id)?.short_name || "?";

  const generateFixtures = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const { error } = await supabase.rpc("rpc_generate_fixtures");
      if (error) throw error;
      if (!await load()) return;
      setMessage("Fixtures ready: 6 league matches.");
    } catch (e) {
      setMessage("Fixture generation failed: " + (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  // Fixture edits go through rpc_update_fixture (admin-validated, metadata only).
  // Direct table writes on matches are revoked — scoring integrity is RPC-only.
  const updateMatch = async (id: string, field: "date" | "time" | "venue", value: string) => {
    const { error } = await supabase.rpc("rpc_update_fixture", {
      p_match_id: id,
      p_date: field === "date" ? (value || null) : null,
      p_time: field === "time" ? (value || null) : null,
      p_venue: field === "venue" ? (value || null) : null,
    });
    if (error) setMessage("Update failed: " + error.message);
    else load();
  };

  return (
    <div className="max-w-3xl">
      <div className="flex items-center justify-between mb-4">
        <h1 className="font-display text-2xl font-bold">Match Schedule</h1>
        <button onClick={generateFixtures} disabled={busy || matches.some(m => m.match_type === "league")}
          className="px-5 py-2.5 bg-ember hover:bg-ember/80 disabled:opacity-50 text-white rounded-lg font-semibold flex items-center gap-2 transition-colors">
          {busy ? <RefreshCw className="h-4 w-4 animate-spin" /> : <CalendarDays className="h-4 w-4" />}
          Generate Fixtures
        </button>
      </div>

      {message && <div className="bg-white/5 border border-white/10 rounded-lg p-3 mb-4 text-sm text-white/70">{message}</div>}

      <p className="text-white/40 text-sm mb-4">
        Generates the 6 unique league pairings (RCB–KKR, RR–PMW, RCB–RR, KKR–PMW, RCB–PMW, KKR–RR).
        All timings are tentative (IST). Admin may start eligible matches early or late without rescheduling. Existing league fixtures are protected from regeneration here. Playoff dates are editable now; teams qualify after league confirmation and playoff results.
      </p>

      <div className="space-y-3">
        {matches.map((m) => (
          <div key={m.id} className="bg-white/5 border border-white/10 rounded-xl p-4">
            <div className="flex items-center justify-between mb-3">
              <div className="font-display font-bold text-lg">Match {m.match_number} {labels[m.match_type] && `— ${labels[m.match_type]}`}</div>
              <span className={`text-xs px-2 py-1 rounded-full ${
                m.status === "live" ? "bg-red-500/20 text-red-300" :
                m.status === "completed" ? "bg-white/10 text-white/50" : "bg-blue-500/20 text-blue-300"
              }`}>{m.status}</span>
            </div>
            <div className="text-white/80 mb-3">
              {(m.match_teams || []).length === 2 ? (
                <div className="flex items-center gap-3">
                  {m.match_teams.map((mt: any, i: number) => {
                    const team = teams.find(t => t.id === mt.team_id);
                    return <React.Fragment key={mt.team_id}>{i > 0 && <span className="text-white/40">VS</span>}
                      {team?.logo_url && <img src={team.logo_url} alt="" className="w-9 h-9 object-contain" />}
                      <span className="font-bold">{teamName(mt.team_id)}</span></React.Fragment>;
                  })}
                </div>
              ) : <span>{labels[m.match_type] || "Teams not assigned"}{(m.match_teams || []).length === 1 && ` · Qualified: ${teamName(m.match_teams[0].team_id)}`}</span>}
            </div>
            {m.status==='completed'&&m.result&&<p className="text-green-300 font-bold mb-3">{m.result}</p>}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input type="date" defaultValue={m.date || ""} disabled={false}
                onChange={(e) => updateMatch(m.id, "date", e.target.value)}
                className="py-2 px-3 bg-white/5 border border-white/10 rounded-lg text-sm text-white disabled:opacity-40" />
              <Time12 value={m.time || ""} disabled={false} onSave={(value) => updateMatch(m.id, "time", value)} />
              <div className="relative">
                <MapPin className="absolute left-2.5 top-3 h-4 w-4 text-white/30" />
                <input placeholder="DEVJINAGAR SOCIETY" defaultValue={m.venue || ""} disabled={false}
                  onBlur={(e) => { if (e.target.value !== (m.venue || "")) updateMatch(m.id, "venue", e.target.value); }}
                  className="w-full py-2 pl-8 pr-3 bg-white/5 border border-white/10 rounded-lg text-sm text-white placeholder-white/30 disabled:opacity-40" />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

function Time12({value, disabled, onSave}: {value: string; disabled: boolean; onSave: (value: string) => Promise<void>}) {
  const parse = (v: string) => { const [h,m] = v.split(":"); return {hour: v ? String(Number(h)%12 || 12) : "", minute: v ? m : "00", period: Number(h)>=12 ? "PM" : "AM"}; };
  const [draft,setDraft] = useState(() => parse(value));
  useEffect(() => { setDraft(parse(value)); }, [value]);
  const [saving,setSaving] = useState(false);
  const cls = "min-w-0 bg-neutral-900 border border-white/10 rounded px-1 py-2 text-sm text-white";
  return <div className="flex flex-wrap items-center gap-1">
    <select aria-label="Hour" className={cls} disabled={disabled||saving} value={draft.hour} onChange={e=>setDraft({...draft,hour:e.target.value})}><option value="">HH</option>{Array.from({length:12},(_,i)=><option key={i+1} value={i+1}>{i+1}</option>)}</select>
    <span>:</span><select aria-label="Minute" className={cls} disabled={disabled||saving} value={draft.minute} onChange={e=>setDraft({...draft,minute:e.target.value})}>{Array.from({length:60},(_,i)=>String(i).padStart(2,"0")).map(m=><option key={m}>{m}</option>)}</select>
    <select aria-label="AM or PM" className={cls} disabled={disabled||saving} value={draft.period} onChange={e=>setDraft({...draft,period:e.target.value})}><option>AM</option><option>PM</option></select>
    {!disabled && <button type="button" className="rounded bg-ember px-2 py-2 text-xs text-white disabled:opacity-40" disabled={!draft.hour||saving} onClick={async()=>{setSaving(true);try{await onSave(String(Number(draft.hour)%12+(draft.period==="PM"?12:0)).padStart(2,"0")+":"+draft.minute);}finally{setSaving(false);}}}>{saving?"Saving…":"Save"}</button>}
  </div>;
}
