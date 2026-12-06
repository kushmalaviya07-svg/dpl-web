import {FanPoll} from "../components/028/FanPoll";
import { MVP028 } from "./Insights028";
import { Link } from "react-router-dom";
import React, { useEffect, useState } from "react";
import { Header, Footer } from "../components/Layout";
import { supabase } from "../hooks/useSupabase";

interface StatPlayer {
  player_id: string;
  full_name: string;
  initials: string;
  photo_url: string | null;
  team: string;
  [key: string]: any;
}

// Broadcast-style season leaders — real stats from rpc_get_season_stats.
// Orange cap = leading run scorer; Purple cap = leading wicket taker.
export const SeasonLeaders: React.FC = () => {
  const [tournamentId,setTournamentId]=useState("");
  const [stats, setStats] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const { data: tournaments } = await supabase.from("tournaments").select("id").limit(1);
        if (!tournaments?.length) throw new Error("Tournament not found");
        setTournamentId(tournaments[0].id);
        const { data, error } = await supabase.rpc("rpc_get_season_stats", { p_tournament_id: tournaments[0].id });
        if (error) throw error;
        setStats(data);
      } catch (e) {
        setError((e as Error).message);
      }
    })();
  }, []);

  const PlayerRow = ({ p, value, rank, cap }: { p: StatPlayer; value: string; rank: number; cap?: "orange" | "purple" }) => (
    <div className="flex items-center gap-3 py-3 border-b border-white/5">
      <span className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold ${
        rank === 0 ? "bg-amber-500/30 text-amber-300" : rank === 1 ? "bg-white/15 text-white" : "bg-white/5 text-white/50"
      }`}>{rank + 1}</span>
      {p.photo_url ? (
        <img src={p.photo_url} alt="" className="h-10 w-10 rounded-full object-cover" />
      ) : (
        <div className="h-10 w-10 rounded-full bg-white/10 flex items-center justify-center text-white/60 text-sm font-bold">
          {p.initials}
        </div>
      )}
      <div className="flex-1 min-w-0">
        <div className="text-white font-medium truncate flex items-center gap-2">
          <Link to={"/player/"+p.player_id}>{p.full_name}</Link>
          {cap === "orange" && rank === 0 && <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-orange-500/30 text-orange-300">ORANGE CAP</span>}
          {cap === "purple" && rank === 0 && <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-purple-500/30 text-purple-300">PURPLE CAP</span>}
        </div>
        <div className="text-white/40 text-xs">{p.team}</div>
      </div>
      <div className="text-ember font-display font-bold">{value}</div>
    </div>
  );

  const Card = ({ title, players, render, cap }: { title: string; players: StatPlayer[]; render: (p: StatPlayer) => string; cap?: "orange" | "purple" }) => (
    <div className="bg-graphite/50 border border-white/10 rounded-2xl p-5">
      <h2 className="font-display text-lg font-bold text-white mb-2">{title}</h2>
      {!players || players.length === 0 ? (
        <p className="text-white/30 text-sm italic py-4">No data yet — stats appear as matches are played.</p>
      ) : (
        players.slice(0, 5).map((p, i) => (
          <PlayerRow key={p.player_id + i} p={p} value={render(p)} rank={i} cap={cap} />
        ))
      )}
    </div>
  );

  return (
    <div className="dpl-public elite-page">
      <Header />
      <main className="pt-20 max-w-4xl mx-auto px-4 pb-12">
        <h1 className="font-display text-3xl font-bold text-white mb-2">Season Leaders</h1>
        <p className="text-white/40 text-sm mb-6">Live statistics from actual match records.</p>

        {error && <div className="bg-red-500/10 border border-red-500/30 text-red-300 rounded-lg p-3 mb-4 text-sm">{error}</div>}

        {!stats && !error && <div className="text-white/40 py-12 text-center">Loading statistics…</div>}

        <MVP028/>
        {tournamentId&&<FanPoll kind="fan_favourite" scopeId={tournamentId}/>}
        {stats && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Card title="Most Runs" players={stats.most_runs} render={(p) => `${p.runs} runs`} cap="orange" />
            <Card title="Most Wickets" players={stats.most_wickets} render={(p) => `${p.wickets} wkts`} cap="purple" />
            <Card title="Highest Individual Score" players={stats.highest_scores} render={(p) => String(p.hs)} />
            <Card title="Best Economy (min 2 overs)" players={stats.best_economy} render={(p) => String(p.economy)} />
            <Card title="Most Fours" players={stats.most_fours} render={(p) => `${p.fours} fours`} />
            <Card title="Most Sixes" players={stats.most_sixes} render={(p) => `${p.sixes} sixes`} />
            <Card title="Best Strike Rate (min 10 balls)" players={stats.strike_rates} render={(p) => String(p.sr)} />
            <Card title="Player of the Match" players={stats.pom} render={(p) => `${p.awards} award${p.awards > 1 ? "s" : ""}`} />
          </div>
        )}
      </main>
      <Footer />
    </div>
  );
};
