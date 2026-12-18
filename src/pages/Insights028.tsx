import {PlayerLegends043} from '../components/legends/PlayerLegends';
import {ExportButton} from "../components/next/VisualExport";
import React,{useEffect,useState} from 'react';
import {Link,useParams} from 'react-router-dom';
import {Header,Footer} from '../components/Layout';
import {supabase} from '../hooks/useSupabase';
import {useAuth} from '../hooks/useAuth';
const box='bg-graphite/50 border border-white/10 rounded-xl p-4';
function Shell({title,children}:{title:string;children:React.ReactNode}){return <div className="dpl-public elite-page"><Header/><main className="dpl-section dpl-match-page"><h1>{title}</h1>{children}</main><Footer/></div>}
function useData(load:()=>Promise<any>,key:string){const [data,D]=useState<any>(null),[error,E]=useState('');useEffect(()=>{let alive=true;const refresh=async()=>{try{const d=await load();if(alive){D(d);E('')}}catch(e:any){if(alive)E(e.message||String(e))}};D(null);void refresh();const i=setInterval(refresh,10000);return()=>{alive=false;clearInterval(i)}},[key]);return {data,error};}
async function get(q:any){const {data,error}=await q;if(error)throw error;return data;}
const number=(n:any)=>Number(n||0);
export function AuctionHistory028(){const {data,error}=useData(async()=>{const [players,teams,bids]=await Promise.all([get(supabase.from('auction_candidates').select('id,name,photo_url,team_id,price,kind,player_id').eq('kind','sold')),get(supabase.from('teams').select('id,short_name,logo_url')),get(supabase.from('auction_bids').select('candidate_id,created_at,active,price,team_id').order('created_at',{ascending:false}))]);const lastBid=(p:any)=>bids.find((b:any)=>b.candidate_id===p.id&&b.active&&b.team_id===p.team_id&&b.price===p.price)?.created_at||'';players.sort((a:any,b:any)=>lastBid(b).localeCompare(lastBid(a))||a.name.localeCompare(b.name));return {players,teams,bids}},'history');return <Shell title="Auction sold history">{error&&<p role="alert">{error}</p>}{!data&&!error&&<p>Loading…</p>}{data&&<><p>{data.players.length} purchases</p>{data.players.map((p:any)=><div className={box+' flex gap-4 items-center my-2'} key={p.id}>{p.photo_url&&<img className="w-14 h-14 rounded-full object-cover" src={p.photo_url} alt=""/>}<Link to={'/player/'+(p.player_id||'auction-'+p.id)}>{p.name}</Link><strong className="ml-auto">{data.teams.find((t:any)=>t.id===p.team_id)?.short_name} · {number(p.price).toLocaleString('en-IN')} PTS</strong></div>)}</>}</Shell>}
export function Profile028(){const {id}=useParams();const {data,error}=useData(async()=>{if(!id)return null;const auction=id.startsWith('auction-');const c=await get(supabase.from('auction_candidates').select('*').eq(auction?'id':'player_id',auction?id.slice(8):id).maybeSingle());const pid=auction?c?.player_id:id;const [p,b,w,teams,matches,runouts,fielding,events,lineups]=await Promise.all([pid?get(supabase.from('players').select('*').eq('id',pid).maybeSingle()):null,pid?get(supabase.from('batting').select('*,innings(match_id)').eq('player_id',pid)):[],pid?get(supabase.from('bowling').select('*,innings(match_id)').eq('bowler_id',pid)):[],get(supabase.from('teams').select('id,short_name')),get(supabase.from('matches').select('id,match_number,status,match_type,winner,player_of_match,tournament_id')),pid?get(supabase.from('ball_by_ball').select('id').eq('fielder_involved',pid).eq('dismissal_type','run_out')):[],pid?get(supabase.from('ball_by_ball').select('innings_id,dismissal_flag,dismissal_type,runs_scored,innings(match_id)').eq('fielder_involved',pid).eq('dismissal_flag',true)):[],pid?get(supabase.from('ball_by_ball').select('innings_id,event_type,dismissal_flag,dismissal_type,innings(match_id)').eq('bowler_id',pid).not('event_type','in','(strike_swap,dead_ball)').order('created_at')):[],pid?get(supabase.from('match_teams').select('match_id,team_id,playing_9')):[]]);return {c,p,b,w,teams,matches,runouts,fielding,events,lineups}},id||'');const d=data;const sum=(a:any[],k:string)=>a.reduce((n,x)=>n+number(x[k]),0);return <Shell title={d?.c?.name||d?.p?.full_name||'Player profile'}>{error&&<p>{error}</p>}{d&&<>{!d.c&&!d.p?<p>Player not found.</p>:<><div className={box}>{(d.c?.photo_url||d.p?.photo_url)&&<img src={d.c?.photo_url||d.p?.photo_url} alt="" className="w-32 h-32 rounded-full object-cover"/>}<p>{d.teams.find((t:any)=>t.id===d.c?.team_id)?.short_name||'Unassigned'} · {d.c?.auction_role||d.p?.role}</p><p>Auction: {d.c?.kind||'—'} · {number(d.c?.price).toLocaleString('en-IN')} PTS</p><p>Season 1: {d.c?.season1_runs??'—'} runs · {d.c?.season1_wickets??'—'} wickets</p></div><div className="ne-panel"><h2>Collectible player card</h2><ExportButton visual={{title:"DPL player card",name:d.c?.name||d.p?.full_name||"Player",photo:d.c?.photo_url||d.p?.photo_url,subtitle:d.teams.find((t:any)=>t.id===d.c?.team_id)?.short_name||"Unassigned",figures:[{label:"Season 2 runs",value:sum(d.b,"runs")},{label:"Season 2 wickets",value:sum(d.w,"wickets")},{label:"Auction points",value:number(d.c?.price).toLocaleString("en-IN")}],filename:"DPL-Player-Card"}}/></div><div className={box+' my-3'}><h2>Season 2</h2><p>{sum(d.b,'runs')} runs · {sum(d.w,'wickets')} wickets · {Math.max(0,...d.b.map((b:any)=>number(b.runs)))} best score</p><p>Strike rate: {sum(d.b,'balls')?(100*sum(d.b,'runs')/sum(d.b,'balls')).toFixed(2):'—'} · Economy: {sum(d.w,'legal_balls')?(6*sum(d.w,'runs_conceded')/sum(d.w,'legal_balls')).toFixed(2):'—'}</p><p>Run-outs effected: {d.runouts.length}</p></div><PlayerLegends043 data={d}/><div className={box}><h2>Match history</h2>{Array.from(new Set<string>([...d.b,...d.w].map(x=>x.innings?.match_id).filter(Boolean))).map(mid=><p key={mid}><Link to={'/live/'+mid}>Match {d.matches.find((m:any)=>m.id===mid)?.match_number}</Link> · {sum(d.b.filter((x:any)=>x.innings?.match_id===mid),'runs')} runs · {sum(d.w.filter((x:any)=>x.innings?.match_id===mid),'wickets')} wickets</p>)}</div></>}</>}</Shell>}
export function MVP028(){
 const {data,error}=useData(async()=>{
  const [batting,bowling,fielding,players,matches,innings]=await Promise.all([
   get(supabase.from('batting').select('player_id,runs,fours,sixes,innings_id')),
   get(supabase.from('bowling').select('bowler_id,wickets,maidens,innings_id')),
   get(supabase.from('ball_by_ball').select('innings_id,fielder_involved,dismissal_flag,dismissal_type,runs_scored').eq('dismissal_flag',true)),
   get(supabase.from('players').select('id,full_name')),
   get(supabase.from('matches').select('id').eq('status','completed')),
   get(supabase.from('innings').select('id,match_id'))
  ]);
  const completedMatches=new Set(matches.map((m:any)=>m.id));
  const valid=new Set(innings.filter((x:any)=>completedMatches.has(x.match_id)).map((x:any)=>x.id));
  const scores=new Map<string,number>();
  const add=(id:string|null,points:number)=>{if(id&&points>0)scores.set(id,(scores.get(id)||0)+points)};
  for(const x of batting){
   if(!x.player_id||!valid.has(x.innings_id))continue;
   const runs=number(x.runs),fours=number(x.fours),sixes=number(x.sixes);
   const milestone=runs>=100?40:runs>=50?20:0;
   add(x.player_id,runs+fours+(2*sixes)+milestone);
  }
  for(const x of bowling){
   if(!x.bowler_id||!valid.has(x.innings_id))continue;
   add(x.bowler_id,25*number(x.wickets)+10*number(x.maidens));
  }
  for(const x of fielding){
   if(!x.fielder_involved||!x.dismissal_flag||!valid.has(x.innings_id))continue;
   const kind=x.runs_scored?.fielding_award_type;
   const points=x.dismissal_type==='run_out'||kind==='catch'||kind==='stumping'?10:0;
   add(x.fielder_involved,points);
  }
  return [...scores].filter(x=>x[1]>0).sort((a,b)=>b[1]-a[1]).slice(0,5).map(([id,score])=>({id,score,name:players.find((x:any)=>x.id===id)?.full_name}));
 },'mvp');
 return <div className={box+' my-4'}>
  <h2 className="font-bold">Tournament MVP · top 5</h2>
  <p className="text-white/60 text-sm">Completed matches · Batting + bowling + fielding contributions</p>
  {error&&<p>{error}</p>}
  {data?.map((p:any,i:number)=><p key={p.id} className="py-2">{i+1}. <Link to={'/player/'+p.id}>{p.name}</Link> · {p.score} points</p>)}
  {data?.length===0&&<p>No completed-match points yet.</p>}
 </div>
}
export function Control028(){const {user,loading}=useAuth();const [admin,A]=useState(false);const [msg,M]=useState('');const [matches,SM]=useState<any[]>([]);const [players,SP]=useState<any[]>([]);const [mid,MI]=useState(''),[pid,PI]=useState('');const [logs,L]=useState<any[]>([]);useEffect(()=>{if(!user){A(false);return;}let active=true;void supabase.rpc('is_admin').then(async r=>{if(!active)return;A(r.data===true);if(r.data!==true)return;try{const [m,p,l]=await Promise.all([get(supabase.from('matches').select('id,match_number,player_of_match,match_teams(playing_9)').eq('status','completed')),get(supabase.from('players').select('id,full_name')),get(supabase.from('dpl028_corrections').select('id,action,payload_json,created_at').in('action',['dpl028_score_correction','dpl028_bid_undo']).order('created_at',{ascending:false}).limit(100))]);if(active){SM(m);SP(p);L(l)}}catch(e:any){M(e.message)}});return()=>{active=false}},[user?.id]);return <Shell title="Tournament control tools">{loading?'Checking session…':!admin?<p>Administrator sign-in required.</p>:<><div className={box}><h2>Player of the match override</h2><select className="bg-slate-800 p-2" value={mid} onChange={e=>{MI(e.target.value);PI(matches.find(m=>m.id===e.target.value)?.player_of_match||'')}}><option value="">Select completed match</option>{matches.map(m=><option key={m.id} value={m.id}>Match {m.match_number}</option>)}</select><select className="bg-slate-800 p-2" value={pid} onChange={e=>PI(e.target.value)}><option value="">Choose player</option>{players.filter(p=>matches.find(m=>m.id===mid)?.match_teams?.some((mt:any)=>Array.isArray(mt.playing_9)&&mt.playing_9.includes(p.id))).map(p=><option key={p.id} value={p.id}>{p.full_name}</option>)}</select><button disabled={!mid||!pid} className="bg-lime-300 text-black p-2 rounded" onClick={async()=>{if(!mid||!pid||!window.confirm("Publish this Man of the Match on the homepage?"))return;const {error}=await supabase.rpc('dpl028_set_pom',{mid,pid});M(error?.message||'Award saved');if(!error)SM(old=>old.map(m=>m.id===mid?{...m,player_of_match:pid}:m))}}>Confirm & publish award</button></div><p role="status">{msg}</p><div className={box+' my-3'}><h2>Correction &amp; bid undo history</h2>{logs.map(l=><details key={l.id}><summary>{new Date(l.created_at).toLocaleString()} · {l.action}</summary><pre className="whitespace-pre-wrap text-xs">{JSON.stringify(l.payload_json,null,2)}</pre></details>)}{!logs.length&&<p>No recorded corrections.</p>}</div><div className={box}><h2>Protected backup</h2><p>Use the included SQL Editor backup and rehearsal scripts. Restore is deliberately not exposed to the browser.</p></div></>}</Shell>}
