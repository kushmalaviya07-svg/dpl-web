import React,{useCallback,useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import {ArrowUpRight,Trophy,Medal,Flame,ChartNoAxesCombined,Radio} from 'lucide-react';
import {supabase} from '../../hooks/useSupabase';
type Standing={team_id:string;matches_played:number;won:number;lost:number;points:number;nrr:number;team?:{short_name:string;logo_url:string|null}|{short_name:string;logo_url:string|null}[]};
export function HomeSeasonHub(){
 const [rows,setRows]=useState<Standing[]>([]);const [stats,setStats]=useState<any>(null);const [loading,setLoading]=useState(true);const [error,setError]=useState('');
 const load=useCallback(async()=>{try{
  const [table,tournaments]=await Promise.all([supabase.from('points_table').select('team_id,matches_played,won,lost,points,nrr,team:teams(short_name,logo_url)').order('points',{ascending:false}).order('nrr',{ascending:false}),supabase.from('tournaments').select('id').limit(1)]);
  if(table.error)throw table.error;setRows(table.data||[]);
  if(tournaments.data?.[0]){const s=await supabase.rpc('rpc_get_season_stats',{p_tournament_id:tournaments.data[0].id});if(!s.error)setStats(s.data);}
  setError('');
 }catch(e){setError((e as Error).message||'Unable to load tournament hub');}finally{setLoading(false);}},[]);
 useEffect(()=>{void load();const timer=window.setInterval(()=>void load(),15000);const ch=supabase.channel('home-season-hub').on('postgres_changes',{event:'*',schema:'public',table:'points_table'},()=>void load()).subscribe();return()=>{window.clearInterval(timer);void supabase.removeChannel(ch)}},[load]);
 const orange=stats?.most_runs?.[0],purple=stats?.most_wickets?.[0];
 return <section className="dpl-home-hub" aria-label="DPL season hub">
  <div className="dpl-home-hub-head"><div><p className="ne-eyebrow">DPL SEASON 02 / TOURNAMENT TRACKER</p><h2>The race for the crown.</h2><p>Live standings, player leaders and the road to the final.</p></div><Link to="/points">FULL POINTS TABLE <ArrowUpRight size={17}/></Link></div>
  <div className="dpl-home-hub-grid">
   <article className="dpl-home-panel dpl-home-standings"><div className="dpl-home-panel-title"><span><Trophy size={18}/> CHAMPIONSHIP TABLE</span><Link to="/points">View all ↗</Link></div>
    {loading?<p className="dpl-home-muted">Loading standings…</p>:error?<p className="dpl-home-muted">Standings temporarily unavailable.</p>:rows.length?<div className="dpl-home-table-wrap"><table><thead><tr><th>#</th><th>TEAM</th><th>MP</th><th>W</th><th>PTS</th><th>NRR</th></tr></thead><tbody>{rows.slice(0,4).map((r,i)=>{const team=Array.isArray(r.team)?r.team[0]:r.team;return <tr key={r.team_id}><td><b className={i<2?'top':''}>{i+1}</b></td><td><span className="dpl-home-team">{team?.logo_url&&<img src={team.logo_url} alt=""/>}{team?.short_name||'Team'}</span></td><td>{r.matches_played}</td><td>{r.won}</td><td className="pts">{r.points}</td><td>{Number(r.nrr||0).toFixed(3)}</td></tr>})}</tbody></table></div>:<p className="dpl-home-muted">Standings will appear when the league table is initialized.</p>}
    <p className="dpl-home-footnote">Top two positions are highlighted · updates automatically</p>
   </article>
   <article className="dpl-home-panel dpl-home-leaders"><div className="dpl-home-panel-title"><span><Medal size={18}/> PLAYER SPOTLIGHT</span><Link to="/leaders">All stats ↗</Link></div>
    <div className="dpl-home-cap orange"><span><Flame size={17}/> ORANGE CAP · MOST RUNS</span><b>{orange?.full_name||'Awaiting match data'}</b><small>{orange?orange.runs+' runs':'Season leader appears after scoring'}</small></div>
    <div className="dpl-home-cap purple"><span><Trophy size={17}/> PURPLE CAP · MOST WICKETS</span><b>{purple?.full_name||'Awaiting match data'}</b><small>{purple?purple.wickets+' wickets':'Season leader appears after scoring'}</small></div>
    <Link className="dpl-home-stats-link" to="/leaders">EXPLORE SEASON STATISTICS <ArrowUpRight size={17}/></Link>
   </article>
  </div>
  <div className="dpl-home-finale"><div><p className="ne-eyebrow">THE LAST BATTLE / THE BIGGEST PRIZE</p><h3>One game. One legacy.</h3><p>Follow the finalists and witness the DPL Season 2 champion reveal.</p></div><Link to="/finale"><Trophy size={18}/> GRAND FINALE <ArrowUpRight size={17}/></Link></div>
 </section>
}
