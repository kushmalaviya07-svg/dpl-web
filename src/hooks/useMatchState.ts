import { useEffect, useState, useRef } from "react";
import { supabase } from "./useSupabase";

export interface MatchSnapshot {
  match: any;
  innings: any[];
  batting: any[];
  bowling: any[];
  ballByBall: any[];
  lastSynced: number | null;
  connectionStatus: "connected" | "disconnected" | "reconnecting";
  isStale: boolean;
}

const empty: MatchSnapshot = {
  match: null, innings: [], batting: [], bowling: [], ballByBall: [],
  lastSynced: null, connectionStatus: "disconnected", isStale: false
};

export function mergeScore(base: MatchSnapshot, data: any, id: string): MatchSnapshot {
  if (data?.match?.id !== id || !Array.isArray(data.ballByBall) ||
      ![0,base.ballByBall.length].includes(data.retained)) throw new Error("Invalid match response");
  return {
    match:data.match, innings:data.innings, batting:data.batting, bowling:data.bowling,
    ballByBall: data.retained ? base.ballByBall.concat(data.ballByBall) : data.ballByBall,
    lastSynced:Date.now(), connectionStatus:"connected", isStale:false
  };
}

type Controller = {id:string; refresh:()=>Promise<void>; score:(event:Record<string,unknown>)=>Promise<void>};
let channelNumber = 0;

export function useMatchState(matchId:string|null) {
  const [view,setView] = useState(empty);
  const ctrl = useRef<Controller|null>(null);
  useEffect(()=>{
    setView(empty);
    if(!matchId) return;
    const id=matchId;
    let current=empty, stopped=false, saving=false, subscribed=false, queued=false;
    let generation=0, reading=false, lastCheck=0;
    let timer: ReturnType<typeof setTimeout>|undefined;
    let request:AbortController|undefined;
    function publish(next:MatchSnapshot) {
      if(stopped) return;
      current=next;
      setView(next);
    }
    function cursor(base:MatchSnapshot) {
      const balls=base.ballByBall;
      return {p_count:balls.length, p_tail:balls[balls.length-1]?.id??null};
    }
    function schedule() {
      if(stopped || timer) return;
      timer=setTimeout(()=>{timer=undefined; void read()},35);
    }
    async function read(probe=false) {
      if(stopped) return;
      if(saving || reading){if(!probe) queued=true; return}
      reading=true;
      const tag=++generation, base=current;
      const abort=request=new AbortController();
      const limit=setTimeout(()=>abort.abort(),6000);
      lastCheck=Date.now();
      try {
        // Small safety check if a socket looks healthy but stopped delivering.
        if(probe && base.match && !base.isStale && Date.now()-(base.lastSynced||0)<20000) {
          const r=await supabase.from("innings").select("id,updated_at,total_runs,legal_balls,wickets_fall,striker_id,non_striker_id,current_bowler_id,completed_at")
            .eq("match_id",id).order("inning_number").abortSignal(abort.signal);
          if(stopped || tag!==generation) return;
          if(!r.error && r.data && r.data.length===base.innings.length &&
            r.data.every((row,i)=>Object.entries(row).every(([k,v])=>base.innings[i][k]===v))) return;
        }
        const {data,error}=await supabase.rpc("dpl55_state",{p_match:id,...cursor(base)}).abortSignal(abort.signal);
        if(stopped || tag!==generation) return;
        if(error) throw error;
        publish(mergeScore(base,data,id));
      } catch(e) {
        if(!stopped && tag===generation) {
          console.error("Live score refresh failed",e);
          publish({...current,isStale:true,connectionStatus:"reconnecting"});
        }
      } finally {
        clearTimeout(limit);
        if(tag===generation) {
          reading=false;
          if(queued){queued=false;schedule()}
        }
      }
    }
    function cancelRead(){
      ++generation;
      request?.abort();
      reading=false;
      clearTimeout(timer);timer=undefined;queued=false;
    }
    async function refresh(){
      cancelRead();
      await read();
    }
    async function score(event:Record<string,unknown>){
      if(stopped || saving || current.isStale) throw new Error("Wait for score sync");
      saving=true;
      cancelRead();
      const base=current;
      try {
        const {data,error}=await supabase.rpc("dpl55_score",{p_event:event,...cursor(base)});
        if(error) throw error;
        if(!stopped) {
          publish(mergeScore(base,data,id));
          lastCheck=Date.now();
        }
      } catch(e) {
        publish({...current,isStale:true,connectionStatus:"reconnecting"});
        queued=true;
        throw e;
      } finally {
        saving=false;
        if(queued){queued=false;schedule()}
      }
    }
    ctrl.current={id,score,refresh};
    void read();
    const channel=supabase.channel('score55:'+id+':'+(++channelNumber))
      .on("postgres_changes",{event:"*",schema:"public",table:"innings",filter:"match_id=eq."+id},schedule)
      .on("postgres_changes",{event:"*",schema:"public",table:"matches",filter:"id=eq."+id},schedule)
      .subscribe(status=>{
        if(stopped) return;
        subscribed=status==="SUBSCRIBED";
        if(subscribed) schedule();
        else publish({...current,connectionStatus:"reconnecting"});
      });
    function resume(){if(!document.hidden) schedule()}
    document.addEventListener("visibilitychange",resume);
    window.addEventListener("online",resume);
    const safety=setInterval(()=>{
      if(document.hidden || saving || reading) return;
      const delay=current.isStale || !subscribed ? 1500 : current.match?.status==="completed" ? 30000 : 3000;
      if(Date.now()-lastCheck>=delay) void read(true);
    },500);
    return ()=>{
      stopped=true;ctrl.current=null;cancelRead();clearInterval(safety);
      document.removeEventListener("visibilitychange",resume);
      window.removeEventListener("online",resume);
      void supabase.removeChannel(channel);
    };
  },[matchId]);
  const controller=()=>{
    if(!ctrl.current || ctrl.current.id!==matchId) throw new Error("Match changed");
    return ctrl.current;
  };
  return {...(view.match && view.match.id!==matchId ? empty:view),
    saveScore:(event:Record<string,unknown>)=>controller().score(event),
    refreshScore:()=>controller().refresh()};
}
