import React,{useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import './welcome041.css';
const key='dpl-welcome041-seen';
function shouldPlay(){try{return !sessionStorage.getItem(key)&&localStorage.getItem('dpl-motion35')!=='Off'&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches}catch{return !window.matchMedia('(prefers-reduced-motion: reduce)').matches}}
export function WelcomeIntro(){
 const [active,setActive]=useState(shouldPlay);const [exit,setExit]=useState(false);const skip=useRef<HTMLButtonElement>(null);
 useEffect(()=>{if(!active)return;const root=document.getElementById('root');const previous=document.activeElement as HTMLElement|null;const overflow=document.body.style.overflow;const wasInert=root?.inert; if(root)root.inert=true;document.body.style.overflow='hidden';skip.current?.focus({preventScroll:true});const onKey=(e:KeyboardEvent)=>{if(e.key==='Escape')setExit(true);if(e.key==='Tab'){e.preventDefault();skip.current?.focus()}};window.addEventListener('keydown',onKey);const timer=window.setTimeout(()=>setExit(true),3650);return()=>{clearTimeout(timer);window.removeEventListener('keydown',onKey);if(root)root.inert=!!wasInert;document.body.style.overflow=overflow;previous?.focus({preventScroll:true})}},[active]);
 useEffect(()=>{if(!exit||!active)return;const timer=window.setTimeout(()=>{try{sessionStorage.setItem(key,'1')}catch{}setActive(false)},850);return()=>clearTimeout(timer)},[exit,active]);
 if(!active)return null;
 return createPortal(<div className={`ne41-intro${exit?' ne41-exit':''}`} role="dialog" aria-modal="true" aria-label="Devadhiraj Yuva Mandal welcomes you">
 <div className="ne41-grid" aria-hidden="true"/><div className="ne41-halo" aria-hidden="true"/><div className="ne41-beams" aria-hidden="true"/>
 <div className="ne41-particles" aria-hidden="true">{Array.from({length:24},(_,i)=><i key={i} style={{'--x':`${(i*37+9)%100}%`,'--y':`${(i*61+11)%100}%`,'--delay':`${(i%8)*.13}s`,'--drift':`${(i%2?1:-1)*(20+i*3)}px`} as React.CSSProperties}/>)}</div>
 <div className="ne41-frame" aria-hidden="true"/><div className="ne41-top"><span>DEVJINAGAR / 2026</span><span>SEASON 02 / OPENING CEREMONY</span></div>
 <div className="ne41-stage"><div className="ne41-eyebrow">A ROYAL WELCOME FROM</div><div className="ne41-emblem"><div className="ne41-ring"/><div className="ne41-ring inner"/><img src="/assets/images/broadcast/organizer.png" alt=""/></div><div className="ne41-name">DEVADHIRAJ</div><div className="ne41-mandal">YUVA MANDAL</div><div className="ne41-welcome">WELCOMES YOU TO</div><div className="ne41-season">DPL <span>SEASON 02</span></div><div className="ne41-tag">ONE COMMUNITY. ONE PASSION. ONE LEGACY.</div></div>
 <div className="ne41-bottom"><span>THE NEXT ERA OF CRICKET</span><button ref={skip} onClick={()=>setExit(true)}>SKIP INTRO <span aria-hidden="true">↗</span></button></div><div className="ne41-progress" aria-hidden="true"/><div className="ne41-wipe" aria-hidden="true"/>
 </div>,document.body)
}
