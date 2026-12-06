begin;
create table if not exists public.auction_setup_memberships(membership_id uuid primary key references public.team_players(id) on delete cascade);
alter table public.auction_setup_memberships enable row level security;
revoke all on public.auction_setup_memberships from anon,authenticated;
create or replace function public.auction_action(a text, p jsonb, expected int) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare s auction_state%rowtype; c auction_candidates%rowtype; t uuid; n int; purse int; bid int; cid uuid; pid uuid; r record; ev text;
begin
if not public.is_admin() then raise exception 'Admin only'; end if;
select * into s from auction_state where id=1 for update;
if s.version<>expected then raise exception 'State changed; refresh and retry'; end if;
ev:=a;
if a='settings' then update auction_state set venue=p->>'venue',scheduled_at=(p->>'scheduled_at')::timestamptz where id=1;
elsif a='rename' then
 if length(trim(coalesce(p->>'name',''))) not between 1 and 120 then raise exception 'Invalid player name'; end if;
 update auction_candidates set name=trim(p->>'name') where id=(p->>'id')::uuid;
 if not found then raise exception 'Player not found'; end if;
 update players set full_name=trim(p->>'name') where id=(select player_id from auction_candidates where id=(p->>'id')::uuid);
 ev:='rename';
elsif a='photo' then
 if coalesce(p->>'photo','')<>'' and (p->>'photo') !~ '^https://dzievnvobaelsecafnbs\.supabase\.co/storage/v1/object/public/player-photos/auction/[A-Za-z0-9._-]+$' then raise exception 'Invalid photo URL'; end if;
 update auction_candidates set photo_url=nullif(p->>'photo','') where id=(p->>'id')::uuid returning * into c;
 if not found then raise exception 'Player not found'; end if;
 update players set photo_url=c.photo_url where id=c.player_id;
 ev:='photo';
elsif a='register' and s.status='setup' then
 insert into auction_candidates(name,photo_url,player_id) values(trim(p->>'name'),nullif(p->>'photo',''),nullif(p->>'player_id','')::uuid);
elsif a='assign' and s.status='setup' then
 if exists(select 1 from matches where status<>'upcoming') then raise exception 'Matches already started'; end if;
 select * into c from auction_candidates where id=(p->>'id')::uuid;
 if not found then raise exception 'Player not found'; end if;
 if c.team_id is not null and c.player_id is not null and (p->>'kind'='candidate' or c.team_id is distinct from nullif(p->>'team','')::uuid) then
  if exists(select 1 from team_players where player_id=c.player_id and team_id=c.team_id and not exists(select 1 from auction_setup_memberships m where m.membership_id=team_players.id)) then raise exception 'Existing manual roster membership must be reconciled before changing team'; end if;
  delete from team_players where player_id=c.player_id and team_id=c.team_id and id in (select membership_id from auction_setup_memberships);
 end if;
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
elsif a='sync' and s.status in ('setup','live','complete') then null;
elsif a='publish' and s.status='complete' then
 if exists(select 1 from teams t where (select count(*) from auction_candidates c where c.team_id=t.id)<>10) then raise exception 'Incomplete squads'; end if;
else raise exception 'Action not permitted'; end if;
if a in ('assign','start','sold','publish','sync') then
 if exists(select 1 from matches where status<>'upcoming') then raise exception 'Matches already started'; end if;
 lock table team_players in share row exclusive mode;
 for r in select * from auction_candidates where team_id is not null order by case kind when 'owner' then 0 when 'retained' then 1 else 2 end,id loop
  pid:=r.player_id;
  if pid is null then insert into players(full_name,photo_url) values(r.name,r.photo_url) returning id into pid; update auction_candidates set player_id=pid where id=r.id; end if;
  update players set full_name=r.name,photo_url=r.photo_url where id=pid;
  if not exists(select 1 from team_players where player_id=pid and team_id=r.team_id) then
   if exists(select 1 from team_players where player_id=pid) then raise exception 'Player already assigned elsewhere'; end if;
   select x into n from generate_series(1,10) x where not exists(select 1 from team_players where team_id=r.team_id and position=x) order by x limit 1;
   if n is null then raise exception 'Squad full'; end if;
   insert into team_players(team_id,player_id,position) values(r.team_id,pid,n) returning id into cid;
   if s.status='setup' then insert into auction_setup_memberships(membership_id) values(cid) on conflict do nothing; end if;
  end if;
 end loop;

end if;
update auction_state set version=version+1,event=ev,event_candidate=coalesce(s.current_id,cid) where id=1;
end $$;
revoke all on function public.auction_action(text,jsonb,int) from public,anon;
grant execute on function public.auction_action(text,jsonb,int) to authenticated;

do $$
declare r record; pid uuid; pos int; mid uuid;
begin
 perform 1 from auction_state where id=1 for update;
 if not exists(select 1 from auction_state where id=1 and status='setup') then raise exception 'Apply this setup fix before starting auction'; end if;
 if exists(select 1 from matches where status<>'upcoming') then raise exception 'Matches already started'; end if;
 lock table team_players in share row exclusive mode;
 for r in select * from auction_candidates where kind in ('owner','retained') and team_id is not null order by id loop
  pid:=r.player_id;
  if pid is null then insert into players(full_name,photo_url) values(r.name,r.photo_url) returning id into pid; update auction_candidates set player_id=pid where id=r.id; end if;
  if exists(select 1 from team_players where player_id=pid and team_id<>r.team_id) then raise exception 'Player already assigned elsewhere: %',r.name; end if;
  update players set full_name=r.name,photo_url=r.photo_url where id=pid;
  if not exists(select 1 from team_players where player_id=pid and team_id=r.team_id) then
   select x into pos from generate_series(1,10) x where not exists(select 1 from team_players where team_id=r.team_id and position=x) order by x limit 1;
   if pos is null then raise exception 'Squad full'; end if;
   insert into team_players(team_id,player_id,position) values(r.team_id,pid,pos) returning id into mid;
   insert into auction_setup_memberships values(mid) on conflict do nothing;
  end if;
 end loop;
 update auction_state set version=version+1 where id=1;
end $$;
commit;
