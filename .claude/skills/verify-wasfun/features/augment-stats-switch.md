# Augment stats switch

`WASFUN_AUGMENT_STATS=off` removes every augment statistic from pages, payloads and APIs; the public API `/api/v1` serves only public data.

## Sub-features

- `switch-off` no page, payload, chunk or API returns an augment rate; stats APIs answer 503 `augment-stats-unavailable`.
- `switch-on` the same crawl finds at least one statistic, so the detector itself works.
- `api-v1` `/api/v1` lists its resources; an unknown resource is 404, never 500; no member or internal field appears.

## How to get to it (user POV)

- Any augment or champion page, the tier list, `/api/v1/<resource>`.

## Driving it with drive.mjs

Preconditions: two production builds, one with `WASFUN_AUGMENT_STATS=off` in the environment at build and start, one without.

- **Off.** `python3 scripts/verify_kill_switch.py --base $BASE --expect off --max 200`. Exit 0, zero detections.
- **On.** Same command on the other build with `--expect on`. Exit 0, at least one detection.
- **API.** `curl -s $BASE/api/v1` lists endpoints; `curl -s -o /dev/null -w '%{http_code}' $BASE/api/v1/constructor` prints 404.

## Gotchas

- The switch is read at build time for prerendered pages: restarting with a new env value proves nothing.
- A typo or empty value counts as off (fail-safe), so test `on` by leaving the variable unset.
- Every new server surface that returns augment stats must check the switch itself; nothing forces it, so add it to this crawl when you add the surface.
