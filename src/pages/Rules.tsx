import React from 'react';
import { ShieldCheck, Gavel, CircleDot, House, Flag, AlertTriangle, ArrowLeft, Users, UserX } from 'lucide-react';
import { Link } from 'react-router-dom';
import './rules.css';

const rules = [
  {
    n:'01', icon:CircleDot, title:'ઓવરની વહેંચણી', tag:'12 OVERS',
    body:<>મેચમાં કુલ <strong>૧૨ ઓવર</strong> રહેશે. દરેક ખેલાડીની ૧-૧ ઓવર પૂરી થાય પછી જ રીપીટ ઓવર નાખી શકાશે. દરેક ખેલાડીએ ઓછામાં ઓછી ૧ ઓવર નાખવી ફરજિયાત છે.</>
  },
  {
    n:'02', icon:Flag, title:'બોલ અંગેનો નિર્ણય', tag:'UMPIRE AUTHORITY',
    body:<>વાઈડ બોલ, નો બોલ, ડેડ બોલ તથા બોલની ગતિના આધારે નો બોલ નક્કી કરવાનો અધિકાર માત્ર અમ્પાયરનો રહેશે.</>
  },
  {
    n:'03', icon:Gavel, title:'અમ્પાયરનો નિર્ણય', tag:'FINAL DECISION',
    body:<>અમ્પાયરનો નિર્ણય આખરી અને માન્ય રહેશે. અમ્પાયર સાથે દલીલ કરવી નહીં.</>
  },
  {
    n:'04', icon:ShieldCheck, title:'રન આઉટ અને ક્રીઝ', tag:'RUN OUT',
    body:<>રન આઉટ છે કે નહીં તે અમ્પાયર જ નક્કી કરશે. નોન-સ્ટ્રાઈક પર ઝીરો ક્રીઝ નથી.</>
  },
  {
    n:'05', icon:House, title:'બાઉન્ડ્રીની અંદર ઘર', tag:'3RD TIME = OUT',
    body:<>બાઉન્ડ્રીની અંદર કોઈપણ ઘરમાં બોલ જાય (કોઈપણ ઓબ્જેક્ટને અડ્યા વગર), તો ખેલાડીને <strong>૨ ચાન્સ</strong> મળશે. ત્રીજી વખત બોલ જાય ત્યારે આઉટ આપવામાં આવશે. <strong>ઘર નંબર ૪૩ અને ઘર નંબર ૭ બાઉન્ડ્રીની બહાર ગણાશે.</strong> આ બંને ઘરની તરત પહેલાં આવેલાં ઘર બાઉન્ડ્રીની અંદર ગણાશે.</>
  },
  {
    n:'06', icon:AlertTriangle, title:'બાઉન્ડ્રીની બહાર ઘર', tag:'NO RUNS',
    body:<>બાઉન્ડ્રીની બહારના ઘરમાં બોલ જાય તો ખેલાડી નોટ આઉટ રહેશે, પરંતુ તે માટે રન ગણવામાં આવશે નહીં. <strong>ઘર નંબર ૪૩ અને ઘર નંબર ૭ પણ બાઉન્ડ્રીની બહાર ગણાશે.</strong></>
  },
  {
    n:'07', icon:Users, title:'ફિલ્ડિંગમાં સ્લીપ ફરજિયાત', tag:'MANDATORY SLIP',
    body:<>ફિલ્ડિંગ કરતી ટીમે દરેક સમયે ઓછામાં ઓછો <strong>એક ખેલાડી સ્લીપ પોઝિશનમાં</strong> ઊભો રાખવો ફરજિયાત રહેશે.</>
  },
  {
    n:'08', icon:UserX, title:'રીટાયર્ડ / ઇન્જરી બેટ્સમેન', tag:'BATTING ELIGIBILITY',
    body:<>ચાલુ બેટિંગ દરમિયાન કોઈ ખેલાડીને <strong>ડીકલેર અથવા રીટાયર્ડ</strong> કરવામાં આવે, તો તે ખેલાડીને ત્યારબાદ ફરીથી બેટિંગ કરવાની તક મળશે નહીં. <strong>માત્ર ઇન્જરીના કારણે</strong> ચાલુ બેટિંગમાંથી બહાર ગયેલા ખેલાડીને જ ફરીથી બેટિંગ કરવાની છૂટ રહેશે.</>
  }
];

export function Rules(){
  return <main className="dpl-rules-page">
    <div className="dpl-rules-hero">
      <div className="dpl-rules-kicker"><span/> OFFICIAL TOURNAMENT GUIDELINES</div>
      <h1>DPL SEASON <em>2</em><br/><span>MATCH RULES</span></h1>
      <p>રમતની મર્યાદા, શિસ્ત અને નિષ્પક્ષતા — દરેક ખેલાડી માટે સમાન નિયમો.</p>
      <div className="dpl-rules-meta"><span>DEVJINAGAR PREMIER LEAGUE</span><span>08 OFFICIAL RULES</span></div>
    </div>
    <section className="dpl-rules-grid" aria-label="DPL Season 2 match rules">
      {rules.map(({n,icon:Icon,title,tag,body})=><article className="dpl-rule-card" key={n}>
        <div className="dpl-rule-card-top"><span className="dpl-rule-number">{n}</span><span className="dpl-rule-tag">{tag}</span></div>
        <div className="dpl-rule-icon"><Icon size={23}/></div>
        <h2>{title}</h2>
        <p>{body}</p>
      </article>)}
    </section>
    <div className="dpl-rules-note"><ShieldCheck size={20}/><p><strong>FAIR PLAY. RESPECT THE GAME.</strong><br/>તમામ ટીમો અને ખેલાડીઓએ ઉપરોક્ત નિયમોનું પાલન કરવાનું રહેશે.</p></div>
    <div className="dpl-rules-back"><Link to="/matches"><ArrowLeft size={16}/> BACK TO MATCHES</Link></div>
  </main>;
}
