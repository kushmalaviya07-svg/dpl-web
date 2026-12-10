import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { NavLink, useLocation } from 'react-router-dom';
import { Download, X, House, CalendarDays, Users, Trophy, ChartNoAxesColumn } from 'lucide-react';
import './mobile046.css';

interface InstallPrompt extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{outcome: 'accepted' | 'dismissed'}>;
}
const displayMode = window.matchMedia('(display-mode: standalone)');
function isStandalone() { return displayMode.matches || (navigator as Navigator & { standalone?: boolean }).standalone === true; }
function isAppleMobile() { return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); }
function getSession(key: string) { try { return sessionStorage.getItem(key); } catch { return null; } }
function setSession(key: string) { try { sessionStorage.setItem(key, '1'); } catch {} }
function restricted(path: string) { return /^\/(admin|overlay)(\/|$)/.test(path) || /^\/auction\/projector\/?$/.test(path); }
let pendingPrompt: InstallPrompt | null = null;
let installed = isStandalone();
// Register before React mounts, because the install event can arrive early.
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  pendingPrompt = event as InstallPrompt;
  window.dispatchEvent(new Event('dpl-install-change'));
});
window.addEventListener('appinstalled', () => {
  pendingPrompt = null;
  installed = true;
  window.dispatchEvent(new Event('dpl-install-change'));
});
if (import.meta.env.PROD && 'serviceWorker' in navigator && window.isSecureContext) {
  const register = () => { navigator.serviceWorker.register('/sw.js', {scope: '/', updateViaCache: 'none'}).catch(error => console.warn('DPL app registration:', error)); };
  if (document.readyState === 'complete') register(); else window.addEventListener('load', register, {once: true});
}
// Replace the existing browser welcome only for a standalone app launch; keep the website intro intact.
const launchSplash = isStandalone() && !restricted(window.location.pathname) && !getSession('dpl-app046-splash') && !window.matchMedia('(prefers-reduced-motion: reduce)').matches && (() => { try { return localStorage.getItem('dpl-motion35') !== 'Off'; } catch { return true; } })();
if (launchSplash) setSession('dpl-welcome041-seen');

export function MobileExperience() {
  const {pathname} = useLocation();
  const [standalone, setStandalone] = useState(isStandalone);
  const [available, setAvailable] = useState(!!pendingPrompt);
  const [isInstalled, setIsInstalled] = useState(installed);
  const [guide, setGuide] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dismissed, setDismissed] = useState(() => !!getSession('dpl-install046-dismiss'));
  const [splash, setSplash] = useState(launchSplash);
  const [hasNav, setHasNav] = useState(() => !!document.querySelector('.arena-bottom'));
  const dialogRef = useRef<HTMLDialogElement>(null);
  const blocked = restricted(pathname);
  useEffect(() => {
    const refresh = () => { setStandalone(isStandalone()); setAvailable(!!pendingPrompt); setIsInstalled(installed); };
    window.addEventListener('dpl-install-change', refresh);
    if (displayMode.addEventListener) displayMode.addEventListener('change', refresh); else displayMode.addListener(refresh);
    refresh();
    return () => { window.removeEventListener('dpl-install-change', refresh); if (displayMode.removeEventListener) displayMode.removeEventListener('change', refresh); else displayMode.removeListener(refresh); };
  }, []);
  useEffect(() => {
    if (!standalone || blocked) return;
    const refresh = () => setHasNav(!!document.querySelector('.arena-bottom'));
    const observer = new MutationObserver(refresh);
    const root = document.getElementById('root');
    if (root) observer.observe(root, {childList: true, subtree: true});
    refresh(); return () => observer.disconnect();
  }, [standalone, blocked, pathname]);
  useEffect(() => { if (blocked) setGuide(false); }, [blocked]);
  useEffect(() => {
    if (!splash) return;
    const timer = window.setTimeout(() => { setSession('dpl-app046-splash'); setSplash(false); }, 2100);
    return () => clearTimeout(timer);
  }, [splash]);
  useEffect(() => {
    if (!guide || blocked) return;
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => { if (dialog?.open) dialog.close(); };
  }, [guide, blocked]);
  useEffect(() => {
    if (!standalone || blocked) return;
    document.documentElement.classList.add('dpl-app046');
    return () => document.documentElement.classList.remove('dpl-app046');
  }, [standalone, blocked]);
  async function install() {
    if (busy) return;
    const prompt = pendingPrompt;
    if (!prompt) { setGuide(true); return; }
    pendingPrompt = null; setAvailable(false); setBusy(true);
    try { await prompt.prompt(); const choice = await prompt.userChoice; if (choice.outcome === 'accepted') { installed = true; setIsInstalled(true); } }
    catch { setGuide(true); }
    finally { setBusy(false); }
  }
  if (blocked) return null;
  const showInstall = !standalone && !isInstalled && !dismissed && pathname === '/';
  return createPortal(<>
    {showInstall && <div className="dpl046-install" aria-label="Install DPL Live">
      <img src="/pwa/icon-192.png" alt="" width="42" height="42"/>
      <div><b>DPL LIVE</b><small>Free app · Android &amp; iPhone</small></div>
      <button className="dpl046-install-btn" onClick={install} disabled={busy} title={available ? "Install DPL Live" : "Installation instructions"}><Download size={16}/>{busy?'Opening…':'Install app'}</button>
      <button className="dpl046-close" aria-label="Dismiss install banner for this session" onClick={()=>{setSession('dpl-install046-dismiss');setDismissed(true)}}><X size={18}/></button>
    </div>}
    {guide && <dialog ref={dialogRef} className="dpl046-dialog" aria-label="Install DPL Live instructions" onCancel={()=>setGuide(false)} onClose={()=>setGuide(false)}>
      <button className="dpl046-close" aria-label="Close installation instructions" onClick={()=>setGuide(false)}><X size={22}/></button>
      <img src="/pwa/icon-192.png" alt="DPL Live" width="72" height="72"/><h2>Install DPL Live</h2>
      {isAppleMobile()?<p>Open this website in Safari. Tap <b>Share</b>, choose <b>Add to Home Screen</b>, then tap <b>Add</b>. If opened inside WhatsApp or Instagram, open in Safari first.</p>:<p>Open this website in Chrome or Edge. Open the browser menu and select <b>Install app</b> or <b>Add to Home screen</b>. On desktop, look for the install icon in the address bar. If you are in an in-app browser, open in Chrome first.</p>}
      <p className="dpl046-note">No download fee. Live scores require internet.</p><button className="dpl046-install-btn" onClick={()=>setGuide(false)}>Done</button>
    </dialog>}
    {standalone && !hasNav && <nav className="dpl046-fallback-nav" aria-label="App navigation">{[{to:'/',name:'Home',Icon:House},{to:'/matches',name:'Matches',Icon:CalendarDays},{to:'/points',name:'Points Table',Icon:Trophy},{to:'/leaders',name:'Stats',Icon:ChartNoAxesColumn},{to:'/teams',name:'Teams',Icon:Users}].map(({to,name,Icon})=><NavLink key={to} to={to} end={to==='/'}><Icon size={20}/>{name}</NavLink>)}</nav>}
    {splash && <div className="dpl046-splash" aria-hidden="true"><div className="dpl046-splash-ring"/><div className="dpl046-splash-core"><img src="/pwa/icon-512.png" alt=""/><strong>DPL LIVE</strong><span>SEASON 02 · DEVJINAGAR</span><i/></div></div>}
  </>,document.body);
}
