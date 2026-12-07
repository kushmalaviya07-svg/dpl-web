import React,{useEffect,useState} from 'react';
import {LivingField} from './Immersive';
import {useLocation} from 'react-router-dom';
export function MotionDirector(){
 const {pathname}=useLocation(); const [mode,setMode]=useState(()=>{try{return localStorage.getItem("dpl-motion35")||"Auto"}catch{return "Auto"}}); const paused=mode==="Off"; const admin=pathname.startsWith('/admin')||pathname.startsWith('/overlay');
 useEffect(()=>{try{localStorage.setItem("dpl-motion35",mode)}catch{}document.documentElement.dataset.motion=mode;},[mode]);
 useEffect(()=>{if(admin)return; const root=document.documentElement; root.classList.toggle('mx-paused',paused); return()=>root.classList.remove('mx-paused');},[paused,admin]);
 useEffect(()=>{if(admin||paused||window.matchMedia('(prefers-reduced-motion: reduce)').matches||!('IntersectionObserver' in window))return;
 const seen=new WeakSet<Element>(); const observer=new IntersectionObserver(entries=>entries.forEach(e=>{if(e.isIntersecting){e.target.classList.add('mx-enter');observer.unobserve(e.target);}}),{threshold:.12});
 const scan=()=>document.querySelectorAll('.dpl-public main .arena-directory a, .dpl-public main .arena-teams a, .dpl-public main .dpl-section, .dpl-public main .dpl-team, .dpl-public main .dpl-fixture, .dpl-public main .elite-squad, .dpl-public main .signature-partner').forEach((el,i)=>{if(seen.has(el))return;seen.add(el);(el as HTMLElement).style.setProperty('--mx-delay',`${i%4*85}ms`);observer.observe(el);});
 scan(); const mutation=new MutationObserver(scan);const root=document.getElementById('root');if(root)mutation.observe(root,{childList:true,subtree:true});return()=>{mutation.disconnect();observer.disconnect();};},[pathname,admin,paused]);
 useEffect(()=>{if(admin||paused)return;let frame=0;const update=()=>{frame=0;const max=document.documentElement.scrollHeight-window.innerHeight;document.documentElement.style.setProperty('--mx-progress',String(max>0?Math.min(1,Math.max(0,window.scrollY/max)):0));};const scroll=()=>{if(!frame)frame=requestAnimationFrame(update);};update();window.addEventListener('scroll',scroll,{passive:true});window.addEventListener('resize',scroll);return()=>{cancelAnimationFrame(frame);window.removeEventListener('scroll',scroll);window.removeEventListener('resize',scroll);};},[pathname,admin,paused]);
 if(admin)return null;return <>{mode==="Ultra"&&pathname==="/"&&<LivingField mode={mode}/>}<label className="im-mode">Motion <select value={mode} onChange={e=>setMode(e.target.value)}>{["Auto","Ultra","Lite","Off"].map(m=><option key={m}>{m}</option>)}</select></label></>;
}
