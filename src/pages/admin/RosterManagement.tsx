import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../../hooks/useSupabase";

interface Candidate {
  id: string; name: string; photo_url: string | null; team_id: string | null;
  kind: 'candidate' | 'owner' | 'retained' | 'sold'; price: number; last_round: number;
  auction_role: string | null; season1_runs: number | null; season1_wickets: number | null;
  captain: boolean;
}
interface Team { id: string; short_name: string; full_name: string; }
const assigned = (p: Candidate) => ['owner', 'retained', 'sold'].includes(p.kind) && !!p.team_id;
const rank = { owner: 0, retained: 1, sold: 2, candidate: 3 };
const status = (p: Candidate) => p.kind === 'candidate' ? (p.last_round > 0 ? 'Unsold / awaiting draw' : 'Candidate') : ({ owner: 'Owner', retained: 'Retained', sold: 'Sold' }[p.kind]);
const manage = (name = '') => '/admin/auction?tab=Players' + (name ? '&search=' + encodeURIComponent(name) : '');

export const RosterManagement: React.FC = () => {
  const [teams, setTeams] = useState<Team[]>([]);
  const [players, setPlayers] = useState<Candidate[]>([]);
  const [selectedTeam, setSelectedTeam] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const seq = useRef(0);
  const load = useCallback(async () => {
    const request = ++seq.current;
    try {
      const [c, t] = await Promise.all([
        supabase.from('auction_candidates').select('id,name,photo_url,team_id,kind,price,last_round,auction_role,season1_runs,season1_wickets,captain').order('name'),
        supabase.from('teams').select('id,short_name,full_name').order('short_name'),
      ]);
      if (request !== seq.current) return;
      if (c.error || t.error) throw c.error || t.error;
      setPlayers(c.data || []); setTeams(t.data || []); setError('');
    } catch (e) {
      if (request === seq.current) setError((e as {message?: string})?.message || 'Unable to load auction roster');
    } finally { if (request === seq.current) setLoading(false); }
  }, []);
  useEffect(() => {
    void load();
    const channel = supabase.channel('admin-player-directory')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'auction_candidates' }, () => void load())
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'auction_state' }, () => void load()).subscribe();
    const interval = window.setInterval(() => void load(), 3000);
    return () => { ++seq.current; window.clearInterval(interval); void supabase.removeChannel(channel); };
  }, [load]);
  const squad = players.filter(p => assigned(p) && p.team_id === selectedTeam);
  const visible = (selectedTeam ? [...squad].sort((a,b) => rank[a.kind] - rank[b.kind] || a.name.localeCompare(b.name)) : players)
    .filter(p => p.name.toLowerCase().includes(search.trim().toLowerCase()));
  const teamName = (id: string | null) => teams.find(t => t.id === id)?.short_name || '—';
  const tabs = [{ id: null, label: 'All Players', count: players.length }, ...teams.map(t => ({ id: t.id, label: t.short_name, count: players.filter(p => assigned(p) && p.team_id === t.id).length }))];
  return <div className="max-w-6xl mx-auto p-4">
    <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
      <div><p className="text-ember text-xs font-bold tracking-widest">DPL LIVE / AUCTION ROSTER</p><h1 className="font-display text-3xl font-bold text-white mt-1">Player Directory</h1><p className="text-white/50 text-sm mt-1">Live auction registrations and official team selections. Manage player details in Auction Studio.</p></div>
      <Link to={manage()} className="px-4 py-2 bg-ember text-white rounded-lg font-semibold">Manage / register players ↗</Link>
    </div>
    <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-5">
      {[['Registered',players.length],['Owners',players.filter(p=>p.kind==='owner').length],['Retained',players.filter(p=>p.kind==='retained').length],['Sold',players.filter(p=>p.kind==='sold').length]].map(([label,count])=><div key={label} className="rounded-xl bg-white/5 border border-white/10 p-4"><p className="text-white/50 text-xs uppercase">{label}</p><strong className="text-2xl text-white">{loading?'—':count}</strong></div>)}
    </div>
    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 mb-5" aria-label="Player roster filters">
      {tabs.map(t=><button key={t.id || 'all'} aria-pressed={selectedTeam===t.id} onClick={()=>{setSelectedTeam(t.id);setSearch('');}} className={`py-3 rounded-xl border font-bold ${selectedTeam===t.id?'bg-ember/20 text-ember border-ember/50':'bg-white/5 text-white/60 border-white/10 hover:text-white'}`}>{t.label}<span className="block text-xs font-normal mt-1">{loading?'—':t.id?`${t.count}/10`:t.count}</span></button>)}
    </div>
    <div className="flex flex-wrap items-center justify-between gap-3 mb-4"><div><h2 className="text-white font-bold text-lg">{selectedTeam?`${teamName(selectedTeam)} squad`:'All auction players'}</h2><p className="text-white/50 text-xs">{selectedTeam?`${squad.length}/10 assigned · ${squad.filter(p=>p.kind==='owner').length}/1 owner · ${squad.filter(p=>p.kind==='retained').length}/1 retained · ${squad.filter(p=>p.kind==='sold').length}/8 purchased`:`${players.length} registered · ${players.filter(p=>p.kind==='candidate').length} awaiting selection`}</p></div><div className="flex gap-2"><input aria-label="Search players" placeholder="Search player name" value={search} onChange={e=>setSearch(e.target.value)} className="bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white min-w-0"/><button onClick={()=>void load()} className="px-3 py-2 rounded-lg border border-white/10 text-white/70">Refresh</button></div></div>
    {error && <p role="alert" className="text-red-400 mb-4">Could not refresh roster: {error}. Displayed data may be stale.</p>}
    {loading ? <p className="text-white/50">Loading auction players…</p> : !visible.length ? <div className="border border-dashed border-white/15 rounded-xl p-8 text-center text-white/50">{search?'No matching players.':selectedTeam?'No owner, retained or sold players assigned yet.':'No auction players registered yet.'}</div> : <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
      {visible.map(p=><article key={p.id} className="rounded-xl border border-white/10 bg-white/5 p-4 flex flex-col gap-3"><div className="flex gap-3 items-center"><div className="w-14 h-14 shrink-0 rounded-full bg-white/10 overflow-hidden flex items-center justify-center text-white/60 font-bold">{p.photo_url?<img src={p.photo_url} alt={p.name} className="w-full h-full object-cover"/>:p.name.trim().split(/\s+/).map(s=>s[0]).join('').slice(0,2).toUpperCase()}</div><div className="min-w-0"><h3 className="text-white font-semibold break-words">{p.name}</h3><p className="text-white/50 text-xs">{p.auction_role || 'All-rounder'}{p.captain?' · Captain':''}</p><p className="text-ember text-xs font-medium">{status(p)}{assigned(p)?` · ${teamName(p.team_id)}`:''}</p></div></div><div className="bg-black/20 rounded-lg p-3"><p className="text-white/50 text-xs mb-2">DPL SEASON 1 RECORD</p><div className="grid grid-cols-2 gap-2"><div><strong className="text-white text-lg">{p.season1_runs ?? '—'}</strong><p className="text-white/40 text-xs">Runs</p></div><div><strong className="text-white text-lg">{p.season1_wickets ?? '—'}</strong><p className="text-white/40 text-xs">Wickets</p></div></div></div><div className="flex justify-between items-center gap-2 mt-auto"><span className="text-white/60 text-xs">{assigned(p)?`${p.price.toLocaleString('en-IN')} PTS`:'Not assigned'}</span><Link to={manage(p.name)} className="text-ember text-xs font-semibold hover:underline">Edit / photo ↗</Link></div></article>)}
    </div>}
    <p className="mt-6 text-white/40 text-xs">This directory uses auction registrations, not manually entered scoring roster records. Updates refresh automatically.</p>
  </div>;
};
