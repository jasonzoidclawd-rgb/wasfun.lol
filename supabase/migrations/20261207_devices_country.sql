-- Country of each overlay install, for the install globe (/admin/vitals and the
-- 3D preview). Written on every upload from Cloudflare's CF-IPCountry header
-- (src/lib/api/telemetry-deps.ts recordDeviceSeen); the IP address itself is
-- never stored. Null until the install's next upload, and when Cloudflare does
-- not know (XX) or the connection is Tor (T1).

alter table public.devices
  add column if not exists country text
  check (country is null or country ~ '^[A-Z]{2}$');
