import React, {useState} from 'react';
import type {MatchSnapshot} from '../hooks/useMatchState';
import './overTracker.css';

type Ball = {
  innings_id:string; over_number:number; event_type:string; batsman_scored_runs:number;
  bowler_id:string; dismissal_flag:boolean; runs_scored?:Record<string,number|string>;
};
type Over = {number:number; deliveries:Ball[]; legalCount:number; runs:number; wickets:number; bowler:string; total:number; lost:number};
const skip=new Set(['strike_swap','dead_ball','over_complete','innings_break','match_won','final_champion','fifty','hundred']);
const empty=(number:number):Over=>({number,deliveries:[],legalCount:0,runs:0,wickets:0,bowler:'',total:0,lost:0});
const runs=(b:Ball)=>Number(b.batsman_scored_runs||0)+Number(b.runs_scored?.extras||0);
function mark(b:Ball){
  const n=runs(b);
  if(b.event_type==='no_ball'&&b.dismissal_flag)return n+'NbW';
  if(b.event_type==='no_ball'&&b.runs_scored?.no_ball_choice==='#1')return 'Nb#1';
  if(b.dismissal_flag||b.event_type==='wicket')return n?'W+'+n:'W';
  switch(b.event_type){
    case 'wide':return n>1?n+'Wd':'Wd';
    case 'no_ball':return n>1?n+'Nb':'Nb';
    case 'bye':return n+'B';
    case 'leg_bye':return n+'Lb';
    case 'gully_chance':return 'G';
    case 'free_run':return '#1';
    default:return String(n);
  }
}

export function groupOvers(events:Ball[]){
  const groups=new Map<number,Over>();
  let wides=0,noBalls=0,byes=0,legByes=0,total=0,lost=0;
  for(const b of events){
    if(skip.has(b.event_type))continue;
    const n=b.over_number, row=groups.get(n)||empty(n);
    groups.set(n,row);
    const e=b.runs_scored||{};
    wides+=Number(e.wides??(b.event_type==='wide'?e.extras:0))||0;
    noBalls+=Number(e.no_balls??(b.event_type==='no_ball'?e.extras:0))||0;
    byes+=Number(e.byes||0);
    legByes+=Number(e.leg_byes||0);
    row.bowler=b.bowler_id;
    row.runs+=runs(b);
    total+=runs(b);
    if(b.dismissal_flag||b.event_type==='wicket'){row.wickets++;lost++;}
    row.total=total;row.lost=lost;
    row.deliveries.push(b);
    if(b.event_type!=='wide'&&b.event_type!=='no_ball')row.legalCount++;
  }
  return {groups,wides,noBalls,byes,legByes};
}

function Slots({over}:{over:Over}){
  const remaining=Math.max(0,6-over.legalCount);
  return <div className="ot-slots" aria-label="Deliveries in order">
    {over.deliveries.map((b,idx)=>
      <span key={idx} style={mark(b).length>3?{fontSize:'min(11px,3vw)'}:undefined} data-kind={b.dismissal_flag?'wicket':b.event_type}
        aria-label={'Delivery '+(idx+1)+', '+mark(b)}>{mark(b)}</span>)}
    {Array.from({length:remaining},(_,idx)=>
      <span key={'empty-'+idx} data-kind="empty" aria-label={'Ball '+(over.legalCount+idx+1)+' not bowled'}/>)}
  </div>;
}

export function ScorerOver({snapshot,complete}:{snapshot:MatchSnapshot;complete:boolean}){
  const innings=snapshot.innings[snapshot.innings.length-1];
  if(!innings||snapshot.match?.status!=='live'||innings.completed_at)return null;
  const number=Math.floor(innings.legal_balls/6)+(complete?0:1);
  const events=snapshot.ballByBall.filter(b=>b.innings_id===innings.id&&b.over_number===number);
  const over=groupOvers(events).groups.get(number)??empty(number);
  return <section className="scorer-over" aria-label="Current over summary">
    <div className="flex flex-wrap items-center gap-x-2 text-sm font-bold" aria-live="polite">
      <span className="text-amber-200">{complete?'Over complete':'Current over'} · {number}</span>
      <span>{over.runs} {over.runs===1?'run':'runs'} · {over.wickets} {over.wickets===1?'wicket':'wickets'}</span>
    </div>
    <Slots over={over}/>
  </section>;
}

type Props={snapshot:MatchSnapshot;teams:{id:string;short_name:string}[];names:Record<string,string>};
export function OverTracker({snapshot,teams,names}:Props){
  const [opened,setOpened]=useState(false);
  const [picked,setPicked]=useState('');
  const list=snapshot.innings;
  const last=list[list.length-1];
  if(!last)return null;
  const team=(i:any)=>teams.find(t=>t.id===i.batting_team_id)?.short_name||'Innings '+i.inning_number;
  const active=snapshot.match.status==='live'&&!last.completed_at;
  const summary=(i:any)=>groupOvers(snapshot.ballByBall.filter(b=>b.innings_id===i.id));
  const latest=summary(last);
  const number=Math.floor(last.legal_balls/6)+1;
  const current=latest.groups.get(number)||empty(number);
  const selected=list.find(i=>i.id===picked)||last;
  const history=selected===last?latest:summary(selected);
  const past=[...history.groups.values()].filter(o=>!active||selected.id!==last.id||o.number<number).reverse();
  const score=(o:Over)=>`Over ${o.number} · ${o.runs} ${o.runs===1?'run':'runs'} · ${o.wickets} ${o.wickets===1?'wicket':'wickets'}`;
  const extras=(i:any,g:ReturnType<typeof groupOvers>)=>{
    const other=Number(i.extras_total||0)-g.wides-g.noBalls-g.byes-g.legByes;
    return <div className="ot-extras">
      <strong>{team(i)} innings extras · {i.extras_total??0}</strong>
      <span>Wides {g.wides}</span><span>No-balls {g.noBalls}</span>
      {!!g.byes&&<span>Byes {g.byes}</span>}{!!g.legByes&&<span>Leg byes {g.legByes}</span>}
      {other>0&&<span>Other {other}</span>}
    </div>;
  };
  return <section className="ot-panel" aria-label="Over tracker">
    <div className="ot-head">
      {active?<div>
        <div className="ot-caption">Current over · {team(last)}</div>
        <strong>{score(current)}</strong>
      </div>:<strong>Over history</strong>}
      <button type="button" aria-expanded={opened} onClick={()=>{setOpened(!opened);setPicked('');}}>Overs {opened?'▴':'▾'}</button>
    </div>
    {active&&<><Slots over={current}/>{extras(last,latest)}</>}
    {opened&&<div className="ot-history">
      <div className="ot-tabs">{list.map(i=><button type="button" key={i.id} aria-pressed={i.id===selected.id}
        onClick={()=>setPicked(i.id)}>{team(i)} · Innings {i.inning_number}</button>)}</div>
      {(!active||selected!==last)&&extras(selected,history)}
      {!past.length&&<p>No past overs yet.</p>}
      <div className="ot-scroll">
        {past.map(o=><div className="ot-row" key={o.number}>
          <div className="ot-head"><strong>{score(o)}</strong><b>{o.total}/{o.lost}</b></div>
          <div className="ot-bowler">{names[o.bowler]||'Bowler'}{o.legalCount<6?' · '+o.legalCount+'/6 balls':''}</div>
          <Slots over={o}/>
        </div>)}
      </div>
    </div>}
  </section>;
}
