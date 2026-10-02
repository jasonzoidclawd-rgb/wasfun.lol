"""A human's approval of the pending command when the screen's full view cannot be matched by hand.py (the ctrl+a view
ends with the pager's '~' filler line). Takes the command from Codex's session record (the newest exec call), checks
that the screen's full view minus trailing '~' lines equals it (whitespace ignored), then sends y and logs it.
usage: hand_record.py ROUND PANE "why" """
import json, os, re, sys, time
from pathlib import Path
SP = "/private/tmp/claude-501/-Users-jason/86561ef0-14b5-4770-889d-0c3cddc3e3e0/scratchpad"
ROUND, PANE, WHY = sys.argv[1:4]
sys.argv = ["supervise.py", ROUND, PANE]
sup = {"__name__": "hand"}
exec(compile(Path(f"{SP}/review/supervise.py").read_text().split("deadline = time.time()")[0], "supervise.py", "exec"), sup)
files = sorted(Path.home().glob(".codex/sessions/*/*/*/rollout-*.jsonl"), key=os.path.getmtime)
last = None
for line in files[-1].read_text(errors="replace").splitlines():
    if "exec_command" in line:
        code = json.loads(line).get("payload", {}).get("input") or ""
        for part in code.split("exec_command(")[1:]:
            c = re.search(r"\bcmd:\s*" + sup["JS_STR"], part)
            w = re.search(r"\bworkdir:\s*" + sup["JS_STR"], part)
            if c:
                last = (sup["js_string"](c.group(1)), sup["js_string"](w.group(1)) if w else None)
cmd, workdir = last
full = sup["full_command"]()
assert full, "no full view"
lines = full.splitlines()
while lines and lines[-1].strip() == "~":
    lines.pop()
squash = lambda s: re.sub(r"\s+", "", s)
assert squash("\n".join(lines)) == squash(cmd), "the screen's command is not the session record's newest"
assert workdir and sup["inside_run"](workdir), f"workdir {workdir}"
screen = sup["herdr"]("read", PANE, "--source", "visible")
assert "Yes, proceed" in screen, "no approval prompt on screen"
sup["keys"]("y")
with open(f"{SP}/review/{ROUND}/reviews/herdr-approvals.jsonl", "a") as f:
    f.write(json.dumps({"at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "event": "approval", "approved": True,
                        "reason": "by hand: " + WHY, "workdir": workdir, "command": cmd}) + "\n")
print("approve logged")
