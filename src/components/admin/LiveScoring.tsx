import { ScorerOver } from "../../matchday/OverTracker";
import { shortcut, alerts } from "../../matchday/metrics";
import { AwardDesk } from "../../matchday/Awards";
import { ScoreDialog } from "./ScoreDialog";
import {Connection} from '../028/Connection';
import React, { useState, useCallback } from "react";
import { Undo2, Flag, RefreshCw, ArrowLeftRight } from "lucide-react";
import { supabase } from "../../hooks/useSupabase";
import { useMatchState } from "../../hooks/useMatchState";
import { formatOvers, calculateCRR, calculateRRR } from "../../engine/scoringEngine";
import { PlayerSelectDialog, SelectablePlayer } from "./PlayerSelectDialog";
import { teamAccent } from "../teamContrast";
import { OpenersDialog } from "./OpenersDialog";
import { SoundDeck } from "./SoundDeck";

interface LiveScoringProps {
  matchId: string;
}

const slotLabels = {bowler:"bowler", striker:"striker", non_striker:"non-striker"};
type PlayerSlot = keyof typeof slotLabels;
type Dialog =
  | {kind:"correct"|"retire";slot:PlayerSlot;previous:string;choices:SelectablePlayer[];inning:string;version:string}
  | { kind: "next_batter" }
  | { kind: "next_bowler" }
  | { kind: "openers" }
  | { kind: "run_out" }
  | { kind: "no_ball"; version:string; inning:string }
  | { kind: "fielding_dismissal"; awardType: "catch" | "stumping" }
  | null;

// Admin live scoring — every player is selected manually, never auto-derived.
// Refresh restores striker/non-striker/bowler from the server (innings row).
// Selection states block scoring until resolved (server-side guard too).
export const LiveScoring: React.FC<LiveScoringProps> = ({ matchId }) => {
  const snapshot = useMatchState(matchId);
  const [saveTime,setSaveTime]=useState<{match:string;ms:number}|null>(null);
  const [preview,setPreview]=useState<{id:string;total:number;wickets:number}|null>(null);
  const [pending, setPending] = useState(false);
  const [lastError, setLastError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [creaseNames,setCreaseNames]=useState<Record<string,string>>({});
  const [eligible, setEligible] = useState<SelectablePlayer[]>([]);
  const [fielders,setFielders]=useState<SelectablePlayer[]>([]);
  const [dismissed,setDismissed]=useState("");
  const [fielder,setFielder]=useState("");
  const [runOutRuns,setRunOutRuns]=useState(0);
  const [openersBatters, setOpenersBatters] = useState<SelectablePlayer[]>([]);
  const [openersBowlers, setOpenersBowlers] = useState<SelectablePlayer[]>([]);
  const [teams, setTeams] = useState<{ id: string; short_name: string; full_name: string; accent_color: string; logo_url: string | null }[]>([]);

  const [maxOvers,setMaxOvers]=useState<number|null>(null);
  const [keys,setKeys]=useState(false);
  const panel=React.useRef<HTMLDivElement>(null);
  const [oversLimit,setOversLimit] = useState(12);
  const innings = snapshot.innings[snapshot.innings.length - 1];
  const match = snapshot.match;

  React.useEffect(() => { if(match?.tournament_id) supabase.from("tournaments").select("overs_per_innings,bowler_max_overs").eq("id",match.tournament_id).single().then(({data})=>{if(data){setOversLimit(data.overs_per_innings);setMaxOvers(data.bowler_max_overs);}}); },[match?.tournament_id]);
  const battingTeam = teams.find((t) => t.id === innings?.batting_team_id);
  const accent = teamAccent(battingTeam?.short_name, battingTeam?.accent_color);

  // --- load teams + helpers -------------------------------------------------
  React.useEffect(() => {
    supabase.from("teams").select("id, short_name, full_name, accent_color, logo_url").then(({ data }) => setTeams(data || []));
  }, []);

  const loadEligibleBatters = useCallback(async () => {
    const { data, error } = await supabase.rpc("rpc_get_eligible_batters", { p_innings_id: innings.id });
    if (error) setLastError("Could not load batters: " + error.message);
    setEligible((data as SelectablePlayer[]) || []);
  }, [innings?.id]);

  const loadEligibleBowlers = useCallback(async () => {
    const { data, error } = await supabase.rpc("rpc_get_eligible_bowlers", { p_innings_id: innings.id });
    if (error) setLastError("Could not load bowlers: " + error.message);
    setEligible((data as SelectablePlayer[]) || []);
  }, [innings?.id]);

  // --- derived match state ---------------------------------------------------
  const overs = formatOvers(innings?.legal_balls ?? 0);
  const crr = calculateCRR(innings?.total_runs ?? 0, innings?.legal_balls ?? 0);
  const target = innings?.target ?? null;
  const runsRequired = target ? Math.max(0, target - (innings?.total_runs ?? 0)) : 0;
  const ballsRemaining = oversLimit * 6 - (innings?.legal_balls ?? 0);
  const nextBowlingOver = Math.floor((innings?.legal_balls ?? 0) / 6) + 1;
  const rrr = calculateRRR(runsRequired, ballsRemaining);

  const striker = innings?.striker_id;
  const nonStriker = innings?.non_striker_id;
  const bowler = innings?.current_bowler_id;

  React.useEffect(()=>{const ids=[striker,nonStriker,bowler].filter(Boolean);if(!ids.length)return;let active=true;supabase.from('players').select('id,full_name').in('id',ids).then(({data})=>{if(active&&data)setCreaseNames(old=>({...old,...Object.fromEntries(data.map(p=>[p.id,p.full_name]))}));});return()=>{active=false};},[striker,nonStriker,bowler]);
  // SELECTION PENDING: scoring must wait for manual player selection
  const [editingToss,setEditingToss] = useState("");
  const tossKey = JSON.stringify([matchId,match?.toss_winner,match?.toss_decision]);
  const editing = editingToss===tossKey && snapshot.innings.length===0;
  const needsOpeners = !!match && match.status === "live" && (snapshot.innings.length === 0 || (snapshot.innings.length === 1 && !!innings?.completed_at));
  const needsNextBatter =
    !!innings && innings.completed_at == null && (striker === null || nonStriker === null);
  const overJustCompleted =
    !!innings && innings.completed_at == null && (innings.legal_balls ?? 0) > 0 && (innings.legal_balls % 6 === 0) && snapshot.ballByBall.some(b=>b.innings_id===innings.id && b.over_number===innings.legal_balls/6 && b.bowler_id===bowler && !["wide","no_ball","strike_swap"].includes(b.event_type));
  // Bowler persists across the over boundary; after each over the admin gets a
  // "Select Next Bowler" prompt (never auto-selected). rpc_select_next_bowler
  // enforces no-consecutive-overs and the per-bowler limit server-side.

  const prompted=React.useRef('');
  React.useEffect(()=>{
    if(!innings||needsOpeners||innings.completed_at||match?.status!=='live'){prompted.current='';return;}
    const kind=needsNextBatter?'next_batter':overJustCompleted?'next_bowler':null;
    if(!kind){prompted.current='';return;}
    const key=innings.id+':'+innings.legal_balls+':'+innings.wickets_fall+':'+kind;
    if(prompted.current===key)return;
    prompted.current=key;
    let active=true;
    const load=kind==='next_batter'?loadEligibleBatters:loadEligibleBowlers;
    void load().then(()=>{if(active)setDialog({kind});});
    return()=>{active=false};
  },[needsNextBatter,overJustCompleted,needsOpeners,innings?.id,innings?.legal_balls,innings?.wickets_fall,innings?.completed_at,match?.status,loadEligibleBatters,loadEligibleBowlers]);
  const selectionBlocked = snapshot.isStale || match?.status!=="live" || needsOpeners || needsNextBatter || overJustCompleted || !innings || !!innings.completed_at;

  const deliveries = snapshot.ballByBall.filter(b=>b.innings_id===innings?.id && b.event_type!=="strike_swap");
  const gullyCount = (id:string) => deliveries.filter(ball =>
    ball.batsman_id===id && (ball.event_type==="gully_chance" || ball.dismissal_type==="gully_out")
  ).length;
  const strikerChances = striker ? gullyCount(striker) : 0;
  const latestDelivery = deliveries[deliveries.length-1];
  const gullyOut = latestDelivery?.dismissal_type==="gully_out";
  const gullyBadge = (id:string) => {
    if(!id)return null;
    const count=gullyCount(id);
    return <p className={"mt-1 text-xs font-bold "+(count===2?"text-orange-300":"text-amber-200")}>
      Gully chances · {count}/3{count===2?" · Next is out":""}
    </p>;
  };
  const canEditBowler = !overJustCompleted && innings?.legal_balls%6===0 &&
    !deliveries.some(b=>b.over_number>=nextBowlingOver);
  const usedBatter = (id:string)=>deliveries.some(b=>b.batsman_id===id||b.non_striker_id===id);

  async function openCorrection(slot:PlayerSlot,previous:string,retire=false) {
    if(retire && (slot==="bowler" || selectionBlocked))return;
    if(pending||dialog||!innings||snapshot.isStale)return;
    setPending(true);
    setLastError(null);
    try {
      const bowling=slot==="bowler";
      const {data,error}=await supabase.rpc(bowling?"rpc_get_eligible_bowlers":"rpc_get_eligible_batters",{p_innings_id:innings.id});
      if(error)throw error;
      const choices=((data||[]) as SelectablePlayer[]).filter(p=>{
        if(p.player_id===previous)return false;
        if(!bowling)return !p.is_out&&(retire||!usedBatter(p.player_id));
        return (nextBowlingOver===1||!p.limit_reached)&&
          !deliveries.some(b=>b.over_number===nextBowlingOver-1&&b.bowler_id===p.player_id);
      }).map(p=>({...p,is_consecutive:false,limit_reached:false}));
      if(!choices.length)throw Error("No other eligible player for this selection.");
      setDialog({kind:retire?"retire":"correct",slot,previous,choices,inning:innings.id,version:innings.updated_at});
    } catch(e){setLastError((e as Error).message);}
    finally {setPending(false);}
  }

  async function saveCorrection(ids:string[]) {
    if(pending||(dialog?.kind!=="correct"&&dialog?.kind!=="retire")||!ids[0])return;
    setPending(true);
    setDialog(null);
    try {
      const {error}=await supabase.rpc(dialog.kind==="retire"?"dpl87_retire_hurt":"dpl65_correct_player",{
        p_innings:dialog.inning,p_slot:dialog.slot,p_previous:dialog.previous,
        p_player:ids[0],p_version:dialog.version
      });
      if(error)throw error;
    } catch(e){setLastError("Player change failed: "+(e as Error).message);}
    finally {try {await snapshot.refreshScore();} finally {setPending(false);}}
  }

  function retireButton(slot:"striker"|"non_striker",id:string){
    if(!id||selectionBlocked)return null;
    return <button type="button" disabled={pending||!!dialog}
      aria-label={"Retired hurt · "+slotLabels[slot]+" · "+creaseName(id)}
      className="block mt-2 rounded-lg border border-sky-300/50 px-3 py-2 text-xs font-bold text-sky-200 disabled:opacity-50"
      onClick={()=>openCorrection(slot,id,true)}>Retired Hurt</button>;
  }

  function editButton(slot:PlayerSlot,id:string){
    if(!id||!innings||innings.completed_at||match?.status!=="live")return null;
    if(slot==="bowler"?!canEditBowler:usedBatter(id))return null;
    return <button type="button" disabled={pending||!!dialog||snapshot.isStale}
      className="mt-2 rounded-lg border border-amber-300/50 px-3 py-2 text-xs font-bold text-amber-200 disabled:opacity-50"
      onClick={()=>openCorrection(slot,id)}>Edit {slotLabels[slot]}</button>;
  }

  // --- actions ----------------------------------------------------------------
  const scoreEvent = async (eventType: string, runs: number, extra: Record<string, unknown> = {}) => {
    if (pending || selectionBlocked || !innings) return;
    setPending(true);
    setLastError(null);
    const started=performance.now();
    setSaveTime(null);
    setPreview({id:innings.id,total:innings.total_runs+runs,wickets:innings.wickets_fall+Number(eventType==="wicket"||extra.p_dismissal_type==="run_out")});
    try {
      const idempotencyKey = crypto.randomUUID();
      await snapshot.saveScore({
        p_innings_id: innings.id,
        p_over_number: Math.floor((innings.legal_balls ?? 0) / 6) + 1,
        p_ball_number: ((innings.legal_balls ?? 0) % 6) + 1,
        p_batsman_id: striker,
        p_non_striker_id: nonStriker,
        p_bowler_id: bowler,
        p_runs_scored: { legal_balls: runs, extras: 0 },
        p_batsman_scored_runs: runs,
        p_event_type: eventType,
        p_idempotency_key: idempotencyKey,
        ...extra,
      });
      setSaveTime({match:matchId,ms:Math.round(performance.now()-started)});
    } catch (err) {
      setLastError("Save unconfirmed. Check the synced score before retrying. " + (err as Error).message);
    } finally {
      setPreview(null);
      setPending(false);
    }
  };

  const gullyChance = async () => {
    if (pending || selectionBlocked || !innings) return;
    setPending(true);
    setLastError(null);
    try {
      const { error } = await supabase.rpc("rpc_record_gully_chance", {
        p_innings_id: innings.id,
        p_batter_id: striker,
        p_idempotency_key: crypto.randomUUID(),
      });
      if (error) throw error;
      await snapshot.refreshScore();
    } catch (err) {
      setLastError("Gully chance not recorded. " + (err as Error).message);
    } finally {
      setPending(false);
    }
  };

  const swapStrike = async () => {
    if (pending || selectionBlocked || !innings) return;
    setPending(true);
    setLastError(null);
    try {
      const { error } = await supabase.rpc("rpc_swap_strike", { p_innings_id: innings.id });
      if (error) throw error;
      await snapshot.refreshScore();
    } catch (err) {
      setLastError("Swap failed. " + (err as Error).message);
    } finally {
      setPending(false);
    }
  };

  const undoLast = async () => {
    if (pending) return;
    if (!window.confirm("Undo the most recent scoring event?")) return;
    setPending(true);
    setLastError(null);
    try {
      const { error } = await supabase.rpc("rpc_undo_full", { p_match_id: matchId });
      if (error) throw error;
      await snapshot.refreshScore();
    } catch (err) {
      setLastError("Undo failed: " + (err as Error).message);
    } finally {
      setPending(false);
    }
  };

  // --- dialog confirm handlers -------------------------------------------------
  const confirmNextBatter = async (ids: string[]) => {
    if (!innings || ids.length === 0) return;
    setPending(true);
    try {
      // New batter takes the empty crease slot; if both empty (new innings) first pick = striker
      const asStriker = striker === null;
      const { error } = await supabase.rpc("rpc_select_next_batter", {
        p_innings_id: innings.id,
        p_batter_id: ids[0],
        p_as_striker: asStriker,
      });
      if (error) throw error;
      await snapshot.refreshScore();
      setDialog(null);
    } catch (err) {
      setLastError("Selection failed: " + (err as Error).message);
    } finally {
      setPending(false);
    }
  };

  const confirmNextBowler = async (ids: string[]) => {
    if (!innings || ids.length === 0) return;
    setPending(true);
    try {
      const { error } = await supabase.rpc("rpc_select_next_bowler", {
        p_innings_id: innings.id,
        p_bowler_id: ids[0],
      });
      if (error) throw error;
      await snapshot.refreshScore();
      setDialog(null);
    } catch (err) {
      setLastError("Selection failed: " + (err as Error).message);
    } finally {
      setPending(false);
    }
  };

  const confirmOpeners = async (ids: string[]) => {
    if (!match || ids.length < 3) return;
    setPending(true);
    try {
      const { error } = await supabase.rpc("rpc_set_openers", {
        p_match_id: matchId,
        p_striker: ids[0],
        p_non_striker: ids[1],
        p_bowler: ids[2],
      });
      if(error) throw error;
      await snapshot.refreshScore();
      setDialog(null);
    } catch (err) {
      setLastError("Could not set openers: " + (err as Error).message);
    } finally {
      setPending(false);
    }
  };

  const [choosingFielder,setChoosingFielder]=useState(false);
  const openRunOut=async()=>{
    if(!innings||selectionBlocked||pending)return;
    setChoosingFielder(true);
    try {
    const {data:mt,error}=await supabase.from('match_teams').select('playing_9').eq('match_id',matchId).eq('team_id',innings.bowling_team_id).single();
    if(error){setLastError(error.message);return;}
    const {data,error:pe}=await supabase.from('players').select('id,full_name,initials,photo_url,role').in('id',mt.playing_9||[]);
    if(pe){setLastError(pe.message);return;}
    setFielders((data||[]).map(p=>({...p,player_id:p.id})));setDismissed(striker||'');setFielder('');setRunOutRuns(0);setDialog({kind:'run_out'});
    } finally {setChoosingFielder(false)}
  };

  const openFieldingDismissal=async(awardType:"catch"|"stumping")=>{
    if(!innings||selectionBlocked||pending)return;
    setChoosingFielder(true);
    try {
    const {data:mt,error}=await supabase.from('match_teams').select('playing_9').eq('match_id',matchId).eq('team_id',innings.bowling_team_id).single();
    if(error){setLastError(error.message);return;}
    const {data,error:pe}=await supabase.from('players').select('id,full_name,initials,photo_url,role').in('id',mt.playing_9||[]);
    if(pe){setLastError(pe.message);return;}
    setFielders((data||[]).map(p=>({...p,player_id:p.id})));
    setDismissed(striker||'');
    setFielder('');
    setDialog({kind:'fielding_dismissal',awardType});
    } finally {setChoosingFielder(false)}
  };

  React.useEffect(()=>{setKeys(false)},[matchId]);
  React.useEffect(()=>{
    if(!keys||dialog||choosingFielder||pending||selectionBlocked||snapshot.isStale)return;
    function handle(e:KeyboardEvent){
      const key=shortcut(e);
      if(!key||document.hidden||document.querySelector('dialog[open],[aria-modal="true"]'))return;
      const button=panel.current?.querySelector<HTMLButtonElement>('[data-ball="'+key+'"]');
      if(!button||button.disabled||!button.getClientRects().length)return;
      e.preventDefault();
      if(key==="w"&&!window.confirm("Record SIMPLE OUT? Use the fielding buttons for a catch, stumping or run out."))return;
      button.click();
    }
    window.addEventListener("keydown",handle);
    return ()=>window.removeEventListener("keydown",handle);
  },[keys,dialog,choosingFielder,pending,selectionBlocked,snapshot.isStale]);

  if (!match) {
    return <div className="text-center text-white/50 py-12">{snapshot.isStale ? "Cannot sync match. Check connection and migration 055." : "Loading match state…"}</div>;
  }

  const playerName = (id: string | null) =>
    id ? eligible.find((p) => p.player_id === id)?.full_name : null;

  // for names at the crease, resolve from eligible list or squad cache
  const batterFigures=(id:string)=>{const b=snapshot.batting.find(x=>x.innings_id===innings?.id&&x.player_id===id);return `${b?.runs??0} runs (${b?.balls??0} balls)`;};
  const bowlerFigures=snapshot.bowling.find(x=>x.innings_id===innings?.id&&x.bowler_id===bowler);
  const creaseName = (id: string | null) => {
    if (!id) return null;
    if(creaseNames[id]) return creaseNames[id];
    const fromEligible = eligible.find((p) => p.player_id === id);
    if (fromEligible) return fromEligible.full_name;
    return id ? "…" : null;
  };

  const notices=match.status==="live"&&innings&&!innings.completed_at
    ? alerts(ballsRemaining,target?runsRequired:null,bowlerFigures?.legal_balls||0,maxOvers,overJustCompleted):[];

  return (
    <div ref={panel} className="w-full"><div className="flex flex-col xl:flex-row items-start gap-4"><div className="w-full min-w-0 max-w-3xl flex-1 pb-24"><div className="mb-3 flex justify-between items-center"><Connection/><span className="text-xs text-white/60">{snapshot.lastSynced?`Synced ${new Date(snapshot.lastSynced).toLocaleTimeString()}`:"Awaiting sync"}</span></div>
      {/* ============ SELECTION GATES (block scoring) ============ */}
      {needsOpeners && (
        <div className="bg-amber-500/10 border border-amber-500/40 rounded-2xl p-5 mb-4">
          {snapshot.innings.length===0 && <TossCorrection key={tossKey} match={match} teams={teams}
            disabled={pending||snapshot.isStale||!!dialog} refresh={snapshot.refreshScore}
            editing={editing} setEditing={open=>setEditingToss(open?tossKey:"")} />}
          {!editing && <>
          <h3 className="font-display font-bold text-amber-300 mb-1">Select opening players</h3>
          <p className="text-white/50 text-sm mb-4">
            Choose the opening striker, non-striker and opening bowler manually. Scoring is locked until done.
          </p>
          <button
            onClick={async () => {
              const {data: mt,error} = await supabase.from("match_teams").select("team_id,playing_9").eq("match_id",matchId);
              if(error || !mt || mt.length!==2){setLastError(error?.message || "Match teams missing");return;}
              const battingId=innings?.completed_at ? innings.bowling_team_id : match.toss_decision==="bat_first" ? match.toss_winner : mt.find(t=>t.team_id!==match.toss_winner)?.team_id;
              const load=async(ids:string[])=>{const {data,error}=await supabase.from("players").select("id,full_name,initials,photo_url,role").in("id",ids);if(error)throw error;return (data||[]).map(p=>({...p,player_id:p.id}));};
              try {setOpenersBatters(await load(mt.find(t=>t.team_id===battingId)?.playing_9 || []));setOpenersBowlers(await load(mt.find(t=>t.team_id!==battingId)?.playing_9 || []));} catch(e){setLastError(String(e));return;}
              setDialog({ kind: "openers" });
            }}
            className="w-full py-3 rounded-xl bg-amber-400 text-black font-display font-bold active:scale-[0.98]"
          >
            SELECT OPENERS & BOWLER
          </button>
          </>}
        </div>
      )}

      {needsNextBatter && (
        <div className="bg-red-500/10 border border-red-500/40 rounded-2xl p-5 mb-4">
          <h3 className="font-display font-bold text-red-300 mb-1">Next batter required</h3>
          <p className="text-white/50 text-sm mb-4">A wicket fell. Select the next batter — scoring is locked until you do.</p>
          <button
            onClick={async () => { await loadEligibleBatters(); setDialog({ kind: "next_batter" }); }}
            className="w-full py-3 rounded-xl bg-red-400 text-black font-display font-bold active:scale-[0.98]"
          >
            SELECT NEXT BATTER
          </button>
        </div>
      )}

      {/* Over complete: prompt for next bowler (never auto-selected) */}
      {overJustCompleted && !needsNextBatter && (
        <div className="bg-blue-500/10 border border-blue-500/40 rounded-2xl p-5 mb-4">
          <h3 className="font-display font-bold text-blue-300 mb-1">Over complete</h3>
          <p className="text-white/50 text-sm mb-4">Bowling rule: overs 1–10 must be bowled by 10 different players. For overs 11–12, choose two different players from those 10. The over-10 bowler cannot bowl over 11, but may bowl over 12.</p>
          <button
            onClick={async () => { await loadEligibleBowlers(); setDialog({ kind: "next_bowler" }); }}
            className="w-full py-3 rounded-xl bg-blue-400 text-black font-display font-bold active:scale-[0.98]"
          >
            SELECT NEXT BOWLER
          </button>
        </div>
      )}

      {innings?.completed_at && snapshot.innings.length===2 && <div className="p-4 mb-4 border border-lime-300 rounded-xl text-lime-300"><strong>{match.status==='completed'?match.result||'Match completed': 'Both innings complete'}</strong>{match.status==='completed'&&<a className="block underline mt-2" href="/admin/control">Review Player of the Match ↗</a>}{match.status==='live'&&<button className="w-full mt-3 py-3 rounded-xl bg-lime-300 text-black font-bold" disabled={pending} onClick={async()=>{if(pending)return;setPending(true);setLastError(null);try{const {error}=await supabase.rpc('rpc_finish_match',{p_match_id:matchId});if(error)throw error;}catch(e:any){setLastError(e.message||String(e));}finally{setPending(false);}}}>FINISH MATCH · PUBLISH RESULT</button>}</div>}
      {match.status==="completed"&&<AwardDesk key={match.id} snapshot={snapshot} refresh={snapshot.refreshScore}/>}
      {notices.length>0&&<div role="status" className="rounded-xl bg-amber-400/10 border border-amber-400/40 p-3 mb-3 text-amber-200 font-bold">{notices.join("  •  ")}</div>}
      {/* ============ SCOREBOARD ============ */}
      <div className="bg-graphite/80 border border-white/10 rounded-2xl p-4 mb-4">
        <div className="flex flex-wrap gap-3 justify-between items-center mb-3">
          <div>
            <div className="text-3xl font-display font-bold text-white">
              {preview && preview.id===innings?.id
                ? <span className="text-amber-300">{preview.total}/{preview.wickets} <small className="text-xs">Saving…</small></span>
                : <>{innings?.total_runs ?? 0}/{innings?.wickets_fall ?? 0}</>}
              {snapshot.isStale && <small className="text-sm text-amber-300"> Reconnecting…</small>}
            </div>
            <div className="text-white/50 text-sm">{overs} overs · CRR {crr.toFixed(2)}</div>
          </div>
          <ScorerOver snapshot={snapshot} complete={overJustCompleted}/>
          {target != null && !innings?.completed_at && match.status==='live' && (
            <div className="text-right">
              <div className="text-white/40 text-xs">TARGET {target}</div>
              <div className="text-white/50 text-sm">Need {runsRequired} from {ballsRemaining}</div>
              <div className="text-white/50 text-sm">RRR {rrr.toFixed(2)}</div>
            </div>
          )}
        </div>
        {target != null && !innings?.completed_at && match.status==='live' && (
          <div className="bg-ember/10 border border-ember/30 rounded-lg p-2 text-center font-display font-bold text-ember">
            NEED {runsRequired} RUNS FROM {ballsRemaining} BALLS
          </div>
        )}
      </div>

      {gullyOut && <p role="status" className="mb-3 text-sm font-bold text-orange-300">
        Gully 3/3 · OUT · {creaseNames[latestDelivery.batsman_id] || "Last batter"}
      </p>}
      {/* Current players */}
      <div className="bg-graphite/50 border border-white/10 rounded-xl p-3 mb-4 grid grid-cols-2 gap-2 text-sm">
        <div>
          <div className="text-white/40 text-xs">STRIKER</div>
          <div className="text-white font-medium">{creaseName(striker) || "— select —"}</div>{striker&&<p className="text-white/60">{batterFigures(striker)}</p>}
          {gullyBadge(striker)}
          {editButton("striker",striker)}
          {retireButton("striker",striker)}
        </div>
        <div>
          <div className="text-white/40 text-xs">NON-STRIKER</div>
          <div className="text-white font-medium">{creaseName(nonStriker) || "— select —"}</div>{nonStriker&&<p className="text-white/60">{batterFigures(nonStriker)}</p>}
          {gullyBadge(nonStriker)}
          {editButton("non_striker",nonStriker)}
          {retireButton("non_striker",nonStriker)}
        </div>
        <div className="col-span-2">
          <div className="text-white/40 text-xs">BOWLER</div>
          <div className="text-white font-medium">{creaseName(bowler) || "— select —"}</div>{bowler&&<p className="text-white/60">{formatOvers(bowlerFigures?.legal_balls??0)} overs · {bowlerFigures?.runs_conceded??0} runs · {bowlerFigures?.wickets??0} wickets</p>}
          {editButton("bowler",bowler)}
        </div>
      </div>

      {innings && !innings.completed_at && match.status==="live" && deliveries.length>0 &&
        <p className="mb-3 text-xs text-white/70">Edit new selections before the next delivery. If a wrong player was recorded, use Undo for the affected balls first.</p>}
      {match.status==="live"&&<div className="flex items-center gap-3 mb-3 text-sm">
        <button type="button" aria-pressed={keys} onClick={()=>setKeys(v=>!v)}
          className={keys?"rounded-lg bg-lime-300 text-black px-3 py-2":"rounded-lg bg-white/10 px-3 py-2"}>
          Keyboard {keys?"ON":"OFF"}
        </button>
        <span>0 1 2 3 4 6 · W Simple out · D Wide · N No ball · F #1 Free</span>
      </div>}
      {/* ============ RUN BUTTONS ============ */}
      <div className="grid grid-cols-3 gap-3 mb-4">
        {[0, 1, 2, 3, 4, 6].map((runs) => (
          <button
            key={runs} data-ball={runs}
            onClick={() => scoreEvent(({0:"dot",1:"one",2:"two",3:"three",4:"four",6:"six"} as Record<number,string>)[runs], runs)}
            disabled={pending || selectionBlocked}
            className={`py-8 rounded-2xl font-display font-bold text-3xl transition-all active:scale-95 ${
              runs === 4 ? "bg-amber-500/20 text-amber-300 border-2 border-amber-500/50"
              : runs === 6 ? "bg-ember/20 text-ember border-2 border-ember/50"
              : "bg-white/5 text-white border border-white/10"
            } ${pending || selectionBlocked ? "opacity-50 pointer-events-none" : ""}`}
          >
            {runs}
          </button>
        ))}
      </div>

      {/* ============ SPECIAL FREE RUN: legal delivery, no immediate strike rotation ============ */}
      <button
        data-ball="f" onClick={() => scoreEvent("free_run", 1)}
        disabled={pending || selectionBlocked}
        className={`w-full mb-4 py-4 rounded-xl bg-lime-400/15 text-lime-300 border-2 border-lime-400/60 font-display font-extrabold text-xl tracking-wide transition-all hover:bg-lime-400/25 active:scale-[0.99] ${pending || selectionBlocked ? "opacity-50 pointer-events-none" : ""}`}
      >
        #1 (FREE) <span className="ml-2 text-sm font-semibold tracking-normal">· 1 RUN · NO STRIKE ROTATION</span>
      </button>

      {/* ============ WICKETS ============ */}
      <div className="grid grid-cols-2 gap-2 mb-2">
        <button data-ball="w" onClick={() => scoreEvent("wicket", 0, { p_dismissal_flag: true, p_dismissal_type: "simple_out" })} disabled={pending || selectionBlocked}
          className="py-5 rounded-xl bg-red-500/10 text-red-300 border border-red-500/30 font-semibold">SIMPLE OUT</button>
        <button onClick={()=>void openRunOut()} disabled={pending || selectionBlocked}
          className="py-5 rounded-xl bg-orange-500/10 text-orange-300 border border-orange-500/30 font-semibold">RUN OUT</button>
      </div>
      <div className="grid grid-cols-2 gap-2 mb-3">
        <button onClick={()=>void openFieldingDismissal("catch")} disabled={pending || selectionBlocked}
          className="py-3 rounded-xl bg-amber-500/10 text-amber-200 border border-amber-400/30 font-semibold">CAUGHT OUT · FIELDER</button>
        <button onClick={()=>void openFieldingDismissal("stumping")} disabled={pending || selectionBlocked}
          className="py-3 rounded-xl bg-cyan-500/10 text-cyan-200 border border-cyan-400/30 font-semibold">STUMPED · FIELDER</button>
      </div>
      <div className="grid grid-cols-4 gap-2 mb-4">
        <button data-ball="d" onClick={() => scoreEvent("wide", 1, { p_runs_scored: { legal_balls: 0, extras: 1 } })} disabled={pending || selectionBlocked}
          className="py-3 rounded-xl bg-blue-500/10 text-blue-300 border border-blue-500/30 text-sm font-semibold">WIDE</button>
        <button data-ball="n" onClick={() => setDialog({kind:"no_ball",version:innings.updated_at,inning:innings.id})} disabled={pending || selectionBlocked}
          className="py-3 rounded-xl bg-purple-500/10 text-purple-300 border border-purple-500/30 text-sm font-semibold">NO BALL</button>
        <button onClick={() => scoreEvent("bye", 1, { p_runs_scored: { legal_balls: 0, extras: 1 } })} disabled={pending || selectionBlocked}
          className="py-3 rounded-xl bg-teal-500/10 text-teal-300 border border-teal-500/30 text-sm font-semibold">BYE</button>
        <button onClick={() => scoreEvent("leg_bye", 1, { p_runs_scored: { legal_balls: 0, extras: 1 } })} disabled={pending || selectionBlocked}
          className="py-3 rounded-xl bg-cyan-500/10 text-cyan-300 border border-cyan-500/30 text-sm font-semibold">L.BYE</button>
      </div>

      {/* ============ GULLY + SWAP + SUB ============ */}
      <div className="grid grid-cols-2 gap-2 mb-2">
        <button onClick={gullyChance} disabled={pending || selectionBlocked}
          className="py-4 rounded-xl bg-yellow-500/10 text-yellow-300 border border-yellow-500/40 font-semibold">
          GULLY LIFE
          <span className="block text-xs mt-1" aria-live="polite">
            {gullyOut && !striker ? "Gully 3/3 · OUT" : striker &&
              <>{strikerChances}/3 used{strikerChances===2?" · Next is OUT":""}</>}
          </span>
        </button>
        <button onClick={swapStrike} disabled={pending || selectionBlocked}
          className="py-4 rounded-xl bg-white/10 text-white border border-white/20 font-semibold flex items-center justify-center gap-2">
          <ArrowLeftRight className="h-4 w-4" /> SWAP STRIKE
        </button>
      </div>
      {/* ============ UNDO / CONTROL ============ */}
      <div className="grid grid-cols-2 gap-2">
        <button onClick={undoLast} disabled={pending}
          className="py-4 rounded-xl bg-white/5 text-white border border-white/10 font-semibold flex items-center justify-center gap-2">
          <Undo2 className="h-5 w-5" /> UNDO
        </button>
        <button disabled={pending}
          className="py-4 rounded-xl bg-white/5 text-white border border-white/10 font-semibold flex items-center justify-center gap-2">
          <Flag className="h-5 w-5" /> END INNINGS
        </button>
      </div>

      {/* sync */}
      <div className="text-center text-white/30 text-xs mt-3">
        {snapshot.connectionStatus === "connected" ? "● Live sync" :
         snapshot.connectionStatus === "reconnecting" ? "◐ Reconnecting…" : "○ Offline"}
        {saveTime?.match===matchId && !pending && ` · Last ball saved in ${saveTime.ms} ms`}
        {snapshot.lastSynced && ` · Synced ${new Date(snapshot.lastSynced).toLocaleTimeString()}`}
      </div>

      {/* ============ PENDING / ERROR ============ */}
      {pending && (
        <div className="fixed bottom-4 left-4 right-4 max-w-lg mx-auto text-center py-2 bg-ember/20 border border-ember/40 rounded-lg text-ember text-sm flex items-center justify-center gap-2">
          <RefreshCw className="h-4 w-4 animate-spin" /> Saving…
        </div>
      )}
      {!pending && lastError && (
        <div className="fixed bottom-4 left-4 right-4 max-w-lg mx-auto text-center py-2 bg-red-500/20 border border-red-500/40 rounded-lg text-red-300 text-sm">
          {lastError}
        </div>
      )}

      {/* ============ DIALOGS ============ */}
      {dialog?.kind==="correct" && <PlayerSelectDialog
        open title={"Edit "+slotLabels[dialog.slot]}
        subtitle={"Replacing "+creaseName(dialog.previous)+" · Earlier scores stay unchanged"}
        players={dialog.choices} accentColor={accent} confirmLabel="Save change"
        onConfirm={saveCorrection} onClose={()=>setDialog(null)}
      />}
      {dialog?.kind==="retire" && <PlayerSelectDialog
        open title="Select Next Batter"
        subtitle={creaseName(dialog.previous)+" · Retired hurt ("+slotLabels[dialog.slot]+"). No wicket or ball. Can return later."}
        players={dialog.choices} accentColor={accent} confirmLabel="Confirm retired hurt"
        onConfirm={saveCorrection} onClose={()=>setDialog(null)}
      />}
      {/* Next batter */}
      <PlayerSelectDialog
        open={dialog?.kind === "next_batter"}
        title="Select Next Batter"
        subtitle={gullyOut?"Gully 3/3 · OUT · Choose the next batter":"Only eligible remaining batters are selectable"}
        players={eligible}
        accentColor={accent}
        onConfirm={confirmNextBatter}
        onClose={() => setDialog(null)}
      />

      {/* Next bowler */}
      <PlayerSelectDialog
        open={dialog?.kind === "next_bowler"}
        title="Select Next Bowler"
        subtitle={`${notices.length?notices.join(" · ")+" / ":""}Over ${nextBowlingOver}: ${nextBowlingOver <= 10 ? "Select a player who has not bowled yet" : nextBowlingOver === 11 ? "Select any previous bowler except the over-10 bowler" : "Select any previous bowler except the over-11 bowler; the over-10 bowler is allowed"}`}
        players={eligible}
        accentColor={teamAccent(teams.find((t) => t.id === innings?.bowling_team_id)?.short_name, teams.find((t) => t.id === innings?.bowling_team_id)?.accent_color)}
        onConfirm={confirmNextBowler}
        onClose={() => setDialog(null)}
      />

      {/* Openers: staged 3-step manual selection */}
      <OpenersDialog
        open={dialog?.kind === "openers"}
        batters={openersBatters}
        bowlers={openersBowlers}
        battingAccent={accent}
        bowlingAccent={teamAccent(teams.find((t) => t.id === innings?.bowling_team_id)?.short_name, teams.find((t) => t.id === innings?.bowling_team_id)?.accent_color)}
        onConfirm={(striker, nonStriker, bowler) => confirmOpeners([striker, nonStriker, bowler])}
        onClose={() => setDialog(null)}
      />

      {dialog?.kind==='fielding_dismissal'&&<ScoreDialog compact label={dialog.awardType==="catch" ? "Caught out" : "Stumped"} onClose={()=>setDialog(null)}>
        <h2 className="text-xl font-bold text-white">{dialog.awardType==='catch'?'Caught out':'Stumped'}</h2>
        <div className="score-fields"><label className="block text-white">Dismissed batter · {creaseNames[striker]||striker} (striker)</label><label className="block text-white">Fielder<select className="block w-full bg-[#0c121c] p-3 rounded mt-1" value={fielder} onChange={e=>setFielder(e.target.value)}><option value="">Choose fielder</option>{fielders.map(p=><option key={p.player_id} value={p.player_id}>{p.full_name}</option>)}</select></label><p className="text-white/60 text-sm">The wicket is credited to the bowler, and 10 MVP fielding points go to the selected fielder.</p></div>
        <div className="flex gap-3"><button className="bg-white/10 p-3 rounded" onClick={()=>setDialog(null)}>Cancel</button><button disabled={!fielder||!dismissed||pending||selectionBlocked} className="bg-amber-500 text-black p-3 rounded font-bold disabled:opacity-40" onClick={()=>{const kind=dialog.awardType;setDialog(null);void scoreEvent('wicket',0,{p_dismissal_flag:true,p_dismissal_type:'simple_out',p_fielder_involved:fielder,p_runs_scored:{legal_balls:0,extras:0,dismissed_player_id:dismissed,fielding_award_type:kind}})}}>Confirm dismissal</button></div>
      </ScoreDialog>}
      {dialog?.kind==="no_ball" && <NoBallDialog
        matchId={matchId} bowlingTeam={innings?.bowling_team_id}
        batters={[striker,nonStriker].map(id=>({id,name:creaseName(id)||"…"}))}
        stale={selectionBlocked||dialog.version!==innings?.updated_at||dialog.inning!==innings?.id}
        needed={target!=null?runsRequired:null}
        close={()=>setDialog(null)}
        save={(choice,runs,out,thrower)=>{
          setDialog(null);
          void scoreEvent("no_ball",1+runs,{
            p_batsman_scored_runs:runs,
            p_runs_scored:{no_ball_choice:choice,dismissed_player_id:out||null},
            p_dismissal_type:out?"run_out":null,p_fielder_involved:thrower||null
          });
        }}/>}
      {dialog?.kind==='run_out'&&<ScoreDialog compact label="Run out" onClose={()=>setDialog(null)}>
        <h2 className="text-xl font-bold text-white">Run out</h2>
        <div className="score-fields"><label className="block text-white">Dismissed batter<select className="block w-full bg-[#0c121c] p-3 rounded mt-1" value={dismissed} onChange={e=>setDismissed(e.target.value)}>{[striker,nonStriker].filter(Boolean).map(id=><option key={id} value={id}>{creaseNames[id]||id} {id===striker?'(striker)':'(non-striker)'}</option>)}</select></label><label className="block text-white">Run out by<select className="block w-full bg-[#0c121c] p-3 rounded mt-1" value={fielder} onChange={e=>setFielder(e.target.value)}><option value="">Choose fielder</option>{fielders.map(p=><option key={p.player_id} value={p.player_id}>{p.full_name}</option>)}</select></label><fieldset disabled={pending}><legend className="text-white mb-2">Completed runs before run out</legend><div className="grid grid-cols-4 gap-2">{[0,1,2,3].map(n=><button type="button" key={n} aria-pressed={runOutRuns===n} onClick={()=>setRunOutRuns(n)} className={`p-3 rounded border font-bold ${runOutRuns===n?'bg-orange-600 border-orange-300 text-white':'bg-white/10 border-white/20 text-white'}`}>{n}</button>)}</div></fieldset><p className="text-white/60 text-sm">{runOutRuns} completed runs + 1 wicket. Runs credited to the original striker.</p></div>
        <div className="flex gap-3"><button className="bg-white/10 p-3 rounded" onClick={()=>setDialog(null)}>Cancel</button><button disabled={!fielder||!dismissed||pending||selectionBlocked} className="bg-orange-600 p-3 rounded disabled:opacity-40" onClick={()=>{setDialog(null);void scoreEvent('wicket',runOutRuns,{p_dismissal_type:'run_out',p_fielder_involved:fielder,p_runs_scored:{dismissed_player_id:dismissed}})}}>Confirm run out</button></div>
      </ScoreDialog>}
    </div><SoundDeck /></div></div>
  );
};

function TossCorrection({match, teams, refresh, disabled, editing, setEditing}: {
  match: {id:string; toss_winner:string; toss_decision:string};
  teams: {id:string; short_name:string}[];
  refresh:()=>Promise<void>; disabled:boolean; editing:boolean; setEditing:(open:boolean)=>void;
}) {
  const [ids,setIds] = useState<string[]>([]);
  const [winner,setWinner] = useState(match.toss_winner);
  const [decision,setDecision] = useState(match.toss_decision);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const name = (id:string) => teams.find(t=>t.id===id)?.short_name || "…";
  const batting = decision==="bat_first" ? winner : ids.find(id=>id!==winner);
  async function open() {
    setBusy(true); setError("");
    try {
      const {data,error} = await supabase.from("match_teams").select("team_id").eq("match_id",match.id);
      if(error) throw error;
      if(data?.length!==2 || !data.some(t=>t.team_id===match.toss_winner)) throw Error("Check the match teams.");
      setIds(data.map(t=>t.team_id));
      setWinner(match.toss_winner); setDecision(match.toss_decision); setEditing(true);
    } catch(e) {setError((e as Error).message);}
    finally {setBusy(false);}
  }
  async function save() {
    setBusy(true); setError("");
    try {
      const {error} = await supabase.rpc("dpl63_correct_toss",{
        p_match:match.id,p_previous:match.toss_winner,p_old_decision:match.toss_decision,
        p_winner:winner,p_decision:decision
      });
      if(error) throw error;
      await refresh();
      setEditing(false);
    } catch(e) {setError((e as Error).message);}
    finally {setBusy(false);}
  }
  return <section className="mb-4 border-b border-white/20 pb-4 text-sm text-white">
    <p className="mb-2">Toss · <strong>{name(match.toss_winner)}</strong> chose to {match.toss_decision==="bat_first"?"bat":"bowl"} first</p>
    {!editing ? <button type="button" disabled={busy||disabled} onClick={open}
      className="w-full rounded-xl border border-amber-300/60 py-3 font-bold text-amber-200 disabled:opacity-50">← BACK TO TOSS</button> :
      <fieldset disabled={busy} className="grid gap-3">
        <label>Toss winner
          <select className="mt-1 w-full rounded-lg bg-slate-900 p-3" value={winner} onChange={e=>setWinner(e.target.value)}>
            {ids.map(id=><option key={id} value={id}>{name(id)}</option>)}
          </select>
        </label>
        <label>Decision
          <select className="mt-1 w-full rounded-lg bg-slate-900 p-3" value={decision} onChange={e=>setDecision(e.target.value)}>
            <option value="bat_first">Bat first</option><option value="bowl_first">Bowl first</option>
          </select>
        </label>
        <p className="text-amber-200">{batting && name(batting)} will bat first. Lineups stay unchanged.</p>
        <div className="flex gap-2">
          <button type="button" className="rounded-xl bg-white/10 px-4" onClick={()=>{setError("");setEditing(false);}}>Cancel</button>
          <button type="button" className="flex-1 rounded-xl bg-amber-400 py-3 font-bold text-black disabled:opacity-50"
            disabled={disabled||!batting||(winner===match.toss_winner && decision===match.toss_decision)}
            onClick={save}>{busy?"Saving…":"Save toss"}</button>
        </div>
      </fieldset>}
    {error && <p role="alert" className="mt-2 text-red-200">{error}</p>}
  </section>;
}

function NoBallDialog({matchId,bowlingTeam,batters,stale,needed,close,save}:{
  matchId:string; bowlingTeam:string; batters:{id:string;name:string}[];
  stale:boolean; needed:number|null; close:()=>void;
  save:(choice:string,runs:number,out:string,thrower:string)=>void;
}){
  const [choice,choose]=useState("");
  const [runOut,toggle]=useState(false);
  const [out,setOut]=useState("");
  const [thrower,setThrower]=useState("");
  const [players,setPlayers]=useState<{id:string;full_name:string}[]>([]);
  const [error,setError]=useState("");
  React.useEffect(()=>{
    if(!runOut||stale)return;
    let active=true;
    async function load(){
      const team=await supabase.from("match_teams").select("playing_9")
        .eq("match_id",matchId).eq("team_id",bowlingTeam).single();
      if(team.error||!team.data?.playing_9?.length)throw Error();
      const list=await supabase.from("players").select("id,full_name").in("id",team.data.playing_9).order("full_name");
      if(list.error||!list.data?.length)throw Error();
      if(active)setPlayers(list.data);
    }
    load().catch(()=>{if(active)setError("Could not load fielders. Turn Run Out off and on to retry.")});
    return ()=>{active=false};
  },[runOut,stale,matchId,bowlingTeam]);
  const runs=choice==="#1"?1:Number(choice);
  const won=needed!==null&&runs+1>=needed;
  const blocked=stale||!choice||(runOut&&(!out||!thrower||won));
  const selectClass="block w-full rounded-lg bg-slate-900 border border-white/20 p-3 mt-1";
  return <ScoreDialog compact label="No ball" onClose={close}>
    <header><h2 className="text-xl font-bold">No ball · +1 extra</h2>
      <p className="text-sm text-white/70">Choose additional runs for {batters[0].name}.</p></header>
    <div className="score-fields">
      <fieldset className="grid grid-cols-4 gap-2" aria-label="Additional runs">
        {["0","1","2","3","4","6","#1"].map(n=>
          <button type="button" key={n} aria-pressed={choice===n} onClick={()=>choose(n)}
            className={"rounded-lg p-3 font-bold "+(choice===n?"bg-lime-300 text-black":"bg-white/10")}>{n}</button>)}
      </fieldset>
      <p className="text-sm text-white/70">#1 adds one run without swapping strike. No legal ball added.</p>
      <fieldset><label className="flex items-center gap-3 rounded-lg bg-orange-500/15 p-3 text-orange-200 font-bold">
        <input className="w-5 h-5" type="checkbox" checked={runOut} onChange={e=>{
          toggle(e.target.checked);setOut("");setThrower("");setPlayers([]);setError("");
        }}/>Run Out</label></fieldset>
      {runOut&&<>
        <label>Who is out?
          <select className={selectClass} value={out} onChange={e=>setOut(e.target.value)}>
            <option value="">Choose batter</option>
            {batters.map((b,index)=><option key={b.id} value={b.id}>{b.name} ({index?"non-striker":"striker"})</option>)}
          </select>
        </label>
        <label>Who threw the ball?
          <select className={selectClass} value={thrower} disabled={!players.length} onChange={e=>setThrower(e.target.value)}>
            <option value="">{players.length||error?"Choose fielder":"Loading fielders…"}</option>
            {players.map(p=><option key={p.id} value={p.id}>{p.full_name}</option>)}
          </select>
        </label>
        {error&&<p role="alert">{error}</p>}
      </>}
      {choice&&<p aria-live="polite" className="font-bold text-lime-300">
        Team +{1+runs} · Batter +{runs}{runOut?" · 1 wicket":""}</p>}
      {runOut&&won&&<p role="alert">Target reached. Clear Run Out or check the completed runs.</p>}
      {stale&&<p role="alert">Score changed or offline. Close and check the score before retrying.</p>}
    </div>
    <footer className="flex gap-2">
      <button type="button" onClick={close}>Cancel</button>
      <button type="button" className="rounded-lg bg-lime-300 text-black font-bold disabled:opacity-40"
        disabled={blocked} onClick={()=>save(choice,runs,runOut?out:"",runOut?thrower:"")}>
        {runOut?"Confirm no ball + run out":"Confirm no ball"}
      </button>
    </footer>
  </ScoreDialog>;
}
