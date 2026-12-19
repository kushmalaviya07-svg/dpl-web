import React, {useState} from 'react';
import type {MatchSnapshot} from '../hooks/useMatchState';
import './overTracker.css';

type Ball = {
  innings_id:string; over_number:number; event_type:string; batsman_scored_runs:number;
  bowler_id:string; dismissal_flag:boolean; runs_scored?:Record<string,number>;
};
type Over = {number:number; balls:Ball[]; extraBalls:string[]; runs:number; wickets:number; bowler:string; total:number; lost:number};
const skip=new Set(['strike_swap','dead_ball','over_complete','innings_break','match_won','final_champion','fifty','hundred']);
const empty=(number:number):Over=>({number,balls:[],extraBalls:[],runs:0,wickets:0,bowler:'',total:0,lost:0});
const runs=(b:Ball)=>Number(b.batsman_scored_runs||0)+Number(b.runs_scored?.extras||0);
function mark(b:Ball){
  const n=runs(b);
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
    if(b.event_type==='wide'||b.event_type==='no_ball'){
      row.extraBalls.push('Before ball '+(row.balls.length+1)+' · '+mark(b));
    }else row.balls.push(b);
  }
  return {groups,wides,noBalls,byes,legByes};
}

function Slots({over}:{over:Over}){
  return <>
    <div className="ot-slots">
      {Array.from({length:6},(_,idx)=>{
        const b=over.balls[idx];
        return <span key={idx} data-kind={b?(b.dismissal_flag?'wicket':b.event_type):'empty'}
          aria-label={'Ball '+(idx+1)+', '+(b?mark(b):'not bowled')}>{b?mark(b):''}</span>;
      })}
    </div>
    {over.extraBalls.length>0&&<div className="ot-illegal">{over.extraBalls.map((v,k)=><span key={k}>{v}</span>)}</div>}
  </>;
}

type Props={snapshot:MatchSnapshot;teams:{id:string;short_name:string}[];names:Record<string,string>;pendingBowler:boolean};
export function OverTracker({snapshot,teams,names,pendingBowler}:Props){
  const [opened,setOpened]=useState(false);
  const [picked,setPicked]=useState('');
  const list=snapshot.innings;
  const last=list[list.length-1];
  if(!last)return null;
  const team=(i:any)=>teams.find(t=>t.id===i.batting_team_id)?.short_name||'Innings '+i.inning_number;
  const active=snapshot.match.status==='live'&&!last.completed_at;
  const summary=(i:any)=>groupOvers(snapshot.ballByBall.filter(b=>b.innings_id===i.id));
  const latest=summary(last);
  const number=active&&!pendingBowler?Math.floor(last.legal_balls/6)+1:Math.max(1,...latest.groups.keys());
  const current=latest.groups.get(number)||empty(number);
  const selected=list.find(i=>i.id===picked)||last;
  const history=selected===last?latest:summary(selected);
  const extras=(i:any,g:ReturnType<typeof groupOvers>)=>{
    const other=Number(i.extras_total||0)-g.wides-g.noBalls-g.byes-g.legByes;
    return <div className="ot-extras">
      <strong>{team(i)} extras · {i.extras_total??0}</strong>
      <span>Wides {g.wides}</span><span>No-balls {g.noBalls}</span>
      {!!g.byes&&<span>Byes {g.byes}</span>}{!!g.legByes&&<span>Leg byes {g.legByes}</span>}
      {other>0&&<span>Other {other}</span>}
    </div>;
  };
  return <section className="ot-panel" aria-label="Over tracker">
    <div className="ot-head">
      <div>
        <div className="ot-caption">{active?(pendingBowler?'Over complete':'Current over'):'Last over'} · {team(last)}</div>
        <strong>Over {number} · {current.runs} {current.runs===1?'run':'runs'} · {current.wickets} wkts</strong>
      </div>
      <button type="button" aria-expanded={opened} onClick={()=>{setOpened(!opened);setPicked('');}}>Overs {opened?'▴':'▾'}</button>
    </div>
    <Slots over={current}/>
    {extras(last,latest)}
    {opened&&<div className="ot-history">
      <div className="ot-tabs">{list.map(i=><button type="button" key={i.id} aria-pressed={i.id===selected.id}
        onClick={()=>setPicked(i.id)}>{team(i)} · Innings {i.inning_number}</button>)}</div>
      {selected!==last&&extras(selected,history)}
      {!history.groups.size&&<p>Waiting for the first delivery.</p>}
      <div className="ot-scroll">
        {[...history.groups.values()].reverse().map(o=><div className="ot-row" key={o.number}>
          <div className="ot-head"><strong>Over {o.number} · {o.runs} runs · {o.wickets} wkts</strong><b>{o.total}/{o.lost}</b></div>
          <div className="ot-bowler">{names[o.bowler]||'Bowler'}{o.balls.length<6?' · '+o.balls.length+'/6 balls':''}</div>
          <Slots over={o}/>
        </div>)}
      </div>
    </div>}
  </section>;
}
