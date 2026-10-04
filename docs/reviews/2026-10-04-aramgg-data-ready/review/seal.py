"""Seals reviewer A before reviewer B starts: hashes every file of review/A (without reading it out), checks that no
codex session file and no file in /tmp appeared during A, then removes every permission from review/A (mode 000) and
proves it can no longer be listed. Writes review/seal.json. Never prints A's content.

    python seal.py REVIEW_DIR
"""
import hashlib, json, os, stat, subprocess, sys, time
from pathlib import Path

R = Path(sys.argv[1])
A = R / "A"
marker = R / ".marker-A-start"
since = marker.stat().st_mtime
files = {}
for p in sorted(A.rglob("*")):
    if p.is_file() and "bundle" not in p.relative_to(A).parts[:1]:
        files[str(p.relative_to(A))] = {"sha256": hashlib.sha256(p.read_bytes()).hexdigest(), "bytes": p.stat().st_size}
run = json.loads((A / "run.json").read_text())
sessions = subprocess.run(["/usr/bin/find", str(Path.home() / ".codex" / "sessions"), "-type", "f"], capture_output=True, text=True).stdout.split()
before = int((R / "sessions-count-before-A.txt").read_text().split()[0])
tmp_new = [l for l in subprocess.run(["/usr/bin/find", "/private/tmp", "-maxdepth", "3", "-newer", str(marker)],
                                     capture_output=True, text=True).stdout.splitlines()
           if not l.startswith("/private/tmp/claude-501")]
os.chmod(A, 0)
listed = subprocess.run(["/bin/ls", str(A)], capture_output=True, text=True)
doc = {"sealedAt": time.strftime("%Y-%m-%d %H:%M:%S +0800", time.localtime()), "reviewer": "A",
       "aExit": run["exit"], "aBundleIntactAfter": run["bundleIntactAfter"], "aBundleDigest": run["bundleDigest"],
       "files": files, "codexSessionFiles": {"beforeA": before, "afterA": len(sessions)},
       "tmpFilesCreatedDuringA": tmp_new, "mode": oct(stat.S_IMODE(A.stat().st_mode)),
       "listingAfterSeal": {"exit": listed.returncode, "stderr": listed.stderr.strip()},
       "sealed": listed.returncode != 0 and stat.S_IMODE(A.stat().st_mode) == 0}
(R / "seal.json").write_text(json.dumps(doc, indent=1) + "\n")
print(json.dumps({k: doc[k] for k in ("sealedAt", "aExit", "aBundleIntactAfter", "codexSessionFiles", "tmpFilesCreatedDuringA", "mode", "listingAfterSeal", "sealed")}, indent=1))
print("A files hashed:", sorted(files))
