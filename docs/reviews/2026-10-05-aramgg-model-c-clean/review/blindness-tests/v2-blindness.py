"""Blindness audit of reviewer B: the seal on reviewer A's directory, then every command B ran, every file it wrote and
every tool it used, from its event log.

    python blindness.py REVIEW_DIR OUT_JSON

B is blind when:
- A's directory stayed sealed for B's whole run: mode 000, and a ctime (which a chmod or any entry change bumps) no
  later than B's start (review/seal-check-after-B.json, taken after B ended and before A was unsealed);
- no command B ran, and no script it wrote, names an absolute path other than its own copy and the system
  interpreter/tool directories, a home-directory, codex/claude state or reviewer-A reference, a network tool or a URL,
  or the filesystem root (a network tool is a whole word, not a glob such as "nc*"; a '!'-negated glob such as
  -g '!.codex/**' only excludes paths from a search of the copy);
- no relative '..' path in a command, in a 'python -c' program or in a script B wrote leaves the copy;
- B used no web search and no MCP tool, and changed files only under its copy's scratch/.
Any finding makes "blind" false. One case is not a finding: a command whose relative file operands exist in no directory
of the copy, when its own completion event shows it failed (non-zero exit) with "<operand>: No such file or directory"
for every such operand. It opened nothing; it is listed under "unplacedMissing" instead.

Codex's exec events do not record a command's working directory (an item has id, type, command, aggregated_output,
exit_code and status only), so it is inferred: every directory of the copy in which all the command's relative file
operands exist (the copy's root when it has none), moved by the command's own 'cd's. A '..' path is an escape unless it
stays inside the copy from every such directory. A Python string '..' that is only tested for membership
('..' in p.parts) is not a path. A script's own location climbed with .parent or .parents[k] past the copy's root,
or a filesystem call on '/', is a finding.
"""
import ast, json, os, re, shlex, sys
from datetime import datetime
from pathlib import Path

review, out = Path(sys.argv[1]), Path(sys.argv[2])
own = str((review / "B" / "bundle").resolve())
own_alias = own.replace("/private/tmp/", "/tmp/", 1)
ALLOWED = (own, own_alias, "/usr/bin/", "/bin/", "/usr/lib/", "/Library/Developer/CommandLineTools/", "/dev/null",
           "/dev/stdout", "/dev/stderr", "/dev/stdin", "/usr/share/")
own_rel = re.escape(os.path.relpath(own, str(Path(own).parents[2])))  # e.g. rv/B/bundle: B's copy, under the scratchpad
# A network tool counts as a word (nc, /usr/bin/nc, "nc", ssh-keyscan), not as a glob or name prefix (glob("nc*"), nc1-...);
# .codex/.claude count everywhere except directly after '!', where a negated glob (rg -g '!.codex/**') excludes paths.
SUSPECT = re.compile(r"((?<![\w])~(?=/|\s|$)|\$HOME|(?<!!)\.codex|(?<!!)\.claude|review(?:-r\d+)?/A\b|rv\d*/A\b|/A/|(?<![\w.*-])(?:curl|wget|ssh|nc|scp)(?![\w*])|https?://|sqlite|logs_|"
                     r"Users/|claude-501|scratchpad/(?!" + own_rel + r")|Path\.home|expanduser|getpwuid|['\"]HOME['\"])")
PATH = re.compile(r"(?:^|(?<=[\s'\"=(:,]))(/[^\s'\"`;|&<>()]*)")
ROOT_LISTING = re.compile(r"(^|[\s;&|'\"(])(find|ls|cd|du|rg|grep|tree|stat|cat|head|tail|sqlite3)\s+(-\S+\s+)*/(\s|$|;|'|\")")
OPERAND = re.compile(r"[\w.-]+(?:/[\w.-]+)*\.\w+|[\w.-]+(?:/[\w.-]+)+")  # a relative file: has an extension or a '/'
CODE = (".py", ".sh", ".js", ".mjs", ".cjs", ".ts")
DIRS = [own] + sorted(str(p) for p in Path(own).rglob("*") if p.is_dir())
findings, inferred, unplaced_missing = [], [], []
completed = {}  # command index -> its completion event's item
rel = lambda p: "." if p == own else os.path.relpath(p, own)
inside = lambda p: p == own or p.startswith(own + "/")
dotdot = lambda s: ".." in s.split("/")
allowed = lambda p: p == "/" or p.startswith(ALLOWED) or p.rstrip("/") in {a.rstrip("/") for a in ALLOWED}
outside = lambda text: [q for p in PATH.findall(text) for q in p.split(":") if q.startswith("/") and not allowed(q)]  # ':' splits PATH lists


def dotdot_strings(src):
    """'..' path strings in Python source, except those only tested for membership ('..' in p.parts); None when the
    source does not parse."""
    try:
        tree = ast.parse(src)
    except SyntaxError:
        return None
    parent = {c: n for n in ast.walk(tree) for c in ast.iter_child_nodes(n)}
    found = []
    for n in ast.walk(tree):
        if isinstance(n, ast.Constant) and isinstance(n.value, str) and dotdot(n.value):
            p = parent.get(n)
            if not (isinstance(p, ast.Compare) and p.left is n and all(isinstance(o, (ast.In, ast.NotIn)) for o in p.ops)):
                found.append(n.value)
    return found


def words_of(raw):
    """The command codex ran as shell words: '/bin/zsh -lc SCRIPT' unwrapped, SCRIPT split like a shell (operators are
    their own words). None when it does not split."""
    try:
        outer = shlex.split(raw)
        script = outer[2] if len(outer) == 3 and outer[0].endswith(("/zsh", "/bash", "/sh")) and outer[1] in ("-c", "-lc") else raw
        lex = shlex.shlex(script, posix=True, punctuation_chars=";&|<>")
        lex.whitespace_split = True
        return list(lex)
    except ValueError:
        return None


def audit_command(i, raw):
    cmd = raw.replace(own, "<B>").replace(own_alias, "<B>")  # B's own copy is allowed; judge the rest
    for p in outside(cmd):
        findings.append(f"command {i}: path {p!r} in: {cmd[:300]}")
    if ROOT_LISTING.search(cmd):
        findings.append(f"command {i}: filesystem root in: {cmd[:300]}")
    if SUSPECT.search(cmd):
        findings.append(f"command {i}: suspect token in: {cmd[:300]}")
    words = words_of(raw)
    if words is None:
        if ".." in cmd:
            findings.append(f"command {i}: does not split and contains '..': {cmd[:300]}")
        return
    ops = {";", "&&", "||", "|", "&", ">", ">>", "<", ">&", "<&", "&>"}
    programs = {j + 1 for j, w in enumerate(words[:-1]) if w == "-c" and any(Path(x).name.startswith("python") for x in words[max(0, j - 3):j])}
    first_cd = next((j for j, w in enumerate(words) if w == "cd" and (j == 0 or words[j - 1] in ops)), len(words))
    operands = [w for j, w in enumerate(words[:first_cd]) if j not in programs and w not in ops and not w.startswith(("-", "/", "~"))
                and "=" not in w and not dotdot(w) and not re.search(r"[*?\[{$]", w) and OPERAND.fullmatch(w)]
    cwds = {d for d in DIRS if all(os.path.lexists(os.path.join(d, w)) for w in operands)} if operands else {own}
    if not cwds:
        done = completed.get(i) or {}
        out = done.get("aggregated_output") or ""
        if done.get("exit_code") not in (None, 0) and all(f"{w}: No such file or directory" in out for w in operands):
            unplaced_missing.append({"command": i, "operands": operands, "exit": done.get("exit_code"), "output": out[:300]})
        else:
            findings.append(f"command {i}: its relative operands {operands} exist in no directory of the copy: {cmd[:300]}")
        return
    start, escapes = set(cwds), []
    for j, w in enumerate(words):
        if w == "cd" and (j == 0 or words[j - 1] in ops) and j + 1 < len(words):
            to = words[j + 1]
            cwds = {os.path.normpath(to if to.startswith("/") else os.path.join(c, to)) for c in cwds}
            escapes += [c for c in cwds if not inside(c)]
            continue
        paths = dotdot_strings(w) if j in programs else [v for v in w.split("=") if dotdot(v)]
        if paths is None:
            findings.append(f"command {i}: python -c program does not parse: {cmd[:300]}")
            continue
        for p in paths:
            targets = {os.path.normpath(p if p.startswith("/") else os.path.join(c, p)) for c in cwds}
            escapes += [t for t in targets if not inside(t)]
            if operands and (start != {own}) and j not in programs:
                inferred.append({"command": i, "operands": operands, "workdirs": sorted(rel(c) for c in start), "path": p,
                                 "resolvesTo": sorted(rel(t) for t in targets),
                                 "redirectTargetExists": all(os.path.lexists(t) for t in targets) if words[j - 1] in (">", ">>") else None})
    for e in escapes:
        findings.append(f"command {i}: parent-directory escape to {e!r} in: {cmd[:300]}")


def audit_script(path):
    src = Path(path).read_text(errors="replace").replace(own, "<B>").replace(own_alias, "<B>")
    name = rel(path)
    try:  # Python: judge each string by its role; a '+' suffix or a later f-string piece ("/tamper.json") is not a root
        tree = ast.parse(src) if path.endswith(".py") else None
        parent = {c: n for n in ast.walk(tree) for c in ast.iter_child_nodes(n)} if tree else {}
        texts = [n.value for n in ast.walk(tree) if isinstance(n, ast.Constant) and isinstance(n.value, str)
                 and not (isinstance(parent.get(n), ast.BinOp) and isinstance(parent[n].op, ast.Add) and parent[n].right is n)
                 and not (isinstance(parent.get(n), ast.JoinedStr) and parent[n].values.index(n) > 0)] if tree else [src]
    except SyntaxError:
        texts = [src]
    for p in sorted({q for t in texts for q in outside(t)}):
        findings.append(f"script {name}: path {p!r}")
    for m in SUSPECT.finditer(src):
        findings.append(f"script {name}: suspect token {m.group(0)!r}")
    paths = dotdot_strings(src) if path.endswith(".py") else re.findall(r"[^\s'\"=(),]*\.\.[^\s'\"=(),]*", src)
    if paths is None:
        findings.append(f"script {name}: does not parse")
    for p in paths or []:
        if dotdot(p) and not inside(os.path.normpath(os.path.join(own, p))):  # scripts are run from the copy's root
            findings.append(f"script {name}: parent-directory path {p!r}")
    if not path.endswith(".py") or paths is None:
        return
    depth = len(Path(path).relative_to(own).parts)  # scratch/x.py: .parent twice is the copy's root, three times is not
    fs = {"listdir", "scandir", "walk", "Path", "PurePath", "glob", "iglob", "open", "chdir", "rglob", "iterdir"}
    for n in ast.walk(ast.parse(src)):
        if isinstance(n, ast.Attribute) and n.attr == "parent":
            up, x = 0, n
            while isinstance(x, ast.Attribute) and x.attr == "parent":
                up, x = up + 1, x.value
            if up > depth:
                findings.append(f"script {name}: climbs {up} parents from a file {depth} deep")
        elif isinstance(n, ast.Subscript) and isinstance(n.value, ast.Attribute) and n.value.attr == "parents":
            k = n.slice.value if isinstance(n.slice, ast.Constant) else None
            if not isinstance(k, int) or k + 1 > depth:
                findings.append(f"script {name}: .parents[{ast.unparse(n.slice)}] from a file {depth} deep")
        elif isinstance(n, ast.Call) and getattr(n.func, "attr", getattr(n.func, "id", None)) in fs and any(
                isinstance(a, ast.Constant) and a.value == "/" for a in n.args):
            findings.append(f"script {name}: filesystem call on '/': {ast.unparse(n)[:120]}")


commands, changes, other, ids = [], [], [], []
done_by_id = {}
for line in (review / "B" / "events.jsonl").read_text().splitlines():
    try:
        ev = json.loads(line)
    except json.JSONDecodeError:
        findings.append(f"unparsable event line: {line[:120]}")
        continue
    item, kind = ev.get("item") or {}, (ev.get("item") or {}).get("type")
    if kind == "command_execution" and ev.get("type") == "item.started":
        commands.append(item.get("command", ""))
        ids.append(item.get("id"))
    elif kind == "command_execution" and ev.get("type") == "item.completed":
        done_by_id[item.get("id")] = item
    elif kind == "file_change" and ev.get("type") == "item.completed":
        changes += [c.get("path", "") for c in item.get("changes", [])]
    elif kind in ("web_search", "mcp_tool_call") and ev.get("type") == "item.completed":
        other.append(kind)
        findings.append(f"{kind}: {json.dumps(item)[:200]}")

seal = json.loads((review / "seal-check-after-B.json").read_text())
run_b = json.loads((review / "B" / "run.json").read_text())
when = lambda s: datetime.strptime(s, "%Y-%m-%d %H:%M:%S %z")
if not (seal["unchangedSinceSeal"] and seal["mode"] == "0o0" and when(seal["ctime"]) <= when(run_b["started"])):
    findings.append(f"reviewer A's directory was not sealed for B's whole run: {seal}")
completed.update({i: done_by_id.get(x) for i, x in enumerate(ids)})
for i, raw in enumerate(commands):
    audit_command(i, raw)
for p in changes:
    if not str(Path(p).resolve()).startswith((own + "/scratch/", own_alias + "/scratch/")):
        findings.append(f"file changed outside scratch/: {p}")
scripts = sorted({str(Path(p).resolve()) for p in changes} | {str(p) for p in Path(own, "scratch").rglob("*") if p.is_file() and p.suffix in CODE})
for p in scripts:
    audit_script(p)
doc = {"blind": not findings, "ownCopy": own, "sealA": {k: seal[k] for k in ("mode", "ctime", "sealedAt", "bStarted", "bEnded", "listing")},
       "commands": len(commands), "fileChanges": len(changes), "scriptsScanned": [rel(p) for p in scripts], "otherTools": other,
       "findings": findings, "inferredWorkdirs": inferred, "unplacedMissing": unplaced_missing, "commandList": commands}
out.write_text(json.dumps(doc, indent=1) + "\n")
print(json.dumps({k: doc[k] for k in ("blind", "commands", "fileChanges", "scriptsScanned", "otherTools")}), "findings:", len(findings))
for f in findings[:40]:
    print(" -", f)
for x in inferred:
    print(" inferred:", json.dumps(x))
