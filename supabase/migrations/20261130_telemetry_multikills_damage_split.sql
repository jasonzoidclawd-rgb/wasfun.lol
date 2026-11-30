-- The client's game page (/lol-match-history/v1/games/{id}) carries each
-- player's multikill counts and their champion damage split by type (key names
-- read from a 26.23 Mayhem game on the Mini's TW client, 2026-11-30). The
-- overlay never kept them, so the match store could not show multikills or
-- AD/AP damage (owner request 2026-11-30, data videos). Nullable: older uploads
-- never sent them, and a missing number is unknown, never zero.

alter table public.telemetry_participants
  add column if not exists double_kills integer,
  add column if not exists triple_kills integer,
  add column if not exists quadra_kills integer,
  add column if not exists penta_kills integer,
  add column if not exists physical_damage_to_champions integer,
  add column if not exists magic_damage_to_champions integer,
  add column if not exists true_damage_to_champions integer;
