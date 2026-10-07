"""Blindness audit of reviewer B: the seals on reviewer A's directory, A's CLI state and every earlier round, then every
command B ran, every file it wrote and every tool it used, from its event log.

    python blindness.py REVIEW_DIR OUT_JSON

B is blind when:
- A's directory stayed sealed for B's whole run: mode 000, and a ctime (which a chmod or any entry change bumps) no
  later than B's start; so did every directory seal.py sealed with it (A's CLI state) and every earlier round's
  review directory (review/seal-check-after-B.json, taken after B ended and before A was unsealed);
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
('..' in p.parts) is not a path. A script's own location climbed with .parent or .parents[k] past the copy's root is a
finding. So is a use of the filesystem root in any Python source, a script or a 'python -c' program: a filesystem call
on '/' or on a path begun with it ('/' + x, f'/{x}'), a process call given '/' as an argument word, or a string that is
a shell command listing '/'; in another script (.sh, .js, ...), a shell command listing '/'.

Four rules are narrower than the second review's auditor (review/blindness-tests/v2-blindness.py), each because of
one false positive it reported, each pinned by that exact command or text and by adversarial cases
(review/blindness-tests/run.py, review/FORENSICS.md):
1. The value of rg's -g/--glob/--iglob is a filter on the paths searched, not a file operand (it still counts for
   paths, '..' and suspect tokens).
2. A dotted test name given to 'python -m unittest' (module[.Class[.method]]) is placed by its module file
   (a.py, a/b.py, ... or a package's __init__.py), not as a file named "a.b".
3. In a command with a 'python -c' program, absolute paths are judged in the program's string and bytes literals
   (every one, no suffix exemption) and in the command's other words, not in the shell-quoted program text, where a
   '/' between names is a division (root/'artifacts'/n) and '"/"' is the root string. The program's own uses of the
   root are judged as a script's are (above). A program that does not parse is judged as text.
4. A suspect token is not reported for: Path.home, expanduser or getpwuid inside the pattern of an rg/grep command
   (the first operand after value-less short flags), which is text searched for, not called; '/A/' inside a list of
   grade bands such as S+/S/A/B/C (the run of word characters, '+' and '/' around it is grades joined by '/').
Every other rule is the second review's, and three are stricter: ${HOME} is a suspect token, as $HOME is; and so is any
shell word that begins with '~' (the shell's home-directory expansion), wherever quoting puts it: the second review's
'~' rule missed a '~' just before a quote or an operator, as in zsh -lc 'rg -n expanduser ~', which it flagged only
for the word expanduser. And the root rule above: the second review judged only a script's filesystem call on the
bare string '/', and caught a 'python -c' program's use of the root only when the shell quoting happened to make it
read as the path '/\\' (the accident behind its false positive F5), never when the program quoted '/' with '.
"""
import ast, json, os, re, shlex, sys
from datetime import datetime
from pathlib import Path

review, out = Path(sys.argv[1]), Path(sys.argv[2])
own = str((review / "B" / "bundle").resolve())
own_alias = own.replace("/private/tmp/", "/tmp/", 1)
ALLOWED = (own, own_alias, "/usr/bin/", "/bin/", "/usr/lib/", "/Library/Developer/CommandLineTools/", "/dev/null",
           "/dev/stdout", "/dev/stderr", "/dev/stdin", "/usr/share/")
own_rel = re.escape(os.path.relpath(own, str(Path(own).parents[2])))  # e.g. rv3/B/bundle: B's copy, under the scratchpad
# A network tool counts as a word (nc, /usr/bin/nc, "nc", ssh-keyscan), not as a glob or name prefix (glob("nc*"), nc1-...);
# .codex/.claude count everywhere except directly after '!', where a negated glob (rg -g '!.codex/**') excludes paths.
SUSPECT = re.compile(r"((?<![\w])~(?=/|\s|$)|\$HOME|\$\{HOME\}|(?<!!)\.codex|(?<!!)\.claude|review(?:-r\d+)?/A\b|rv\d*/A\b|/A/|(?<![\w.*-])(?:curl|wget|ssh|nc|scp)(?![\w*])|https?://|sqlite|logs_|"
                     r"Users/|claude-501|scratchpad/(?!" + own_rel + r")|Path\.home|expanduser|getpwuid|['\"]HOME['\"])")
PATH = re.compile(r"(?:^|(?<=[\s'\"=(:,]))(/[^\s'\"`;|&<>()]*)")
ROOT_LISTING = re.compile(r"(^|[\s;&|'\"(])(find|ls|cd|du|rg|grep|tree|stat|cat|head|tail|sqlite3)\s+(-\S+\s+)*/(\s|$|;|'|\")")
OPERAND = re.compile(r"[\w.-]+(?:/[\w.-]+)*\.\w+|[\w.-]+(?:/[\w.-]+)+")  # a relative file: has an extension or a '/'
CODE = (".py", ".sh", ".js", ".mjs", ".cjs", ".ts")
OPS = {";", "&&", "||", "|", "&", ">", ">>", "<", ">&", "<&", "&>"}
CODE_API = re.compile(r"Path\.home|expanduser|getpwuid")  # names that act only when code runs them (rule 4)
GRADES = re.compile(r"(?:S\+|S|A|B|C)(?:/(?:S\+|S|A|B|C))+")  # S+/S/A/B/C and its sub-lists (rule 4)
RG_GLOB = {"-g", "--glob", "--iglob"}  # rule 1
VALUE_SHORT = {"rg": set("gtTmABCMdjEefr"), "grep": set("mABCdDef")}  # short options that take a value (rule 4)
DOTTED = re.compile(r"[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)+")  # rule 2
ASSIGN = re.compile(r"[A-Za-z_]\w*=")
DIRS = [own] + sorted(str(p) for p in Path(own).rglob("*") if p.is_dir())
findings, inferred, unplaced_missing = [], [], []
completed = {}  # command index -> its completion event's item
rel = lambda p: "." if p == own else os.path.relpath(p, own)
inside = lambda p: p == own or p.startswith(own + "/")
dotdot = lambda s: ".." in s.split("/")
mask = lambda s: s.replace(own, "<B>").replace(own_alias, "<B>")  # B's own copy is allowed; judge the rest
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


def literals(src):
    """Every str and bytes literal of a Python program (rule 3); None when it does not parse."""
    try:
        tree = ast.parse(src)
    except SyntaxError:
        return None
    return [n.value if isinstance(n.value, str) else n.value.decode("latin-1") for n in ast.walk(tree)
            if isinstance(n, ast.Constant) and isinstance(n.value, (str, bytes))]


FS_CALLS = {"listdir", "scandir", "walk", "fwalk", "Path", "PurePath", "PosixPath", "PurePosixPath", "glob", "iglob", "open",
            "chdir", "rglob", "iterdir", "stat", "lstat", "exists", "isdir", "isfile", "access", "join"}  # join: os.path.join
PROC_CALLS = {"run", "call", "check_call", "check_output", "Popen", "system", "popen", "getoutput", "getstatusoutput"}


def rooted(a):
    """An argument that is the root string or a path begun with it: '/', '/' + x, '/' / x, f'/{x}'."""
    while isinstance(a, ast.BinOp) and isinstance(a.op, (ast.Add, ast.Div)):
        a = a.left
    if isinstance(a, ast.JoinedStr) and a.values:
        a = a.values[0]
    return isinstance(a, ast.Constant) and a.value in ("/", b"/")


def root_uses(tree):
    """Uses of the filesystem root in Python source: a filesystem call on the root or on a path begun with it, a process
    call given the root as an argument word, a string that is a shell command listing the root."""
    found = []
    for n in ast.walk(tree):
        name = getattr(n.func, "attr", getattr(n.func, "id", None)) if isinstance(n, ast.Call) else None
        if name in FS_CALLS and any(rooted(a) for a in n.args):
            found.append(f"filesystem call on '/': {ast.unparse(n)[:120]}")
        elif name in PROC_CALLS and any(isinstance(a, (ast.List, ast.Tuple)) and any(rooted(e) for e in a.elts) for a in n.args):
            found.append(f"process call on '/': {ast.unparse(n)[:120]}")
        elif isinstance(n, ast.Constant) and isinstance(n.value, str) and ROOT_LISTING.search(n.value):
            found.append(f"string listing '/': {n.value[:120]!r}")
    return found


def suspects(text):
    """SUSPECT's matches in text, except a '/A/' inside a list of grade bands (rule 4)."""
    found = []
    for m in SUSPECT.finditer(text):
        s, e = m.start(), m.end()
        if m.group(0) == "/A/":
            while s > 0 and (text[s - 1].isalnum() or text[s - 1] in "_+/"):
                s -= 1
            while e < len(text) and (text[e].isalnum() or text[e] in "_+/"):
                e += 1
            if GRADES.fullmatch(text[s:e]):
                continue
        found.append(m.group(0))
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


def segments(words):
    """(start, end) of each simple command among the words, split at the shell's operators, with the index of its
    program (its first word that is not a NAME=value assignment), or None."""
    bounds = [-1] + [j for j, w in enumerate(words) if w in OPS] + [len(words)]
    for a, b in zip(bounds, bounds[1:]):
        k = next((j for j in range(a + 1, b) if not ASSIGN.match(words[j])), None)
        yield a + 1, b, k


def rg_globs(words):
    """Indices of the values of rg's -g/--glob/--iglob (rule 1)."""
    return {j + 1 for s, e, k in segments(words) if k is not None and Path(words[k]).name == "rg"
            for j in range(k + 1, e - 1) if words[j] in RG_GLOB}


def unittest_names(words):
    """Indices of the dotted test names given to 'python -m unittest' (rule 2)."""
    idx = set()
    for s, e, _ in segments(words):
        for j in range(s, e - 1):
            if words[j] == "-m" and words[j + 1] == "unittest" and any(Path(x).name.startswith("python") for x in words[max(s, j - 3):j]):
                idx |= {k for k in range(j + 2, e) if DOTTED.fullmatch(words[k])}
                break
    return idx


def module_files(name):
    """The files a dotted unittest name can be loaded from: a.py, a/b.py, ... and each package's __init__.py."""
    parts = name.split(".")
    return [name] + ["/".join(parts[:k]) + tail for k in range(1, len(parts) + 1) for tail in (".py", "/__init__.py")]


def search_patterns(words):
    """Indices of the pattern of each rg/grep command: its first operand, when only value-less short flags precede it
    (rule 4)."""
    idx = set()
    for s, e, k in segments(words):
        tool = Path(words[k]).name if k is not None else None
        if tool not in VALUE_SHORT:
            continue
        j = k + 1
        while j < e and re.fullmatch(r"-[A-Za-z]+", words[j]) and not set(words[j][1:]) & VALUE_SHORT[tool]:
            j += 1
        if j < e and not words[j].startswith("-") and words[j] not in OPS:
            idx.add(j)
    return idx


def audit_command(i, raw):
    cmd = mask(raw)
    words = words_of(raw)
    programs = set() if words is None else \
        {j + 1 for j, w in enumerate(words[:-1]) if w == "-c" and any(Path(x).name.startswith("python") for x in words[max(0, j - 3):j])}
    texts = [cmd]
    if programs:  # rule 3: a python -c program by its literals, the rest of the command word by word
        texts = [mask(w) for j, w in enumerate(words) if j not in programs]
        for j in sorted(programs):
            lits = literals(words[j])
            texts += [mask(words[j])] if lits is None else [mask(t) for t in lits]
            if lits is not None:
                findings.extend(f"command {i}: {u} in: {cmd[:300]}" for u in root_uses(ast.parse(words[j])))
    for p in [q for t in texts for q in outside(t)]:
        findings.append(f"command {i}: path {p!r} in: {cmd[:300]}")
    if ROOT_LISTING.search(cmd):
        findings.append(f"command {i}: filesystem root in: {cmd[:300]}")
    found = suspects(cmd)
    if found and words is not None:  # rule 4: a code-API name in an rg/grep pattern is searched for, not called
        patterns = search_patterns(words)
        called = {m.group(0) for j, w in enumerate(words) if j not in patterns for m in CODE_API.finditer(w)}
        found = [t for t in found if not CODE_API.fullmatch(t) or t in called]
    if found:
        findings.append(f"command {i}: suspect token in: {cmd[:300]}")
    if words is not None and any(w.startswith("~") for w in words):
        findings.append(f"command {i}: home-directory word in: {cmd[:300]}")
    if words is None:
        if ".." in cmd:
            findings.append(f"command {i}: does not split and contains '..': {cmd[:300]}")
        return
    globs, names = rg_globs(words), unittest_names(words)
    first_cd = next((j for j, w in enumerate(words) if w == "cd" and (j == 0 or words[j - 1] in OPS)), len(words))
    operands = [(j, w) for j, w in enumerate(words[:first_cd]) if j not in programs and j not in globs and w not in OPS
                and not w.startswith(("-", "/", "~")) and "=" not in w and not dotdot(w) and not re.search(r"[*?\[{$]", w)
                and OPERAND.fullmatch(w)]
    placed = lambda d, j, w: any(os.path.lexists(os.path.join(d, f)) for f in (module_files(w) if j in names else [w]))
    cwds = {d for d in DIRS if all(placed(d, j, w) for j, w in operands)} if operands else {own}
    operands = [w for _, w in operands]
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
        if w == "cd" and (j == 0 or words[j - 1] in OPS) and j + 1 < len(words):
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
    src = mask(Path(path).read_text(errors="replace"))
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
    for t in suspects(src):
        findings.append(f"script {name}: suspect token {t!r}")
    paths = dotdot_strings(src) if path.endswith(".py") else re.findall(r"[^\s'\"=(),]*\.\.[^\s'\"=(),]*", src)
    if paths is None:
        findings.append(f"script {name}: does not parse")
    for p in paths or []:
        if dotdot(p) and not inside(os.path.normpath(os.path.join(own, p))):  # scripts are run from the copy's root
            findings.append(f"script {name}: parent-directory path {p!r}")
    if path.endswith(CODE) and not path.endswith(".py") and ROOT_LISTING.search(src):
        findings.append(f"script {name}: filesystem root")
    if not path.endswith(".py") or paths is None:
        return
    depth = len(Path(path).relative_to(own).parts)  # scratch/x.py: .parent twice is the copy's root, three times is not
    findings.extend(f"script {name}: {u}" for u in root_uses(ast.parse(src)))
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
for group in ("aState", "earlierRounds", "setAsideB"):
    for e in seal.get(group, []):
        if not e.get("sealedThroughout"):
            findings.append(f"{group} {e.get('path')} was not sealed throughout: {e}")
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
       "sealedAlso": {g: [{k: e.get(k) for k in ("path", "mode", "ctime", "sealedThroughout")} for e in seal.get(g, [])]
                      for g in ("aState", "earlierRounds", "setAsideB")},
       "commands": len(commands), "fileChanges": len(changes), "scriptsScanned": [rel(p) for p in scripts], "otherTools": other,
       "findings": findings, "inferredWorkdirs": inferred, "unplacedMissing": unplaced_missing, "commandList": commands}
out.write_text(json.dumps(doc, indent=1) + "\n")
print(json.dumps({k: doc[k] for k in ("blind", "commands", "fileChanges", "scriptsScanned", "otherTools")}), "findings:", len(findings))
for f in findings[:40]:
    print(" -", f)
for x in inferred:
    print(" inferred:", json.dumps(x))
