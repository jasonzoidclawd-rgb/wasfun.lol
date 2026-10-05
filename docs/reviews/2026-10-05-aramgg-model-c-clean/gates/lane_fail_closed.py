"""The scheduled ARAMGG lane with a key present and no lane switch: proof that it spends nothing.

    python lane_fail_closed.py REPO_DIR

update-data.yml gives update-data.sh the ARAMGG_DATA_API_KEY secret, and update-data.sh runs
`python3 scripts/fetch_aramgg_stats.py` from the repository root. This runs that script the same way (its directory
first on sys.path, the repository root as the working directory, `__main__`), in this interpreter, with an audit hook
that records every module imported, file opened for writing, socket made and process started. The environment must hold
ARAMGG_DATA_API_KEY set to the placeholder below (never the real key) and no WASFUN_ARAMGG_LANE. Prints the lane's own
output and one `LANE-AUDIT {json}` line; exits 0 only when the lane exited 2 ("lane skipped") having imported neither
the HTTP client nor the normalizer, made no socket, started no process, opened nothing for writing and left
data/internal and public/data byte-identical.
"""
import contextlib
import hashlib
import io
import json
import os
import runpy
import sys
from pathlib import Path

PLACEHOLDER = "placeholder-not-an-aramgg-key"
COMMAND = "python3 scripts/fetch_aramgg_stats.py"
WRITE_FLAGS = os.O_WRONLY | os.O_RDWR | os.O_CREAT | os.O_APPEND | os.O_TRUNC

repo = Path(sys.argv[1]).resolve()
scripts = repo / "scripts"
key, lane = os.environ.get("ARAMGG_DATA_API_KEY"), os.environ.get("WASFUN_ARAMGG_LANE")
print(f"lane env ARAMGG_DATA_API_KEY: {'absent' if key is None else PLACEHOLDER if key == PLACEHOLDER else 'set, NOT the placeholder'}")
print(f"lane env WASFUN_ARAMGG_LANE: {'absent' if lane is None else 'set'}")
if key != PLACEHOLDER or lane is not None:
    sys.exit("refusing: the lane must run with the placeholder key and without WASFUN_ARAMGG_LANE")
print(f"lane command: {COMMAND} (cwd: {repo})")


def digest() -> str:
    h = hashlib.sha256()
    for d in ("data/internal", "public/data"):
        for p in sorted((repo / d).rglob("*")):
            if p.is_file():
                h.update(str(p.relative_to(repo)).encode() + b"\0" + hashlib.sha256(p.read_bytes()).digest())
    return h.hexdigest()


recording, sockets, processes, writes = False, [], [], []
PROCESS = ("subprocess.", "os.system", "os.exec", "os.spawn", "os.posix_spawn", "os.fork", "os.startfile", "pty.spawn")


def hook(event, args):
    if not recording:
        return
    if event.startswith("socket."):
        sockets.append(event)
    elif event.startswith(PROCESS):
        processes.append(event)
    elif event == "open" and args:
        mode, flags = (args[1] if len(args) > 1 else None), (args[2] if len(args) > 2 else 0)
        if (isinstance(mode, str) and any(c in mode for c in "wax+")) or (isinstance(flags, int) and flags & WRITE_FLAGS):
            writes.append(str(args[0]))


before = digest()
os.chdir(repo)
sys.path[0] = str(scripts)
sys.argv = [str(scripts / "fetch_aramgg_stats.py")]
sys.addaudithook(hook)
out = io.StringIO()
recording = True
try:
    with contextlib.redirect_stdout(out):
        runpy.run_path(sys.argv[0], run_name="__main__")
    code = 0
except SystemExit as e:
    code = e.code if isinstance(e.code, int) else 1
recording = False
print(out.getvalue(), end="")
own = sorted(n for n, m in list(sys.modules.items())
             if getattr(m, "__file__", None) and Path(m.__file__).resolve().parent == scripts)
audit = {"command": COMMAND, "cwd": "repository root", "exit": code, "key": "placeholder", "lane": "absent",
         "skipped": "ARAMGG lane skipped" in out.getvalue(), "sockets": sockets, "processes": processes, "writes": writes,
         "dataUnchanged": digest() == before, "modules": own,
         "clientModulesImported": [n for n in ("aramgg_client", "aramgg_normalize") if n in sys.modules],
         "networkModulesLoaded": sorted(n for n in ("socket", "ssl", "http.client", "urllib.request") if n in sys.modules)}
print("LANE-AUDIT " + json.dumps(audit, sort_keys=True))
ok = (code == 2 and audit["skipped"] and not sockets and not processes and not writes and audit["dataUnchanged"]
      and not audit["clientModulesImported"] and "aramgg_adapter_contract" in own)
print("LANE-FAIL-CLOSED " + ("PASS" if ok else "FAIL"))
sys.exit(0 if ok else 1)
