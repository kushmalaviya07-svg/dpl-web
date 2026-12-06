import {useEffect,useRef,useState} from 'react';
import type {MatchSnapshot} from '../../hooks/useMatchState';
import type {VFXEvent} from '../vfx/BroadcastEventOverlay';
const notLegal=new Set(['wide','no_ball','strike_swap','dead_ball']);
const allowed=new Set(['FOUR','SIX','WICKET','RUN_OUT','WIDE','NO_BALL','GULLY_CHANCE_1','GULLY_CHANCE_2','GULLY_CHANCE_3_OUT']);
export function achievementEvent(snapshot:MatchSnapshot,latest:any,quota:number|null):VFXEvent|null{
 const same=snapshot.ballByBall.filter(b=>b.innings_id===latest.innings_id&&b.event_type!=='strike_swap');
 const score=snapshot.batting.find(b=>b.innings_id===latest.innings_id&&b.player_id===latest.batsman_id)?.runs||0;
 const prior=score-Number(latest.batsman_scored_runs||0);
 if(latest.batsman_scored_runs>0&&prior<100&&score>=100)return 'HUNDRED';
 if(latest.batsman_scored_runs>0&&prior<50&&score>=50)return 'FIFTY';
 const recentBatter=same.filter(b=>b.batsman_id===latest.batsman_id&&!notLegal.has(b.event_type)).slice(-3);
 if(latest.event_type==='six'&&recentBatter.length===3&&recentBatter.every(b=>b.event_type==='six'))return 'SIX_MACHINE';
 // Hat-trick: three successive legal deliveries of this bowler (can span overs), credited bowling wickets only.
 const bowlerEvents=same.filter(b=>b.bowler_id===latest.bowler_id).filter(b=>b.event_type!=='dead_ball').slice(-3);
 if(latest.dismissal_flag&&bowlerEvents.length===3&&bowlerEvents.every(b=>!notLegal.has(b.event_type)&&b.dismissal_flag&&['simple_out','gully_out'].includes(b.dismissal_type)))return 'HAT_TRICK';
 if(latest.over_complete&&same.filter(b=>b.over_number===latest.over_number).every(b=>Number(b.batsman_scored_runs||0)+Number(b.runs_scored?.wides||0)+Number(b.runs_scored?.no_balls||0)===0))return 'MAIDEN';
 const live=snapshot.innings.find(i=>i.id===latest.innings_id);
 if(!notLegal.has(latest.event_type)&&live?.target&&quota&&live.legal_balls===quota*6-1&&!live.completed_at)return 'FINAL_BALL';
 let event=String(latest.event_type).toUpperCase();
 if(latest.dismissal_type==='run_out')event='RUN_OUT';else if(latest.dismissal_type==='gully_out')event='GULLY_CHANCE_3_OUT';else if(event==='GULLY_CHANCE'){const n=same.filter(b=>b.batsman_id===latest.batsman_id&&b.event_type==='gully_chance').length;event=n===1?'GULLY_CHANCE_1':'GULLY_CHANCE_2';}
 return allowed.has(event)?event as VFXEvent:null;
}
export function useAchievementEvents(snapshot:MatchSnapshot,matchId:string|null|undefined,quota:number|null){
 const ref=useRef({matchId,seen:new Set<string>(),ready:false,status:''});const [event,E]=useState<VFXEvent|null>(null),[key,K]=useState('');
 useEffect(()=>{if(ref.current.matchId!==matchId){ref.current={matchId,seen:new Set(),ready:false,status:''};E(null);}const state=ref.current;if(snapshot.match?.id!==matchId||!snapshot.lastSynced)return;
 if(snapshot.isStale||snapshot.connectionStatus!=='connected'){state.ready=false;return;}
 const balls=snapshot.ballByBall;const fresh=balls.filter(b=>!state.seen.has(b.id));balls.forEach(b=>state.seen.add(b.id));const status=snapshot.match.status,prior=state.status;state.status=status;
 if(!state.ready){state.ready=true;return;}
 if(prior!=='completed'&&status==='completed'&&snapshot.match.winner){K(snapshot.match.id+'-victory');E(snapshot.match.match_type==='final'?'FINAL_CHAMPION':'MATCH_WON');return;}
 if(status!=='live')return;
 const latest=fresh.filter(b=>b.event_type!=='strike_swap').slice(-1)[0];if(!latest)return;const next=achievementEvent(snapshot,latest,quota);if(next){window.dispatchEvent(new CustomEvent('dpl-score-vfx',{detail:next}));K(latest.id);E(next);}
 },[snapshot,matchId,quota]);return {event,key,clear:()=>E(null)};
}
