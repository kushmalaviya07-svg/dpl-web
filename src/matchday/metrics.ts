import type { MatchSnapshot } from "../hooks/useMatchState";

export type ScoreData = Pick<MatchSnapshot,"batting"|"bowling"|"ballByBall">;
export function rankMatch(data: ScoreData) {
  const totals = new Map<string,number>();
  const add = (id:string,points:number) => {
    if(id && points>0) totals.set(id,(totals.get(id)||0)+points);
  };
  for(const b of data.batting) {
    const runs=Number(b.runs||0);
    add(b.player_id,runs+Number(b.fours||0)+2*Number(b.sixes||0)+(runs>=100?40:runs>=50?20:0));
  }
  for(const b of data.bowling) add(b.bowler_id,25*(b.wickets||0)+10*(b.maidens||0));
  for(const b of data.ballByBall) {
    if(b.dismissal_flag && (b.dismissal_type==="run_out" ||
      ["catch","stumping"].includes(b.runs_scored?.fielding_award_type))) add(b.fielder_involved,10);
  }
  return Array.from(totals,([id,points])=>({id,points}))
    .sort((a,b)=>b.points-a.points || a.id.localeCompare(b.id));
}

// A transparent match-state estimate, not a fitted forecast. Smooth scoring rate
// towards 8 runs per over until enough deliveries have been played.
export function battingChance(i:any,quota:number,maxWickets:number) {
  const balls=Number(i.legal_balls),left=Math.max(0,quota*6-balls);
  const runs=Number(i.total_runs),wickets=Number(i.wickets_fall);
  const resources=Math.max(0,1-wickets/Math.max(1,maxWickets));
  const pace=(runs+24)/(balls+18);
  const expected=pace*left*(0.62+0.38*resources);
  const margin=i.target ? runs+expected-i.target+0.5 :
    runs+expected-quota*8-4*wickets;
  const uncertainty=i.target?Math.max(1.6,1.7*Math.sqrt(left)):Math.max(11,quota*1.6);
  return Math.min(99,Math.max(1,Math.round(100/(1+Math.exp(-margin/uncertainty)))));
}

export function momentum(events:any[],iid:string) {
  const overs=new Map<number,{over:number;runs:number;balls:number;wickets:number}>();
  for(const e of events) {
    if(e.innings_id!==iid || ["strike_swap","dead_ball"].includes(e.event_type)) continue;
    const over=Number(e.over_number);
    const row=overs.get(over)||{over,runs:0,balls:0,wickets:0};
    row.runs+=Number(e.batsman_scored_runs||0)+Number(e.runs_scored?.extras||0);
    if(!["wide","no_ball"].includes(e.event_type)) row.balls++;
    if(e.dismissal_flag) row.wickets++;
    overs.set(over,row);
  }
  return [...overs.values()].map(o=>({...o,edge:o.runs-o.balls*8/6-o.wickets*6}));
}

export function shortcut(e:KeyboardEvent) {
  if(e.defaultPrevented || e.altKey || e.ctrlKey || e.shiftKey || e.metaKey || e.isComposing || e.repeat) return "";
  const el=e.target as HTMLElement|null;
  if(el?.isContentEditable || el?.closest?.('input,textarea,select,[role="textbox"],[role="dialog"],dialog')) return "";
  const key=e.key.toLowerCase();
  return /^(0|1|2|3|4|6|d|n|w|f)$/.test(key)?key:"";
}

export function alerts(left:number,need:number|null,bowled:number,limit:number|null,overEnd:boolean) {
  const notes:string[]=[];
  if(left>0 && left<=6) notes.push(left===1?"FINAL BALL":"FINAL OVER");
  if(need!==null && need>0) notes.push(need+" to win · "+left+" ball"+(left===1?"":"s")+" left");
  if(limit) {
    const remaining=limit*6-bowled;
    if(remaining<=0) notes.push("Bowler limit reached · "+limit+" overs");
    else if(remaining<=6 && !overEnd) notes.push("Bowler’s last over · "+remaining+" legal balls available");
  }
  if(overEnd && left>0) notes.push("Choose the next bowler");
  return notes;
}
