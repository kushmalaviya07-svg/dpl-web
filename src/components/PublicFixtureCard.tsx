import React from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, MapPin, Shield } from 'lucide-react';
import { Fixture, PublicTeam } from '../hooks/usePublicFixtures';
import { accents } from './PremiumBrand';
const stages: Record<string,string> = {qualifier1:'Qualifier 1',eliminator:'Eliminator',qualifier2:'Qualifier 2',final:'Grand Final'};
const slots: Record<string,string[]> = {qualifier1:['Rank 1','Rank 2'],eliminator:['Rank 3','Rank 4'],qualifier2:['Q1 Runner-up','Eliminator Winner'],final:['Q1 Winner','Q2 Winner']};
export function PublicFixtureCard({match,teams}:{match:Fixture;teams:PublicTeam[]}) {
  const sides=match.match_teams.map(x=>teams.find(t=>t.id===x.team_id));
  const playoff=!!stages[match.match_type];
  return <article className={`dpl-fixture${playoff?' dpl-playoff-card':''}`} style={{'--left':accents[sides[0]?.short_name||'']||'#e8b95c','--right':accents[sides[1]?.short_name||'']||'#e8b95c'} as React.CSSProperties}>
    <div className="dpl-fixture-meta"><span>MATCH {String(match.match_number).padStart(2,'0')} / {stages[match.match_type]||match.match_type}</span><span className={match.status==='live'?'dpl-live':''}>{match.status}</span></div>
    <div className="dpl-versus">{[0,1].map(i=><React.Fragment key={i}>{i===1&&<span className="dpl-vs">VS</span>}<div className="fixture-side">{sides[i] ? <>{sides[i]?.logo_url?<img src={sides[i]?.logo_url||undefined} alt=""/>:<Shield size={42}/>}<strong>{sides[i]?.short_name}</strong></> : <><div className="fixture-shield" aria-hidden="true"><Shield/><span>{slots[match.match_type]?.[i]?.startsWith('Rank ')?slots[match.match_type][i].slice(5):'?'}</span></div><strong>{slots[match.match_type]?.[i]||'Team TBD'}</strong></>}</div></React.Fragment>)}</div>
    <div className="dpl-fixture-meta fixture-details"><span><CalendarDays size={14}/>{match.status==='upcoming'?'Tentative · ':''}{match.date||'Date to be announced'} {formatTime(match.time)}</span><span><MapPin size={14}/>{match.venue||'DEVJINAGAR SOCIETY'}</span></div>
    {match.result&&<p>{match.result}</p>}{sides.length===2&&<Link className="elite-match-link" to={`/live/${match.id}`}>{match.status==='live'?'Watch live score':'Match centre'} →</Link>}
  </article>
}
function formatTime(value?:string|null){if(!value)return '';const [h,m]=value.split(':');const hour=Number(h);return `${hour%12||12}:${m} ${hour>=12?'PM':'AM'}`;}
