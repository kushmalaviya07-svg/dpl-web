-- Read-only: scoring memberships not currently linked to auction assignments.
SELECT tp.id AS membership_id, t.short_name AS team, p.id AS player_id, p.full_name
FROM public.team_players tp
JOIN public.players p ON p.id = tp.player_id
JOIN public.teams t ON t.id = tp.team_id
WHERE NOT EXISTS (
 SELECT 1 FROM public.auction_candidates ac
 WHERE ac.player_id = tp.player_id AND ac.team_id = tp.team_id
 AND ac.kind IN ('owner','retained','sold')
)
ORDER BY t.short_name, p.full_name;
