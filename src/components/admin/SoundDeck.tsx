import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AudioLines, Download, Bookmark, FolderUp, Headphones, Music2, Play, Plus, Search, Square, Trash2, Volume2, X, Laugh, Flame, Trophy, PartyPopper, Sparkles, Pencil, SlidersHorizontal } from 'lucide-react';

type SoundCategory = 'Funny' | 'Roast' | 'Entry' | 'Celebration' | 'Reaction' | 'Custom';
type SoundTrack = { id: string; name: string; category: SoundCategory; blob: Blob; extension?:string; favorite: boolean; createdAt: number };
const DB_NAME = 'dpl-local-sound-deck';
const STORE = 'tracks';

const formats:Record<string,string> = {mp3:'audio/mpeg',wav:'audio/wav',m4a:'audio/mp4',aac:'audio/aac',ogg:'audio/ogg',opus:'audio/ogg',flac:'audio/flac',webm:'audio/webm'};
function downloadSong(track:SoundTrack){
  const url=URL.createObjectURL(track.blob);
  const a=document.createElement('a');
  a.href=url;
  a.download=track.name.replace(/[\\/:*?"<>|]/g,'_')+'.'+(track.extension||'mp3');
  a.click();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}

function openSoundDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) return reject(new Error('This browser does not support local audio storage.'));
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Could not open local sound library.'));
  });
}
function readTracks(db: IDBDatabase): Promise<SoundTrack[]> {
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE, 'readonly').objectStore(STORE).getAll();
    req.onsuccess = () => resolve((req.result as SoundTrack[]).sort((a, b) => b.createdAt - a.createdAt));
    req.onerror = () => reject(req.error);
  });
}
function writeTrack(db: IDBDatabase, track: SoundTrack): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx=db.transaction(STORE,'readwrite');
    tx.oncomplete=()=>resolve();
    tx.onabort=()=>reject(tx.error||new Error('Could not save audio. Check browser storage.'));
    tx.objectStore(STORE).put(track);
  });
}
function removeTrack(db: IDBDatabase, id: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE, 'readwrite').objectStore(STORE).delete(id);
    req.onsuccess = () => resolve(); req.onerror = () => reject(req.error);
  });
}

const categories: SoundCategory[] = ['Funny', 'Roast', 'Entry', 'Celebration', 'Reaction', 'Custom'];

export const SoundDeck: React.FC = () => {
  const [tracks, setTracks] = useState<SoundTrack[]>([]);
  const [category, setCategory] = useState<'All' | SoundCategory | 'Favorites'>('All');
  const [query, setQuery] = useState('');
  const [volume, setVolume] = useState(0.8);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [playingName, setPlayingName] = useState('');
  const [durations, setDurations] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [notice,setNotice]=useState('');
  const [adding, setAdding] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const dbRef = useRef<IDBDatabase | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const refresh = useCallback(async () => {
    if (!dbRef.current) return;
    setTracks(await readTracks(dbRef.current));
  }, []);

  useEffect(() => {
    let alive = true;
    openSoundDb().then(async db => {
      if (!alive) { db.close(); return; }
      dbRef.current = db;
      await refresh();
      if (alive) setLoading(false);
    }).catch(e => { if (alive) { setError(e.message || 'Local sound library unavailable.'); setLoading(false); } });
    return () => {
      alive = false;
      if (audioRef.current) { audioRef.current.pause(); audioRef.current.src = ''; }
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
      dbRef.current?.close();
    };
  }, [refresh]);

  const stop = useCallback(() => {
    const audio = audioRef.current;
    if (audio) { audio.onerror=null; audio.onended=null; audio.pause(); audio.currentTime = 0; audio.src = ''; }
    if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    objectUrlRef.current = null;
    setPlayingId(null); setPlayingName('');
  }, []);

  const play = useCallback(async (track: SoundTrack) => {
    // Toggle behaviour: clicking the active pad again stops it; another pad replaces it.
    if (playingId === track.id) { stop(); return; }
    stop();
    const url = URL.createObjectURL(track.blob);
    objectUrlRef.current = url;
    const audio = new Audio(url);
    audio.volume = volume;
    audioRef.current = audio;
    audio.onended = () => { if (audioRef.current === audio) { setPlayingId(null); setPlayingName(''); if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current); objectUrlRef.current = null; } };
    audio.onerror = () => { setError(`Could not play ${track.name}. Try converting the file to MP3.`); setPlayingId(null); setPlayingName(''); };
    audio.onloadedmetadata = () => { const d = audio.duration; if (Number.isFinite(d)) setDurations(old => ({ ...old, [track.id]: `${Math.floor(d / 60)}:${String(Math.floor(d % 60)).padStart(2, '0')}` })); };
    try { await audio.play(); setPlayingId(track.id); setPlayingName(track.name); setError(''); }
    catch { setError('Browser blocked playback. Click the sound button again, and check the PC audio output.'); setPlayingId(null); setPlayingName(''); }
  }, [stop, volume, playingId]);

  useEffect(() => { if (audioRef.current) audioRef.current.volume = volume; }, [volume]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable)) return;
      if (event.code === 'Escape' && playingId) { event.preventDefault(); stop(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [playingId, stop]);

  const addFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    const db=dbRef.current;
    const selected=Array.from(files);
    if(fileRef.current)fileRef.current.value='';
    setNotice('');setError('');
    if(!db){setError('Local storage unavailable. Allow site data in this browser and reload.');return;}
    setAdding(true);
    let saved=0;
    const skipped:string[]=[];
    try {
      for(const file of selected){
        // Windows may label transferred MP3s as video/mpeg or omit the MIME type.
        const filename=file.name.replace(/(?:\.mp3)?\.mpeg$/i,'.mp3');
        const ext=filename.split('.').pop()?.toLowerCase()||'';
        const extension=Object.prototype.hasOwnProperty.call(formats,ext)?ext:file.type==='audio/mpeg'?'mp3':'';
        if(!extension||!file.size||!new Audio().canPlayType(formats[extension])){
          skipped.push(file.name);continue;
        }
        const name=filename.replace(/\.[^.]+$/,'').replace(/[_-]+/g,' ').trim();
        const blob=new Blob([await file.arrayBuffer()],{type:formats[extension]});
        await writeTrack(db,{id:crypto.randomUUID(),name:name||'Untitled audio',category:'Custom',blob,extension,favorite:false,createdAt:Date.now()});
        saved++;
      }
      if(skipped.length)setError('Empty or unsupported audio · '+skipped.join(', ')+'. Try MP3.');
    } catch(e) {
      setError('Import stopped. Check free space and browser storage. '+(e as Error).message);
    } finally {
      if(saved){
        setCategory('All');setQuery('');
        setNotice(saved+' of '+selected.length+' saved in this browser.');
        await refresh().catch(()=>setError('Reload to see saved songs.'));
      }
      setAdding(false);
    }
  };

  const updateTrack = async (track: SoundTrack, changes: Partial<SoundTrack>) => {
    if (!dbRef.current) return;
    await writeTrack(dbRef.current, { ...track, ...changes }); await refresh();
  };
  const deleteOne = async (track: SoundTrack) => {
    if (!dbRef.current || !window.confirm(`Delete “${track.name}” from this PC's sound library?`)) return;
    if (playingId === track.id) stop();
    await removeTrack(dbRef.current, track.id); await refresh();
  };

  const visible = useMemo(() => tracks.filter(t => (category === 'All' || (category === 'Favorites' ? t.favorite : t.category === category)) && t.name.toLowerCase().includes(query.toLowerCase())), [tracks, category, query]);

  const renameTrack = async (track: SoundTrack) => {
    const next = window.prompt('Rename sound effect', track.name);
    if (next && next.trim() && next.trim() !== track.name) await updateTrack(track, { name: next.trim() });
  };
  const categoryIcon = (c: SoundCategory) => c === 'Funny' ? Laugh : c === 'Roast' ? Flame : c === 'Entry' ? Trophy : c === 'Celebration' ? PartyPopper : c === 'Reaction' ? Sparkles : AudioLines;
  const accents: Record<SoundCategory, string> = { Funny: 'from-amber-400/20 to-orange-500/5 border-amber-300/25 text-amber-200', Roast: 'from-rose-500/20 to-red-500/5 border-rose-300/25 text-rose-200', Entry: 'from-sky-400/20 to-blue-500/5 border-sky-300/25 text-sky-200', Celebration: 'from-lime-400/20 to-emerald-500/5 border-lime-300/25 text-lime-200', Reaction: 'from-violet-400/20 to-fuchsia-500/5 border-violet-300/25 text-violet-200', Custom: 'from-cyan-400/20 to-teal-500/5 border-cyan-300/25 text-cyan-200' };

  return <aside className="dpl-sounddeck w-full xl:w-[390px] xl:shrink-0 rounded-2xl border border-white/10 bg-[#080f1c] p-4 text-white shadow-[0_20px_70px_rgba(0,0,0,.45)]">
    <style>{`
      .dpl-sounddeck{color-scheme:dark}.dpl-sounddeck .sd-scroll{max-height:560px;overflow:auto;scrollbar-width:thin;scrollbar-color:#475569 transparent}
      .dpl-sounddeck button:focus-visible,.dpl-sounddeck input:focus-visible,.dpl-sounddeck select:focus-visible{outline:2px solid #bef264;outline-offset:2px}
      .dpl-sounddeck .sd-card{position:relative;isolation:isolate;overflow:hidden;min-height:142px;border-radius:14px;background-color:#0b1726;background-blend-mode:screen;transition:transform .22s cubic-bezier(.2,.8,.2,1),border-color .22s ease,box-shadow .22s ease,filter .22s ease}
      .dpl-sounddeck .sd-card:before{content:'';position:absolute;inset:0;z-index:0;pointer-events:none;background:radial-gradient(circle at 92% 8%,currentColor 0,transparent 38%),linear-gradient(135deg,#ffffff0b,transparent 48%,#00000022)}
      .dpl-sounddeck .sd-card:after{content:'';position:absolute;inset:0;z-index:0;pointer-events:none;opacity:.22;background:repeating-linear-gradient(135deg,transparent 0 13px,#ffffff12 14px,transparent 15px 27px);mask-image:linear-gradient(130deg,#000,transparent 78%)}
      .dpl-sounddeck .sd-card:hover{transform:translateY(-3px) scale(1.015);border-color:#ffffff75;box-shadow:0 14px 30px #0009,0 0 20px currentColor;filter:saturate(1.18)}
      .dpl-sounddeck .sd-card.active{border-color:#bef264;box-shadow:0 0 0 1px #bef26488,0 0 28px #a3e63545,0 14px 28px #0008}
      .dpl-sounddeck .sd-card .sd-card-wave i{display:block;width:2px;border-radius:4px;background:currentColor;opacity:.72;height:var(--bar-height,7px)}
      .dpl-sounddeck .sd-card.active .sd-card-wave i{animation:sdCardBeat .48s ease-in-out infinite alternate}
      .dpl-sounddeck .sd-card.active .sd-card-wave i:nth-child(2n){animation-delay:.12s}.dpl-sounddeck .sd-card.active .sd-card-wave i:nth-child(3n){animation-delay:.24s}
      @keyframes sdCardBeat{from{transform:scaleY(.45);opacity:.45}to{transform:scaleY(1.5);opacity:1}}
      .dpl-sounddeck .sd-wave i{display:block;width:3px;border-radius:8px;background:currentColor;opacity:.8;animation:sdPulse .7s ease-in-out infinite alternate}
      .dpl-sounddeck .sd-wave i:nth-child(2n){animation-delay:.18s}.dpl-sounddeck .sd-wave i:nth-child(3n){animation-delay:.34s}.dpl-sounddeck .sd-wave i:nth-child(4n){animation-delay:.48s}
      @keyframes sdPulse{from{height:5px;opacity:.35}to{height:22px;opacity:1}}
      @media(min-width:1280px){.dpl-sounddeck{position:sticky;top:14px;align-self:flex-start}}
      @media(prefers-reduced-motion:reduce){.dpl-sounddeck .sd-wave i{animation:none}}
    `}</style>
    <div className="flex items-center justify-between gap-2 mb-4">
      <div className="flex items-center gap-3"><div className="h-11 w-11 rounded-xl border border-lime-300/20 bg-gradient-to-br from-lime-300/20 to-cyan-400/10 text-lime-200 flex items-center justify-center"><AudioLines className="w-6 h-6"/></div><div><h2 className="font-black tracking-[.12em] text-sm">DPL SOUND DECK</h2><p className="text-[9px] text-white/40 tracking-[.22em]">SFX MIXER · LOCAL OUTPUT</p></div></div>
      <span className="text-[9px] rounded-full px-2.5 py-1.5 bg-emerald-400/10 text-emerald-300 border border-emerald-300/20 font-bold tracking-wider">● PC ONLY</span>
    </div>
    <div className="rounded-xl border border-white/10 bg-gradient-to-r from-[#172638] to-[#101a29] p-3 mb-3">
      <div className="flex items-center justify-between gap-2"><div className="flex items-center gap-2 text-xs font-bold tracking-wider text-white/70"><Headphones className="w-4 h-4 text-lime-300"/> OUTPUT MONITOR</div><span className={`text-[9px] font-bold tracking-widest ${playingId ? 'text-lime-300' : 'text-white/35'}`}>{playingId ? '● PLAYING' : '○ STANDBY'}</span></div>
      <div className="mt-2 flex items-center gap-3"><div className="min-w-0 flex-1"><div className="text-sm font-bold truncate">{playingName || 'No sound triggered'}</div><div className="text-[10px] text-white/35 mt-0.5">{playingId ? 'Click the active pad again to stop' : 'Select an effect card to play once'}</div></div>
        <div className={`sd-wave flex h-7 items-center gap-[3px] text-lime-300 ${playingId ? '' : 'opacity-20'}`}>{Array.from({length:13},(_,i)=><i key={i} style={{height:playingId?undefined:4}}/>)}</div>
        <button type="button" onClick={stop} disabled={!playingId} title="Stop all audio" className="rounded-lg border border-rose-400/25 bg-rose-500/10 p-2.5 text-rose-200 disabled:opacity-25"><Square className="h-3.5 w-3.5 fill-current"/></button>
      </div>
      <div className="mt-3 flex items-center gap-2"><Volume2 className="h-3.5 w-3.5 text-white/45"/><input aria-label="Master volume" className="flex-1 accent-lime-300" type="range" min="0" max="1" step="0.05" value={volume} onChange={e=>setVolume(Number(e.target.value))}/><span className="w-9 text-right text-[10px] tabular-nums text-white/55">{Math.round(volume*100)}%</span></div>
    </div>
    <div className="flex gap-2 mb-3">
      <button type="button" onClick={()=>fileRef.current?.click()} disabled={adding||loading} className="flex-1 rounded-xl bg-gradient-to-r from-lime-300 to-lime-200 py-3 text-xs font-black tracking-wider text-slate-950 shadow-[0_5px_22px_#a3e63525] hover:brightness-110 disabled:opacity-50"><span className="inline-flex items-center gap-2"><FolderUp className="h-4 w-4"/>{adding?'IMPORTING…':'UPLOAD SOUND EFFECTS'}</span></button>
      <input ref={fileRef} type="file" accept="audio/*,.mp3,.mpeg,.wav,.m4a,.aac,.ogg,.opus,.flac,.webm" multiple className="hidden" onChange={e=>void addFiles(e.target.files)}/>
      <button type="button" onClick={()=>{setCategory('All');setQuery('');}} className="rounded-xl border border-white/10 bg-white/5 px-3 text-white/60 hover:bg-white/10" title="Reset filters"><SlidersHorizontal className="h-4 w-4"/></button>
    </div>
    <p className="mb-2 text-xs text-white/70">Switching PCs? Download each song ↓ on the old PC, then upload the files here.</p>
    {notice&&<p role="status" className="mb-2 text-xs text-lime-200">{notice}</p>}
    {error&&<div role="alert" className="mt-3 rounded-lg border border-red-400/20 bg-red-500/10 p-2 text-xs text-red-200">{error}<button type="button" onClick={()=>setError('')} className="float-right"><X className="h-3 w-3"/></button></div>}
    <div className="relative mb-3"><Search className="absolute left-3 top-3 h-4 w-4 text-white/30"/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search your sound effects…" className="w-full rounded-xl border border-white/10 bg-[#111d2c] py-2.5 pl-9 pr-3 text-xs placeholder:text-white/30"/></div>
    <div className="mb-3 flex flex-wrap gap-1.5">{(['All','Favorites',...categories] as const).map(c=><button type="button" key={c} onClick={()=>setCategory(c)} className={`rounded-full border px-2.5 py-1.5 text-[9px] font-bold tracking-wide transition ${category===c?'border-lime-300 bg-lime-300 text-slate-950':'border-white/10 bg-white/[.04] text-white/50 hover:border-white/25 hover:text-white/80'}`}>{c.toUpperCase()}</button>)}</div>
    <div className="mb-2 flex items-center justify-between"><span className="text-[9px] font-black tracking-[.2em] text-white/35">SOUND TRIGGER PADS</span><span className="text-[10px] tabular-nums text-white/35">{visible.length} EFFECT{visible.length===1?'':'S'}</span></div>
    <div className="sd-scroll grid grid-cols-3 gap-2 pr-1">
      {loading&&<p className="col-span-3 py-8 text-center text-sm text-white/40">Loading local sound library…</p>}
      {!loading&&visible.length===0&&<div className="col-span-3 rounded-xl border border-dashed border-white/10 py-9 text-center text-white/35"><Music2 className="mx-auto mb-2 h-8 w-8 opacity-50"/><p className="text-xs font-semibold">NO SOUND EFFECTS FOUND</p><p className="mt-1 text-[10px]">Choose an MP3 or other supported audio file on this PC.</p></div>}
      {visible.map((track,index)=>{const Icon=categoryIcon(track.category);const active=playingId===track.id;return <div key={track.id} className={`sd-card rounded-xl border bg-gradient-to-br p-2.5 ${accents[track.category]} ${active?'active':''}`}>
        <button type="button" onClick={()=>void play(track)} aria-label={active?`Stop ${track.name}`:`Play ${track.name}`} className="absolute inset-0 z-0"/>
        <div className="relative z-[1] pointer-events-none flex items-start justify-between gap-1"><div className="flex h-8 w-8 items-center justify-center rounded-xl border border-current/30 bg-black/30 shadow-inner"><Icon className="h-4 w-4"/></div><span className="rounded-md border border-white/10 bg-black/35 px-1 py-1 text-[7px] font-black tracking-wider">{String(index+1).padStart(2,'0')}</span></div>
        <div className="relative z-[1] pointer-events-none mt-2 min-w-0"><div className="min-h-[2.2em] break-words text-[10px] font-black leading-[1.1rem] tracking-wide text-white line-clamp-2">{track.name}</div><div className="mt-1 flex items-center justify-between gap-1"><span className="truncate text-[7px] font-black uppercase tracking-[.12em] opacity-75">{track.category}</span><span className="text-[8px] tabular-nums text-white/55">{durations[track.id]||(track.extension||'mp3').toUpperCase()}</span></div></div>
        <div className="relative z-[1] mt-2 flex items-center justify-between gap-1"><span className={`pointer-events-none text-[7px] font-black tracking-wider ${active?'text-lime-200':'text-white/35'}`}>{active?'● LIVE':'▶ PLAY'}</span><div className="relative z-[2] flex items-center gap-0"><button type="button" aria-label={'Download song '+track.name} title="Download song" onClick={()=>downloadSong(track)} className="p-1 text-lime-200"><Download className="h-3 w-3"/></button><button type="button" onClick={()=>void updateTrack(track,{favorite:!track.favorite})} title="Favourite" className={`rounded p-1 hover:bg-black/25 ${track.favorite?'text-amber-300':'text-white/35'}`}><Bookmark className="h-3 w-3" fill={track.favorite?'currentColor':'none'}/></button><button type="button" onClick={()=>void renameTrack(track)} title="Rename" className="rounded p-1 text-white/40 hover:bg-black/25 hover:text-white"><Pencil className="h-3 w-3"/></button><button type="button" onClick={()=>void deleteOne(track)} title="Delete" className="rounded p-1 text-white/40 hover:bg-black/25 hover:text-rose-300"><Trash2 className="h-3 w-3"/></button></div></div>
        {active&&<div className="pointer-events-none absolute inset-x-0 bottom-0 h-1 bg-lime-300/20"><div className="h-full w-full origin-left animate-pulse bg-lime-300"/></div>}
      </div>})}
    </div>
    <p className="mt-3 border-t border-white/[.07] pt-3 text-[9px] leading-relaxed text-white/30">LOCAL AUDIO OUTPUT · STORED IN THIS BROWSER ONLY · NOT SENT TO PUBLIC VIEWERS. Click a playing pad again to stop. Selecting another pad replaces the current effect. Press Esc to stop.</p>
  </aside>;
};
