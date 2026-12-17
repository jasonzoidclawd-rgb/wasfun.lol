"""Where whole-patch reads of the overlay match store run: the BigQuery copy.

Owner card 2026-12-17 ("Supabase 只留最近 7 天"): Supabase keeps only the last days of games (free-plan quota) and
the BigQuery copy (scripts/bigquery_mirror.py, hourly, never truncated) keeps every game. A read that needs a whole
patch (the own-data lane, the offer-odds model, the champion augment lists) therefore runs on BigQuery. Supabase is
used only when asked for by name (WASFUN_STORE_READS=postgres, for the parity check against BigQuery); a missing
BigQuery setup is an error, never a silent switch to the partial Supabase store.

Each read builds its SQL for one dialect: `project` None = Postgres, else the BigQuery project. Both return the same
JSON text, so the callers' parsing is shared.
"""
from __future__ import annotations

import os
from typing import Callable

from bigquery_mirror import DATASET, BigQuery

Runner = Callable[[str], str]


def table(project: str, name: str) -> str:
    return f"`{project}.{DATASET}.{name}`"


def bigquery_runner(bq: BigQuery) -> Runner:
    """Runs one query whose answer is a single text cell (the JSON the Postgres twin returns)."""
    def run(sql: str) -> str:
        rows = bq.query(sql)
        if not rows:
            return ""
        value = next(iter(rows[0].values()))
        return "" if value is None else str(value)
    return run


def store_reader() -> tuple[str | None, Runner]:
    """(BigQuery project or None for Postgres, runner). Raises when the store cannot be read in full."""
    if os.environ.get("WASFUN_STORE_READS") == "postgres":
        from wasfun_stats_client import find_psql, psql_runner
        url, psql = os.environ.get("SUPABASE_DB_URL"), find_psql()
        if not url or not psql:
            raise RuntimeError("WASFUN_STORE_READS=postgres needs SUPABASE_DB_URL and psql")
        return None, psql_runner(url, psql)
    project, key = os.environ.get("BQ_MIRROR_PROJECT_ID"), os.environ.get("BQ_MIRROR_SA_JSON")
    if not project or not key:
        raise RuntimeError("whole-patch match store reads need the BigQuery copy (BQ_MIRROR_PROJECT_ID, "
                           "BQ_MIRROR_SA_JSON); Supabase keeps only recent days")
    return project, bigquery_runner(BigQuery.from_key(project, key))
