import React,{useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import {Header,Footer} from '../components/Layout';
import {supabase} from '../hooks/useSupabase';
export function TournamentHistory(){
 const [matches,setMatches]=useState<any[]>([]);const [teams,setTeams]=useState<any[]>([]);const [busy,setBusy]=useState(true);const [error,setError]=useState('');
 useEffect(()=>{let alive=true;const load=async()=>{try{
  const [m,t]=await Promise.all([supabase.from('matches').select('id,match_number,match_type,status,date,time,venue,result,winner,match_teams(team_id)').order('match_number',{ascending:false}),supabase.from('teams').select('id,short_name,logo_url')]);
  if(m.error)throw m.error;if(t.error)throw t.error;if(alive){setMatches(m.data||[]);setTeams(t.data||[]);setError('')}
 }catch(e:any){if(alive)setError(e.message||'Unable to load tournament history')}finally{if(alive)setBusy(false)}};
 void load();const channel=supabase.channel('dpl-history').on('postgres_changes',{event:'*',schema:'public',table:'matches'},()=>void load()).subscribe();const timer=window.setInterval(()=>void load(),15000);
 return()=>{alive=false;window.clearInterval(timer);void supabase.removeChannel(channel)};
 },[]);
 const completed=matches.filter(m=>m.status==='completed');const live=matches.filter(m=>m.status==='live');const upcoming=matches.filter(m=>m.status==='upcoming');
 const team=(id:string)=>teams.find(t=>t.id===id);
 const sides=(m:any)=>(m.match_teams||[]).map((x:any)=>team(x.team_id)).filter(Boolean);
 const card=(m:any)=>{const pair=sides(m);const winner=team(m.winner);return <article className="dpl-history-match" key={m.id}>
  <div className="dpl-history-meta"><span>MATCH {m.match_number} · {(m.match_type||'league').replaceAll('_',' ').toUpperCase()}</span><span>{m.date||'Date TBA'} {m.time?m.time.slice(0,5)+' IST':''}</span></div>
  <div className="dpl-history-teams">{pair.length?pair.map((t:any)=><div key={t.id}>{t.logo_url&&<img src={t.logo_url} alt=""/>}<b>{t.short_name}</b>{m.status==='completed'&&m.winner===t.id&&<small>WINNER</small>}</div>):<b>Teams to be confirmed</b>}<span>VS</span><div className="dpl-history-result"><b>{m.status==='completed'?(winner?.short_name||'Result recorded'):m.status==='live'?'LIVE NOW':'UPCOMING'}</b><small>{m.result||m.venue||'DPL Season 2'}</small></div></div>
  <Link to={m.status==='live'?'/live/'+m.id:'/matches'}>{m.status==='live'?'Open live score ↗':'View match centre ↗'}</Link>
 </article>};
 return <div className="dpl-public elite-page"><Header/><main className="dpl-section dpl-match-page dpl-history">
  <p className="dpl-kicker">DPL SEASON 02 / ARCHIVE</p><h1>Tournament history.</h1><p className="dpl-history-intro">Every fixture. Every result. The story of the season, preserved.</p>
  <div className="dpl-history-stats"><article><b>{matches.length}</b><span>Total matches</span></article><article><b>{completed.length}</b><span>Completed</span></article><article><b>{live.length}</b><span>Live now</span></article><article><b>{upcoming.length}</b><span>Upcoming</span></article></div>
  {error&&<p role="alert">{error}</p>}{busy&&<p>Loading tournament records…</p>}
  <section className="dpl-history-section"><h2>Completed matches</h2>{completed.length?completed.map(card):<p className="dpl-history-empty">Completed match results will appear here.</p>}</section>
  {live.length>0&&<section className="dpl-history-section"><h2>Live now</h2>{live.map(card)}</section>}
  <section className="dpl-history-section"><h2>Upcoming fixtures</h2>{upcoming.length?upcoming.slice().reverse().map(card):<p className="dpl-history-empty">No upcoming fixtures.</p>}</section>
  <Link className="dpl-history-back" to="/leaders">Explore season statistics ↗</Link>
 </main><Footer/></div>
}
