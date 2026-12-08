begin;
create or replace function public.dpl044_remove_candidate(candidate_id uuid, expected integer)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare s public.auction_state%rowtype; c public.auction_candidates%rowtype;
begin
 if public.is_admin() is not true then raise exception 'Admin only'; end if;
 select * into strict s from public.auction_state where id=1 for update;
 if s.version<>expected then raise exception 'State changed; refresh and retry'; end if;
 if s.status<>'setup' then raise exception 'Removal is available only before auction starts'; end if;
 select * into c from public.auction_candidates where id=$1 for update;
 if not found then raise exception 'Player not found'; end if;
 if c.kind<>'candidate' or c.team_id is not null or c.price<>0 or c.last_round<>0 or s.current_id=c.id then raise exception 'Only unassigned, unauctioned candidates can be removed'; end if;
 if exists(select 1 from public.auction_bids b where b.candidate_id=c.id) or exists(select 1 from public.auction_payments p where p.candidate_id=c.id) then raise exception 'Player has auction history; removal blocked'; end if;
 delete from public.auction_candidates where id=c.id;
 update public.auction_state set version=version+1,event='candidate_removed',event_candidate=null where id=1;
end;
$$;
revoke all on function public.dpl044_remove_candidate(uuid,integer) from public,anon,authenticated;
grant execute on function public.dpl044_remove_candidate(uuid,integer) to authenticated;
notify pgrst, 'reload schema';
commit;
select proname, pg_get_function_identity_arguments(oid) as arguments from pg_proc where pronamespace='public'::regnamespace and proname='dpl044_remove_candidate';
