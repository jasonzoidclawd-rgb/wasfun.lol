-- Single-pass participant column fill counts for /admin/vitals (#overlay-data).
-- At ~1M rows in telemetry_participants, 11 separate PostgREST HEAD count=exact
-- scans hit the 8-second PostgREST statement_timeout on the 10 unindexed columns.
-- Scanning the table once inside a service-role-only function cuts I/O ~11x and
-- raises the read-only statement timeout to 30 seconds.

create or replace function public.telemetry_participant_field_counts()
returns jsonb
language sql
stable
security invoker
set search_path = public
set statement_timeout = '30s'
as $$
  select jsonb_build_object(
    'participants', count(*),
    'champion_slug', count(champion_slug),
    'augment_slugs', count(*) filter (where augment_slugs <> '{}'),
    'item_ids', count(*) filter (where item_ids <> '{}'),
    'damage_taken', count(damage_taken),
    'damage_self_mitigated', count(damage_self_mitigated),
    'time_ccing_others', count(time_ccing_others),
    'gold_earned', count(gold_earned),
    'champ_level', count(champ_level),
    'heals_on_teammates', count(heals_on_teammates),
    'damage_shielded_on_teammates', count(damage_shielded_on_teammates),
    'augment_damage', count(augment_damage)
  )
  from public.telemetry_participants;
$$;

revoke all on function public.telemetry_participant_field_counts() from public, anon, authenticated;
grant execute on function public.telemetry_participant_field_counts() to service_role;
