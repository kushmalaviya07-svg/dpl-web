-- DPL 018: RESET three old owners and their one payment; run ONLY if payment is a test record.
-- Read the existing candidate list and back up the database before running.
begin;
lock table public.auction_state in share row exclusive mode;
lock table public.auction_candidates in share row exclusive mode;
lock table public.auction_bids, public.auction_payments in share row exclusive mode;
do $$
begin
 if not exists (select 1 from public.auction_state where id=1 and status='setup' and current_id is null) then
  raise exception 'Import requires auction setup with no active player';
 end if;
 if (select count(*) from public.auction_candidates) <> 3 or exists (select 1 from public.auction_candidates where name not in ('Nirav Khuman','Rahul Ghevariya','Dhruvil Khunt') or kind is distinct from 'owner' or coalesce(last_round,0)<>0) or (select count(distinct name) from public.auction_candidates) <> 3 then
  raise exception 'Existing roster differs from the three expected owners. No changes made.';
 end if;
 if exists (select 1 from public.auction_bids) or (select count(*) from public.auction_payments) <> 1 then
  raise exception 'Bids or payment count changed. No changes made.';
 end if;
 if exists (select 1 from public.auction_payments p where not exists (select 1 from public.auction_candidates c where c.id=p.candidate_id)) then
  raise exception 'Unexpected payment association. No changes made.';
 end if;
end $$;
alter table public.auction_candidates add column if not exists auction_role text not null default 'All-rounder';
-- Only auction candidates are replaced; the players and team tables are untouched.
-- Explicitly remove the old payment only if it is a test record.
delete from public.auction_payments where candidate_id in (select id from public.auction_candidates);
delete from public.auction_candidates;
insert into public.auction_candidates(name,season1_runs,season1_wickets,kind,price,auction_role)
values
  ('Pratham Golakiya', 7, 1, 'candidate', 0, 'All-rounder'),
  ('Anuj Sangani', 4, 3, 'candidate', 0, 'All-rounder'),
  ('Meet Gajera', 19, 3, 'candidate', 0, 'All-rounder'),
  ('Divyesh Hirani', 1, 2, 'candidate', 0, 'All-rounder'),
  ('Dilip Gondaliya', 0, 3, 'candidate', 0, 'All-rounder'),
  ('Vimal Gondaliya', 3, 1, 'candidate', 0, 'All-rounder'),
  ('Smit Rafaliya', 16, 3, 'candidate', 0, 'All-rounder'),
  ('Prince Kachhadiya', 4, 0, 'candidate', 0, 'All-rounder'),
  ('Nilesh Gajera', 0, 0, 'candidate', 0, 'All-rounder'),
  ('Het Kotadiya', 7, 0, 'candidate', 0, 'All-rounder'),
  ('Aarav Kikani', 7, 5, 'candidate', 0, 'All-rounder'),
  ('Krish Zalavadiya', 15, 5, 'candidate', 0, 'All-rounder'),
  ('Shrey Gondaliya', 40, 1, 'candidate', 0, 'All-rounder'),
  ('Jignesh Gondaliya', 7, 2, 'candidate', 0, 'All-rounder'),
  ('Rajesh Gondaliya', 15, 1, 'candidate', 0, 'All-rounder'),
  ('Rakesh Zalawadiya', 0, 1, 'candidate', 0, 'All-rounder'),
  ('Dipak Dobariya', 0, 0, 'candidate', 0, 'All-rounder'),
  ('Dev Gaudani', 24, 0, 'candidate', 0, 'All-rounder'),
  ('Panth Gajera', 0, 2, 'candidate', 0, 'All-rounder'),
  ('Shubham Kotadiya', 35, 4, 'candidate', 0, 'All-rounder'),
  ('Avnik Dholariya', 74, 2, 'candidate', 0, 'All-rounder'),
  ('Chetan Patoliya', 17, 2, 'candidate', 0, 'All-rounder'),
  ('Dhruvil Khunt', 1, 0, 'candidate', 0, 'All-rounder'),
  ('Raj Vaddoriya', 2, 2, 'candidate', 0, 'All-rounder'),
  ('Nirav Khuman', 6, 1, 'candidate', 0, 'All-rounder'),
  ('Neel Khunt', 4, 2, 'candidate', 0, 'All-rounder'),
  ('Tanmay Dobariya', 12, 7, 'candidate', 0, 'All-rounder'),
  ('Nirbhay Zalavadiya', 0, 0, 'candidate', 0, 'All-rounder'),
  ('Mayur Patel', 8, 0, 'candidate', 0, 'All-rounder'),
  ('Vishal Kunadiya', 0, 0, 'candidate', 0, 'All-rounder'),
  ('Mayur Varsani', null, null, 'candidate', 0, 'All-rounder'),
  ('Rahul Gondaliya', null, null, 'candidate', 0, 'All-rounder'),
  ('Kano Hirani', null, null, 'candidate', 0, 'All-rounder'),
  ('Manan Dudhat', null, null, 'candidate', 0, 'All-rounder'),
  ('Yash Dobariya', null, null, 'candidate', 0, 'All-rounder'),
  ('Piyush Dobariya', null, null, 'candidate', 0, 'All-rounder'),
  ('Rakesh Dudhat', null, null, 'candidate', 0, 'All-rounder'),
  ('Rahul Ghevariya', null, null, 'candidate', 0, 'All-rounder');
update public.auction_state set version=version+1,event='roster_import',event_candidate=null where id=1;
commit;
select name,auction_role,season1_runs,season1_wickets,kind from public.auction_candidates order by name;
