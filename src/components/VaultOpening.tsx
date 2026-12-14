import React,{useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import './vault-opening.css';

const KEY='dpl-cricket-vault-intro-seen';
function shouldShow(){
  try{return !sessionStorage.getItem(KEY)&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches}
  catch{return true}
}

export function VaultOpening(){
  const [active,setActive]=useState(shouldShow);
  const [leaving,setLeaving]=useState(false);
  const finished=useRef(false);
  const timer=useRef<number|undefined>(undefined);

  const finish=()=>{
    if(finished.current)return;
    finished.current=true;
    setLeaving(true);
    try{sessionStorage.setItem(KEY,'1')}catch{}
    // Let the vault fly-through finish FIRST. Then reveal the real homepage.
    timer.current=window.setTimeout(()=>{
      setActive(false);
      window.setTimeout(()=>{
        const root=document.getElementById('root');
        if(!root)return;
        root.classList.remove('vault-page-reveal');
        // Force a clean animation restart on every intro entry.
        void root.offsetWidth;
        root.classList.add('vault-page-reveal');
        root.addEventListener('animationend',()=>{
          root.classList.remove('vault-page-reveal');
        },{once:true});
      },60);
    },1350);
  };

  useEffect(()=>{
    if(!active)return;
    const root=document.getElementById('root');
    const oldInert=root?.inert??false;
    const oldOverflow=document.body.style.overflow;
    if(root)root.inert=true;
    document.body.style.overflow='hidden';
    const onKey=(e:KeyboardEvent)=>{if(e.key!=='Tab')finish()};
    window.addEventListener('keydown',onKey);
    return()=>{
      if(timer.current!==undefined)window.clearTimeout(timer.current);
      window.removeEventListener('keydown',onKey);
      if(root)root.inert=oldInert;
      document.body.style.overflow=oldOverflow;
    };
  },[active]);

  if(!active)return null;
  return createPortal(
    <div className={`vault-opening vault-click-anywhere ${leaving?'is-leaving':''}`}
      role="dialog" aria-modal="true"
      aria-label="DPL The Cricket Vault. Click or touch anywhere to enter."
      onPointerDown={finish} style={{cursor:'pointer',touchAction:'manipulation'}}>
      <div className="vo-atmosphere"/><div className="vo-grid"/>
      <div className="vo-particles">
        {Array.from({length:38},(_,i)=><i key={i} style={{left:`${(i*29+7)%100}%`,top:`${(i*47+13)%100}%`,animationDelay:`-${i%9}s`}}/>)}
      </div>
      <div className="vo-door-scene">
        <div className="vo-door-shadow"/>
        <div className="vo-door">
          <div className="vo-door-ring r1"/><div className="vo-door-ring r2"/><div className="vo-door-ring r3"/>
          <div className="vo-door-face">
            <div className="vo-locks"/>
            <div className="vo-core">
              <img src="/assets/images/broadcast/dpl.png" alt="DPL Devjinagar Premier League crest"/>
              <span>DEVJINAGAR · SEASON 02</span>
            </div>
          </div>
        </div>
        <div className="vo-light-beam"/>
      </div>
      <div className="vo-copy">
        <small>DEVADHIRAJ YUVA MANDAL PRESENTS</small>
        <h1>THE CRICKET<br/><em>VAULT</em></h1>
        <p>{leaving?'ACCESS GRANTED · OPENING THE VAULT':'A WORLD SEALED IN LEGACY.'}</p>
      </div>
      <div className="vo-top"><span>DPL / DIGITAL EXPERIENCE</span><span>SEASON 02 · 2026</span></div>
      {!leaving&&<div className="vo-tap-hint"><span className="vo-tap-pulse"/><b>CLICK OR TOUCH ANYWHERE TO ENTER</b><small>THE VAULT IS WAITING</small></div>}
      {leaving&&<div className="vo-access-status"><i/> ACCESS GRANTED <span>ENTERING THE DPL WORLD</span></div>}
      <div className="vo-bottom"><span><i/> VAULT SYSTEM ONLINE</span><span className="vo-skip-label">{leaving?'WELCOME TO DPL':'TAP ANYWHERE ↗'}</span></div>
      <div className="vo-progress"/>
    </div>,document.body
  );
}
