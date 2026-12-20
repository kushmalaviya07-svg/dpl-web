import React, {useState} from 'react';
import {ScoreDialog} from './ScoreDialog';

type Candidate={id:string;name:string;kind:string;team_id:string|null;player_id:string|null};
export type FinalSetup={
  matchId:string;winner:string;decision:string;
  finalists:string[];candidates:Candidate[];
};
export type Swap={out_id:string;in_id:string};

export function FinalLineups({setup,teams,busy,close,start}:{
  setup:FinalSetup;teams:{id:string;short_name:string}[];busy:boolean;
  close:()=>void;start:(swaps:Swap[])=>void;
}){
  const [choices,setChoices]=useState<Record<string,string>>({});
  const {finalists,candidates,winner,decision}=setup;
  const teamName=(id:string)=>teams.find(t=>t.id===id)?.short_name||'DPL';
  const assigned=(p:Candidate)=>['owner','retained','sold'].includes(p.kind);
  const sides=finalists.map(id=>({id,players:candidates.filter(p=>p.team_id===id&&assigned(p))}));
  const pool=candidates.filter(p=>p.team_id
    ? !finalists.includes(p.team_id)&&assigned(p)&&p.player_id
    : p.kind==='candidate');
  const swaps=Object.entries(choices).filter(([,id])=>id).map(([out_id,in_id])=>({out_id,in_id}));
  const summary=swaps.map(r=>{
    const out=candidates.find(p=>p.id===r.out_id)!;
    return teamName(out.team_id!)+' · '+out.name+' → '+pool.find(p=>p.id===r.in_id)?.name;
  });
  const check=()=>{
    if(busy)return;
    const message=summary.length?summary.join('\n'):'Both teams keep their original playing 10.';
    if(window.confirm(message+'\n\nStart the final with these lineups?'))start(swaps);
  };
  return <ScoreDialog label="Final lineups" onClose={()=>{if(!busy)close()}}>
    <header>
      <h2 className="text-xl font-bold text-amber-200">Final lineups</h2>
      <p className="text-sm">{teamName(winner)} won the toss and will {decision==='bat_first'?'bat':'bowl'} first.</p>
      <p className="text-sm text-white/70 mt-1">Optional replacements for this match only. Keep each player or choose a guest from another DPL team or the reserve pool.</p>
    </header>
    <div className="score-fields">
      {sides.map(({id,players})=><section className="min-w-0 rounded-xl bg-white/5 p-3" key={id}>
        <h3 className="font-bold text-lime-300">{teamName(id)} · Playing 10</h3>
        {players.map(p=><label key={p.id} className="block my-2 text-sm">
          {p.name}
          <select disabled={busy} value={choices[p.id]||''}
            aria-label={'Replacement for '+p.name+' · '+teamName(id)}
            className="block w-full rounded-lg border border-white/20 bg-slate-900 p-2 mt-1 text-white"
            onChange={e=>setChoices({...choices,[p.id]:e.target.value})}>
            <option value="">Keep {p.name}</option>
            {pool.map(g=><option key={g.id} value={g.id}
              disabled={swaps.some(r=>r.in_id===g.id&&r.out_id!==p.id)}>
              {g.name} · {g.team_id?teamName(g.team_id):'Reserve'}
            </option>)}
          </select>
        </label>)}
      </section>)}
    </div>
    <footer className="flex items-center gap-2 flex-wrap">
      <button type="button" disabled={busy} onClick={close}>Cancel</button>
      <button type="button" disabled={busy} onClick={check} className="rounded-lg bg-lime-300 text-black font-bold">
        {busy?'Starting…':swaps.length?'Start final · '+swaps.length+' change'+(swaps.length===1?'':'s'):'Start final unchanged'}
      </button>
    </footer>
  </ScoreDialog>
}
