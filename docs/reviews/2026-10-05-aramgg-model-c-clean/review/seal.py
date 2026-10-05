"""Seals reviewer A before reviewer B starts, without printing any of A's content.

    python seal.py REVIEW_DIR

1. Hashes every file of REVIEW_DIR/A outside its bundle copy.
2. Looks for A's state outside its directory. codex ran A ephemeral (no session file), with its events, answer, stderr
   and TMPDIR inside REVIEW_DIR/A, so A has no CLI state directory elsewhere ("aState" stays empty). That is checked: no
   file under ~/.codex, nor under /private/tmp outside /private/tmp/claude-501, changed since A started
   (REVIEW_DIR/.marker-A-start) names A's thread (run.json's threadId) in its path or its bytes.
3. Removes every permission from REVIEW_DIR/A (mode 000) and proves it cannot be listed.
Writes REVIEW_DIR/seal.json; seal_check.py later proves the seal held for B's whole run.
"""
import hashlib, json, os, stat, subprocess, sys, time
from pathlib import Path

R = Path(sys.argv[1]).resolve()
A = R / "A"
marker = R / ".marker-A-start"
files = {}
for p in sorted(A.rglob("*")):
    if p.is_file() and "bundle" not in p.relative_to(A).parts[:1]:
        files[str(p.relative_to(A))] = {"sha256": hashlib.sha256(p.read_bytes()).hexdigest(), "bytes": p.stat().st_size}
run = json.loads((A / "run.json").read_text())
thread = run["threadId"]
assert len(thread) >= 16, f"no thread id for A: {thread!r}"


def naming_a(root, *prune):
    """Files under root changed since A started whose path or bytes name A's thread."""
    cmd = ["/usr/bin/find", root]
    for p in prune:
        cmd += ["-path", p, "-prune", "-o"]
    changed = subprocess.run(cmd + ["-type", "f", "-newer", str(marker), "-print"], capture_output=True, text=True).stdout.splitlines()
    named, needle = [p for p in changed if thread in p], thread.encode()
    for p in changed:
        try:
            with open(p, "rb") as f:
                tail = b""
                while chunk := f.read(1 << 23):
                    if needle in tail + chunk:
                        named.append(p)
                        break
                    tail = chunk[-len(needle):]
        except OSError:
            pass
    return sorted(set(named)), len(changed)


codex_named, codex_changed = naming_a(str(Path.home() / ".codex"))
tmp_named, tmp_changed = naming_a("/private/tmp", "/private/tmp/claude-501")
os.chmod(A, 0)
ls = subprocess.run(["/bin/ls", str(A)], capture_output=True, text=True)
mode = stat.S_IMODE(os.stat(A).st_mode)
sealed = {"path": str(A), "mode": oct(mode), "listing": {"exit": ls.returncode, "stderr": ls.stderr.strip()},
          "sealed": ls.returncode != 0 and mode == 0}
doc = {"sealedAt": time.strftime("%Y-%m-%d %H:%M:%S +0800", time.localtime()), "reviewer": "A",
       "aExit": run["exit"], "aBundleIntactAfter": run["bundleIntactAfter"], "aBundleDigest": run["bundleDigest"],
       "aThreadId": thread, "files": files, "aState": [],
       "codexFilesChangedDuringA": codex_changed, "codexFilesNamingA": codex_named,
       "tmpFilesChangedDuringA": tmp_changed, "tmpFilesNamingA": tmp_named,
       "mode": sealed["mode"], "listingAfterSeal": sealed["listing"], "sealedDirs": [sealed],
       "sealed": sealed["sealed"] and not codex_named and not tmp_named}
(R / "seal.json").write_text(json.dumps(doc, indent=1) + "\n")
print(json.dumps({k: doc[k] for k in ("sealedAt", "aExit", "aBundleIntactAfter", "aThreadId", "codexFilesChangedDuringA",
                                      "codexFilesNamingA", "tmpFilesChangedDuringA", "tmpFilesNamingA", "mode",
                                      "listingAfterSeal", "sealed")}, indent=1))
print("A files hashed:", sorted(files))
