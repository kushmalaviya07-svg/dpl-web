import React,{useEffect,useState} from 'react';
import {DPLLogo} from './Layout';
import './stadium-flythrough.css';

const sparks=Array.from({length:64},(_,i)=>({x:(i*37)%100,y:(i*61)%100,d:(i%9)+5,delay:-((i*0.73)%12)}));

export function StadiumFlythrough(){
 const [visible,setVisible]=useState(()=>!sessionStorage.getItem('dpl-intro-seen'));
 const [phase,setPhase]=useState(0);
 useEffect(()=>{
  if(!visible)return;
  const a=window.setTimeout(()=>setPhase(1),900);
  const b=window.setTimeout(()=>setPhase(2),3600);
  const c=window.setTimeout(()=>{setPhase(3);sessionStorage.setItem('dpl-intro-seen','1');},6900);
  const d=window.setTimeout(()=>setVisible(false),8200);
  return()=>[a,b,c,d].forEach(window.clearTimeout);
 },[visible]);
 if(!visible)return null;
 const skip=()=>{sessionStorage.setItem('dpl-intro-seen','1');setVisible(false)};
 return <div className={`stadium-intro phase-${phase}`} role="dialog" aria-label="DPL cinematic stadium introduction">
  <div className="intro-sky"/><div className="intro-fog fog-one"/><div className="intro-fog fog-two"/>
  <div className="intro-roof roof-left"/><div className="intro-roof roof-right"/>
  <div className="intro-floodlight light-left"><i/><i/><i/><i/><i/></div><div className="intro-floodlight light-right"><i/><i/><i/><i/><i/></div>
  <div className="intro-crowd"><div className="crowd-lights"/></div>
  <div className="intro-pitch"><div className="pitch-line"/><div className="pitch-stumps"/></div>
  <div className="intro-particles">{sparks.map((s,i)=><i key={i} style={{left:s.x+'%',top:s.y+'%',animationDuration:s.d+'s',animationDelay:s.delay+'s'}}/>)}</div>
  <div className="intro-tunnel tunnel-a"/><div className="intro-tunnel tunnel-b"/>
  <div className="intro-brand"><span>DEVADHIRAJ YUVA MANDAL PRESENTS</span><img src={DPLLogo} alt="DPL crest"/><strong>DPL <em>SEASON 02</em></strong><small>DEVJINAGAR PREMIER LEAGUE</small></div>
  <div className="intro-caption">{phase<2?'THE STADIUM IS WAKING UP':'WELCOME TO THE ARENA'}</div>
  <div className="intro-progress"><i/></div>
  <button className="intro-skip" onClick={skip}>SKIP INTRO ↗</button>
 </div>
}
