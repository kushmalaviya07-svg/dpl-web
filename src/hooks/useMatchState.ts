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

const REALTIME_DEBOUNCE_MS = 90;
const FALLBACK_POLL_MS = 15_000;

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

  const inFlightRef = useRef(false);
  const queuedRef = useRef(false);
  const mountedRef = useRef(true);

  const fetchState = useCallback(async () => {
    if (!matchId || !mountedRef.current) return;
    // Collapse overlapping refreshes into one follow-up fetch.
    if (inFlightRef.current) {
      queuedRef.current = true;
      return;
    }
    inFlightRef.current = true;

    try {
      const [matchRes, inningsRes] = await Promise.all([
        supabase.from("matches").select("*").eq("id", matchId).single(),
        supabase.from("innings").select("*").eq("match_id", matchId).order("inning_number"),
      ]);
      if (matchRes.error || inningsRes.error) throw matchRes.error || inningsRes.error;

      const ids = (inningsRes.data || []).map((i: any) => i.id);
      const [battingRes, bowlingRes, ballsRes] = ids.length
        ? await Promise.all([
            supabase.from("batting").select("*").in("innings_id", ids),
            supabase.from("bowling").select("*").in("innings_id", ids),
            supabase.from("ball_by_ball").select("*").in("innings_id", ids).order("created_at"),
          ])
        : [
            { data: [], error: null },
            { data: [], error: null },
            { data: [], error: null },
          ];

      if (battingRes.error || bowlingRes.error || ballsRes.error) {
        throw battingRes.error || bowlingRes.error || ballsRes.error;
      }

      if (mountedRef.current) {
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
      }
    } catch (err) {
      console.error("Error fetching match state:", err);
      if (mountedRef.current) {
        setSnapshot((prev) => ({
          ...prev,
          connectionStatus: "disconnected",
          isStale: true,
        }));
      }
    } finally {
      inFlightRef.current = false;
      if (queuedRef.current && mountedRef.current) {
        queuedRef.current = false;
        void fetchState();
      }
    }
  }, [matchId]);

  useEffect(() => {
    mountedRef.current = true;
    if (!matchId) {
      setSnapshot({
        match: null,
        innings: [],
        batting: [],
        bowling: [],
        ballByBall: [],
        lastSynced: null,
        connectionStatus: "disconnected",
        isStale: false,
      });
      return;
    }

    let debounceTimer: ReturnType<typeof setTimeout> | undefined;
    let subscribed = false;

    const scheduleRealtimeRefresh = () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        void fetchState();
      }, REALTIME_DEBOUNCE_MS);
    };

    // Initial authoritative snapshot.
    void fetchState();

    // Realtime is the primary update path. A single debounced refresh handles
    // the several row changes produced by one scoring transaction.
    const channel = supabase
      .channel(`match-live:${matchId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "ball_by_ball" }, scheduleRealtimeRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "innings" }, scheduleRealtimeRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "matches", filter: `id=eq.${matchId}` }, scheduleRealtimeRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "batting" }, scheduleRealtimeRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "bowling" }, scheduleRealtimeRefresh)
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          subscribed = true;
          setSnapshot((prev) => ({ ...prev, connectionStatus: "connected" }));
          // Catch up immediately after subscription/reconnection.
          scheduleRealtimeRefresh();
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          subscribed = false;
          setSnapshot((prev) => ({ ...prev, connectionStatus: "reconnecting" }));
        }
      });

    // Safety net only: realtime normally delivers the update first. Polling is
    // intentionally slow to reduce database traffic and recover missed events.
    const fallbackTimer = setInterval(() => {
      if (!subscribed) void fetchState();
      else if (!snapshot.lastSynced || Date.now() - snapshot.lastSynced > FALLBACK_POLL_MS) {
        void fetchState();
      }
    }, FALLBACK_POLL_MS);

    return () => {
      mountedRef.current = false;
      if (debounceTimer) clearTimeout(debounceTimer);
      clearInterval(fallbackTimer);
      supabase.removeChannel(channel);
    };
  }, [matchId, fetchState]);

  return snapshot;
};
