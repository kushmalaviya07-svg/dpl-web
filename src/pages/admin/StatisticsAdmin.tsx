import React, { useEffect, useState } from "react";
import { supabase } from "../../hooks/useSupabase";
import { RefreshCw } from "lucide-react";

interface StatPlayer {
  player_id: string;
  full_name: string;
  initials: string;
  photo_url: string | null;
  team: string;
  [key: string]: any;
}

interface StatsBundle {
  most_runs: StatPlayer[];
  most_wickets: StatPlayer[];
  highest_scores: StatPlayer[];
  best_economy: StatPlayer[];
  most_fours: StatPlayer[];
  most_sixes: StatPlayer[];
  strike_rates: StatPlayer[];
  pom: StatPlayer[];
}

const EMPTY: StatsBundle = {
  most_runs: [], most_wickets: [], highest_scores: [], best_economy: [],
  most_fours: [], most_sixes: [], strike_rates: [], pom: [],
};

// Season statistics computed live from real match records via rpc_get_season_stats.
// Live-innings stats appear with a LIVE tag; finals only after confirmation.
export const StatisticsAdmin: React.FC = () => {
  const [stats, setStats] = useState<StatsBundle>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setBusy(true);
    setError(null);
    try {
      const { data: tournaments } = await supabase.from("tournaments").select("id").limit(1);
      if (!tournaments?.length) throw new Error("No tournament found");
      const { data, error } = await supabase.rpc("rpc_get_season_stats", { p_tournament_id: tournaments[0].id });
      if (error) throw error;
      setStats({ ...EMPTY, ...(data as StatsBundle) });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => { load(); }, []);

  const PlayerChip = ({ p, value, rank }: { p: StatPlayer; value: string; rank: number }) => (
    <div className="flex items-center gap-3 py-2 border-b border-white/5 last:border-0">
      <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${
        rank === 0 ? "bg-amber-500/30 text-amber-300" : rank === 1 ? "bg-white/15 text-white" : "bg-white/5 text-white/50"
      }`}>{rank + 1}</span>
      {p.photo_url ? (
        <img src={p.photo_url} alt="" className="h-8 w-8 rounded-full object-cover" />
      ) : (
        <div className="h-8 w-8 rounded-full bg-white/10 flex items-center justify-center text-white/60 text-xs font-bold">
          {p.initials}
        </div>
      )}
      <div className="flex-1 min-w-0">
        <div className="text-white text-sm font-medium truncate">{p.full_name}</div>
        <div className="text-white/40 text-xs">{p.team}</div>
      </div>
      <div className="text-ember font-display font-bold">{value}</div>
    </div>
  );

  const Card = ({ title, players, render }: { title: string; players: StatPlayer[]; render: (p: StatPlayer) => string }) => (
    <div className="bg-white/5 border border-white/10 rounded-2xl p-4">
      <div className="text-white/50 text-xs font-semibold uppercase tracking-wide mb-2">{title}</div>
      {players.length === 0 ? (
        <div className="text-white/30 text-sm italic py-3">No data yet — stats appear as matches are played.</div>
      ) : (
        players.slice(0, 5).map((p, i) => <PlayerChip key={p.player_id + i} p={p} value={render(p)} rank={i} />)
      )}
    </div>
  );

  return (
    <div className="max-w-4xl">
      <div className="flex items-center justify-between mb-1">
        <h1 className="font-display text-2xl font-bold">Season Leaders</h1>
        <button onClick={load} disabled={busy}
          className="px-4 py-2 bg-white/5 hover:bg-white/10 disabled:opacity-50 text-white rounded-lg text-sm font-semibold flex items-center gap-2">
          <RefreshCw className={"h-4 w-4" + (busy ? " animate-spin" : "")} /> Refresh
        </button>
      </div>
      <p className="text-white/40 text-sm mb-6">
        Computed from actual match records. Includes live matches (marked by the public page) and completed ones.
      </p>

      {error && <div className="bg-red-500/10 border border-red-500/30 text-red-300 rounded-lg p-3 mb-4 text-sm">{error}</div>}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
        <div className="rounded-xl border border-orange-400/30 bg-orange-500/10 p-4"><div className="text-orange-300 text-xs font-bold tracking-widest">ORANGE CAP · RUNS LEADER</div><div className="text-white font-bold text-lg mt-2">{stats.most_runs[0]?.full_name || "Awaiting match data"}</div><div className="text-orange-200 text-sm">{stats.most_runs[0] ? `${stats.most_runs[0].runs} runs` : "No runs recorded yet"}</div></div>
        <div className="rounded-xl border border-purple-400/30 bg-purple-500/10 p-4"><div className="text-purple-300 text-xs font-bold tracking-widest">PURPLE CAP · WICKET LEADER</div><div className="text-white font-bold text-lg mt-2">{stats.most_wickets[0]?.full_name || "Awaiting match data"}</div><div className="text-purple-200 text-sm">{stats.most_wickets[0] ? `${stats.most_wickets[0].wickets} wickets` : "No wickets recorded yet"}</div></div>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card title="Most Runs" players={stats.most_runs} render={(p) => `${p.runs} (${p.balls}b)`} />
        <Card title="Most Wickets" players={stats.most_wickets} render={(p) => `${p.wickets} wkts`} />
        <Card title="Highest Individual Score" players={stats.highest_scores} render={(p) => String(p.hs)} />
        <Card title="Best Economy (min 2 overs)" players={stats.best_economy} render={(p) => String(p.economy)} />
        <Card title="Highest Strike Rate (min 10 balls)" players={stats.strike_rates} render={(p) => String(p.sr)} />
        <Card title="Most Fours" players={stats.most_fours} render={(p) => `${p.fours} fours`} />
        <Card title="Most Sixes" players={stats.most_sixes} render={(p) => `${p.sixes} sixes`} />
        <Card title="Player of the Match Awards" players={stats.pom} render={(p) => `${p.awards} award${p.awards > 1 ? "s" : ""}`} />
      </div>
    </div>
  );
};
