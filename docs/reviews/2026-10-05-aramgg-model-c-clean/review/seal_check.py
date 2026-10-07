"""Run after reviewer B ends and before reviewer A is unsealed. Proves every seal held:

- A's directory, for B's whole run: mode 000, listing refused, a ctime (which a chmod or any entry change bumps) no
  later than B's start ("unchangedSinceSeal");
- each of A's CLI state directories seal.py sealed ("aState"), the same way;
- each earlier round's review directory given with --earlier ("earlierRounds"), for both reviewers: mode 000, listing
  refused, ctime no later than A's start marker;
- each reviewer-B attempt of this round set aside unread (REVIEW_DIR/B-attempt-<n>, "setAsideB"), for this B's run.
Writes REVIEW_DIR/seal-check-after-B.json; blindness.py fails on any seal that did not hold.

    python seal_check.py REVIEW_DIR [--earlier DIR ...]
"""
import json, os, stat, subprocess, sys, time
from datetime import datetime
from pathlib import Path

R = Path(sys.argv[1]).resolve()
earlier = [Path(p) for p in sys.argv[3:]] if sys.argv[2:3] == ["--earlier"] else []
assert len(sys.argv) == 2 or sys.argv[2] == "--earlier", "usage: seal_check.py REVIEW_DIR [--earlier DIR ...]"
fmt = lambda t: time.strftime("%Y-%m-%d %H:%M:%S +0800", time.localtime(t))
when = lambda s: datetime.strptime(s, "%Y-%m-%d %H:%M:%S %z")


def probe(p, name, before):
    st = os.stat(p)
    ls = subprocess.run(["/bin/ls", str(p)], capture_output=True, text=True)
    e = {"path": name, "mode": oct(stat.S_IMODE(st.st_mode)), "ctime": fmt(st.st_ctime), "mtime": fmt(st.st_mtime),
         "listing": {"exit": ls.returncode, "stderr": ls.stderr.strip()}, "notAfter": before}
    e["sealedThroughout"] = e["mode"] == "0o0" and ls.returncode != 0 and when(e["ctime"]) <= when(before)
    return e


seal = json.loads((R / "seal.json").read_text())
b = json.loads((R / "B" / "run.json").read_text())
a_start = fmt((R / ".marker-A-start").stat().st_mtime)
a = probe(R / "A", f"{R.name}/A", b["started"])
doc = {"checkedAt": fmt(time.time()), **{k: a[k] for k in ("path", "mode", "ctime", "mtime", "listing")},
       "sealedAt": seal["sealedAt"], "aStarted": a_start, "bStarted": b["started"], "bEnded": b["ended"],
       "unchangedSinceSeal": a["sealedThroughout"],
       "aState": [probe(Path(d), d, b["started"]) for d in seal["aState"]],
       "earlierRounds": [probe(p, str(p), a_start) for p in earlier],
       "setAsideB": [probe(p, p.name, b["started"]) for p in sorted(R.glob("B-attempt-*")) if p.is_dir()]}
doc["allSealed"] = doc["unchangedSinceSeal"] and all(e["sealedThroughout"] for g in ("aState", "earlierRounds", "setAsideB") for e in doc[g])
(R / "seal-check-after-B.json").write_text(json.dumps(doc, indent=1) + "\n")
print(json.dumps(doc, indent=1))
