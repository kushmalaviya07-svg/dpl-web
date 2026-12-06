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
      <main className="pt-20 max-w-4xl mx-auto px-4 pb-12">
        <h1 className="font-display text-3xl font-bold text-white mb-6">Points Table</h1>
        {error&&<p role="alert" className="text-red-300">{error}</p>}
        {!error&&!rows.length&&<p className="text-white/60 mb-4">Standings are not initialized yet.</p>}
        <div className="overflow-x-auto">
          <table className="w-full bg-graphite/50 border border-white/10 rounded-xl overflow-hidden">
            <thead>
              <tr className="bg-white/5 border-b border-white/10">
                {['Pos', 'Team', 'M', 'W', 'L', 'T', 'NR', 'Pts', 'NRR'].map((h) => (
                  <th key={h} className="px-3 py-3 text-left text-white/50 text-xs font-semibold uppercase">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => (
                <tr key={row.team_id} className="border-b border-white/5 hover:bg-white/5">
                  <td className="px-3 py-3 text-ember font-bold">{i + 1}</td>
                  <td className="px-3 py-3">
                    <div className="inline-flex items-center gap-2 bg-white/10 rounded-lg px-3 py-1">
                      <img src={row.team?.logo_url} alt="" className="h-6 w-6 object-contain" />
                      <span className="text-white font-bold">{row.team?.short_name}</span>
                    </div>
                  </td>
                  <td className="px-3 py-3 text-white/70">{row.matches_played}</td>
                  <td className="px-3 py-3 text-green-400">{row.won}</td>
                  <td className="px-3 py-3 text-red-400">{row.lost}</td>
                  <td className="px-3 py-3 text-white/70">{row.tied}</td>
                  <td className="px-3 py-3 text-white/70">{row.no_result}</td>
                  <td className="px-3 py-3 text-ember font-bold">{row.points}</td>
                  <td className="px-3 py-3 text-white/70">{Number(row.nrr).toFixed(3)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      <Qualification/>
      </main>
      <Footer />
    </div>
  );
};
