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
  const [leaders,setLeaders]=useState<Array<{id:string;name:string;photo:string|null;points:number;team:string}>>([]);
  const [loading,setLoading]=useState(true);
  useEffect(()=>{
    let active=true;
    async function load(){
      try{
        const t=await supabase.from("tournaments").select("id").limit(1).maybeSingle();
        if(t.error)throw t.error;
        if(!t.data){if(active)setLeaders([]);return}
        const m=await supabase.from("matches").select("id,status").eq("tournament_id",t.data.id).in("status",["live","completed"]);
        if(m.error)throw m.error;
        const mids=(m.data||[]).map(x=>x.id);
        if(!mids.length){if(active)setLeaders([]);return}
        const ir=await supabase.from("innings").select("id").in("match_id",mids);
        if(ir.error)throw ir.error;
        const iids=(ir.data||[]).map(x=>x.id);
        if(!iids.length){if(active)setLeaders([]);return}
        const [bat,bowl,balls]=await Promise.all([
          supabase.from("batting").select("player_id,runs,fours,sixes").in("innings_id",iids),
          supabase.from("bowling").select("bowler_id,wickets,maidens").in("innings_id",iids),
          supabase.from("ball_by_ball").select("dismissal_flag,dismissal_type,fielder_involved,runs_scored").in("innings_id",iids).eq("dismissal_flag",true)
        ]);
        if(bat.error)throw bat.error;if(bowl.error)throw bowl.error;if(balls.error)throw balls.error;
        const totals=new Map<string,number>();
        const add=(id:string| null|undefined,pts:number)=>{if(id&&pts>0)totals.set(id,(totals.get(id)||0)+pts)};
        for(const b of bat.data||[]){const runs=Number(b.runs||0);add(b.player_id,runs+Number(b.fours||0)+2*Number(b.sixes||0)+(runs>=100?40:runs>=50?20:0))}
        for(const b of bowl.data||[])add(b.bowler_id,25*Number(b.wickets||0)+10*Number(b.maidens||0));
        for(const b of balls.data||[]){const rs=b.runs_scored as any;if(b.dismissal_type==="run_out"||["catch","stumping"].includes(rs?.fielding_award_type))add(b.fielder_involved,10)}
        const ids=[...totals.keys()].sort((a,b)=>(totals.get(b)||0)-(totals.get(a)||0)||a.localeCompare(b)).slice(0,5);
        if(!ids.length){if(active)setLeaders([]);return}
        const [players,rosters]=await Promise.all([
          supabase.from("players").select("id,full_name,photo_url").in("id",ids),
          supabase.from("match_teams").select("team_id,playing_9").in("match_id",mids)
        ]);
        if(players.error)throw players.error;
        const teamByPlayer=new Map<string,string>();
        for(const r of rosters.data||[])for(const pid of r.playing_9||[])if(ids.includes(pid))teamByPlayer.set(pid,r.team_id);
        const teamIds=[...new Set([...teamByPlayer.values()])];
        const tr=teamIds.length?await supabase.from("teams").select("id,short_name").in("id",teamIds):{data:[],error:null};
        if(tr.error)throw tr.error;
        const teamNames=new Map((tr.data||[]).map((x:any)=>[x.id,x.short_name]));
        const result=ids.map(id=>{const p=(players.data||[]).find(x=>x.id===id);return p?{id,name:p.full_name,photo:p.photo_url,points:totals.get(id)||0,team:teamNames.get(teamByPlayer.get(id)||"")||"DPL Player"}:null}).filter(Boolean) as Array<{id:string;name:string;photo:string|null;points:number;team:string}>;
        if(active)setLeaders(result);
      }catch(e){console.error("Homepage MVP leaderboard unavailable",e)}
      finally{if(active)setLoading(false)}
    }
    setLoading(true);void load();
    const timer=window.setInterval(()=>{if(!document.hidden)void load()},15000);
    return()=>{active=false;window.clearInterval(timer)};
  },[revision]);
  const leader=leaders[0];
  if(!leader&&!loading)return null;
  return <section className="pulse-award" aria-label="Current tournament MVP leader">
    {leader?.photo?<img src={leader.photo} alt="" className="pulse-award-photo"/>:<Face name={leader?.name||"MVP"} />}
    <div><small>★ CURRENT MVP LEADER · #1 IN SEASON</small><strong>{loading&&!leader?"Calculating MVP leaderboard…":leader?.name}</strong><span>{leader?leader.team+" · "+leader.points+" MVP POINTS":"Season leaderboard will appear after scoring"}</span></div>
    <Link to="/leaders" aria-label="View season statistics">↗</Link>
  </section>;
}
