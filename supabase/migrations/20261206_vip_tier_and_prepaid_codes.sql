-- VIP tier and prepaid VIP codes (owner decision 2026-12-06,
-- docs/plans/2026-12-06-monetization-and-tiered-plans.md phase M1).
--
-- * entitlements and invite_codes accept the new kind 'vip'.
-- * billing_subscriptions records which paid tier a subscription buys, so a
--   Member -> VIP upgrade updates one row instead of adding a second.
-- * redeem_invite grants a 'vip' code exactly like a 'member' code: same
--   row lock, same audit row, same duration rule. Only the code's SHA-256 is
--   stored (scripts/mint_prepaid_codes.ts prints plaintext once, offline).
-- * Grants match 20261127_lock_definer_view_and_rpcs.sql: anon is revoked
--   explicitly, because Supabase grants EXECUTE to anon by default.

alter table public.entitlements
  drop constraint if exists entitlements_kind_check;

alter table public.entitlements
  add constraint entitlements_kind_check
  check (kind in ('member', 'vip', 'trial', 'overlay_tester'));

alter table public.invite_codes
  drop constraint if exists invite_codes_kind_check;

alter table public.invite_codes
  add constraint invite_codes_kind_check
  check (kind in ('member', 'vip', 'trial', 'overlay_tester'));

alter table public.billing_subscriptions
  add column if not exists plan_tier text not null default 'member';

alter table public.billing_subscriptions
  drop constraint if exists billing_subscriptions_plan_tier_check;

alter table public.billing_subscriptions
  add constraint billing_subscriptions_plan_tier_check
  check (plan_tier in ('member', 'vip'));

create or replace function public.redeem_invite(p_code_hash text, p_device_id uuid default null)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_invite public.invite_codes%rowtype;
  v_expires timestamptz;
begin
  if v_user is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  select * into v_invite
  from public.invite_codes
  where code_hash = p_code_hash
  for update;

  if not found then
    raise exception 'invalid invite code' using errcode = 'P0001';
  end if;
  if v_invite.revoked then
    raise exception 'invite code revoked' using errcode = 'P0001';
  end if;
  if v_invite.expires_at is not null and v_invite.expires_at <= now() then
    raise exception 'invite code expired' using errcode = 'P0001';
  end if;
  if v_invite.redemption_count >= v_invite.max_redemptions then
    raise exception 'invite code exhausted' using errcode = 'P0001';
  end if;

  insert into public.invite_redemptions (invite_code_id, user_id, device_id)
  values (v_invite.id, v_user, p_device_id);

  if v_invite.kind in ('member', 'vip') then
    if v_invite.member_duration_days is not null then
      v_expires := now() + make_interval(days => v_invite.member_duration_days);
    end if;
    insert into public.entitlements (user_id, kind, starts_at, expires_at, note)
    values (v_user, v_invite.kind, now(), v_expires, 'invite:' || v_invite.id);
  elsif v_invite.kind = 'overlay_tester' then
    if v_invite.member_duration_days is not null then
      v_expires := now() + make_interval(days => v_invite.member_duration_days);
    end if;
    insert into public.entitlements (user_id, kind, starts_at, expires_at, note)
    values (v_user, 'overlay_tester', now(), v_expires, 'invite:' || v_invite.id);
  else
    if p_device_id is null then
      raise exception 'trial codes require a linked device' using errcode = 'P0001';
    end if;
    if not exists (
      select 1 from public.devices
      where id = p_device_id and user_id = v_user and revoked = false
    ) then
      raise exception 'device not linked to this account' using errcode = 'P0001';
    end if;
    insert into public.referral_progress (user_id, device_id)
    values (v_user, p_device_id);
  end if;

  update public.invite_codes
  set redemption_count = redemption_count + 1
  where id = v_invite.id;

  return jsonb_build_object('kind', v_invite.kind, 'expires_at', v_expires);
end;
$$;

revoke execute on function public.redeem_invite(text, uuid) from public, anon;
grant execute on function public.redeem_invite(text, uuid) to authenticated;
