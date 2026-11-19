-- Re-key stored game ids once TELEMETRY_GAME_ID_KEY is set (src/lib/telemetry/game-id.ts).
--
-- Rows stored before the key carry the client's unkeyed SHA-256 of Riot's game
-- id, which can be reversed by hashing candidate ids. After the key is in the
-- host's environment, the upload route stores HMAC-SHA256(key, digest); this
-- moves the older rows to the same form so dedupe and privacy hold for all.
--
-- A row is unkeyed exactly when its batch was stored before the key went live
-- (p_cutoff): the route keys every match before it writes the batch. Batches
-- from before the cutoff that are still waiting to be drained would land
-- unkeyed afterwards, so the function refuses until none is left. Each batch is
-- re-keyed once (telemetry_game_id_rekeys), so a second call changes nothing.
-- Run with scripts/telemetry/rekey_game_ids.ts, which passes the key as a
-- parameter from the host's environment; never paste the key into SQL.

alter table public.telemetry_participants
  drop constraint if exists telemetry_participants_game_hash_fkey,
  add constraint telemetry_participants_game_hash_fkey foreign key (game_hash)
    references public.telemetry_matches(game_hash) on delete cascade on update cascade;
alter table public.telemetry_round_choices
  drop constraint if exists telemetry_round_choices_game_hash_fkey,
  add constraint telemetry_round_choices_game_hash_fkey foreign key (game_hash)
    references public.telemetry_matches(game_hash) on delete cascade on update cascade;

create table if not exists public.telemetry_game_id_rekeys (
  batch_id uuid primary key references public.telemetry_batches(id) on delete cascade,
  rekeyed_at timestamptz not null default now()
);
alter table public.telemetry_game_id_rekeys enable row level security;
revoke all on public.telemetry_game_id_rekeys from anon, authenticated;

create or replace function public.rekey_telemetry_game_hashes(p_key text, p_cutoff timestamptz)
returns integer
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_batches uuid[];
  v_rows integer;
begin
  if p_key is null or length(p_key) < 32 then
    raise exception 'key must be at least 32 characters' using errcode = '22023';
  end if;
  if exists (select 1 from telemetry_batches where created_at < p_cutoff and status = 'stored') then
    raise exception 'batches from before the cutoff are still waiting to be drained' using errcode = '55000';
  end if;

  select coalesce(array_agg(b.id), '{}') into v_batches
  from telemetry_batches b
  where b.created_at < p_cutoff
    and not exists (select 1 from telemetry_game_id_rekeys r where r.batch_id = b.id);

  update telemetry_matches
  set game_hash = encode(hmac(game_hash, p_key, 'sha256'), 'hex')
  where batch_id = any(v_batches);
  get diagnostics v_rows = row_count;

  update ingested_games
  set game_hash = encode(hmac(game_hash, p_key, 'sha256'), 'hex')
  where batch_id = any(v_batches);

  insert into telemetry_game_id_rekeys (batch_id) select unnest(v_batches);
  return v_rows;
end;
$$;

revoke execute on function public.rekey_telemetry_game_hashes(text, timestamptz) from public, anon, authenticated;
grant execute on function public.rekey_telemetry_game_hashes(text, timestamptz) to service_role;
