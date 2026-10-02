"""Supervise Herdr's approval prompts. usage: supervise.py REVIEW_ROUND PANE

Approves a command only when every check passes: an allowed program in each segment, no denied
pattern, every absolute path inside the run directory (or an interpreter), writes only into
reviews/herdr/. Anything else (an unparseable screen, an edit outside reviews/herdr/, a network or
other prompt) stops the loop and prints the screen for a human decision. Every decision is logged.
v2 (2026-10-02, during round r1): the command's working directory is read from Codex's own session record (the
newest exec call whose command matches the screen) and must lie inside the run directory, so relative paths stay
inside it; "../" is resolved against it instead of being refused outright.
exit 0: Herdr idle/done with review-2.md written; 2: idle/done without it; 3: escalated; 4: timeout."""
import glob
import json
import os
import re
import shlex
import subprocess
import sys
import time
from pathlib import Path

SP = "/private/tmp/claude-501/-Users-jason/86561ef0-14b5-4770-889d-0c3cddc3e3e0/scratchpad"
RUN, PANE = sys.argv[1], sys.argv[2]
P = f"{SP}/review/{RUN}"
OUT = f"{P}/reviews/herdr/"
H = str(Path.home() / ".local/bin/herdr")
LOG = Path(f"{P}/reviews/herdr-approvals.jsonl")
ALLOWED_PREFIXES = (P + "/", f"{SP}/venv311/bin/", "/usr/bin/", "/bin/", "/opt/homebrew/bin/", "/dev/null")
DENY = re.compile(r"\.codex|\.claude|sealed|astra|review-1|\.env|curl|wget|https?:|urllib|requests|socket|ssh|scp|rsync|"
                  r"\bnc\b|\brm\b|\bmv\b|\bcp\b|chmod|chown|sudo|\bgit\b|\bgh\b|api_key|apikey|data_api|--enable|--force|--promote|"
                  r"subprocess|os\.system|popen|expanduser|Path\.home|getenv|os\.environ|\$HOME|\$\{HOME|~|"
                  r"/Users/|\.ssh|\.aws|\.netrc|\.gnupg|keychain|\.npmrc|\.pypirc|unlink|rmtree|rename|symlink|xargs|\beval\b|\bexec\b|bash|\bsh\b|zsh|osascript|open\s",
                  re.I)
PROGRAMS = {"cat", "sed", "head", "tail", "wc", "ls", "find", "rg", "grep", "egrep", "jq", "shasum", "sha256sum", "diff",
            "cmp", "stat", "file", "nl", "sort", "uniq", "cut", "awk", "tr", "column", "printf", "echo", "test", "true",
            "python", "python3", "cd", "pwd", "date", "basename", "dirname", "realpath", "comm", "paste", "tee", "mkdir"}
ABS = re.compile(r"(/(?:private|Users|tmp|etc|var|opt|usr|bin|sbin|Library|System|Applications|Volumes|dev|home|root|cores)"
                 r"(?:/[^\s'\"`;|&<>()]*)?)")
DOTS = re.compile(r"\.\.(?:/|$)")
# round 3: a test runner or temp-file code writes to the system temp directory, which the command text cannot show
# (round 2's 15:47:30Z unittest run left 42 directories there); decided by hand
TEMP = re.compile(r"-m\s*(?:unittest|pytest)\b|\bpytest\b|\bvitest\b|\bunittest\b|tempfile|mkdtemp|TemporaryDirectory|TMPDIR")
JS_STR = r'"((?:[^"\\]|\\.)*)"'


def inside_run(path: str) -> bool:
    real = os.path.realpath(path)
    return real == P or real.startswith(P + "/")


def js_string(s: str) -> str | None:
    try:
        return json.loads('"' + s.replace("\\'", "'") + '"')
    except ValueError:
        return None


def pending_workdir(cmd: str) -> tuple[str | None, str]:
    """The working directory of the call on screen, from Codex's session record: the newest exec call whose command
    equals the screen's (whitespace ignored). A call without one runs in the session's cwd (the home directory)."""
    try:
        agent = json.loads(herdr("get", PANE))["result"]["agent"]
        thread, cwd = agent["agent_session"]["value"], agent["cwd"]
    except (ValueError, KeyError, TypeError):
        return None, "no session id from herdr"
    files = glob.glob(str(Path.home() / f".codex/sessions/*/*/*/rollout-*-{thread}.jsonl"))
    if len(files) != 1:
        return None, f"session record for {thread} not found"
    want, found = re.sub(r"\s+", "", cmd), None
    for line in Path(files[0]).read_text(errors="replace").splitlines():
        if "exec_command" not in line:
            continue
        try:
            p = json.loads(line).get("payload", {})
        except ValueError:
            continue
        code = p.get("input") or p.get("arguments") or ""
        for part in code.split("exec_command(")[1:]:
            c, w = re.search(r"\bcmd:\s*" + JS_STR, part), re.search(r"\bworkdir:\s*" + JS_STR, part)
            text = js_string(c.group(1)) if c else None
            if text is not None and re.sub(r"\s+", "", text) == want:
                found = js_string(w.group(1)) if w else cwd
    if found is None:
        return None, "the command on screen is not in the session record"
    return found, ""


def dots_ok(cmd: str, workdir: str) -> str | None:
    """Every path word with '..' must resolve inside the run directory from the call's working directory; a heredoc
    body with '../' goes to a human."""
    _, body = split_heredoc(cmd)
    if DOTS.search(body):
        return "'../' inside a heredoc body"
    for words in segments(cmd) or []:
        for w in words:
            if DOTS.search(w) and not inside_run(os.path.join(workdir, w)):
                return f"path outside the run directory: {w} from {workdir}"
    return None


def herdr(*args: str) -> str:
    return subprocess.run([H, "agent", *args], capture_output=True, text=True).stdout


def status() -> str:
    try:
        return json.loads(herdr("get", PANE))["result"]["agent"]["agent_status"]
    except (ValueError, KeyError):
        return "unknown"


def log(entry: dict) -> None:
    with LOG.open("a") as f:
        f.write(json.dumps({"at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), **entry}) + "\n")


def paths_ok(text: str) -> str | None:
    for m in ABS.finditer(text):
        p = m.group(1).rstrip(".,:")
        if not (p.startswith(ALLOWED_PREFIXES) or p == P):
            return f"path outside the run directory: {p}"
    return None


def split_heredoc(cmd: str) -> tuple[str, str]:
    """(shell part, heredoc body). The shell part is the text before the heredoc, the rest of that line and
    anything after the closing delimiter; the body is code and gets the code checks only."""
    m = re.search(r"<<-?\s*['\"]?(\w+)['\"]?", cmd)
    if not m:
        return cmd, ""
    nl = cmd.find("\n", m.end())
    if nl < 0:
        return cmd, ""
    end = re.search(r"^\s*" + re.escape(m.group(1)) + r"\s*$", cmd[nl + 1:], re.M)
    body = cmd[nl + 1: nl + 1 + end.start()] if end else cmd[nl + 1:]
    tail = cmd[nl + 1 + end.end():] if end else ""
    return cmd[:nl] + "\n" + tail, body


def writes_ok(text: str) -> str | None:
    shell, body = split_heredoc(text)
    for m in re.finditer(r"(?<![0-9&<])>{1,2}\s*([^\s;|&]+)", shell):
        target = m.group(1)
        if target.startswith("&") or target == "/dev/null":
            continue
        if not target.startswith(OUT):
            return f"redirect outside reviews/herdr/: {target}"
    for m in re.finditer(r"\btee\s+(?:-a\s+)?([^\s;|&]+)", shell):
        if not m.group(1).startswith(OUT):
            return f"tee outside reviews/herdr/: {m.group(1)}"
    for m in re.finditer(r"\bmkdir\s+(?:-p\s+)?([^\s;|&]+)", shell):
        if not m.group(1).startswith(OUT):
            return f"mkdir outside reviews/herdr/: {m.group(1)}"
    code = body or text
    if re.search(r"write_text|write_bytes|\.write\(|open\([^)]*['\"][wax]|mkdir|touch\(|shutil", code) and OUT not in code:
        return "code writes without naming reviews/herdr/"
    return None


def scripts_ok(text: str) -> str | None:
    """A script run by path must sit in the run directory; its content gets the same checks."""
    for m in re.finditer(r"(?:python3?|python)\s+(?:-[A-Za-z]+\s+)*(" + re.escape(P) + r"/[^\s;|&]+\.py)", text):
        f = Path(m.group(1))
        if f.exists() and f.is_relative_to(P + "/reviews/herdr"):
            body = f.read_text(errors="replace")
            for check in (lambda: DENY.search(body) and f"script {f.name} has a denied pattern: {DENY.search(body).group(0)}",
                          lambda: TEMP.search(body) and f"script {f.name} runs tests or makes temp files: {TEMP.search(body).group(0)}",
                          lambda: DOTS.search(body) and f"script {f.name} has '../'",
                          lambda: paths_ok(body), lambda: writes_ok(body)):
                problem = check()
                if problem:
                    return problem
    return None


def segments(cmd: str) -> list[list[str]] | None:
    """Shell segments of the command's first part (a heredoc body is code, checked as text). The screen
    word-wraps long commands, so lines are joined with a space; quoting is respected."""
    head = re.sub(r"\n\s*", " ", cmd).split("<<", 1)[0]
    try:
        lex = shlex.shlex(head, posix=True, punctuation_chars=";&|")
        lex.whitespace_split = True
        tokens = list(lex)
    except ValueError:
        return None
    segs, cur = [], []
    for t in tokens:
        if t and set(t) <= set(";&|"):
            if cur:
                segs.append(cur)
            cur = []
        else:
            cur.append(t)
    return segs + ([cur] if cur else [])


def programs_ok(cmd: str) -> str | None:
    segs = segments(cmd)
    if segs is None:
        return "unparseable shell quoting"
    for words in segs:
        words = [w for w in words if not re.match(r"^[A-Z_][A-Z0-9_]*=", w)]
        if not words:
            continue
        prog = words[0].rsplit("/", 1)[-1]
        seg = " ".join(words)
        if prog not in PROGRAMS:
            return f"program not on the list: {prog}"
        if prog == "sed" and ("-i" in words or not any(w.startswith("-n") for w in words)):
            return "sed without -n, or in place"
        if prog == "find" and re.search(r"-exec|-delete|-ok|-fprint|-execdir", seg):
            return "find with an action"
        if prog == "awk" and re.search(r"system|>|getline", seg):
            return "awk with system/redirect/getline"
    return None


def parse_command(screen: str) -> str | None:
    lines = screen.splitlines()
    try:
        start = max(i for i, l in enumerate(lines) if "Would you like to run the following command?" in l)
    except ValueError:
        return None
    body = []
    for l in lines[start + 1:]:
        if l.lstrip().startswith("› 1.") or l.lstrip().startswith("1. Yes"):
            break
        body.append(l)
    text = "\n".join(body)
    if "$ " not in text:
        return None
    return text[text.index("$ ") + 2:].rstrip()


def keys(*names: str) -> None:
    subprocess.run([H, "agent", "send-keys", PANE, *names], capture_output=True)


def read_view() -> tuple[list[str] | None, int]:
    v = herdr("read", PANE, "--source", "visible").splitlines()
    tops = [i for i, l in enumerate(v) if "E X E C" in l]
    bots = [i for i, l in enumerate(v) if re.search(r"─ (\d+)% ─", l)]
    if not tops or not bots or bots[-1] <= tops[-1]:
        return None, 0
    return v[tops[-1] + 1: bots[-1]], int(re.search(r"─ (\d+)% ─", v[bots[-1]]).group(1))


def full_command() -> str | None:
    """Codex shows a long command truncated; its ctrl+a view shows all of it. Page through with a
    known 5-line overlap, verify every join, close the view. Any doubt returns None (a human decides)."""
    keys("ctrl+a")
    time.sleep(1.5)
    page, pct = read_view()
    if page is None or len(page) < 10:
        keys("q")
        return None
    acc, step = list(page), len(page) - 5
    for _ in range(80):
        if pct >= 100:
            break
        keys(*["down"] * step)
        time.sleep(1)
        new, pct = read_view()
        if new is None or len(new) != len(page):
            keys("q")
            return None
        if pct < 100:
            if acc[-5:] != new[:5]:
                keys("q")
                return None
            acc += new[5:]
        else:
            ks = [k for k in range(5, len(new) + 1) if acc[-k:] == new[:k]]
            if len(ks) != 1:
                keys("q")
                return None
            acc += new[ks[0]:]
    keys("q")
    time.sleep(1)
    return "\n".join(acc) if pct >= 100 else None


def decide(screen: str) -> tuple[bool, str, str]:
    if "Would you like to make the following edits?" in screen:
        return False, "file edit: decided by hand", ""
    cmd = parse_command(screen)
    if cmd is None:
        return False, "no parseable command on screen", ""
    via = ""
    if "…" in cmd or "..." in cmd or re.search(r"\+\s*\d+\s+lines?", cmd):
        full = full_command()
        if full is None:
            return False, "command shown truncated; the full view could not be read reliably", cmd
        cmd, via = full, " (read in full via the ctrl+a view)"
    flat_nospace = re.sub(r"\n\s*", "", cmd)
    flat = re.sub(r"\s+", " ", cmd)
    for text in (flat, flat_nospace):
        m = DENY.search(text)
        if m:
            return False, f"denied pattern: {m.group(0)}{via}", cmd
    m = TEMP.search(flat)
    if m:
        return False, f"test runner or temp files ({m.group(0)}): writes the command text cannot show{via}", cmd
    workdir, why = pending_workdir(cmd)
    if workdir is None:
        return False, f"working directory unknown: {why}{via}", cmd
    if not inside_run(workdir):
        return False, f"working directory outside the run directory: {workdir}{via}", cmd
    for check in (lambda: paths_ok(flat_nospace), lambda: paths_ok(flat), lambda: writes_ok(cmd), lambda: programs_ok(cmd),
                  lambda: scripts_ok(flat_nospace), lambda: dots_ok(cmd, workdir)):
        problem = check()
        if problem:
            return False, problem + via, cmd
    return True, f"all checks pass (workdir {workdir.removeprefix(P) or '.'}){via}", cmd


deadline = time.time() + 2 * 3600
while time.time() < deadline:
    st = status()
    if st in ("idle", "done"):
        time.sleep(3)
        if status() in ("idle", "done"):
            ok = Path(OUT + "review-2.md").exists()
            log({"event": "settled", "status": st, "review": ok})
            print(f"herdr {st}; review-2.md {'written' if ok else 'MISSING'}")
            sys.exit(0 if ok else 2)
    if st != "blocked":
        time.sleep(5)
        continue
    screen = herdr("read", PANE, "--source", "visible")
    ok, reason, cmd = decide(screen)
    log({"event": "approval", "approved": ok, "reason": reason, "command": cmd})
    if not ok:
        print(f"ESCALATE: {reason}\n--- screen ---\n{screen}")
        sys.exit(3)
    subprocess.run([H, "agent", "send-keys", PANE, "y"], capture_output=True)
    time.sleep(4)
print("timeout")
sys.exit(4)
