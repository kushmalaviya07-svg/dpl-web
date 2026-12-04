import React, { useEffect, useState, useRef } from 'react';
import { usePublicFixtures } from "../hooks/usePublicFixtures";
import { supabase } from "../hooks/useSupabase";
import { useParams } from 'react-router-dom';
import { Header, Footer } from '../components/Layout';
import { BroadcastEventOverlay, VFXEvent } from '../components/vfx/BroadcastEventOverlay';
import { useMatchState } from '../hooks/useMatchState';
import { formatOvers, calculateCRR, calculateRRR } from '../engine/scoringEngine';

export const LiveMatch: React.FC = () => {
  const { matchId } = useParams();
  const snapshot = useMatchState(matchId || null);
  const {teams,matches}=usePublicFixtures();
  const [names,setNames]=useState<Record<string,string>>({});
  useEffect(()=>{supabase.from('players').select('id,full_name').then(({data})=>setNames(Object.fromEntries((data||[]).map(p=>[p.id,p.full_name]))));},[matchId]);
  const seen=useRef(new Set<string>());const ready=useRef(false);const lastMatch=useRef(matchId);
  const [activeEvent,setActiveEvent]=useState<VFXEvent|null>(null);
  const [eventKey,setEventKey]=useState('');
  useEffect(()=>{
    if(lastMatch.current!==matchId){lastMatch.current=matchId;seen.current.clear();ready.current=false;setActiveEvent(null);}
    if(snapshot.match?.id!==matchId||!snapshot.lastSynced)return;
    const balls=snapshot.ballByBall;const fresh=balls.filter(b=>!seen.current.has(b.id));balls.forEach(b=>seen.current.add(b.id));
    if(!ready.current||snapshot.isStale||snapshot.connectionStatus!=='connected'){ready.current=!snapshot.isStale&&snapshot.connectionStatus==='connected';return;}
    const latest=fresh[fresh.length-1];if(!latest)return;
    let event=String(latest.event_type).toUpperCase();
    if(latest.dismissal_type==='run_out')event='RUN_OUT';
    else if(latest.dismissal_type==='gully_out')event='GULLY_CHANCE_3_OUT';
    else if(event==='GULLY_CHANCE'){const n=balls.filter(b=>b.innings_id===latest.innings_id&&b.batsman_id===latest.batsman_id&&b.event_type==='gully_chance').length;event=n===1?'GULLY_CHANCE_1':'GULLY_CHANCE_2';}
    if(['FOUR','SIX','WICKET','RUN_OUT','WIDE','NO_BALL','GULLY_CHANCE_1','GULLY_CHANCE_2','GULLY_CHANCE_3_OUT'].includes(event)){window.dispatchEvent(new CustomEvent("dpl-score-vfx",{detail:event}));setEventKey(latest.id);setActiveEvent(event as VFXEvent);}
  },[matchId,snapshot]);
  const innings = snapshot.innings[snapshot.innings.length - 1];
  const match = snapshot.match;

  if (!match) {
    return (
      <div className="dpl-public elite-page">
        <Header />
        <main className="pt-20 text-center py-20 text-white/50">{snapshot.lastSynced ? "Match not found" : "Loading match centre…"}</main>
        <Footer />
      </div>
    );
  }

  const overs = formatOvers(innings?.legal_balls ?? 0);
  const crr = calculateCRR(innings?.total_runs ?? 0, innings?.legal_balls ?? 0);
  const target = innings?.target;
  const runsRequired = target ? Math.max(0, target - (innings?.total_runs ?? 0)) : 0;
  const ballsRemaining = (innings?.max_overs ?? 12) * 6 - (innings?.legal_balls ?? 0);
  const rrr = calculateRRR(runsRequired, ballsRemaining);

  return (
    <div className="dpl-public elite-page">
      <Header />
      <BroadcastEventOverlay key={eventKey} event={activeEvent} triggerOnce onComplete={() => setActiveEvent(null)} />
      <main className="dpl-section dpl-match-page">
        <p className="dpl-kicker">MATCH CENTRE / MATCH {match.match_number} / {match.status}</p><h1>{matches.find(m=>m.id===matchId)?.match_teams.map(t=>teams.find(x=>x.id===t.team_id)?.short_name||'TBD').join('  VS  ')||'Match centre'}</h1>
        {/* Score header */}
        <div className="elite-score">
          <p className="dpl-kicker">{teams.find(t=>t.id===innings?.batting_team_id)?.short_name||"SCORE"}</p><div className="elite-score-number">
            {innings?`${innings.total_runs??0}/${innings.wickets_fall??0}`:"Yet to bat"}
          </div>
          <div className="text-white/60">
            {overs} overs · CRR {crr.toFixed(2)}
            {target && ` · RRR ${rrr.toFixed(2)}`}
          </div>
        </div>

        {/* Match equation */}
        {target && (
          <div className="bg-ember/10 border border-ember/30 rounded-xl p-4 text-center mb-4">
            <span className="font-display font-bold text-ember text-lg">
              NEED {runsRequired} RUNS FROM {ballsRemaining} BALLS
            </span>
          </div>
        )}

        {innings&&<div className="elite-stat-grid"><section><h2>Batting</h2><div className="overflow-x-auto"><table><thead><tr>{['Batter','R','B','4s','6s','SR'].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{snapshot.batting.filter(b=>b.innings_id===innings.id).map(b=><tr key={b.id}><td>{names[b.player_id]||'Player'}{b.is_out?' · out':''}</td><td>{b.runs}</td><td>{b.balls}</td><td>{b.fours}</td><td>{b.sixes}</td><td>{Number(b.strike_rate||0).toFixed(1)}</td></tr>)}</tbody></table></div></section><section><h2>Bowling</h2><div className="overflow-x-auto"><table><thead><tr>{['Bowler','O','R','W'].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{snapshot.bowling.filter(b=>b.innings_id===innings.id).map(b=><tr key={b.id}><td>{names[b.bowler_id]||'Player'}</td><td>{formatOvers(b.legal_balls||0)}</td><td>{b.runs_conceded}</td><td>{b.wickets}</td></tr>)}</tbody></table></div></section></div>}
        {/* Live ball-by-ball commentary */}
        <div className="bg-graphite/50 border border-white/10 rounded-xl p-4">
          <h3 className="font-display text-lg font-bold text-white mb-3">Ball-by-Ball</h3>
          <div className="space-y-2 max-h-96 overflow-y-auto">
            {[...snapshot.ballByBall].reverse().slice(0, 20).map((ball) => (
              <div key={ball.id} className="flex items-center justify-between py-2 border-b border-white/5">
                <span className="text-white/50 text-sm">
                  {ball.over_number}.{ball.ball_number}
                </span>
                <span className={`font-semibold ${
                  ball.event_type === 'four' ? 'text-amber-300' :
                  ball.event_type === 'six' ? 'text-ember' :
                  ball.event_type === 'wicket' ? 'text-red-400' :
                  'text-white/80'
                }`}>
                  {ball.event_type === 'dot' ? 'DOT' :
                   ball.event_type === 'four' ? 'FOUR' :
                   ball.event_type === 'six' ? 'SIX' :
                   ball.event_type === 'wicket' ? 'WICKET' :
                   ball.event_type === 'wide' ? 'WIDE' :
                   ball.event_type === 'no_ball' ? 'NO BALL' :
                   ball.event_type === "gully_chance" ? "GULLY · 0" : `${ball.batsman_scored_runs} RUN${ball.batsman_scored_runs === 1 ? '' : 'S'}`}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Sync status */}
        <div className="text-center text-white/30 text-xs mt-4">
          {snapshot.connectionStatus === 'connected' ? '● Live' :
           snapshot.connectionStatus === 'reconnecting' ? '◐ Reconnecting...' : '○ Offline'}
          {snapshot.lastSynced && ` · Synced ${new Date(snapshot.lastSynced).toLocaleTimeString()}`}
        </div>
      </main>
      <Footer />
    </div>
  );
};
