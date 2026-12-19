import {ScorecardDownload} from '../matchday/ScorecardDownload';
import {ClosingOver,Face,MatchPulse} from '../matchday/MatchPulse';
import {OverTracker} from '../matchday/OverTracker';
import {SponsorSpotlight} from "../components/next/SponsorSpotlight";
import {useAchievementEvents} from '../components/028/AchievementEvents';
import {AchievementSound} from '../components/028/AchievementSound';
import {FanPoll} from '../components/028/FanPoll';
import { MatchInsights } from '../components/028/MatchInsights';
import { Link } from 'react-router-dom';
import React, { useEffect, useState } from 'react';
import { usePublicFixtures } from "../hooks/usePublicFixtures";
import { supabase } from "../hooks/useSupabase";
import { useParams } from 'react-router-dom';
import { Header, Footer } from '../components/Layout';
import { BroadcastEventOverlay } from '../components/vfx/BroadcastEventOverlay';
import { useMatchState } from '../hooks/useMatchState';
import { formatOvers, calculateCRR, calculateRRR } from '../engine/scoringEngine';

export const LiveMatch: React.FC = () => {
  const { matchId } = useParams();
  const snapshot = useMatchState(matchId || null);
  const {teams,matches}=usePublicFixtures();
  const [quota,setQuota]=useState<number|null>(null);
  useEffect(()=>{if(snapshot.match?.tournament_id)void supabase.from("tournaments").select("overs_per_innings").eq("id",snapshot.match.tournament_id).single().then(({data})=>{if(data)setQuota(data.overs_per_innings);});},[snapshot.match?.tournament_id]);
  const [names,setNames]=useState<Record<string,string>>({});
  const [photos,setPhotos]=useState<Record<string,string>>({});
  useEffect(()=>{supabase.from('players').select('id,photo_url').then(({data})=>{
    if(data)setPhotos(Object.fromEntries(data.filter(p=>p.photo_url).map(p=>[p.id,p.photo_url])));
  });},[]);

  const [lineups,setLineups]=useState<{team_id:string;playing_9:string[]}[]>([]);
  const [replacements,setReplacements]=useState<{team_id:string;player_out_id:string;player_in_id:string}[]>([]);
  useEffect(()=>{if(!matchId)return;let active=true;const load=async()=>{const [l,r,n]=await Promise.all([supabase.from('match_teams').select('team_id,playing_9').eq('match_id',matchId),supabase.from('substitutions').select('team_id,player_out_id,player_in_id').eq('match_id',matchId).is('over_number',null),supabase.from('players').select('id,full_name')]);if(active){if(!l.error)setLineups(l.data||[]);if(!r.error)setReplacements(r.data||[]);if(!n.error)setNames(Object.fromEntries((n.data||[]).map(p=>[p.id,p.full_name])));}};void load();const timer=setInterval(load,5000);return()=>{active=false;clearInterval(timer);};},[matchId]);
  const achievement=useAchievementEvents(snapshot,matchId,quota);
  const innings = snapshot.innings[snapshot.innings.length - 1];
  const match = snapshot.match;
  const activeInnings = match?.status==='live' && innings && !innings.completed_at;
  const nextBowlerPending = activeInnings && innings.legal_balls>0 && innings.legal_balls%6===0 && snapshot.ballByBall.some(b=>b.innings_id===innings.id&&b.over_number===innings.legal_balls/6&&b.bowler_id===innings.current_bowler_id&&!['wide','no_ball','strike_swap'].includes(b.event_type));

  if (!match) {
    return (
      <div className="dpl-public elite-page">
        <Header />
        <main className="pt-20 text-center py-20 text-white/50">{snapshot.lastSynced ? "Match not found" : "Loading match centre…"}</main>
        <Footer />
      </div>
    );
  }

  const finished = match.status==='completed';
  const inningsDone = !!innings?.completed_at;
  const bothDone = snapshot.innings.length===2 && inningsDone;
  const fixtureTeams=matches.find(m=>m.id===matchId)?.match_teams||[];
  const battingSide = teams.find(t=>t.id===(innings?.batting_team_id||fixtureTeams[0]?.team_id));
  const bowlingSide = teams.find(t=>t.id===(innings?.bowling_team_id||fixtureTeams[1]?.team_id));
  const batterFigures=(id:string)=>{const b=snapshot.batting.find(x=>x.innings_id===innings?.id&&x.player_id===id);return `${b?.runs??0} runs (${b?.balls??0} balls)`;};
  const bowlerFigures=snapshot.bowling.find(x=>x.innings_id===innings?.id&&x.bowler_id===innings?.current_bowler_id);
  const target = innings?.target;
  const runsRequired = target ? Math.max(0, target - (innings?.total_runs ?? 0)) : 0;
  const ballsRemaining = Math.max(0, (quota ?? 0) * 6 - (innings?.legal_balls ?? 0));
  const rrr = calculateRRR(runsRequired, ballsRemaining);
  const heroBall=snapshot.ballByBall.find(b=>b.id===achievement.key);
  const hero=["FIFTY","HUNDRED"].includes(achievement.event||"")?heroBall?.batsman_id:
    ["HAT_TRICK","MAIDEN"].includes(achievement.event||"")?heroBall?.bowler_id:null;
  const maxWickets=(lineups.find(t=>t.team_id===innings?.batting_team_id)?.playing_9?.length||10)-1;

  return (
    <div className="dpl-public elite-page">
      <Header />
      <BroadcastEventOverlay portrait={hero&&names[hero]?<div className="pulse-star"><Face name={names[hero]} photo={photos[hero]}/>{names[hero]}</div>:null} key={achievement.key} event={achievement.event} triggerOnce onComplete={achievement.clear} />
      <main className="dpl-section dpl-match-page">
        <p className="dpl-kicker">MATCH CENTRE / MATCH {match.match_number} / {finished?"COMPLETED":bothDone?"INNINGS COMPLETE":inningsDone?"INNINGS BREAK":match.status}</p><h1>{matches.find(m=>m.id===matchId)?.match_teams.map(t=>teams.find(x=>x.id===t.team_id)?.short_name||'TBD').join('  VS  ')||'Match centre'}</h1>
        <AchievementSound event={achievement.event} eventKey={achievement.key}/>
        {inningsDone&&!finished&&<SponsorSpotlight/>}{activeInnings&&<Comment35 balls={snapshot.ballByBall.filter(b=>b.innings_id===innings?.id)}/> }
        {activeInnings&&quota&&<ClosingOver left={ballsRemaining} need={target?runsRequired:null}/>}
        {/* Score header */}
        <div className="elite-score" style={{padding:12}}>
          <div className="grid grid-cols-2 gap-2">
            {[battingSide,bowlingSide].map((team,index)=>{
              const side=snapshot.innings.length===2?snapshot.innings[index]:index===0?innings:null;
              const club=side?teams.find(t=>t.id===side.batting_team_id):team;
              const live=!!activeInnings && side?.id===innings?.id;
              return <button type="button" key={index} disabled={!side}
                onClick={()=>document.getElementById('card-'+side.id)?.scrollIntoView({block:'start'})}
                className={'rounded-2xl border py-4 px-1 '+(live?'border-lime-300 bg-lime-300/10':'border-white/15 bg-black/20')}>
                <span className="flex flex-wrap items-center justify-center gap-2 font-bold">
                  {club?.logo_url&&<img className="h-10 w-10 object-contain" src={club.logo_url} alt=""/>}
                  {club?.short_name||'…'}
                </span>
                <span className={live?'text-lime-300 text-xs':'text-white/70 text-xs'}>
                  {live?'● BATTING':side?('INNINGS '+side.inning_number):activeInnings?'FIELDING':'YET TO BAT'}
                </span>
                {side && <>
                  <strong className="block tabular-nums text-amber-200" style={{fontSize:'clamp(28px,7vw,52px)'}}>{side.total_runs}/{side.wickets_fall}</strong>
                  <span className="block text-xs text-white/80">{formatOvers(side.legal_balls)} ov · CRR {calculateCRR(side.total_runs,side.legal_balls).toFixed(2)}</span>
                  <span className="block mt-2 text-xs font-bold text-amber-200">Scorecard ↓</span>
                </>}
              </button>;
            })}
          </div>
          {activeInnings && target && quota!=null && <p className="mt-3">Target {target} · RRR {rrr.toFixed(2)}</p>}
        </div>
        {activeInnings&&<div className="elite-stat-grid" style={{marginBottom:16}}><section><p className="dpl-kicker">● ON STRIKE</p><h2>{names[innings.striker_id]||'Awaiting batter'}{innings.striker_id?' *':''}</h2><p className="text-lime-300 font-bold">{batterFigures(innings.striker_id)}</p><p className="text-white/60 mt-3">Non-striker: {names[innings.non_striker_id]||'Awaiting batter'}</p><p>{batterFigures(innings.non_striker_id)}</p></section><section><p className="dpl-kicker">{nextBowlerPending?'OVER COMPLETE':'CURRENT BOWLER'}</p><h2>{nextBowlerPending?'Selecting next bowler':names[innings.current_bowler_id]||'Awaiting bowler'}</h2><p className="text-white/70">{nextBowlerPending?"Previous bowler: "+(names[innings.current_bowler_id]||"—")+" · ":""}{formatOvers(bowlerFigures?.legal_balls??0)} overs · {bowlerFigures?.runs_conceded??0} runs · {bowlerFigures?.wickets??0} wickets</p></section></div>}
        {/* Match equation */}
        {finished ? <div className="rounded-xl border border-lime-300 p-5 text-center text-lime-300 font-bold text-xl mb-4">{match.result||"Match completed"}</div> : bothDone ? <div className="rounded-xl border border-amber-300 p-4 text-center mb-4">Innings complete · awaiting Finish Match</div> : inningsDone ? <div className="p-4 text-center">Innings break</div> : null}
        {target && activeInnings && quota!=null && (
          <div className="bg-ember/10 border border-ember/30 rounded-xl p-4 text-center mb-4">
            <span className="font-display font-bold text-ember text-lg">
              NEED {runsRequired} RUNS FROM {ballsRemaining} BALLS
            </span>
          </div>
        )}

        {innings&&<OverTracker key={match.id} snapshot={snapshot} teams={teams} names={names} pendingBowler={!!nextBowlerPending}/>}
        {finished && snapshot.innings.length===2 &&
          <ScorecardDownload key={match.id} snapshot={snapshot} names={names} teams={teams} lineups={lineups}/>}
        {snapshot.innings.length>0 && <div>
          <h2 className="mb-4 text-xl font-bold">Full scorecard</h2>
          {(activeInnings?[...snapshot.innings].reverse():snapshot.innings).map(side=>
            <InningsCard key={side.id} side={side} snapshot={snapshot} names={names} teams={teams}/>
          )}
        </div>}
        {innings&&<MatchPulse snapshot={snapshot} names={names} photos={photos} bat={battingSide?.short_name||"Batting"} bowl={bowlingSide?.short_name||"Bowling"} quota={quota} maxWickets={maxWickets}/>}
        {lineups.some(l=>l.playing_9?.length>0)&&<details className="bg-graphite/50 border border-white/10 rounded-xl p-4 mb-4"><summary className="cursor-pointer font-bold text-white">Match lineups</summary><div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-3">{lineups.map(l=><section key={l.team_id}><h3 className="font-bold text-lime-300">{teams.find(t=>t.id===l.team_id)?.short_name} · {l.playing_9?.length||0} playing</h3>{(l.playing_9||[]).map(id=>{const r=replacements.find(x=>x.team_id===l.team_id&&x.player_in_id===id);return <p key={id} className="text-sm py-1">{names[id]||'Player'}{r&&<span className="text-amber-300"> · replaces {names[r.player_out_id]||'unavailable player'}</span>}</p>})}</section>)}</div></details>}
        <FanPoll key={match.id+"-winner"} kind="winner" scopeId={match.id} closed={finished||bothDone}/>{finished&&<FanPoll key={match.id+"-pom"} kind="audience_pom" scopeId={match.id}/>}
        <MatchInsights snapshot={snapshot} names={names} teams={teams} quota={quota}/>
        {/* Sync status */}
        <div className="text-center text-white/30 text-xs mt-4">
          {snapshot.connectionStatus === 'connected' ? (activeInnings?'● Live':'● Connected') :
           snapshot.connectionStatus === 'reconnecting' ? '◐ Reconnecting...' : '○ Offline'}
          {snapshot.lastSynced && ` · Synced ${new Date(snapshot.lastSynced).toLocaleTimeString()}`}
        </div>
      </main>
      <Footer />
    </div>
  );
};

function Comment35({balls}:{balls:any[]}){const b=[...balls].filter(b=>b.event_type!=='strike_swap').sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at)))[0];if(!b)return null;const lines:Record<string,string[]>={free_run:['ફ્રી રન! એક રન મળ્યો, ઓવર પૂરી ન થાય ત્યાં સુધી સ્ટ્રાઇક યથાવત્.'],six:['બોલ તો જાણે ફરવા નીકળ્યો!','આ શોટ માટે તો તાળીઓ બને!'],four:['વાહ! બાઉન્ડ્રી સુધી સીધી સફર.','ગેપ મળી ગયો, ચાર રન આવ્યા!'],wicket:['હવે મેચમાં નવો વળાંક!','વિકેટ પડી, હવે આગળની રમત રસપ્રદ!'],runout:['દોડમાં ગડબડ થઈ ગઈ!','ક્રિકેટમાં એક સેકન્ડ પણ કિંમતી!'],dot:['બોલરનો સરસ જવાબ!','હજુ રમત બાકી છે ભાઈ!'],over:['ઓવર પૂરી, હવે નવી રણનીતિ!','છ બોલ પૂરા, નવી શરૂઆત!']};const key=b.dismissal_type==='run_out'?'runout':b.dismissal_flag?'wicket':b.batsman_scored_runs===6&&b.boundary_flag?'six':b.batsman_scored_runs===4&&b.boundary_flag?'four':b.event_type==='free_run'?'free_run':b.over_complete?'over':b.event_type==='dot'?'dot':'';const choices=lines[key];if(!choices)return null;return <div className="ne-comment"><small>DEVADHIRAJ / ગુજરાતી કોમેન્ટ્રી</small><p>{choices[(Number(b.over_number||0)*6+Number(b.ball_number||0))%choices.length]}</p></div>}

export function InningsCard({side,snapshot,teams,names}:{
  side:any; snapshot:import('../hooks/useMatchState').MatchSnapshot;
  teams:import('../hooks/usePublicFixtures').PublicTeam[]; names:Record<string,string>;
}) {
  const club=(id:string)=>teams.find(t=>t.id===id)?.short_name||'…';
  const active=snapshot.match.status==='live'&&!side.completed_at;
  const balls=snapshot.ballByBall.filter(b=>b.innings_id===side.id && b.event_type!=='strike_swap');
  const order=new Set<string>();
  for(const b of balls){
    order.add(b.batsman_id);
    order.add(b.non_striker_id);
  }
  const batting=snapshot.batting.filter(b=>b.innings_id===side.id);
  batting.forEach(b=>order.add(b.player_id));
  if(active){order.add(side.striker_id);order.add(side.non_striker_id);}
  const bowling=snapshot.bowling.filter(b=>b.innings_id===side.id)
    .sort((a,b)=>balls.findIndex(x=>x.bowler_id===a.bowler_id)-balls.findIndex(x=>x.bowler_id===b.bowler_id));
  const rate=(runs:number,n:number,k:number)=>n>0?(runs*k/n).toFixed(2):'–';
  return <article id={'card-'+side.id} className="mb-6 scroll-mt-24">
    <div className="flex flex-wrap justify-between items-center gap-2 rounded-xl border border-amber-300/30 bg-amber-300/5 p-4">
      <div><p className="text-xs uppercase tracking-widest text-amber-200">Innings {side.inning_number} {active?' · Live':''}</p>
        <strong className="text-xl">{club(side.batting_team_id)} {side.total_runs}/{side.wickets_fall}</strong></div>
      <div className="text-sm">{formatOvers(side.legal_balls)} overs · Extras {side.extras_total??0}</div>
    </div>
    <div className="elite-stat-grid">
      <section style={{padding:12}}>
        <h2>{club(side.batting_team_id)} batting</h2>
        <div className="overflow-x-auto"><table><thead><tr>
          {['Batter','R','B','4s','6s','SR'].map(x=><th key={x}>{x}</th>)}
        </tr></thead><tbody>
          {[...order].filter(Boolean).map(id=>{
            const b=batting.find(row=>row.player_id===id);
            const status=b?.is_out?(b.dismissal_type==='run_out'?'Run out':b.dismissal_type==='simple_out'?'Out':b.dismissal_type?.replace(/_/g,' ')||'Out')
              :active&&id===side.striker_id?'On strike':active&&id===side.non_striker_id?'Non-striker':'Not out';
            return <tr key={id}>
              <td style={{whiteSpace:'normal',minWidth:90}}><Link to={'/player/'+id}>{names[id]||'Player'}</Link>
                <small className={'block capitalize '+(b?.is_out?'text-white/60':'text-lime-300')}>{status}</small></td>
              <td><strong>{b?.runs??0}</strong></td><td>{b?.balls??0}</td><td>{b?.fours??0}</td><td>{b?.sixes??0}</td><td>{rate(b?.runs,b?.balls,100)}</td>
            </tr>;
          })}
        </tbody></table></div>
      </section>
      <section style={{padding:12}}>
        <h2>{club(side.bowling_team_id)} bowling</h2>
        <div className="overflow-x-auto"><table><thead><tr>
          {['Bowler','O','R','W','Econ'].map(x=><th key={x}>{x}</th>)}
        </tr></thead><tbody>
          {bowling.map(b=><tr key={b.bowler_id}>
            <td style={{whiteSpace:'normal',minWidth:90}}><Link to={'/player/'+b.bowler_id}>{names[b.bowler_id]||'Player'}</Link></td>
            <td>{formatOvers(b.legal_balls)}</td><td>{b.runs_conceded}</td><td><strong>{b.wickets}</strong></td><td>{rate(b.runs_conceded,b.legal_balls,6)}</td>
          </tr>)}
        </tbody></table></div>
        {!bowling.length&&<p className="text-sm text-white/60">Awaiting first delivery</p>}
      </section>
    </div>
    <details className="rounded-xl border border-white/15 p-4">
      <summary className="cursor-pointer font-bold">{club(side.batting_team_id)} ball-by-ball · Newest first</summary>
      <div className="max-h-80 overflow-y-auto">
        {[...balls].reverse().map(b=><div key={b.id} className="flex items-center justify-between gap-3 py-2 text-sm border-b border-white/10">
          <span className="text-white/60">Over {b.over_number} · Ball {b.ball_number}</span>
          <span className="flex-1">{names[b.bowler_id]} to {names[b.batsman_id]}</span>
          <strong className={b.dismissal_flag?'text-red-300':'text-amber-200'}>
            {b.dismissal_flag?(b.dismissal_type==='run_out'?'Run out':'Wicket'):(b.event_type==='gully_chance'?'Gully':b.event_type.replace(/_/g,' '))}
            {' · '}{Number(b.batsman_scored_runs||0)+Number(b.runs_scored?.extras||0)}
          </strong>
        </div>)}
      </div>
    </details>
  </article>;
}
