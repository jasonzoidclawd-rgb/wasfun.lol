"""Run after reviewer B ends and before reviewer A is unsealed. Proves that A's directory stayed sealed for B's whole
run: mode 000, listing refused, and a ctime (which a chmod or any entry change bumps) no later than B's start. For a
later round, also proves that every earlier round's review directory stayed sealed for both reviewers: mode 000,
listing refused, ctime no later than A's start marker. Writes REVIEW_DIR/seal-check-after-B.json.

    python seal_check.py REVIEW_DIR [EARLIER_REVIEW_DIR ...]
"""
import json, os, stat, subprocess, sys, time
from datetime import datetime
from pathlib import Path

R = Path(sys.argv[1])
fmt = lambda t: time.strftime("%Y-%m-%d %H:%M:%S +0800", time.localtime(t))
when = lambda s: datetime.strptime(s, "%Y-%m-%d %H:%M:%S %z")


def probe(p: Path, name: str) -> dict:
    st = os.stat(p)
    ls = subprocess.run(["/bin/ls", str(p)], capture_output=True, text=True)
    return {"path": name, "mode": oct(stat.S_IMODE(st.st_mode)), "ctime": fmt(st.st_ctime), "mtime": fmt(st.st_mtime),
            "listing": {"exit": ls.returncode, "stderr": ls.stderr.strip()}}


seal = json.loads((R / "seal.json").read_text())
b = json.loads((R / "B" / "run.json").read_text())
a = probe(R / "A", f"{R.name}/A")
doc = {"checkedAt": fmt(time.time()), **a, "sealedAt": seal["sealedAt"], "bStarted": b["started"], "bEnded": b["ended"],
       "unchangedSinceSeal": a["mode"] == "0o0" and a["listing"]["exit"] != 0 and when(a["ctime"]) <= when(b["started"])}
a_start = fmt((R / ".marker-A-start").stat().st_mtime)
doc["earlierRounds"] = []
for p in map(Path, sys.argv[2:]):
    e = probe(p, p.name)
    e["aStarted"] = a_start
    e["sealedThroughout"] = e["mode"] == "0o0" and e["listing"]["exit"] != 0 and when(e["ctime"]) <= when(a_start)
    doc["earlierRounds"].append(e)
(R / "seal-check-after-B.json").write_text(json.dumps(doc, indent=1) + "\n")
print(json.dumps(doc, indent=1))
