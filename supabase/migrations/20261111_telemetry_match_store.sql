-- Match store: the contents of
-- the games the overlay uploads, sorted out of their R2 files into tables the
-- site and its reports can count. Until now only a receipt and the game hash
-- reached the database; the BigQuery loader that was to read the files never
-- had a project to load into (scripts/telemetry/load_bigquery.ts).
--
-- Internal rung of the disclosure ladder: service-role only, never public.
-- No account, device or player is named here. `slot` is a random label inside
-- one game and joins nothing across games. Removing a receipt
-- (telemetry_batches) removes its games' rows.

-- One row per accepted game.
create table public.telemetry_matches (
  game_hash text primary key,
  batch_id uuid not null references public.telemetry_batches(id) on delete cascade,
  patch text not null,
  duration_seconds integer not null,
  source text not null check (source in ('owned-history', 'snowball')),
  collected_at timestamptz,
  -- The uploader's row, only when the game carries their augment screens.
  contributor_slot text,
  ingested_at timestamptz not null default now()
);

create index telemetry_matches_batch_idx on public.telemetry_matches (batch_id);
create index telemetry_matches_patch_idx on public.telemetry_matches (patch);

alter table public.telemetry_matches enable row level security;

-- Ten rows per game.
create table public.telemetry_participants (
  game_hash text not null references public.telemetry_matches(game_hash) on delete cascade,
  slot text not null,
  team smallint not null check (team in (100, 200)),
  champion_slug text not null,
  augment_slugs text[] not null default '{}',
  item_ids text[] not null default '{}',
  won boolean not null,
  kills integer not null,
  deaths integer not null,
  assists integer not null,
  damage_to_champions integer not null,
  primary key (game_hash, slot)
);

create index telemetry_participants_champion_idx on public.telemetry_participants (champion_slug);

alter table public.telemetry_participants enable row level security;

-- The augment screens the uploader saw, one row per pick. Every screen is
-- kept; a count that needs sure reads filters on ocr_confidence and on
-- selected_augment_slug being present.
create table public.telemetry_round_choices (
  game_hash text not null references public.telemetry_matches(game_hash) on delete cascade,
  round smallint not null check (round between 1 and 6),
  -- Left to right; '' for the one card the overlay could not read.
  offered_augment_slugs text[] not null,
  -- Earlier screens of this pick that rerolls replaced, oldest first.
  rerolled_from jsonb not null default '[]'::jsonb,
  selected_augment_slug text,
  offset_seconds integer not null,
  ocr_confidence real not null,
  primary key (game_hash, round)
);

alter table public.telemetry_round_choices enable row level security;
