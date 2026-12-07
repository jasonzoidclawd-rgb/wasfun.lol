-- Where each overlay install is, for the install globe: first-level region
-- (ISO 3166-2, e.g. US-TX), city name, and position rounded to 0.1 degree
-- (about 10 km). Written with devices.country on every upload from Cloudflare's
-- visitor location headers (the zone's "Add visitor location headers" Managed
-- Transform). No IP address is stored. Null until the install's next upload,
-- or when Cloudflare sends none.

alter table public.devices
  add column if not exists region_code text
    check (region_code is null or region_code ~ '^[A-Z]{2}-[A-Z0-9]{1,3}$'),
  add column if not exists city text
    check (city is null or char_length(city) <= 80),
  add column if not exists lat numeric(4,1)
    check (lat is null or lat between -90 and 90),
  add column if not exists lon numeric(4,1)
    check (lon is null or lon between -180 and 180);
