import React,{useEffect,useState} from 'react';
import {supabase} from '../../hooks/useSupabase';
import './qualification.css';

type Team={team_id:string;points:number;nrr:number;won:number;matches_played:number;team:{short_name:string;logo_url:string}};
type Match={match_number:number;status:string;match_teams:{team_id:string}[]};
type Data={p:Team[];m:Match[];c:{win:number;loss:number;tie:number;no_result:number}};
type Path={points:number[];outcomes:number[]};
const name=(t:Team)=>t.team.short_name;
const join=(items:string[])=>items.length<2?items.join(''):items.slice(0,-1).join(', ')+' and '+items[items.length-1];

export function scenarios({p,m,c}:Data){
  const teams=[...p].sort((a,b)=>b.points-a.points||b.nrr-a.nrr||b.won-a.won);
  const games=m.filter(x=>x.status!=='completed').sort((a,b)=>a.match_number-b.match_number).map(x=>({
    number:x.match_number,ids:x.match_teams.map(t=>teams.findIndex(r=>r.team_id===t.team_id))
  }));
  const options=[[c.win,c.loss],[c.loss,c.win],[c.tie,c.tie]];
  if(c.no_result!==c.tie)options.push([c.no_result,c.no_result]);
  const paths:Path[]=[];
  function visit(points:number[],outcomes:number[]){
    const game=games[outcomes.length];
    if(!game){paths.push({points,outcomes});return;}
    options.forEach((pair,k)=>{
      const next=points.slice();
      game.ids.forEach((id,j)=>next[id]+=Number(pair[j]));
      visit(next,[...outcomes,k]);
    });
  }
  visit(teams.map(t=>Number(t.points)),[]);
  // A tie matters only when the group of teams on equal points crosses second place.
  function rank(path:Path,i:number){
    const above=path.points.filter(v=>v>path.points[i]).length;
    const equalOrAbove=path.points.filter(v=>v>=path.points[i]).length;
    return above>=2?'out':equalOrAbove<=2?'in':'tie';
  }
  function describe(i:number,subset:Path[]){
    if(!games.length){
      const t=teams[i];
      const tied=teams.filter(x=>+x.points===+t.points&&+x.nrr===+t.nrr&&x.won===t.won);
      if(tied.includes(teams[1])&&tied.includes(teams[2]))return 'Ranking pending';
      return i<2?'Qualifier 1':'Eliminator';
    }
    const states=new Set(subset.map(s=>rank(s,i)));
    if(states.size===1&&states.has('in'))return 'Top 2 secured';
    if(states.size===1&&states.has('out'))return 'Eliminator';
    if(!states.has('in'))return 'NRR needed';
    return 'Top 2 possible';
  }
  function route(i:number){
    const own=games.flatMap((g,k)=>g.ids.includes(i)?[k]:[]);
    const targets=own.map(k=>name(teams[games[k].ids.find(j=>j!==i)!]));
    const best=paths.filter(s=>own.every(k=>games[k].ids[s.outcomes[k]]===i));
    const max=best[0].points[i];
    const status=describe(i,paths);
    const goal=own.length?'Beat '+join(targets)+' to finish on '+max+' points. ':'';
    const advice=()=>{
      if(!games.length)return status==='Ranking pending'?'Level on points, NRR and wins. Awaiting the official ranking.':
        'Finished '+['first','second','third','fourth'][i]+' in the league.';
      if(status==='Top 2 secured')return 'Already through to Qualifier 1, regardless of the remaining results.';
      if(status==='Eliminator')return 'A top-two finish is out of reach. This team will play in the Eliminator.';
      if(own.length===1){
        const k=own[0];
        if(paths.filter(s=>s.outcomes[k]>=2).every(s=>rank(s,i)==='in'))
          return 'A win, tie or no result against '+targets[0]+' secures a top-two place.';
      }
      if(best.every(s=>rank(s,i)==='in'))return goal+'That guarantees a top-two finish, regardless of other results.';
      const risky=best.filter(s=>rank(s,i)!=='in');
      const condition=(s:Path)=>join(games.flatMap((g,k)=>{
        if(own.includes(k))return [];
        const [a,b]=g.ids.map(j=>name(teams[j]));
        return [s.outcomes[k]===0?a+' beat '+b:s.outcomes[k]===1?b+' beat '+a:'Match '+g.number+' ends level or without a result'];
      }));
      if(risky.length===1&&condition(risky[0])&&rank(risky[0],i)==='tie'){
        const rivals=teams.filter((_,j)=>j!==i&&risky[0].points[j]===max).map(name);
        return goal+'If '+condition(risky[0])+', '+join([name(teams[i]),...rivals])+' finish level on points. NRR decides the top two. Otherwise, a top-two spot is secure.';
      }
      if(best.every(s=>rank(s,i)==='tie'))return goal+'The last Qualifier 1 place depends on NRR among teams level on points.';
      const safe=best.find(s=>rank(s,i)==='in');
      if(safe)return goal+'One way to secure a top-two finish is if '+condition(safe)+'.';
      return goal+'Other results and NRR must also go your way. Try the remaining fixtures below.';
    };
    return {status,advice:advice(),max};
  }
  return {teams,games,paths,describe,route,options};
}

export function Roads({data}:{data:Data}){
  const {teams,games,paths,describe,route,options}=scenarios(data);
  const [picks,setPicks]=useState<Record<number,number>>({});
  const filtered=paths.filter(s=>games.every((g,k)=>picks[g.number]==null||picks[g.number]<0||s.outcomes[k]===picks[g.number]));
  return <section className="standings-road q71">
    <h2>Road to Playoffs</h2>
    <p>Top two play Qualifier 1. Third and fourth play the Eliminator. Teams level on points are ranked by net run rate (NRR), then wins.</p>
    <div className="q71-grid">
      {teams.map((t,i)=>{
        const r=route(i);
        return <article key={t.team_id}>
          <div className="q71-title"><img src={t.team.logo_url} alt=""/><strong>{name(t)}</strong><span data-safe={r.status==='Top 2 secured'||r.status==='Qualifier 1'}>{r.status}</span></div>
          <small>{t.points} pts {games.length>0&&' · Max '+r.max+' pts'} · NRR {Number(t.nrr).toFixed(3)}</small>
          <p>{r.advice}</p>
        </article>;
      })}
    </div>
    {!!games.length&&<details>
      <summary>Try different match results</summary>
      <p>Pick winners to see what changes. This preview leaves official scores untouched and does not predict future NRR.</p>
      {games.map(g=><label key={g.number}>Match {g.number} · {g.ids.map(j=>name(teams[j])).join(' vs ')}
        <select value={picks[g.number]??-1} onChange={e=>setPicks({...picks,[g.number]:Number(e.target.value)})}>
          <option value={-1}>Any result</option>
          {g.ids.map((j,k)=><option key={j} value={k}>{name(teams[j])} win</option>)}
          <option value={2}>{options.length===3?'Tie / No result':'Tie'}</option>
          {options.length===4&&<option value={3}>No result</option>}
        </select>
      </label>)}
      <div aria-live="polite">{teams.map((t,i)=>{
        const pts=filtered.map(s=>s.points[i]),lo=Math.min(...pts),hi=Math.max(...pts);
        return <div key={t.team_id} className="q71-row"><b>{name(t)}</b><span>{lo===hi?lo:lo+'–'+hi} pts</span><strong>{describe(i,filtered)}</strong></div>;
      })}</div>
      <button type="button" onClick={()=>setPicks({})}>Clear predictions</button>
    </details>}
  </section>;
}

export function Qualification(){
  const [data,setData]=useState<Data|null>(null);
  const [error,setError]=useState('');
  useEffect(()=>{
    let alive=true,timer:ReturnType<typeof setTimeout>;
    async function load(){
      try{
        const [p,m,t]=await Promise.all([
          supabase.from('points_table').select('team_id,points,nrr,won,matches_played,team:teams(short_name,logo_url)'),
          supabase.from('matches').select('match_number,status,match_teams(team_id)').eq('match_type','league'),
          supabase.from('tournaments').select('points_config').limit(1).single()
        ]);
        if(p.error||m.error||t.error)throw Error('Unable to refresh playoff scenarios.');
        const next={p:p.data,m:m.data,c:t.data.points_config} as unknown as Data;
        if(next.p.length!==4||next.m.length!==6||next.m.some(g=>g.match_teams.length!==2||
          new Set(g.match_teams.map(x=>x.team_id)).size!==2||g.match_teams.some(x=>!next.p.some(r=>r.team_id===x.team_id)))||
          next.p.some(r=>!r.team||r.matches_played!==next.m.filter(g=>g.status==='completed'&&g.match_teams.some(x=>x.team_id===r.team_id)).length))
          throw Error('Waiting for the league standings to update…');
        if(alive){setData(next);setError('');}
      }catch(e){if(alive)setError((e as Error).message);}
      finally{if(alive)timer=setTimeout(load,10000);}
    }
    void load();return()=>{alive=false;clearTimeout(timer);};
  },[]);
  if(error)return <p role="status">{error}</p>;
  return data?<Roads key={data.m.filter(g=>g.status==='completed').map(g=>g.match_number).sort().join('-')} data={data}/>:null;
}
