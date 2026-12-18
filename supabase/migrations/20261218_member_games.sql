-- A member's own games: the collection behind /my-games.
--
-- The match store (20261111_telemetry_match_store.sql) names no account and is
-- pruned to recent games, so it cannot answer "which games were mine". This
-- table can, and only for an overlay install its owner linked to their account
-- (devices.kind = 'member'): the upload route copies that player's own row of
-- each game here (src/lib/member-games/rows.ts). The other nine players are
-- not stored, only two team totals the member's shares are measured against.
--
-- Member rung of the disclosure ladder: service-role only. The page reads it
-- after requireActiveEntitlement(), filtered to the signed-in account.
-- Deliberately no foreign key to telemetry_*: pruning the match store must
-- not empty a collection. Deleting the account removes its rows.

create table public.member_games (
  user_id uuid not null references auth.users(id) on delete cascade,
  game_hash text not null,
  patch text not null,
  duration_seconds integer not null,
  -- When the overlay collected the game, not when it was played.
  collected_at timestamptz,
  champion_slug text not null,
  augment_slugs text[] not null default '{}',
  item_ids text[] not null default '{}',
  won boolean not null,
  kills integer not null,
  deaths integer not null,
  assists integer not null,
  damage_to_champions integer not null,
  -- The member's team, the member included.
  team_kills integer not null,
  team_damage integer not null,
  -- 1 = most damage to champions of the ten players.
  damage_rank smallint not null check (damage_rank between 1 and 10),
  -- Null when the upload did not send the number.
  damage_taken integer,
  gold_earned integer,
  champ_level smallint,
  double_kills integer,
  triple_kills integer,
  quadra_kills integer,
  penta_kills integer,
  largest_critical_strike integer,
  -- The member's augment screens: [{round, offered, selected, rerolls}].
  picks jsonb,
  created_at timestamptz not null default now(),
  primary key (user_id, game_hash)
);

create index member_games_user_collected_idx on public.member_games (user_id, collected_at desc);

alter table public.member_games enable row level security;
-- No policies: only the service role reads or writes.
revoke all on public.member_games from anon, authenticated;
