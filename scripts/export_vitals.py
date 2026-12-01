#!/usr/bin/env python3
"""Save /admin/vitals as files Claude and Neon can read, without the owner's browser.

    python3 scripts/export_vitals.py [--range 7|30|90] [--out ~/wasfun-vitals]

Reads the export token from ~/.config/wasfun/vitals-export-token (mode 600; the same
value as WASFUN_VITALS_EXPORT_TOKEN in /etc/wasfun/web.env) and writes
<out>/<UTC date>/vitals.json, vitals-claude.txt (every section) and vitals-neon.txt
(the allowlisted copy that may go to Gemini: src/lib/vitals/readable.ts).
The folder is private to the user who runs it; copy only vitals-neon.txt into a
Neon job folder. The token goes in a header, never in the URL or argv.
"""

from __future__ import annotations

import argparse
import os
import shutil
import stat
import tempfile
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit

TOKEN_FILE = Path.home() / ".config" / "wasfun" / "vitals-export-token"
COPIES = {
    "vitals.json": "",
    "vitals-claude.txt": "&format=text",
    "vitals-neon.txt": "&format=text&audience=neon",
}

PRODUCTION_BASE = "https://wasfun.lol"


def validate_base(base: str) -> str:
    """Never send the export token to a caller-selected host."""
    try:
        parsed = urlsplit(base)
        port = parsed.port
    except ValueError:
        raise SystemExit("--base must be https://wasfun.lol; refusing to send the export token to an untrusted host")
    if (
        parsed.scheme != "https"
        or parsed.hostname != "wasfun.lol"
        or parsed.username is not None
        or parsed.password is not None
        or port not in (None, 443)
        or parsed.path not in ("", "/")
        or parsed.query
        or parsed.fragment
    ):
        raise SystemExit("--base must be https://wasfun.lol; refusing to send the export token to an untrusted host")
    return PRODUCTION_BASE


def read_token(path: Path) -> str:
    try:
        mode = path.stat().st_mode
    except FileNotFoundError:
        raise SystemExit(f"export_vitals: no token file at {path}")
    if mode & (stat.S_IRWXG | stat.S_IRWXO):
        raise SystemExit(f"export_vitals: {path} must be readable by its owner only (chmod 600)")
    token = path.read_text().strip()
    if len(token) < 32:
        raise SystemExit(f"export_vitals: the token in {path} is shorter than 32 characters")
    return token


def fetch(url: str, token: str) -> bytes:
    request = urllib.request.Request(url, headers={"Authorization": f"Bearer {token}", "User-Agent": "wasfun-vitals-export"})
    with urllib.request.urlopen(request, timeout=120) as response:
        return response.read()


def export(base: str, days: int, token: str, out: Path, day: str, get=fetch) -> Path:
    """Fetches every copy first, then moves the folder into place: a failed read leaves nothing behind."""
    base = validate_base(base)
    out.mkdir(mode=0o700, parents=True, exist_ok=True)
    folder = out / day
    staging = Path(tempfile.mkdtemp(dir=out, prefix=f".{day}-"))
    try:
        for name, query in COPIES.items():
            (staging / name).write_bytes(get(f"{base}/api/admin/vitals?range={days}{query}", token))
        os.chmod(staging, 0o700)
        if folder.exists():
            shutil.rmtree(folder)
        staging.rename(folder)
    finally:
        shutil.rmtree(staging, ignore_errors=True)
    return folder


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--range", type=int, choices=(7, 30, 90), default=30)
    parser.add_argument("--out", type=Path, default=Path.home() / "wasfun-vitals")
    parser.add_argument("--base", default=PRODUCTION_BASE, help="API origin (restricted to https://wasfun.lol)")
    args = parser.parse_args()
    folder = export(args.base.rstrip("/"), args.range, read_token(TOKEN_FILE), args.out,
                    datetime.now(timezone.utc).strftime("%Y-%m-%d"))
    print(f"Saved {', '.join(COPIES)} in {folder}")


if __name__ == "__main__":
    main()
