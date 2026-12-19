import React, {useState} from 'react';
import type {MatchSnapshot} from '../hooks/useMatchState';
import type {PublicTeam} from '../hooks/usePublicFixtures';
import {formatOvers} from '../engine/scoringEngine';

interface Props {
  snapshot:MatchSnapshot;
  teams:PublicTeam[];
  lineups:{team_id:string;playing_9:string[]}[];
  names:Record<string,string>;
}
const colors:Record<string,string>={KKR:'#542389',RR:'#ba155a',PMW:'#005797',RCB:'#ab251e'};
const unique=(ids:string[])=>Array.from(new Set(ids.filter(Boolean)));
const rate=(r:number,b:number,k:number)=>b?(r*k/b).toFixed(2):'–';

function sections({snapshot,teams,lineups,names}:Props){
  if(snapshot.match?.status!=='completed'||snapshot.innings.length!==2||snapshot.isStale)return [];
  const squad=(id:string)=>lineups.find(t=>t.team_id===id)?.playing_9||[];
  return [...snapshot.innings].sort((a,b)=>a.inning_number-b.inning_number).map(i=>{
    const bat=teams.find(t=>t.id===i.batting_team_id);
    const bowl=teams.find(t=>t.id===i.bowling_team_id);
    const events=snapshot.ballByBall.filter(b=>b.innings_id===i.id&&b.event_type!=='strike_swap');
    const batting=snapshot.batting.filter(b=>b.innings_id===i.id);
    const bowling=snapshot.bowling.filter(b=>b.innings_id===i.id);
    const played=unique([...events.flatMap(b=>[b.batsman_id,b.non_striker_id]),...batting.map(b=>b.player_id),...(i.retired_hurt_ids??[])]);
    const left=unique([...played,...squad(i.batting_team_id)]);
    const right=unique([...events.map(b=>b.bowler_id),...bowling.map(b=>b.bowler_id),...squad(i.bowling_team_id)]);
    if(!bat||!bowl||!squad(bat.id).length||!squad(bowl.id).length||[...left,...right].some(id=>!names[id]))return null;
    const rows=Math.max(left.length,right.length);
    return {i,bat,bowl,batting,bowling,left,right,played,rows};
  });
}

function logo(url?:string|null):Promise<HTMLImageElement|null>{
  if(!url)return Promise.resolve(null);
  return new Promise(resolve=>{
    const img=new Image();
    const timer=setTimeout(()=>resolve(null),4000);
    img.crossOrigin='anonymous';
    img.onload=()=>{clearTimeout(timer);resolve(img);};
    img.onerror=()=>{clearTimeout(timer);resolve(null);};
    img.src=url;
  });
}

export async function scorecardPNG(props:Props){
  const cards=sections(props);
  const [first,second]=cards;
  if(!first||!second)throw Error('Waiting for both lineups and scores. Refresh the match and try again.');
  const {names,snapshot:{match}}=props;
  const [badge,a,b]=await Promise.all([logo('/assets/images/broadcast/dpl.png'),logo(first.bat.logo_url),logo(second.bat.logo_url)]);
  const canvas=document.createElement('canvas');
  const W=canvas.width=2000, H=canvas.height=260+(first.rows+second.rows)*78+2*220+200;
  const c=canvas.getContext('2d');
  if(!c)throw Error('Image creation is unavailable in this browser.');
  const gold='#ffda83', ink='#0d213c', muted='#485e78';
  const rect=(x:number,y:number,w:number,h:number,color:string|CanvasGradient)=>{
    c.fillStyle=color;c.fillRect(x,y,w,h);
  };
  const label=(value:unknown,x:number,y:number,size:number,max:number,color='#ffffff',align:CanvasTextAlign='left',weight=700)=>{
    c.font=weight+' '+size+'px Arial, sans-serif';c.fillStyle=color;
    c.textAlign=align;c.textBaseline='middle';c.fillText(String(value),x,y,max);
  };
  const crest=(img:HTMLImageElement|null,x:number,y:number,r:number)=>{
    if(!img)return;
    c.save();c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.clip();
    c.drawImage(img,x-r,y-r,r*2,r*2);c.restore();c.strokeStyle=gold;c.lineWidth=3;c.stroke();
  };
  const bg=c.createLinearGradient(0,0,W,H);
  bg.addColorStop(0,'#16385c');bg.addColorStop(.5,'#071429');bg.addColorStop(1,'#102c4e');
  rect(0,0,W,H,bg);rect(0,0,W,10,gold);
  for(let j=0;j<12;j++){
    c.strokeStyle='#ffffff0b';c.lineWidth=4;c.beginPath();
    c.ellipse(990,-190,1100+j*56,350+j*19,0,0,Math.PI);c.stroke();
  }
  if(badge)c.drawImage(badge,44,33,202,196);
  label('DEVJINAGAR PREMIER LEAGUE   /   SEASON 2',274,75,40,1170,gold);
  label(first.bat.short_name+'  vs  '+second.bat.short_name,269,167,98,1080);
  label('MATCH '+String(match.match_number).padStart(2,'0'),1930,85,55,520,'#fff','right');
  label('FINAL SCORECARD',1930,159,34,530,gold,'right');
  let y=244;
  for(const card of [first,second]){
    const {i,bat,bowl,left,right,rows,played,batting,bowling}=card;
    const band=c.createLinearGradient(54,0,1946,0);
    band.addColorStop(0,colors[bat.short_name]||'#135680');band.addColorStop(1,'#101f38');
    rect(54,y,1892,118,band);rect(54,y,8,118,gold);
    const mark=card===first?a:b;
    crest(mark,134,y+59,48);
    label(bat.short_name,204,y+62,62,290);
    label('INNINGS '+i.inning_number,512,y+62,34,275,gold);
    label('Extras '+(i.extras_total??0),850,y+62,37,240);
    label(formatOvers(i.legal_balls)+' overs',1160,y+62,42,315);
    label(i.total_runs+'/'+i.wickets_fall,1904,y+62,78,391,'#fff','right');
    y+=118;rect(54,y,1892,66,'#132944');
    label(bat.short_name+'  BATTING',84,y+34,32,426,gold);
    label(bowl.short_name+'  BOWLING',1066,y+34,32,425,gold);
    const xs=[574,655,735,815,1000], xr=[1575,1660,1750,1918];
    ['R','B','4s','6s','SR'].forEach((v,k)=>label(v,xs[k],y+34,31,105,'#fff','right'));
    ['O','R','W','ECON'].forEach((v,k)=>label(v,xr[k],y+34,31,110,'#fff','right'));
    y+=66;
    for(let n=0;n<rows;n++){
      const l=left[n],r=right[n],mid=y+39;
      rect(54,y,1892,78,n%2?'#e7eef7':'#fff');rect(1030,y,3,78,'#b4c4d6');
      if(l){
        const t=batting.find(v=>v.player_id===l);
        const active=played.includes(l);
        const status=!active?'Did not bat':!t?.is_out?(i.retired_hurt_ids?.includes(l)?'Retired hurt':'Not out'):t.dismissal_type==='run_out'?'Run out':
          t.dismissal_type&&t.dismissal_type!=='simple_out'?String(t.dismissal_type).replace(/_/g,' '):'Out';
        label(names[l],84,y+26,36,421,ink);
        label(status,84,y+60,26,420,status==='Not out'?'#006a55':muted);
        if(active)[t?.runs??0,t?.balls??0,t?.fours??0,t?.sixes??0,rate(t?.runs,t?.balls,100)].forEach((v,k)=>
          label(v,xs[k],mid,36,k===4?155:69,k===0?ink:muted,'right',k===0?800:500));
      }
      if(r){
        const t=bowling.find(v=>v.bowler_id===r);
        label(names[r],1066,mid,36,409,ink);
        if(t)[formatOvers(t.legal_balls),t.runs_conceded,t.wickets,rate(t.runs_conceded,t.legal_balls,6)].forEach((v,k)=>
          label(v,xr[k],mid,36,k===3?148:79,k===2?ink:muted,'right',k===2?800:500));
        else label('Did not bowl',1918,mid,31,334,muted,'right',500);
      }
      y+=78;
    }
    y+=36;
  }
  rect(54,y,1892,4,gold);
  label(match.result||'Match completed',1000,y+75,64,1820,gold,'center');
  label('DEVADHIRAJ PRESENTS   •   DPL SEASON 2',1000,y+155,30,1700,'#d3e0f2','center');
  return new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('PNG export failed. Please retry.')),'image/png'));
}

export function ScorecardDownload(props:Props){
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  async function download(){
    setBusy(true);setError('');
    try{
      const blob=await scorecardPNG(props);
      const url=URL.createObjectURL(blob),link=document.createElement('a');
      link.href=url;link.download='DPL-S2-Match-'+props.snapshot.match.match_number+'.png';
      document.body.appendChild(link);link.click();link.remove();
      setTimeout(()=>URL.revokeObjectURL(url),60000);
    }catch(e){setError((e as Error).message);}
    finally{setBusy(false);}
  }
  return <div className="mb-5 text-center">
    <button type="button" onClick={download} disabled={busy} className="w-full rounded-xl bg-amber-300 px-5 py-3 font-bold text-black disabled:opacity-60">
      {busy?'Preparing both innings…':'↓ Download scorecard PNG'}
    </button>
    <p role="status" className={'mt-2 text-xs '+(error?'text-red-300':'text-white/70')}>{error||'Both innings · All players · One image'}</p>
  </div>;
}
