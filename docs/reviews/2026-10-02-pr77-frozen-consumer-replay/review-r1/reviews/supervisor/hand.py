"""A human's decision on the approval prompt supervise.py escalated, logged with the exact command.

usage: hand.py ROUND PANE show
       hand.py ROUND PANE approve "why"
       hand.py ROUND PANE deny "why" "message to Herdr"
show prints the pending command (from the screen, completed from Codex's session record), its working directory,
every quoted string with '..' resolved from there, and the code's write/import/network-looking calls. approve and
deny act only on the command show printed last (its hash is kept in <round>/reviews/.pending), then log it to
herdr-approvals.jsonl; deny also sends the message (it must not name the other reviewer)."""
import hashlib
import json
import os
import re
import subprocess
import sys
import time
from pathlib import Path

ARGS = list(sys.argv)
ROUND, PANE, ACTION = ARGS[1:4]
SP = "/private/tmp/claude-501/-Users-jason/86561ef0-14b5-4770-889d-0c3cddc3e3e0/scratchpad"
P = f"{SP}/review/{ROUND}"
sys.argv = ["supervise.py", ROUND, PANE]
sup: dict = {"__name__": "hand"}
exec(compile(Path(f"{SP}/review/supervise.py").read_text().split("deadline = time.time()")[0], "supervise.py", "exec"), sup)
PENDING = Path(f"{P}/reviews/.pending")


def pending() -> tuple[str, str]:
    screen = sup["herdr"]("read", PANE, "--source", "visible")
    cmd = sup["parse_command"](screen)
    assert cmd, "no approval prompt on screen"
    if "…" in cmd or "..." in cmd or re.search(r"\+\s*\d+\s+lines?", cmd):
        cmd = sup["full_command"]() or cmd
    workdir, why = sup["pending_workdir"](cmd)
    assert workdir, why
    # the session record holds the command exactly as the model sent it (the screen wraps it)
    files = sorted(Path.home().glob(".codex/sessions/*/*/*/rollout-*.jsonl"), key=os.path.getmtime)
    exact = None
    for line in files[-1].read_text(errors="replace").splitlines():
        if "exec_command" in line:
            code = json.loads(line).get("payload", {}).get("input") or ""
            for part in code.split("exec_command(")[1:]:
                c = re.search(r"\bcmd:\s*" + sup["JS_STR"], part)
                text = sup["js_string"](c.group(1)) if c else None
                if text is not None and re.sub(r"\s+", "", text) == re.sub(r"\s+", "", cmd):
                    exact = text
    assert exact, "command not found in the session record"
    return exact, workdir


def log(entry: dict) -> None:
    with open(f"{P}/reviews/herdr-approvals.jsonl", "a") as f:
        f.write(json.dumps({"at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), **entry}) + "\n")


cmd, workdir = pending()
digest = hashlib.sha256((workdir + "\0" + cmd).encode()).hexdigest()
if ACTION == "show":
    PENDING.write_text(digest)
    print(f"workdir: {workdir}\n{'-' * 40}\n{cmd}\n{'-' * 40}")
    print("deny pattern:", (sup["DENY"].search(re.sub(r"\s+", " ", cmd)) or [None])[0])
    print("absolute paths:", sup["paths_ok"](re.sub(r"\s+", " ", cmd)) or "all inside the allowed prefixes")
    for s in sorted(set(re.findall(r"""['"]([^'"\n]*\.\.[^'"\n]*)['"]""", cmd))):
        print(f"  '..' string {s!r} -> {os.path.normpath(os.path.join(workdir, s))} inside={sup['inside_run'](os.path.join(workdir, s))}")
    for pat in (r"write_text|write_bytes|\.write\(|open\([^)]*['\"][wax]|mkdir|touch|unlink|rmtree|rename|replace\(|shutil",
                r"^\s*(?:import|from)\s+[\w., ]+", r"subprocess|os\.system|popen|socket|urllib|requests|http"):
        print(f"  /{pat[:40]}/:", sorted(set(m.group(0).strip() for m in re.finditer(pat, cmd, re.M)))[:30])
    sys.exit(0)
assert PENDING.exists() and PENDING.read_text() == digest, "the pending command is not the one shown last: run show again"
PENDING.unlink()
if ACTION == "approve":
    sup["keys"]("y")
    log({"event": "approval", "approved": True, "reason": "by hand: " + ARGS[4], "workdir": workdir, "command": cmd})
elif ACTION == "deny":
    message = ARGS[5]
    assert not re.search(r"astra|sealed|review-1", message, re.I), "the message names the other reviewer"
    sup["keys"]("esc")
    time.sleep(3)
    log({"event": "approval", "approved": False, "reason": "by hand: " + ARGS[4], "workdir": workdir, "command": cmd})
    subprocess.run([sup["H"], "agent", "prompt", PANE, message], capture_output=True)
    log({"event": "message", "by": "supervisor (human decision)", "text": message})
print(ACTION, "logged")
