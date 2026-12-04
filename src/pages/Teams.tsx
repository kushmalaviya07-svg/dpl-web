import React, { useEffect, useState } from 'react';
import { Header, Footer } from '../components/Layout';
import { supabase } from '../hooks/useSupabase';

import { accents } from "../components/PremiumBrand";
interface Team { id: string; short_name: string; full_name: string; sponsor: string; logo_url: string; accent_color: string; }
interface Player { team_id: string; id: string; full_name: string; role: string; jersey_number: number | null; photo_url: string | null; initials: string; }

export const Teams: React.FC = () => {
  const [teams, setTeams] = useState<Team[]>([]);
  const [players, setPlayers] = useState<Player[]>([]);
  const [selectedTeam, setSelectedTeam] = useState<string | null>(null);

  useEffect(() => {
    supabase.from('teams').select('*').then(({ data }) => setTeams(data || []));
    const refresh = () => supabase.from('team_players').select('team_id, player:players(id, full_name, role, jersey_number, photo_url, initials)').order('position').then(({ data }) => setPlayers((data || []).map((r: any) => ({ ...r.player, team_id: r.team_id }))));
    void refresh();
    const timer = setInterval(refresh, 3000);
    return () => clearInterval(timer);
  }, []);

  const teamPlayers = (teamId: string) => players.filter((p) => p.team_id === teamId);

  return (
    <div className="dpl-public elite-page">
      <Header />
      <main className="dpl-section dpl-match-page">
        <p className="dpl-kicker">THE CONTENDERS / SEASON 02</p><h1>Four franchises. One crown.</h1>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {teams.map((team) => (
            <div
              key={team.id}
              className="elite-squad" role="button" tabIndex={0} aria-expanded={selectedTeam===team.id} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();setSelectedTeam(selectedTeam===team.id?null:team.id)}}}
              onClick={() => setSelectedTeam(selectedTeam === team.id ? null : team.id)}
              style={{ "--team": accents[team.short_name]||team.accent_color } as React.CSSProperties}
            >
              <div className="flex items-center gap-4 mb-4">
                <img src={team.logo_url || '/placeholder-team.png'} alt={team.short_name} className="elite-squad-logo" />
                <div>
                  <h2 className="font-display text-2xl font-bold text-white">{team.short_name}</h2>
                  <p className="text-white/50">{team.full_name}</p>
                  <p className="text-ember text-sm">{team.sponsor}</p>
                </div>
              </div>
              <div className="elite-roster-label">{teamPlayers(team.id).length}/10 registered · {selectedTeam===team.id?"Hide squad −":"Explore squad +"}</div>{selectedTeam === team.id && (
                <div className="space-y-2">
                  <div className="text-white/40 text-xs mb-2">ROSTER ({teamPlayers(team.id).length}/10)</div>
                  {teamPlayers(team.id).map((player) => (
                    <div key={player.id} className="flex items-center gap-3 py-2">
                      {player.photo_url ? (
                        <img src={player.photo_url} alt={player.full_name} className="h-10 w-10 rounded-full object-cover" />
                      ) : (
                        <div className="h-10 w-10 rounded-full bg-white/10 flex items-center justify-center text-white/60 text-sm font-bold">
                          {player.initials}
                        </div>
                      )}
                      <div className="flex-1">
                        <div className="text-white font-medium">{player.full_name}</div>
                        <div className="text-white/40 text-xs">{player.role}{player.jersey_number ? ` · #${player.jersey_number}` : ''}</div>
                      </div>
                    </div>
                  ))}
                  {teamPlayers(team.id).length === 0 && (
                    <p className="text-white/30 text-sm italic">No players registered yet</p>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      </main>
      <Footer />
    </div>
  );
};
