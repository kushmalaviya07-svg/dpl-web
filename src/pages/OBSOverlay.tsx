import {useAchievementEvents} from '../components/028/AchievementEvents';
import {BroadcastEventOverlay} from '../components/vfx/BroadcastEventOverlay';
import {supabase} from '../hooks/useSupabase';
import React, { useEffect } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { useMatchState } from "../hooks/useMatchState";
import { formatOvers, calculateCRR, calculateRRR } from "../engine/scoringEngine";

// Transparent OBS browser-source overlay
// Usage as OBS browser source URL: https://<site>/overlay/obs?match=<matchId>
// 1920x1080 broadcast-safe layout, transparent background, no admin controls.
export const OBSOverlay: React.FC = () => {
  const [params] = useSearchParams();
  const params2 = useParams();
  const matchId = params.get("match") || params2.matchId || null;
  const snapshot = useMatchState(matchId);
  const [quota,setQuota]=React.useState<number|null>(null);
  useEffect(()=>{if(snapshot.match?.tournament_id)void supabase.from("tournaments").select("overs_per_innings").eq("id",snapshot.match.tournament_id).single().then(({data})=>{if(data)setQuota(data.overs_per_innings);});},[snapshot.match?.tournament_id]);
  const achievement=useAchievementEvents(snapshot,matchId,quota);

  // Transparent background - OBS captures through it
  React.useEffect(() => {
    document.body.style.background = "transparent";
    document.body.style.backgroundColor = "transparent";
  }, []);

  const innings = snapshot.innings[snapshot.innings.length - 1];
  const match = snapshot.match;

  if (!match || !innings) return null;

  const overs = formatOvers(innings.legal_balls ?? 0);
  const crr = calculateCRR(innings.total_runs ?? 0, innings.legal_balls ?? 0);
  const target = innings.target;
  const runsRequired = target ? Math.max(0, target - (innings.total_runs ?? 0)) : 0;
  const ballsRemaining = (innings.max_overs ?? 20) * 6 - (innings.legal_balls ?? 0);
  const rrr = calculateRRR(runsRequired, ballsRemaining);

  return (
    <div className="overlay-root" style={{ background: "transparent", width: "100vw", height: "100vh", pointerEvents: "none" }}>
      <BroadcastEventOverlay key={achievement.key} event={achievement.event} onComplete={achievement.clear}/>
      {/* Scorebug: bottom-left, within 1920x1080 safe area */}
      <div
        style={{
          position: "absolute",
          left: "5%",
          bottom: "8%",
          width: "620px",
          maxWidth: "92vw",
          background: "linear-gradient(135deg, rgba(10,10,10,0.92), rgba(20,20,20,0.88))",
          border: "1px solid rgba(255,107,53,0.4)",
          borderRadius: "12px",
          padding: "18px 24px",
          color: "#F5F0E1",
          fontFamily: "Space Grotesk, sans-serif",
        }}
      >
        {/* Team scores row */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 20 }}>
          <div style={{ fontSize: "30px", fontWeight: 700 }}>
            {match.batting_team_short || "BAT"} <span style={{ color: "#FF6B35" }}>{innings.total_runs ?? 0}/{innings.wickets_fall ?? 0}</span>
          </div>
          <div style={{ fontSize: "22px", opacity: 0.85 }}>
            {overs} ov · CRR {crr.toFixed(2)}
          </div>
        </div>

        {/* Second innings equation */}
        {target && (
          <div style={{ marginTop: 10, fontSize: "20px", fontWeight: 700, color: "#FF6B35", borderTop: "1px solid rgba(255,255,255,0.12)", paddingTop: 8 }}>
            NEED {runsRequired} FROM {ballsRemaining} · RRR {rrr.toFixed(2)}
          </div>
        )}

        {/* Striker / bowler mini strip */}
        <div style={{ marginTop: 8, fontSize: "15px", opacity: 0.75, display: "flex", justifyContent: "space-between" }}>
          <span>{innings.striker_name ? `*${innings.striker_name}` : ""}{innings.non_striker_name ? ` | ${innings.non_striker_name}` : ""}</span>
          <span>{innings.bowler_name || ""}</span>
        </div>
      </div>

      {/* Sync indicator (small, top-right, subtle) */}
      <div style={{ position: "absolute", right: "3%", top: "4%", fontSize: 12, opacity: 0.35, color: "#fff" }}>
        {snapshot.connectionStatus === "connected" ? "LIVE" : snapshot.connectionStatus === "reconnecting" ? "SYNC..." : "OFFLINE"}
      </div>
    </div>
  );
};
