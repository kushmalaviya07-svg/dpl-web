import React,{useEffect,useState} from "react";
import {Link} from "react-router-dom";
import {supabase} from "../hooks/useSupabase";
import type {MatchSnapshot} from "../hooks/useMatchState";
import {Face} from "./MatchPulse";
import {rankMatch} from "./metrics";

type Player={id:string;full_name:string;photo_url:string|null};
export function AwardDesk({snapshot:s,refresh}:{snapshot:MatchSnapshot;refresh:()=>Promise<void>}){
  const [players,setPlayers]=useState<Player[]>([]);
  const [choice,choose]=useState("");
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const id=s.match.id;
  useEffect(()=>{
    let active=true;
    async function load(){
      const roster=await supabase.from("match_teams").select("playing_9").eq("match_id",id);
      if(!active)return;
      if(roster.error){setMessage(roster.error.message);return}
      const ids=(roster.data||[]).flatMap(r=>r.playing_9||[]);
      const r=await supabase.from("players").select("id,full_name,photo_url").in("id",ids);
      if(active){if(r.error)setMessage(r.error.message);else setPlayers(r.data||[])}
    }
    void load();return ()=>{active=false};
  },[id]);
  const points=new Map(rankMatch(s).map(p=>[p.id,p.points]));
  const score=(p:Player)=>points.get(p.id)||0;
  const sorted=[...players].sort((a,b)=>score(b)-score(a)||a.full_name.localeCompare(b.full_name));
  const leaders=sorted.filter(p=>score(p)>0&&score(p)===score(sorted[0]));
  const selected=choice||s.match.player_of_match||(leaders.length===1?leaders[0].id:"");
  const player=players.find(p=>p.id===selected);
  async function publish(){
    if(!player||busy||s.isStale||!window.confirm("Publish "+player.full_name+" as Man of the Match for match "+s.match.match_number+" on the homepage?"))return;
    setBusy(true);setMessage("");
    try{
      const {error}=await supabase.rpc("dpl028_set_pom",{mid:id,pid:selected});
      if(error)throw error;
      await refresh();
      setMessage("Award saved for "+player.full_name);
    }catch(e:any){setMessage(e.message||"Check the award before retrying.")}
    finally{setBusy(false)}
  }
  return <section className="pulse-award-desk">
    <div className="pulse-label">MAN OF THE MATCH · MATCH {s.match.match_number}</div>
    <p>{leaders.length?(leaders.length>1?"Joint leaders · ":"Suggested · ")+leaders.map(p=>p.full_name).join(", ")+" · "+score(leaders[0])+" pts":"Choose a participant"}</p>
    <select aria-label="Man of the Match" value={selected} onChange={e=>choose(e.target.value)} disabled={busy}>
      <option value="">Select a player</option>
      {sorted.map(p=><option key={p.id} value={p.id}>{p.full_name} · {score(p)} pts</option>)}
    </select>
    <button disabled={busy||!player||s.isStale||s.match.pom_confirmed_at===undefined} onClick={publish}>
      {busy?"Saving…":s.match.pom_confirmed_at?"Update homepage award":"Confirm & publish award"}
    </button>
    <p role="status">{message||(s.match.pom_confirmed_at===undefined?"Apply migration 060 to enable publication.":s.match.pom_confirmed_at?"Award confirmed":"Awaiting admin confirmation")}</p>
  </section>;
}

export function HomeAward({revision}:{revision:string}){
  const [item,setItem]=useState<{id:string;number:number;player:Player}|null>(null);
  useEffect(()=>{
    let active=true;
    async function load(){
      const r=await supabase.from("matches").select("id,match_number,player_of_match")
        .eq("status","completed").not("pom_confirmed_at","is",null)
        .order("pom_confirmed_at",{ascending:false}).limit(1).maybeSingle();
      if(!active||r.error)return;
      const m=r.data;
      if(!m?.player_of_match){setItem(null);return}
      const p=await supabase.from("players").select("id,full_name,photo_url").eq("id",m.player_of_match).single();
      if(active&&p.data)setItem({id:m.id,number:m.match_number,player:p.data});
    }
    void load();
    const timer=setInterval(()=>{if(!document.hidden)void load()},30000);
    return ()=>{active=false;clearInterval(timer)};
  },[revision]);
  if(!item)return null;
  return <Link key={item.id+item.player.id} to={"/live/"+item.id} className="pulse-award">
    <Face name={item.player.full_name} photo={item.player.photo_url||undefined}/>
    <div><small>★ MAN OF THE MATCH · MATCH {item.number}</small><strong>{item.player.full_name}</strong></div>
    <span aria-hidden>↗</span>
  </Link>;
}
