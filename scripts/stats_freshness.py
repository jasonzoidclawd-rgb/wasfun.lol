"""Two clocks for the statistics lane, kept apart on purpose.

  transport — did our fetch run? `fetchedAt`, or `checkedAt` when a later run
              found the provider still serving the same release and fetched
              nothing new. An HTTP 200 proves only this.
  source    — how old are the statistics themselves? The provider's
              observation (`observedAt`, else `dataDate`), plus how long the
              provider has kept serving that same observation
              (`observationFirstSeenAt`, carried forward across refreshes).

A successful fetch of an unchanged observation must not reset the data-age
clock, so `observationFirstSeenAt` survives every refresh that returns the
same observation identity (`dataVersion` when the provider has one, else
`observedAt`/`dataDate`).
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

# Transport: the lane runs twice a day, so three missed days is a real outage.
TRANSPORT_MAX_AGE = timedelta(hours=72)
# Source: statistics measured more than this long ago are stale, however
# recently they were fetched.
OBSERVATION_MAX_AGE = timedelta(hours=72)
# Source: the provider serving one unchanged observation for this long means it
# stopped updating, even when each response is a 200 with valid data.
OBSERVATION_MAX_REPEAT = timedelta(hours=48)


def parse_time(value: object) -> datetime | None:
    """A timezone-aware ISO-8601 time, or None. Naive times are rejected, not guessed."""
    if not isinstance(value, str) or not value:
        return None
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    return parsed if parsed.tzinfo is not None else None


def observed_at(doc: dict) -> datetime | None:
    """When the statistics were observed: `observedAt` (a time), else the end
    of `dataDate` in UTC (the latest moment a date-only observation covers, so
    a date-only stamp never looks older than it is)."""
    exact = parse_time(doc.get("observedAt"))
    if exact:
        return exact
    date = doc.get("dataDate")
    if isinstance(date, str):
        try:
            day = datetime.strptime(date, "%Y-%m-%d").replace(tzinfo=timezone.utc)
        except ValueError:
            return None
        return day + timedelta(days=1) - timedelta(seconds=1)
    return None


def observation_identity(doc: dict) -> str | None:
    """What makes two refreshes 'the same observation': the feed's own
    `observationKey` when it declares one (a provider whose version counter moves
    on redeploys of the same measurement), else the provider's data version,
    else its observation time or date."""
    key = doc.get("observationKey")
    if isinstance(key, str) and key:
        return key
    for key in ("dataVersion", "observedAt", "dataDate"):
        value = doc.get(key)
        if isinstance(value, str) and value:
            return f"{key}:{value}"
    return None


def carry_first_seen(previous: dict | None, new: dict, fetched_at: str) -> dict:
    """Stamp `observationFirstSeenAt` on a new feed: the previous feed's value
    when both come from the same provider and carry the same observation
    identity, else this fetch's time."""
    same = (
        previous is not None
        # two providers dated the same day share a "dataDate:…" key, never an observation
        and (previous.get("provenance") or {}).get("provider") == (new.get("provenance") or {}).get("provider")
        and observation_identity(previous) is not None
        and observation_identity(previous) == observation_identity(new)
        and parse_time(previous.get("observationFirstSeenAt")) is not None
    )
    return {**new, "observationFirstSeenAt": previous["observationFirstSeenAt"] if same else fetched_at}


def assess(doc: dict | None, now: datetime) -> dict:
    """Transport and source verdicts for one feed.

    transport: healthy | stale | unknown
    source:    fresh | stale (observation too old) | repeating (same
               observation served too long) | unknown
    """
    if not doc:
        return {"transport": "unknown", "source": "unknown", "fetchedAt": None, "observedAt": None,
                "observationFirstSeenAt": None, "reasons": ["feed missing"]}
    reasons: list[str] = []
    fetched = parse_time(doc.get("fetchedAt"))
    checked = parse_time(doc.get("checkedAt"))
    if fetched is not None and checked is not None and checked > fetched:
        fetched = checked
    if fetched is None:
        transport = "unknown"
        reasons.append("fetchedAt missing or not a timezone-aware time")
    elif now - fetched > TRANSPORT_MAX_AGE:
        transport = "stale"
        reasons.append(f"last successful fetch {now - fetched} ago")
    else:
        transport = "healthy"

    observed = observed_at(doc)
    first_seen = parse_time(doc.get("observationFirstSeenAt"))
    if observed is None:
        source = "unknown"
        reasons.append("no provider observation time or date")
    elif now - observed > OBSERVATION_MAX_AGE:
        source = "stale"
        reasons.append(f"statistics observed {now - observed} ago")
    elif first_seen is not None and now - first_seen > OBSERVATION_MAX_REPEAT:
        source = "repeating"
        reasons.append(f"provider has served the same observation since {first_seen.isoformat()}")
    else:
        source = "fresh"
    return {
        "transport": transport,
        "source": source,
        "fetchedAt": doc.get("fetchedAt"),
        "checkedAt": doc.get("checkedAt"),
        "observedAt": observed.isoformat() if observed else None,
        "observationFirstSeenAt": doc.get("observationFirstSeenAt"),
        "dataVersion": doc.get("dataVersion"),
        "reasons": reasons,
    }
