-- Anonymous overlay installs (owner decision 2026-10-28, "Anonymous key per
-- install"): a player who opts in to sharing their Mayhem games gets an upload
-- key from POST /api/device/register with no sign-in. Such a device has no
-- owner; its key only uploads games (member surfaces refuse it:
-- resolveMemberDeviceToken). Uploads stay internal, never blended with ARAMKit.

alter table public.devices
  alter column user_id drop not null,
  add column kind text not null default 'member'
    check (kind in ('member', 'anonymous')),
  add column overlay_version text,
  add column consent_version integer;

-- A member device has an owner; an anonymous one never does.
alter table public.devices
  add constraint devices_kind_owner check (
    (kind = 'member' and user_id is not null) or (kind = 'anonymous' and user_id is null)
  );

-- Receipts of anonymous uploads have no account either.
alter table public.telemetry_batches
  alter column user_id drop not null;

-- The upload route counts a device's games of the last day.
create index telemetry_batches_device_idx on public.telemetry_batches (device_id, created_at desc);
