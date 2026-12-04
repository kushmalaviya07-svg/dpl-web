import React, { useState, useCallback } from "react";
import { Undo2, Flag, RefreshCw, ArrowLeftRight, UserPlus2, Users2 } from "lucide-react";
import { supabase } from "../../hooks/useSupabase";
import { useMatchState } from "../../hooks/useMatchState";
import { formatOvers, calculateCRR, calculateRRR } from "../../engine/scoringEngine";
import { PlayerSelectDialog, SelectablePlayer } from "./PlayerSelectDialog";
import { Playing9Dialog, SquadPlayer } from "./Playing9Dialog";
import { OpenersDialog } from "./OpenersDialog";

interface LiveScoringProps {
  matchId: string;
}

type Dialog =
  | { kind: "next_batter" }
  | { kind: "next_bowler" }
  | { kind: "openers" }
  | { kind: "substitution" }
  | { kind: "playing9"; teamId: string }
  | null;

// Admin live scoring — every player is selected manually, never auto-derived.
// Refresh restores striker/non-striker/bowler from the server (innings row).
// Selection states block scoring until resolved (server-side guard too).
export const LiveScoring: React.FC<LiveScoringProps> = ({ matchId }) => {
  const snapshot = useMatchState(matchId);
  const [pending, setPending] = useState(false);
  const [lastError, setLastError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [eligible, setEligible] = useState<SelectablePlayer[]>([]);
  const [squad, setSquad] = useState<SquadPlayer[]>([]);
  const [openersBatters, setOpenersBatters] = useState<SelectablePlayer[]>([]);
  const [subOutId, setSubOutId] = useState<string | null>(null);
  const [openersBowlers, setOpenersBowlers] = useState<SelectablePlayer[]>([]);
  const [teams, setTeams] = useState<{ id: string; short_name: string; full_name: string; accent_color: string; logo_url: string | null }[]>([]);

  const [oversLimit,setOversLimit] = useState(12);
  const innings = snapshot.innings[snapshot.innings.length - 1];
  const match = snapshot.match;

  React.useEffect(() => { if(match?.tournament_id) supabase.from("tournaments").select("overs_per_innings").eq("id",match.tournament_id).single().then(({data})=>{if(data) setOversLimit(data.overs_per_innings);}); },[match?.tournament_id]);
  const battingTeam = teams.find((t) => t.id === innings?.batting_team_id);
  const accent = battingTeam?.accent_color || "#FF6B35";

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

  const loadSquad = useCallback(async (teamId: string) => {
    const { data } = await supabase
      .from("team_players")
      .select("is_substitute, player:players(id, full_name, initials, photo_url, role)")
      .eq("team_id", teamId)
      .order("position");
    setSquad(
      (data || []).map((r: any) => ({ ...r.player, player_id: r.player.id, is_substitute: r.is_substitute }))
    );
  }, []);

  // --- derived match state ---------------------------------------------------
  const overs = formatOvers(innings?.legal_balls ?? 0);
  const crr = calculateCRR(innings?.total_runs ?? 0, innings?.legal_balls ?? 0);
  const target = innings?.target ?? null;
  const runsRequired = target ? Math.max(0, target - (innings?.total_runs ?? 0)) : 0;
  const ballsRemaining = oversLimit * 6 - (innings?.legal_balls ?? 0);
  const rrr = calculateRRR(runsRequired, ballsRemaining);

  const striker = innings?.striker_id;
  const nonStriker = innings?.non_striker_id;
  const bowler = innings?.current_bowler_id;

  // SELECTION PENDING: scoring must wait for manual player selection
  const needsOpeners = !!match && match.status === "live" && (snapshot.innings.length === 0 || (snapshot.innings.length === 1 && !!innings?.completed_at));
  const needsNextBatter =
    !!innings && innings.completed_at == null && (striker === null || nonStriker === null);
  const overJustCompleted =
    !!innings && innings.completed_at == null && (innings.legal_balls ?? 0) > 0 && (innings.legal_balls % 6 === 0) && snapshot.ballByBall.some(b=>b.innings_id===innings.id && b.over_number===innings.legal_balls/6 && b.bowler_id===bowler && !["wide","no_ball","strike_swap"].includes(b.event_type));
  // Bowler persists across the over boundary; after each over the admin gets a
  // "Select Next Bowler" prompt (never auto-selected). rpc_select_next_bowler
  // enforces no-consecutive-overs and the per-bowler limit server-side.

  const selectionBlocked = needsOpeners || needsNextBatter || overJustCompleted || !innings || !!innings.completed_at;

  // --- actions ----------------------------------------------------------------
  const scoreEvent = async (eventType: string, runs: number, extra: Record<string, unknown> = {}) => {
    if (pending || selectionBlocked || !innings) return;
    setPending(true);
    setLastError(null);
    const idempotencyKey = crypto.randomUUID();
    try {
      const { error } = await supabase.rpc("rpc_score_event", {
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
      if (error) throw error;
    } catch (err) {
      setLastError("Save failed — the action was NOT recorded. " + (err as Error).message);
    } finally {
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
      setDialog(null);
    } catch (err) {
      setLastError("Could not set openers: " + (err as Error).message);
    } finally {
      setPending(false);
    }
  };

  const confirmSubstitution = async (outId: string, inId: string) => {
    if (!match || !innings) return;
    setPending(true);
    try {
      const { error } = await supabase.rpc("rpc_substitute_player_v2", {
        p_match_id: matchId,
        p_team_id: innings.batting_team_id,
        p_player_out: outId,
        p_player_in: inId,
      });
      if (error) throw error;
      setDialog(null);
      setSubOutId(null);
    } catch (err) {
      setLastError("Substitution failed: " + (err as Error).message);
    } finally {
      setPending(false);
    }
  };

  // Substitution flow: two-step dialog (out then in) — simplified to one squad dialog:
  // admin taps outgoing (marked), then incoming reserve, then confirm.
  const openSubstitution = async () => {
    if (!innings) return;
    await loadSquad(innings.batting_team_id);
    setDialog({ kind: "substitution" });
  };

  if (!match) {
    return <div className="text-center text-white/50 py-12">Loading match state…</div>;
  }

  const playerName = (id: string | null) =>
    id ? eligible.find((p) => p.player_id === id)?.full_name : null;

  // for names at the crease, resolve from eligible list or squad cache
  const creaseName = (id: string | null) => {
    if (!id) return null;
    const fromEligible = eligible.find((p) => p.player_id === id);
    if (fromEligible) return fromEligible.full_name;
    const fromSquad = squad.find((p) => p.player_id === id);
    if (fromSquad) return fromSquad.full_name;
    return id ? "…" : null;
  };

  return (
    <div className="max-w-lg mx-auto pb-24">
      {/* ============ SELECTION GATES (block scoring) ============ */}
      {needsOpeners && (
        <div className="bg-amber-500/10 border border-amber-500/40 rounded-2xl p-5 mb-4">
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
          <p className="text-white/50 text-sm mb-4">Select the next bowler manually. The same bowler cannot bowl consecutive overs.</p>
          <button
            onClick={async () => { await loadEligibleBowlers(); setDialog({ kind: "next_bowler" }); }}
            className="w-full py-3 rounded-xl bg-blue-400 text-black font-display font-bold active:scale-[0.98]"
          >
            SELECT NEXT BOWLER
          </button>
        </div>
      )}

      {innings?.completed_at && snapshot.innings.length===2 && <div className="p-4 mb-4 border border-amber-400 rounded-xl text-amber-300">Match innings complete. {innings.total_runs >= innings.target ? "Chasing team wins" : innings.total_runs === innings.target-1 ? "Scores tied" : "Defending team wins"}. Result confirmation and standings require separate verification.</div>}
      {/* ============ SCOREBOARD ============ */}
      <div className="bg-graphite/80 border border-white/10 rounded-2xl p-4 mb-4">
        <div className="flex justify-between items-center mb-3">
          <div>
            <div className="text-3xl font-display font-bold text-white">
              {innings?.total_runs ?? 0}/{innings?.wickets_fall ?? 0}
            </div>
            <div className="text-white/50 text-sm">{overs} overs · CRR {crr.toFixed(2)}</div>
          </div>
          {target != null && (
            <div className="text-right">
              <div className="text-white/40 text-xs">TARGET {target}</div>
              <div className="text-white/50 text-sm">Need {runsRequired} from {ballsRemaining}</div>
              <div className="text-white/50 text-sm">RRR {rrr.toFixed(2)}</div>
            </div>
          )}
        </div>
        {target != null && (
          <div className="bg-ember/10 border border-ember/30 rounded-lg p-2 text-center font-display font-bold text-ember">
            NEED {runsRequired} RUNS FROM {ballsRemaining} BALLS
          </div>
        )}
      </div>

      {/* Current players */}
      <div className="bg-graphite/50 border border-white/10 rounded-xl p-3 mb-4 grid grid-cols-2 gap-2 text-sm">
        <div>
          <div className="text-white/40 text-xs">STRIKER</div>
          <div className="text-white font-medium">{creaseName(striker) || "— select —"}</div>
        </div>
        <div>
          <div className="text-white/40 text-xs">NON-STRIKER</div>
          <div className="text-white font-medium">{creaseName(nonStriker) || "— select —"}</div>
        </div>
        <div className="col-span-2">
          <div className="text-white/40 text-xs">BOWLER</div>
          <div className="text-white font-medium">{creaseName(bowler) || "— select —"}</div>
        </div>
      </div>

      {/* ============ RUN BUTTONS ============ */}
      <div className="grid grid-cols-3 gap-3 mb-4">
        {[0, 1, 2, 3, 4, 6].map((runs) => (
          <button
            key={runs}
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

      {/* ============ WICKETS ============ */}
      <div className="grid grid-cols-2 gap-2 mb-2">
        <button onClick={() => scoreEvent("wicket", 0, { p_dismissal_flag: true, p_dismissal_type: "simple_out" })} disabled={pending || selectionBlocked}
          className="py-5 rounded-xl bg-red-500/10 text-red-300 border border-red-500/30 font-semibold">SIMPLE OUT</button>
        <button onClick={() => scoreEvent("wicket", 0, { p_dismissal_flag: true, p_dismissal_type: "run_out" })} disabled={pending || selectionBlocked}
          className="py-5 rounded-xl bg-orange-500/10 text-orange-300 border border-orange-500/30 font-semibold">RUN OUT</button>
      </div>
      <div className="grid grid-cols-4 gap-2 mb-4">
        <button onClick={() => scoreEvent("wide", 1, { p_runs_scored: { legal_balls: 0, extras: 1 } })} disabled={pending || selectionBlocked}
          className="py-3 rounded-xl bg-blue-500/10 text-blue-300 border border-blue-500/30 text-sm font-semibold">WIDE</button>
        <button onClick={() => scoreEvent("no_ball", 1, { p_runs_scored: { legal_balls: 0, extras: 1 } })} disabled={pending || selectionBlocked}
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
        </button>
        <button onClick={swapStrike} disabled={pending || selectionBlocked}
          className="py-4 rounded-xl bg-white/10 text-white border border-white/20 font-semibold flex items-center justify-center gap-2">
          <ArrowLeftRight className="h-4 w-4" /> SWAP STRIKE
        </button>
      </div>
      <button onClick={openSubstitution} disabled={pending || !innings}
        className="w-full py-3 mb-4 rounded-xl bg-indigo-500/10 text-indigo-300 border border-indigo-500/30 font-semibold flex items-center justify-center gap-2 disabled:opacity-40">
        <UserPlus2 className="h-4 w-4" /> SUBSTITUTION (1 per team)
      </button>

      {/* ============ PLAYING 9 (pre-match, manual) ============ */}
      <div className="bg-white/5 border border-white/10 rounded-xl p-3 mb-4">
        <div className="text-white/40 text-xs mb-2 flex items-center gap-1.5">
          <Users2 className="h-3.5 w-3.5" /> PLAYING 9 SELECTION (manual)
        </div>
        <div className="grid grid-cols-2 gap-2">
          {teams.map((t) => (
            <button key={t.id}
              onClick={async () => { await loadSquad(t.id); setDialog({ kind: "playing9", teamId: t.id }); }}
              className="py-2.5 rounded-lg bg-white/5 border text-sm font-semibold transition-colors hover:bg-white/10"
              style={{ borderColor: t.accent_color + "55", color: t.accent_color }}>
              {t.short_name}
            </button>
          ))}
        </div>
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
      {/* Next batter */}
      <PlayerSelectDialog
        open={dialog?.kind === "next_batter"}
        title="Select Next Batter"
        subtitle="Only eligible remaining batters are selectable"
        players={eligible}
        accentColor={accent}
        onConfirm={confirmNextBatter}
        onClose={() => setDialog(null)}
      />

      {/* Next bowler */}
      <PlayerSelectDialog
        open={dialog?.kind === "next_bowler"}
        title="Select Next Bowler"
        subtitle="Same bowler cannot bowl consecutive overs"
        players={eligible}
        accentColor={teams.find((t) => t.id === innings?.bowling_team_id)?.accent_color || "#4DABF7"}
        onConfirm={confirmNextBowler}
        onClose={() => setDialog(null)}
      />

      {/* Openers: staged 3-step manual selection */}
      <OpenersDialog
        open={dialog?.kind === "openers"}
        batters={openersBatters}
        bowlers={openersBowlers}
        battingAccent={accent}
        bowlingAccent={teams.find((t) => t.id === innings?.bowling_team_id)?.accent_color || "#4DABF7"}
        onConfirm={(striker, nonStriker, bowler) => confirmOpeners([striker, nonStriker, bowler])}
        onClose={() => setDialog(null)}
      />

      {/* Substitution step 1: outgoing player (from playing 9, excluding dismissed) */}
      <PlayerSelectDialog
        open={dialog?.kind === "substitution" && subOutId === null}
        title="Substitute — OUT"
        subtitle="Select the player leaving the field"
        players={squad.filter((p) => !p.is_substitute).map((p) => ({ ...p, is_out: false }))}
        accentColor={accent}
        onConfirm={(ids) => { if (ids[0]) setSubOutId(ids[0]); }}
        onClose={() => { setDialog(null); setSubOutId(null); }}
      />

      {/* Substitution step 2: incoming reserve (single candidate, confirm directly) */}
      <PlayerSelectDialog
        open={dialog?.kind === "substitution" && subOutId !== null}
        title="Substitute — IN"
        subtitle="Confirm the reserve entering the field"
        players={squad.filter((p) => p.is_substitute)}
        accentColor={accent}
        onConfirm={(ids) => { if (subOutId && ids[0]) confirmSubstitution(subOutId, ids[0]); }}
        onClose={() => { setDialog(null); setSubOutId(null); }}
      />

      {/* Playing 9 */}
      <Playing9Dialog
        open={dialog?.kind === "playing9"}
        teamName={teams.find((t) => t.id === (dialog as any)?.teamId)?.short_name || ""}
        accentColor={teams.find((t) => t.id === (dialog as any)?.teamId)?.accent_color || "#FF6B35"}
        squad={squad}
        onSave={async (playing, reserve) => {
          const teamId = (dialog as any).teamId;
          try {
            const { error } = await supabase.rpc("rpc_set_playing9", {
              p_match_id: matchId, p_team_id: teamId, p_playing: playing, p_reserve: reserve,
            });
            if (error) throw error;
            setDialog(null);
          } catch (err) {
            setLastError("Playing 9 save failed: " + (err as Error).message);
          }
        }}
        onClose={() => setDialog(null)}
      />
    </div>
  );
};
