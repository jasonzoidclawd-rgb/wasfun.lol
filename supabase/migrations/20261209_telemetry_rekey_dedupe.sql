-- Make the one-off game-id re-key (20261119_telemetry_rekey_game_ids.sql)
-- survive games that were uploaded again after TELEMETRY_GAME_ID_KEY went live.
--
-- Between the key going live (p_cutoff) and the re-key run, a game already
-- stored under its old unkeyed id can arrive again (another player's overlay,
-- the snowball lane): the upload route no longer recognises it and stores it a
-- second time under the keyed id. The 20261119 version then fails the whole
-- re-key on the primary key of telemetry_matches / ingested_games, and the old,
-- reversible ids stay. This version first drops those later copies (their
-- participants and rounds follow by on delete cascade), keeping the first
-- upload, which is the one that can carry the uploader's augment screens, and
-- then re-keys as before. Requires 20261119 (its cascade keys and
-- telemetry_game_id_rekeys) to be applied first.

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

  -- Later copies of games that are about to be re-keyed.
  delete from telemetry_matches dup
  using telemetry_matches old
  where old.batch_id = any(v_batches)
    and dup.game_hash = encode(hmac(old.game_hash, p_key, 'sha256'), 'hex')
    and not (dup.batch_id = any(v_batches));
  delete from ingested_games dup
  using ingested_games old
  where old.batch_id = any(v_batches)
    and dup.game_hash = encode(hmac(old.game_hash, p_key, 'sha256'), 'hex')
    and not (dup.batch_id = any(v_batches));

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
