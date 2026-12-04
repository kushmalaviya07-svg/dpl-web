import { useEffect, useState, useCallback, useRef } from "react";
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

export const useMatchState = (matchId: string | null): MatchSnapshot => {
  const [snapshot, setSnapshot] = useState<MatchSnapshot>({
    match: null,
    innings: [],
    batting: [],
    bowling: [],
    ballByBall: [],
    lastSynced: null,
    connectionStatus: "disconnected",
    isStale: false,
  });

  const fetchState = useCallback(async () => {
    if (!matchId) return;

    try {
      const [matchRes, inningsRes] = await Promise.all([
        supabase.from("matches").select("*").eq("id",matchId).single(),
        supabase.from("innings").select("*").eq("match_id",matchId).order("inning_number"),
      ]);
      if(matchRes.error || inningsRes.error) throw matchRes.error || inningsRes.error;
      const ids=(inningsRes.data||[]).map(i=>i.id);
      const [battingRes,bowlingRes,ballsRes]=ids.length ? await Promise.all([
        supabase.from("batting").select("*").in("innings_id",ids),
        supabase.from("bowling").select("*").in("innings_id",ids),
        supabase.from("ball_by_ball").select("*").in("innings_id",ids).order("created_at"),
      ]) : [{data:[],error:null},{data:[],error:null},{data:[],error:null}];
      if(battingRes.error||bowlingRes.error||ballsRes.error) throw battingRes.error||bowlingRes.error||ballsRes.error;
      setSnapshot({
        match: matchRes.data,
        innings: inningsRes.data || [],
        batting: battingRes.data || [],
        bowling: bowlingRes.data || [],
        ballByBall: ballsRes.data || [],
        lastSynced: Date.now(),
        connectionStatus: "connected",
        isStale: false,
      });
    } catch (err) {
      console.error("Error fetching match state:", err);
      setSnapshot((prev) => ({ ...prev, connectionStatus: "disconnected", isStale: true }));
    }
  }, [matchId]);

  useEffect(() => {
    fetchState();
    const timer=setInterval(fetchState, 2500);
    return ()=>clearInterval(timer);
  }, [fetchState]);

  useEffect(() => {
    if (!matchId) return;

    const channel = supabase
      .channel(`match:${matchId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "ball_by_ball" },
        () => {
          fetchState();
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "innings" },
        () => {
          fetchState();
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "matches" },
        () => {
          fetchState();
        }
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          setSnapshot((prev) => ({ ...prev, connectionStatus: "connected" }));
        } else if (status === "CLOSED" || status === "CHANNEL_ERROR") {
          setSnapshot((prev) => ({ ...prev, connectionStatus: "reconnecting" }));
        }
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, [matchId, fetchState]);

  return snapshot;
};
