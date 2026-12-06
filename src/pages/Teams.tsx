import {TeamPoster} from '../components/028/TeamPoster';
import {Link} from 'react-router-dom';
import React, { useEffect, useMemo, useState } from 'react';
import { Header, Footer } from '../components/Layout';
import { supabase } from '../hooks/useSupabase';
import { accents } from '../components/PremiumBrand';

interface Team {
  id: string;
  short_name: string;
  full_name: string;
  sponsor: string;
  logo_url: string;
  accent_color: string;
}

interface AuctionPlayer {
  id: string;
  team_id: string | null;
  name: string;
  auction_role: string | null;
  kind: string;
  price: number;
  photo_url: string | null;
}

const PUBLIC_KINDS = new Set(['owner', 'retained', 'sold']);

const initialsFromName = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('') || '?';

const roleLabel = (player: AuctionPlayer) => {
  if (player.kind === 'owner') return 'Owner';
  if (player.kind === 'retained') return 'Retained player';
  if (player.kind === 'sold') return player.auction_role || 'All-rounder';
  return player.auction_role || 'All-rounder';
};

const playerSortWeight = (player: AuctionPlayer) => {
  if (player.kind === 'owner') return 0;
  if (player.kind === 'retained') return 1;
  return 2;
};

export const Teams: React.FC = () => {
  const [teams, setTeams] = useState<Team[]>([]);
  const [players, setPlayers] = useState<AuctionPlayer[]>([]);
  const [selectedTeam, setSelectedTeam] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      const [{ data: teamData }, { data: candidateData }] = await Promise.all([
        supabase.from('teams').select('*').order('short_name'),
        supabase
          .from('auction_candidates')
          .select('id, team_id, name, auction_role, kind, price, photo_url')
          .not('team_id', 'is', null)
          .order('name'),
      ]);

      setTeams(teamData || []);
      setPlayers((candidateData || []) as AuctionPlayer[]);
    };

    void load();
    const timer = setInterval(load, 3000);
    return () => clearInterval(timer);
  }, []);

  const groupedPlayers = useMemo(() => {
    const map = new Map<string, AuctionPlayer[]>();

    teams.forEach((team) => map.set(team.id, []));

    players
      .filter((player) => player.team_id && PUBLIC_KINDS.has(player.kind))
      .forEach((player) => {
        const teamId = player.team_id as string;
        const group = map.get(teamId) || [];
        group.push(player);
        map.set(teamId, group);
      });

    for (const [teamId, group] of map.entries()) {
      group.sort((a, b) => {
        const weightDiff = playerSortWeight(a) - playerSortWeight(b);
        if (weightDiff !== 0) return weightDiff;
        return a.name.localeCompare(b.name);
      });
      map.set(teamId, group);
    }

    return map;
  }, [players, teams]);

  const teamPlayers = (teamId: string) => groupedPlayers.get(teamId) || [];

  return (
    <div className="dpl-public elite-page">
      <Header />
      <main className="dpl-section dpl-match-page">
        <p className="dpl-kicker">THE CONTENDERS / SEASON 02</p>
        <h1>Four franchises. One crown.</h1>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {teams.map((team) => {
            const roster = teamPlayers(team.id);
            return (
              <div
                key={team.id}
                className="elite-squad"
                role="button"
                tabIndex={0}
                aria-expanded={selectedTeam === team.id}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedTeam(selectedTeam === team.id ? null : team.id);
                  }
                }}
                onClick={() => setSelectedTeam(selectedTeam === team.id ? null : team.id)}
                style={{ '--team': accents[team.short_name] || team.accent_color } as React.CSSProperties}
              >
                <div className="flex items-center gap-4 mb-4">
                  <img src={team.logo_url || '/placeholder-team.png'} alt={team.short_name} className="elite-squad-logo" />
                  <div>
                    <h2 className="font-display text-2xl font-bold text-white">{team.short_name}</h2>
                    <p className="text-white/50">{team.full_name}</p>
                    <p className="text-ember text-sm">{team.sponsor}</p>
                  </div>
                </div>
                <div className="elite-roster-label">
                  {roster.length}/10 registered · {selectedTeam === team.id ? 'Hide squad −' : 'Explore squad +'}
                </div>
                {selectedTeam === team.id && (
                  <div className="space-y-2">
                    <div className="text-white/40 text-xs mb-2">ROSTER ({roster.length}/10)</div>
                    {roster.map((player) => (
                      <div key={player.id} className="flex items-center gap-3 py-2">
                        {player.photo_url ? (
                          <img src={player.photo_url} alt={player.name} className="h-10 w-10 rounded-full object-cover" />
                        ) : (
                          <div className="h-10 w-10 rounded-full bg-white/10 flex items-center justify-center text-white/60 text-sm font-bold">
                            {initialsFromName(player.name)}
                          </div>
                        )}
                        <div className="flex-1">
                          <div className="text-white font-medium"><Link onClick={e=>e.stopPropagation()} onKeyDown={e=>e.stopPropagation()} to={'/player/auction-'+player.id}>{player.name}</Link></div>
                          <div className="text-white/40 text-xs">{roleLabel(player)}</div>
                        </div>
                      </div>
                    ))}
                    <TeamPoster team={team} roster={roster}/>
                    {roster.length === 0 && <p className="text-white/30 text-sm italic">No auction players assigned yet</p>}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </main>
      <Footer />
    </div>
  );
};
