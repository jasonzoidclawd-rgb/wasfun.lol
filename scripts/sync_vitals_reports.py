"""Publish trusted traffic report comments for the owner dashboard on the Mac mini."""
import argparse
import json
import os
from datetime import datetime, timedelta, timezone
from pathlib import Path
import subprocess
import tempfile
from urllib.parse import urlencode

REPORT_PATH = Path("/opt/wasfun/shared/vitals/reports.json")
ISSUE = "repos/jasonzoidclawd-rgb/wasfun.lol/issues/237/comments"


def sync_reports(path: Path) -> None:
    query = urlencode({"since": (datetime.now(timezone.utc) - timedelta(days=120)).isoformat(), "per_page": 100})
    pages = json.loads(subprocess.check_output(["gh", "api", "--paginate", "--slurp", f"{ISSUE}?{query}"]))
    comments = []
    for page in pages:
        for comment in page:
            user = comment["user"]
            body = comment["body"]
            if user["login"] != "github-actions[bot]" or user["type"] != "Bot":
                continue
            if "<!-- traffic-report-state " in body or "<!-- traffic-vitals-reading " in body:
                comments.append({"body": body, "user": {"login": user["login"], "type": user["type"]}})
    if not any("<!-- traffic-report-state " in item["body"] for item in comments):
        raise RuntimeError("No daily reports returned; keeping the previous copy")
    # Readers see either completed version. The production directory assigns
    # the service group to new files; only ci and the web service can read them.
    with tempfile.NamedTemporaryFile(mode="w", dir=path.parent, delete=False) as out:
        temporary = Path(out.name)
        try:
            json.dump(comments, out, ensure_ascii=False)
            out.flush()
            os.fchmod(out.fileno(), 0o640)
            os.replace(temporary, path)
        finally:
            temporary.unlink(missing_ok=True)
    print(f"Synced {len(comments)} traffic reports")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=REPORT_PATH)
    sync_reports(parser.parse_args().out)
