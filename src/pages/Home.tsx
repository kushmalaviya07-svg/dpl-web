import {HomeQuizLive} from '../components/home051/HomeQuizLive';
import {HomeAward} from '../matchday/Awards';
import {Arena} from '../components/home051/Arena';
import {AwardHome043} from '../components/legends/QuizAward';
import React from 'react';
import {Link} from 'react-router-dom';
import {ArrowUpRight,Radio,CalendarDays,ChartNoAxesColumn,Trophy,Users,Handshake,Megaphone,ListOrdered,Gamepad2,Images} from 'lucide-react';
import {Header,Footer} from '../components/Layout';
import {usePublicFixtures} from '../hooks/usePublicFixtures';
import {PublicFixtureCard} from '../components/PublicFixtureCard';
import './champions94.css';
import {WelcomeIntro} from '../components/WelcomeIntro';
import {partners} from '../components/PremiumBrand';
import {HomeSeasonHub} from '../components/home051/HomeSeasonHub';
export const Home=()=>{const {matches,teams,loading,error}=usePublicFixtures();const live=matches.filter(m=>m.status==='live');const final=matches.find(m=>m.match_type==='final'&&m.status==='completed'&&m.winner);
const winner=teams.find(t=>t.id===final?.winner);
const crowned=!!(final&&winner);
const featured=final?[final]:live.length?live:matches.filter(m=>m.status==='upcoming').slice(0,2);const items=[{I:Radio,l:'Live scores',p:live.length?`/live/${live[0].id}`:'/matches'},{I:CalendarDays,l:'Schedule',p:'/matches'},{I:ListOrdered,l:'Standings',p:'/points'},{I:ChartNoAxesColumn,l:'Statistics',p:'/leaders'},{I:Users,l:'Teams & players',p:'/teams'},{I:Gamepad2,l:'Fan zone',p:'/fans'},{I:Images,l:'Legacy & visuals',p:'/legacy'},{I:Trophy,l:'Tournament history',p:'/history'},{I:Handshake,l:'Partners',p:'/sponsors'},{I:Megaphone,l:'Announcements',p:'/announcements'}];return <div className="dpl-public ne-home"><WelcomeIntro/><AwardHome043/><Header/><main>
{final&&winner?<section className="crown94" aria-label="DPL Season 2 champions">
  <div className="cup94">
    <div className="crest94">{winner.logo_url&&<img src={winner.logo_url} alt={winner.short_name+" crest"}/>}</div>
    <div className="title94">
      <div className="season94"><Trophy size={21}/> DPL · SEASON 2</div>
      <h1><strong>{winner.short_name}</strong><span>CHAMPIONS</span></h1>
      <div className="result94">{final.result}</div>
      <Link to={'/live/'+final.id}>Final scorecard <ArrowUpRight size={18}/></Link>
    </div>
  </div>
</section>:<Arena matches={matches} teams={teams} loading={loading} error={error}/>}
<HomeQuizLive/><HomeSeasonHub/><HomeAward revision={matches.map(m=>m.id+m.status+(m.player_of_match||"")).join(",")}/>{!crowned&&<section className="ne-auction-banner" aria-label="Auction completed announcement"><div><span className="ne-eyebrow">DPL SEASON 02 / AUCTION COMPLETE</span><h2>THE SQUADS <span>ARE LOCKED.</span></h2><p>The auction is complete. Four franchises are ready. The road to the DPL Season 2 crown begins 18–20 December.</p></div><div className="ne-auction-actions"><Link className="ne-cta ne41-auction-link" to="/teams">EXPLORE ALL SQUADS <ArrowUpRight size={20}/></Link><Link className="ne-cta ne41-auction-link" to="/matches">VIEW MATCH SCHEDULE <ArrowUpRight size={20}/></Link></div></section>}<section className="dpl-section arena-section"><div className="arena-section-title"><div><p className="ne-eyebrow">01 / MATCHDAY</p><h2>{final?'Grand Final':live.length?'Live now':'Next up'}</h2></div><Link to="/matches">All matches ↗</Link></div>{loading?<p>Loading fixtures…</p>:error?<p role="alert">Fixtures temporarily unavailable.</p>:featured.length?<div className="dpl-grid">{featured.map(m=><PublicFixtureCard key={m.id} match={m} teams={teams}/>)}</div>:<p>No upcoming fixtures.</p>}</section><section className="dpl-section arena-section"><p className="ne-eyebrow">02 / YOUR ALL-ACCESS PASS</p><h2>Explore the arena.</h2><div className="ne-directory">{items.map(({I,l,p},i)=><Link to={p} key={l}><span>/{String(i+1).padStart(2,'0')}</span><I size={27}/><strong>{l}</strong><ArrowUpRight size={17}/></Link>)}</div></section><section className="dpl-section arena-section"><p className="ne-eyebrow">03 / THE CONTENDERS</p><h2>Four sides. One title.</h2><div className="arena-teams">{partners.map(([name,,code])=><Link to="/teams" key={code}><img loading="lazy" src={`/assets/images/teams/${code.toLowerCase()}.png`} alt=""/><div><strong>{code}</strong><small>{name}</small></div><ArrowUpRight size={16}/></Link>)}</div></section><section className="ne-manifesto"><img loading="lazy" src="/assets/images/broadcast/organizer.png" alt="Devadhiraj Yuva Mandal"/><div><p className="ne-eyebrow">04 / THE PEOPLE BEHIND DPL</p><h2>BUILT BY<br/>DEVADHIRAJ.</h2><p>Presented and organized by DEVADHIRAJ YUVA MANDAL. A community united by cricket.</p><Link to="/legacy">Discover our legacy ↗</Link></div></section><section className="dpl-section arena-section"><p className="ne-eyebrow">05 / OUR PARTNERS</p><div className="ne-partners">{partners.map(([name,file])=><Link to="/sponsors" key={file}><img loading="lazy" src={`/assets/images/broadcast/${file}.png`} alt={name}/><strong>{name}</strong></Link>)}</div></section></main><Footer/></div>};

