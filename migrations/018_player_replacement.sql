begin;
create table if not exists public.auction_replacements (
 id uuid primary key default gen_random_uuid(), team_id uuid not null references public.teams(id),
 outgoing_id uuid not null, incoming_id uuid not null, outgoing_name text not null, incoming_name text not null,
 price integer not null, reason text not null, created_at timestamptz not null default now(), admin_id uuid
);
alter table public.auction_replacements enable row level security;
revoke all on public.auction_replacements from anon,authenticated;
grant select on public.auction_replacements to authenticated;
drop policy if exists replacement_admin_read on public.auction_replacements;
create policy replacement_admin_read on public.auction_replacements for select to authenticated using(public.is_admin());
create or replace function public.auction_replace_player(p_out uuid,p_in uuid,p_reason text,p_version integer) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
declare s auction_state%rowtype; o auction_candidates%rowtype; i auction_candidates%rowtype; pid uuid; pos integer;
begin
 if not public.is_admin() then raise exception 'Admin only'; end if;
 select * into s from auction_state where id=1 for update;
 if not found or s.version is distinct from p_version or s.status <> 'complete' or s.current_id is not null then raise exception 'Auction must be complete and current; refresh and retry'; end if;
 if p_out=p_in or length(trim(coalesce(p_reason,''))) not between 1 and 200 then raise exception 'Invalid replacement'; end if;
 lock table matches, match_teams, innings, team_players in share row exclusive mode;
 if exists(select 1 from matches where status is distinct from 'upcoming') or exists(select 1 from innings) then raise exception 'Replacement blocked: match preparation or play has started'; end if;
 select * into o from auction_candidates where id=p_out for update;
 if not found or o.kind <> 'sold' or o.team_id is null or o.player_id is null then raise exception 'Only purchased squad players can be replaced'; end if;
 select * into i from auction_candidates where id=p_in for update;
 if not found or i.kind <> 'candidate' or i.team_id is not null then raise exception 'Incoming player is not available'; end if;
 if exists(select 1 from match_teams where team_id=o.team_id and (coalesce(playing_9,'[]'::jsonb) <> '[]'::jsonb or substitute_id is not null)) then raise exception 'Clear prepared match lineups before replacement'; end if;
 if (select count(*) from team_players where team_id=o.team_id)<>10 or (select count(*) from auction_candidates where team_id=o.team_id)<>10 then raise exception 'Squad must be synchronized and full'; end if;
 select position into pos from team_players where team_id=o.team_id and player_id=o.player_id;
 if not found or (select count(*) from team_players where player_id=o.player_id)<>1 then raise exception 'Outgoing roster membership is inconsistent'; end if;
 pid:=i.player_id;
 if pid is null then
  if exists(select 1 from players where lower(trim(full_name))=lower(trim(i.name))) then raise exception 'Incoming name already exists in player directory; reconcile identity first'; end if;
  insert into players(full_name,photo_url) values(i.name,i.photo_url) returning id into pid;
 end if;
 if exists(select 1 from team_players where player_id=pid) then raise exception 'Incoming player already belongs to a squad'; end if;
 update players set full_name=i.name,photo_url=i.photo_url where id=pid;
 delete from team_players where team_id=o.team_id and player_id=o.player_id;
 insert into team_players(team_id,player_id,position) values(o.team_id,pid,pos);
 update auction_candidates set kind='candidate',team_id=null,price=0,captain=false,last_round=0 where id=o.id;
 update auction_candidates set kind='sold',team_id=o.team_id,price=o.price,player_id=pid,captain=false,last_round=s.round where id=i.id;
 insert into auction_replacements(team_id,outgoing_id,incoming_id,outgoing_name,incoming_name,price,reason,admin_id) values(o.team_id,o.id,i.id,o.name,i.name,o.price,trim(p_reason),auth.uid());
 update auction_state set version=version+1,event='replacement',event_candidate=i.id where id=1;
end $$;
revoke all on function public.auction_replace_player(uuid,uuid,text,integer) from public,anon;
grant execute on function public.auction_replace_player(uuid,uuid,text,integer) to authenticated;
commit;
