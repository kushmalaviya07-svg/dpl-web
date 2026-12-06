begin;
create table public.auction_state(id int primary key check(id=1), status text not null default 'setup', round int not null default 1, current_id uuid, event_candidate uuid, leader uuid references teams, price int not null default 0, version int not null default 0, event text not null default 'welcome', venue text not null default 'Devjinagar Soc. 1 Chowk', scheduled_at timestamptz not null default '2026-12-09 21:00:00+05:30', paused boolean not null default false);
insert into auction_state(id) values(1);
create table public.auction_candidates(id uuid primary key default gen_random_uuid(), name text not null check(length(trim(name))>0), photo_url text, team_id uuid references teams, kind text not null default 'candidate' check(kind in ('candidate','owner','retained','sold')), last_round int not null default 0, price int not null default 0, player_id uuid unique references players, captain boolean not null default false);
create unique index auction_fixed_slot on auction_candidates(team_id,kind) where kind in ('owner','retained');
create table public.auction_bids(id bigint generated always as identity primary key, candidate_id uuid not null references auction_candidates, team_id uuid not null references teams, price int not null, active boolean not null default true, created_at timestamptz default now());
create table public.auction_payments(candidate_id uuid primary key references auction_candidates, paid boolean not null default false);
alter table auction_state enable row level security; alter table auction_candidates enable row level security; alter table auction_bids enable row level security; alter table auction_payments enable row level security;
create policy auction_state_read on auction_state for select using(true);
create policy auction_candidates_read on auction_candidates for select using(true);
create policy auction_bids_read on auction_bids for select using(true);
create policy auction_payments_read on auction_payments for select to authenticated using(public.is_admin());
revoke all on auction_state,auction_candidates,auction_bids,auction_payments from anon,authenticated;
grant select on auction_state,auction_candidates,auction_bids to anon,authenticated;
grant select on auction_payments to authenticated;
create function public.auction_action(a text, p jsonb, expected int) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare s auction_state%rowtype; c auction_candidates%rowtype; t uuid; n int; purse int; bid int; cid uuid; pid uuid; r record; ev text;
begin
if not public.is_admin() then raise exception 'Admin only'; end if;
select * into s from auction_state where id=1 for update;
if s.version<>expected then raise exception 'State changed; refresh and retry'; end if;
ev:=a;
if a='settings' then update auction_state set venue=p->>'venue',scheduled_at=(p->>'scheduled_at')::timestamptz where id=1;
elsif a='register' and s.status='setup' then
 insert into auction_candidates(name,photo_url,player_id) values(trim(p->>'name'),nullif(p->>'photo',''),nullif(p->>'player_id','')::uuid);
elsif a='assign' and s.status='setup' then
 update auction_candidates set kind=p->>'kind',team_id=case when p->>'kind'='candidate' then null else (p->>'team')::uuid end,price=case when p->>'kind'='candidate' then 0 else 10000 end where id=(p->>'id')::uuid;
 if p->>'kind' not in ('candidate','owner','retained') then raise exception 'Invalid assignment'; end if;
elsif a='start' and s.status='setup' then
 if (select count(*) from teams)<>4 or (select count(*) from auction_candidates where kind='owner')<>4 or (select count(*) from auction_candidates where kind='retained')<>4 or (select count(*) from auction_candidates where kind='candidate')<32 then raise exception 'Need four owners, four retained and at least 32 candidates'; end if;
 if exists(select 1 from team_players tp where not exists(select 1 from auction_candidates ac where ac.player_id=tp.player_id and ac.team_id=tp.team_id and ac.kind in ('owner','retained'))) then raise exception 'Existing roster must be linked to matching owner/retained candidates before starting'; end if;
 update auction_state set status='live' where id=1;
elsif a='pause' and s.status='live' then update auction_state set paused=not s.paused where id=1;
elsif a='scene' then ev:='scene_'|| (p->>'scene'); if ev not in ('scene_welcome','scene_sponsors','scene_squads','scene_break','scene_live') then raise exception 'Invalid scene'; end if;
elsif a='payment' then if not exists(select 1 from auction_candidates where id=(p->>'id')::uuid and team_id is not null) then raise exception 'Not selected'; end if; insert into auction_payments values((p->>'id')::uuid,(p->>'paid')::boolean) on conflict(candidate_id) do update set paid=excluded.paid;
elsif a='captain' and s.status='complete' then select * into c from auction_candidates where id=(p->>'id')::uuid and team_id is not null; if not found then raise exception 'Invalid captain'; end if; update auction_candidates set captain=(id=c.id) where team_id=c.team_id;
elsif s.status='live' and not s.paused then
 if a='draw' and s.current_id is null then
  select id into cid from auction_candidates where kind='candidate' and last_round<s.round order by random() limit 1;
  if cid is null then raise exception 'Round exhausted; start next round'; end if;
  update auction_state set current_id=cid,price=0,leader=null where id=1;
 elsif a='round' and s.current_id is null then
  if exists(select 1 from auction_candidates where kind='candidate' and last_round<s.round) then raise exception 'Finish current round'; end if;
  update auction_state set round=round+1 where id=1;
 elsif a='bid' and s.current_id is not null then
  t:=(p->>'team')::uuid; if t=s.leader then raise exception 'Already leading'; end if;
  select count(*),120000-coalesce(sum(price),0) into n,purse from auction_candidates where team_id=t;
  bid:=s.price+1000;
  if n<2 or n>=10 or bid>purse-(9-n)*1000 then raise exception 'Bid exceeds capacity'; end if;
  insert into auction_bids(candidate_id,team_id,price) values(s.current_id,t,bid);
  update auction_state set leader=t,price=bid where id=1;
 elsif a='undo' and s.current_id is not null and s.leader is not null then
  update auction_bids set active=false where id=(select max(id) from auction_bids where candidate_id=s.current_id and active);
  select team_id,price into t,bid from auction_bids where candidate_id=s.current_id and active order by id desc limit 1;
  update auction_state set leader=t,price=coalesce(bid,0) where id=1;
 elsif a='unsold' and s.current_id is not null and s.leader is null then
  update auction_candidates set last_round=s.round where id=s.current_id;
  update auction_state set current_id=null where id=1;
 elsif a='sold' and s.current_id is not null and s.leader is not null then
  update auction_candidates set kind='sold',team_id=s.leader,price=s.price,last_round=s.round where id=s.current_id;
  update auction_state set current_id=null,leader=null,price=0 where id=1;
  if (select count(*) from auction_candidates where kind='sold')=32 then update auction_state set status='complete' where id=1; end if;
 else raise exception 'Action not permitted'; end if;
elsif a='publish' and s.status='complete' then
 if exists(select 1 from teams t where (select count(*) from auction_candidates c where c.team_id=t.id)<>10) then raise exception 'Incomplete squads'; end if;
 if exists(select 1 from matches where status<>'upcoming') then raise exception 'Matches already started'; end if;
 for r in select * from auction_candidates where team_id is not null order by case kind when 'owner' then 0 when 'retained' then 1 else 2 end,id loop
  pid:=r.player_id;
  if pid is null then insert into players(full_name,photo_url) values(r.name,r.photo_url) returning id into pid; update auction_candidates set player_id=pid where id=r.id; end if;
  if not exists(select 1 from team_players where player_id=pid and team_id=r.team_id) then
   if exists(select 1 from team_players where player_id=pid) then raise exception 'Player already assigned elsewhere'; end if;
   select x into n from generate_series(1,10) x where not exists(select 1 from team_players where team_id=r.team_id and position=x) order by x limit 1;
   insert into team_players(team_id,player_id,position) values(r.team_id,pid,n);
  end if;
 end loop;
else raise exception 'Action not permitted'; end if;
update auction_state set version=version+1,event=ev,event_candidate=coalesce(s.current_id,cid) where id=1;
end $$;
revoke all on function public.auction_action(text,jsonb,int) from public,anon;
grant execute on function public.auction_action(text,jsonb,int) to authenticated;
alter publication supabase_realtime add table auction_state;
commit;
