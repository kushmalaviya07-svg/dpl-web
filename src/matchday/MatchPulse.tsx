import React from "react";
import {Link} from "react-router-dom";
import type {MatchSnapshot} from "../hooks/useMatchState";
import {battingChance,momentum,rankMatch} from "./metrics";
import "./pulse.css";

export type PlayerMap=Record<string,string>;
export function Face({name,photo}:{name:string;photo?:string}) {
  return <span className="pulse-face">{name.trim().split(/\s+/).slice(0,2).map(x=>x[0]).join("")}
    {photo&&<img key={photo} alt="" src={photo} onError={e=>{e.currentTarget.hidden=true}}/>}</span>;
}

export function ClosingOver({left,need}:{left:number;need:number|null}) {
  if(left<1||left>6||need===0)return null;
  return <div className="pulse-last" data-urgent={left<=2} aria-live="polite">
    <small>{left===1?"FINAL BALL":"FINAL OVER"}</small>
    <strong key={left+"-"+need}>{need===null?"":'NEED '+need+' FROM '}{left} BALL{left===1?"":"S"}{need===null?" LEFT":""}</strong>
    <div aria-hidden>{[6,5,4,3,2,1].map(n=><i key={n} data-left={n<=left}/>)}</div>
  </div>;
}

type Props={snapshot:MatchSnapshot;names:PlayerMap;photos:PlayerMap;bat:string;bowl:string;quota:number|null;maxWickets:number};
export function MatchPulse({snapshot:s,names,photos,bat,bowl,quota,maxWickets}:Props){
  const i=s.innings[s.innings.length-1];
  if(!i)return null;
  const live=s.match.status==="live"&&!i.completed_at;
  const chance=live&&quota&&i.legal_balls<quota*6?battingChance(i,quota,maxWickets):null;
  const rows=momentum(s.ballByBall,i.id);
  const scale=Math.max(8,...rows.map(o=>Math.abs(o.edge)));
  const top=rankMatch(s).slice(0,3);
  return <div className="pulse-grid">
    <section>
      {chance!==null&&<>
        <div className="pulse-label">WIN PROBABILITY · ESTIMATE</div>
        <div className="pulse-pair"><b>{bat} {chance}%</b><b>{100-chance}% {bowl}</b></div>
        <div className="pulse-meter"><div style={{width:chance+"%"}}/></div>
        <p>Based on runs, wickets and balls left. {i.target?"Uses the chase target.":"First innings assumes 8 runs per over as par."}</p>
      </>}
      <div className="pulse-label">MOMENTUM · INNINGS {i.inning_number}</div>
      {rows.length?<><div className="pulse-graph">{rows.map(o=>{
        const desc="Over "+o.over+": "+o.runs+" runs, "+o.wickets+" wickets";
        return <div key={o.over} aria-label={desc} title={desc}>
          <span>{o.runs}{o.wickets?"•":""}</span>
          <div><i style={{height:Math.max(2,Math.abs(o.edge)/scale*48)+"%",...(o.edge<0?{top:"50%",background:"#ff9762"}:{bottom:"50%"})}}/></div>
          <small>{o.over}</small>
        </div>;
      })}</div><p>↑ {bat} · ↓ {bowl} · Runs above each over, • wicket. Balance uses 8 runs per over, minus 6 per wicket.</p></>:<p>Starts with the first ball.</p>}
    </section>
    <section>
      <div className="pulse-label">{s.match.status==="live"?"LIVE ":""}MVP RACE · THIS MATCH</div>
      {top.map(p=><Link className="pulse-row" key={p.id} to={"/player/"+p.id}>
        <small>0{top.findIndex(t=>t.points===p.points)+1}</small>
        <Face name={names[p.id]||"Player"} photo={photos[p.id]}/>
        <strong>{names[p.id]||"Player"}</strong><b>{p.points} pts</b>
      </Link>)}
      {!top.length&&<p>Waiting for the first MVP points.</p>}
      <p>Batting, bowling and fielding combined. Tied players share a rank.</p>
    </section>
  </div>;
}
