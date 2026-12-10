import { Trophy } from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';
import {Qualification} from '../components/028/Qualification';
import React, { useEffect, useState } from 'react';
import { Header, Footer } from '../components/Layout';
import { supabase } from '../hooks/useSupabase';

interface PointRow {
  team_id: string; matches_played: number; won: number; lost: number;
  tied: number; no_result: number; points: number; nrr: number;
  team?: { short_name: string; logo_url: string; };
}

export const PointsTablePage: React.FC = () => {
  const reduceMotion = useReducedMotion();
  const [error,setError]=useState<string|null>(null);
  const [rows, setRows] = useState<PointRow[]>([]);

  useEffect(() => {
    const fetch = async () => {
      const { data,error } = await supabase
        .from('points_table')
        .select('*, team:teams(short_name, logo_url)')
        .order('points', { ascending: false })
        .order('nrr', { ascending: false });
      if(error){setError(error.message);return;} setError(null);setRows(data || []);
    };
    fetch();
    const timer=setInterval(fetch,3000);
    const channel = supabase.channel('points')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'points_table' }, fetch)
      .subscribe();
    return () => { clearInterval(timer);supabase.removeChannel(channel); };
  }, []);

  return (
    <div className="dpl-public elite-page">
      <Header />
      <main className="dpl-standings max-w-4xl mx-auto px-3 pb-12">
        <div className="standings-hero"><Trophy size={38}/><div><h1>Points Table</h1><p>DPL SEASON 2 · LEAGUE STAGE</p></div></div>
        {error&&<p role="alert" className="text-red-300">{error}</p>}
        {!error&&!rows.length&&<p className="text-white/60 mb-4">Standings are not initialized yet.</p>}
        <div className="standings-frame">
          <table className="standings-table">
            <thead>
              <tr className="bg-white/5 border-b border-white/10">
                {['Pos', 'Team', 'M', 'W', 'L', 'T', 'NR', 'Pts', 'NRR'].map((h) => (
                  <th key={h} scope="col">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => (
                <motion.tr layout={reduceMotion ? false : "position"} transition={{duration:0.35}} key={row.team_id} className={i<2?"standings-top":""}>
                  <td><span className="standings-rank">{i + 1}</span></td>
                  <td >
                    <div className="standings-team">
                      <img src={row.team?.logo_url} alt="" className="standings-logo" />
                      <span className="text-white font-bold">{row.team?.short_name}</span>
                    </div>
                  </td>
                  <td >{row.matches_played}</td>
                  <td className="text-green-400">{row.won}</td>
                  <td className="text-red-400">{row.lost}</td>
                  <td >{row.tied}</td>
                  <td >{row.no_result}</td>
                  <td><span className="standings-points">{row.points}</span></td>
                  <td >{Number(row.nrr).toFixed(3)}</td>
                </motion.tr>
              ))}
            </tbody>
          </table>
        </div>
      <p className="standings-legend">Gold ranks: current top two · standings may change until league completion.</p>
      <Qualification/>
      </main>
      <Footer />
    </div>
  );
};
