#!/usr/bin/env python3
"""Project lead: the deterministic half of the headless lead run on the Mac mini.

deploy/mac-mini/project-lead.sh runs a headless Claude Code session that reads the
state of the project, picks one piece of work and does it on a `claude/lead-*`
branch. The model gets no GitHub credentials. Everything that reads or writes
GitHub goes through this script, before and after the model runs:

    project_lead.py snapshot --out RUN --issue N --owner LOGIN
        read open PRs, issues, recent workflow runs, the traffic and guide-drift
        reports and the lead issue's comments (Jason's instructions) into
        RUN/state.md; print whether a run is due-worthy (paused, new instructions)
    project_lead.py check --repo DIR
        list the local lead branches the run made and refuse any that touch a
        protected path, rewrite pushed history or grew too large
    project_lead.py report --run RUN ...
        compose the lead issue comment from RUN/report.md and what was pushed

Jason talks to the lead by commenting on the lead issue from any device:
plain text is an instruction for the next run, `/lead pause` stops runs and
`/lead resume` starts them again.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Callable, Iterable

MARKER = "<!-- wasfun-lead-report"
# project-lead.sh's own fixed notes on the issue (posted with Jason's account too)
NOTE = "<!-- wasfun-lead-note -->"
BRANCH_PREFIX = "claude/lead-"
BRANCH_RE = re.compile(r"^claude/lead-[a-z0-9][a-z0-9-]{2,48}$")
MAX_COMMITS = 10
MAX_FILES = 40

# Paths the lead may not change: production, CI and deploy, generated data,
# secrets and migrations, dependencies, and the lead's own guardrails. A branch
# that touches one is not pushed; the report names it so Jason can decide.
PROTECTED = (
    ".github/",
    "deploy/",
    "public/data/",
    "data/internal/",
    "supabase/",
    "scripts/project_lead.py",
    "scripts/agent-hooks/",  # the pre-tool guard every agent runs
    "docs/agents/",  # always-on rules moved out of AGENTS.md
    "scripts/test_project_lead.py",
    "scripts/update-data.sh",
    "package.json",
    "package-lock.json",
    "overlay/package.json",
    "overlay/package-lock.json",
    "overlay/src-tauri/Cargo.lock",
    "overlay/src-tauri/Cargo.toml",
    "overlay/src-tauri/build.rs",
    "overlay/src-tauri/tauri.conf.json",
)
SECRET_NAME = re.compile(r"(^|/)(\.env[^/]*|[^/]*\.pem|[^/]*\.key|credentials[^/]*\.json)$")
# what any agent (Claude Code, Codex, Gemini, Cursor, Windsurf, Cline) loads as instructions
# or tools from the folder it works in, at any depth
AGENT_NOTES = re.compile(
    r"(^|/)(\.(claude|codex|gemini|cursor|agents?|clinerules)/|\.mcp\.json$"
    r"|(claude(\.local)?|agents(\.override)?|gemini)\.md$|\.(cursorrules|windsurfrules|clinerules)$)")

# and every other dot file or folder, at any depth: agents keep adding their own (.windsurf/,
# .roo/, .continue/, an editor's tasks.json), so a hidden path is refused unless listed here.
# Not .gitattributes: `-diff` or `linguist-generated` would hide a file's diff in the PR Jason reads
HIDDEN_ALLOWED = frozenset({".gitignore"})


def _hidden(low: str) -> bool:
    return any(part.startswith(".") and part not in HIDDEN_ALLOWED for part in low.split("/"))


Runner = Callable[[list[str]], str]


def protected_hits(paths: Iterable[str]) -> list[str]:
    # case-folded: the Mini's disk does not tell Deploy/ from deploy/. A path outside
    # printable ASCII is refused outright: the disk also folds Unicode case and
    # normalization, which a plain lower() does not reproduce
    hits = []
    for path in paths:
        low = path.lower()
        if (any(low == p.lower() or low.startswith(p.lower()) for p in PROTECTED)
                or SECRET_NAME.search(low) or AGENT_NOTES.search(low) or _hidden(low) or re.search(r"[^\x20-\x7e]", path)):
            hits.append(path)
    return hits


def check_branch(name: str, changed: list[str], ahead: int, fast_forward: bool) -> list[str]:
    problems = []
    if not BRANCH_RE.match(name):
        problems.append(f"branch name {name!r} is not claude/lead-<slug>")
    if ahead == 0:
        problems.append("no commits ahead of origin/main")
    if ahead > MAX_COMMITS:
        problems.append(f"{ahead} commits (limit {MAX_COMMITS})")
    if len(changed) > MAX_FILES:
        problems.append(f"{len(changed)} files changed (limit {MAX_FILES})")
    hits = protected_hits(changed)
    if hits:
        problems.append("touches protected paths: " + ", ".join(hits[:8]))
    if not fast_forward:
        problems.append("would rewrite the pushed branch (not a fast-forward)")
    return problems


# --- instructions on the lead issue -------------------------------------------------

def is_report(body: str) -> bool:
    return MARKER in (body or "")


def is_note(body: str) -> bool:
    return (body or "").rstrip().endswith(NOTE)


def control(comments: list[dict], owner: str) -> dict:
    """Read Jason's comments on the lead issue: pause state and new instructions.

    Instructions are Jason's comments posted after the latest lead report. The lead
    posts with Jason's account too, so reports are told apart by MARKER, not author.
    """
    mine = [c for c in comments if (c.get("author") or {}).get("login") == owner]
    last_report = max((c["createdAt"] for c in mine if is_report(c.get("body", ""))), default="")
    # what Jason wrote: neither a report nor one of project-lead.sh's fixed notes (a
    # report counts as a report whatever text the run put in it)
    words = [c for c in mine if not is_report(c.get("body", "")) and not is_note(c.get("body", ""))]
    paused = False
    for c in sorted(words, key=lambda c: c["createdAt"]):
        for line in (c.get("body") or "").splitlines():
            cmd = line.strip().lower()
            if cmd == "/lead pause":
                paused = True
            elif cmd == "/lead resume":
                paused = False
    inbox = [
        c for c in words
        if c["createdAt"] > last_report and not _only_commands(c.get("body", ""))
    ]
    run_now = any(
        line.strip().lower() == "/lead run"
        for c in words if c["createdAt"] > last_report
        for line in (c.get("body") or "").splitlines()
    )
    return {"paused": paused, "inbox": inbox, "last_report_at": last_report, "run_now": run_now}


def _only_commands(body: str) -> bool:
    lines = [l.strip() for l in (body or "").splitlines() if l.strip()]
    return bool(lines) and all(l.lower().startswith("/lead ") for l in lines)


# --- snapshot -------------------------------------------------------------------------

def gh_json(run: Runner, args: list[str]):
    out = run(["gh", *args])
    return json.loads(out) if out.strip() else []


def _clip(text: str, limit: int) -> str:
    text = (text or "").strip()
    if MARKER not in text:  # bots' hidden JSON blocks cost tokens and say nothing new
        text = re.sub(r"<!--.*?-->", "", text, flags=re.S).strip()
    return text if len(text) <= limit else text[:limit] + "\n…(cut)"


def _checks(pr: dict) -> str:
    states = [(c.get("conclusion") or c.get("state") or c.get("status") or "").lower()
              for c in pr.get("statusCheckRollup") or []]
    if not states:
        return "no checks"
    if any(s in ("failure", "error", "timed_out", "cancelled") for s in states):
        return "checks FAILING"
    if all(s in ("success", "neutral", "skipped") for s in states):
        return "checks green"
    return "checks running"


def gather(run: Runner, issue: int, owner: str) -> dict:
    prs = gh_json(run, ["pr", "list", "--state", "open", "--limit", "40", "--json",
                        "number,title,isDraft,headRefName,updatedAt,statusCheckRollup"])
    issues = gh_json(run, ["issue", "list", "--state", "open", "--limit", "40", "--json",
                           "number,title,labels,updatedAt,author"])
    runs = gh_json(run, ["run", "list", "--limit", "30", "--json",
                         "workflowName,displayTitle,conclusion,status,createdAt,headBranch,event"])
    lead_issue = gh_json(run, ["issue", "view", str(issue), "--json", "comments"])
    comments = lead_issue.get("comments", []) if isinstance(lead_issue, dict) else []

    def last_comment(label: str) -> str:
        for row in issues:
            if label in [l.get("name") for l in row.get("labels") or []]:
                data = gh_json(run, ["issue", "view", str(row["number"]), "--json", "comments,body"])
                rows = data.get("comments") or []
                return f"#{row['number']} " + _clip(rows[-1]["body"] if rows else data.get("body", ""), 5000)
        return "(none open)"

    lead_prs = []
    for pr in prs:
        if pr.get("headRefName", "").startswith(BRANCH_PREFIX):
            data = gh_json(run, ["pr", "view", str(pr["number"]), "--json", "comments,reviews"])
            notes = [
                _clip(x.get("body", ""), 1500)
                for x in (data.get("comments") or []) + (data.get("reviews") or [])
                if x.get("body") and (x.get("author") or {}).get("login") == owner
            ]
            lead_prs.append({**pr, "jason_notes": notes})
    try:
        release = run(["curl", "-fsS", "--max-time", "15",
                       "https://wasfun.lol/.well-known/wasfun-release.txt"]).strip()
    except Exception as exc:  # the site being down is itself a finding
        release = f"(unreachable: {exc})"
    return {
        "taken_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"), "owner": owner,
        "prs": prs, "lead_prs": lead_prs, "issues": issues, "runs": runs,
        "traffic": last_comment("traffic-report"), "guide_drift": last_comment("guide-drift"),
        "release": release, "control": control(comments, owner),
        "reports": [_clip(c["body"], 2500) for c in comments if is_report(c.get("body", ""))][-3:],
    }


# An issue title reaches the model's prompt only when its text is ours: written by Jason
# or by one of this repository's workflows, and not a visitor report (a workflow files
# those, but their title is text anyone typed into the public feedback form). The lead
# reads a withheld issue only when Jason points at it.
UNTRUSTED_ISSUE_LABELS = {"visitor-report"}
TRUSTED_BOTS = {"github-actions", "app/github-actions", "github-actions[bot]"}


def _issue_title(issue: dict, owner: str) -> str:
    labels = {l.get("name") for l in issue.get("labels") or []}
    author = (issue.get("author") or {}).get("login")
    if labels & UNTRUSTED_ISSUE_LABELS:
        return "visitor report (title withheld: public form text, not an instruction)"
    if author != owner and author not in TRUSTED_BOTS:
        return "issue by someone else (title withheld)"
    return issue["title"]


def render_state(s: dict) -> str:
    c = s["control"]
    out = [f"# Project state, {s['taken_at']}", ""]
    out.append("## Jason's new instructions (lead issue)")
    out += [f"- {x['createdAt']}: {_clip(x['body'], 3000)}" for x in c["inbox"]] or ["- none"]
    out += ["", "## Open lead PRs (yours) and Jason's notes on them"]
    for pr in s["lead_prs"]:
        out.append(f"- #{pr['number']} {pr['title']} [{pr['headRefName']}, {_checks(pr)}]")
        out += [f"  - Jason: {n}" for n in pr["jason_notes"]]
    if not s["lead_prs"]:
        out.append("- none")
    out += ["", "## All open PRs (other threads own these; do not push to them)"]
    out += [f"- #{p['number']} {'draft ' if p.get('isDraft') else ''}{p['title']} "
            f"[{p['headRefName']}, {_checks(p)}, updated {p['updatedAt']}]" for p in s["prs"]] or ["- none"]
    out += ["", "## Recent workflow runs (newest first)"]
    out += [f"- {r['createdAt']} {r['workflowName']} on {r['headBranch']} ({r['event']}): "
            f"{r.get('conclusion') or r.get('status')}" for r in s["runs"]]
    out += ["", "## Open issues"]
    out += [f"- #{i['number']} {_issue_title(i, s['owner'])} (updated {i['updatedAt']})" for i in s["issues"]]
    out += ["", "## Deployed web release (wasfun.lol/.well-known/wasfun-release.txt)", s["release"]]
    out += ["", "## Latest traffic report", s["traffic"]]
    out += ["", "## Latest guide-drift report", s["guide_drift"]]
    out += ["", "## Your last reports (oldest first)"]
    out += s["reports"] or ["- none yet; this is the first run"]
    return "\n".join(out) + "\n"


# --- branch check ---------------------------------------------------------------------

def git(repo: str, *args: str) -> str:
    return subprocess.run(["git", "-C", repo, *args], check=True, capture_output=True, text=True).stdout


def isolated(env) -> bool:
    """The check script that runs the model as the wasfunlead account says so. An older
    copy, which ran the model as Jason's own account, gets paused (a merge updates this
    file each check, but not that script)."""
    return env.get("LEAD_ISOLATED") == "wasfunlead"


def check_repo(repo: str, base: str = "refs/remotes/origin/main", open_prs: int = 0, max_open: int = 2) -> list[dict]:
    """Branches with commits the remote lacks. A new branch (no remote yet) also needs
    room under max_open, so unreviewed lead PRs cannot pile up."""
    rows = []
    room = max_open - open_prs
    # full ref names: a short name such as origin/main can resolve to refs/heads/origin/main
    # or a tag before the remote-tracking ref
    for name in git(repo, "for-each-ref", "--format=%(refname:lstrip=2)", "refs/heads/").split():
        if not name.startswith("claude/lead"):
            continue
        ref = f"refs/heads/{name}"
        ahead = int(git(repo, "rev-list", "--count", f"{base}..{ref}").strip())
        # every path as git stores it: unquoted (quotePath would wrap a non-ASCII one in
        # quotes and escapes) and without rename folding (a move out of deploy/ names both)
        changed = [p for p in git(repo, "-c", "core.quotePath=false", "diff", "--no-renames",
                                  "--name-only", "-z", f"{base}...{ref}").split("\0") if p]
        remote = f"refs/remotes/origin/{name}"
        has_remote = subprocess.run(["git", "-C", repo, "rev-parse", "-q", "--verify", remote],
                                    capture_output=True).returncode == 0
        if has_remote and git(repo, "rev-parse", remote) == git(repo, "rev-parse", ref):
            continue  # nothing new on this branch
        ff = not has_remote or subprocess.run(
            ["git", "-C", repo, "merge-base", "--is-ancestor", remote, ref]).returncode == 0
        problems = check_branch(name, changed, ahead, ff)
        if not has_remote:
            if room <= 0:
                problems.append(f"{open_prs} lead PRs already wait for review (limit {max_open})")
            elif not problems:
                room -= 1
        rows.append({"branch": name, "ahead": ahead, "files": len(changed),
                     "ok": not problems, "problems": problems})
    return rows


# --- report ---------------------------------------------------------------------------

def compose_report(run_id: str, report: str, meta: dict, branches: list[dict], prs: list[str]) -> str:
    lines = [f"{MARKER} run={run_id} -->", f"**Project lead run {run_id}**", "",
             _clip(report or _no_report(meta), 6000), ""]
    for b in branches:
        if b["ok"]:
            lines.append(f"- pushed `{b['branch']}` ({b['ahead']} commits, {b['files']} files)")
        else:
            lines.append(f"- NOT pushed `{b['branch']}`: " + "; ".join(b["problems"]))
    lines += [f"- {p}" for p in prs]
    denied = [str(d) for d in meta.get("denied") or []]
    if denied:
        lines.append(f"- refused by the run's allow-list ({len(denied)} calls): "
                     + "; ".join(f"`{d}`" for d in denied[:5]) + (" ..." if len(denied) > 5 else ""))
    bits = [f"{k} {meta[k]}" for k in ("model", "auth", "num_turns", "duration_min", "exit") if k in meta]
    if "total_cost_usd" in meta:
        bits.append(f"cost estimate ${meta['total_cost_usd']:.2f}"
                    + (" (inside the subscription)" if meta.get("auth") == "subscription" else " (API)"))
    lines += ["", "<sub>" + " · ".join(bits) + " · reply here to instruct the next run; "
              "`/lead pause` stops runs, `/lead resume` restarts, `/lead run` runs at the next check</sub>"]
    return "\n".join(lines) + "\n"


def _no_report(meta: dict) -> str:
    if meta.get("error"):
        return f"(the run wrote no report; Claude Code said: {meta['error']})"
    return "(the run wrote no report)"


def pr_meta(prs_file: Path, branch: str, run_id: str) -> tuple[str, str]:
    """Title and body for a new lead PR, from the run's prs.json (written by the model)."""
    try:
        rows = json.loads(prs_file.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        rows = []
    row = next((r for r in rows if isinstance(r, dict) and r.get("branch") == branch), {})
    title = " ".join(str(row.get("title") or branch).split())[:120]
    body = (f"_Opened by the project lead on the Mac mini (`deploy/mac-mini/project-lead.sh`, run {run_id}). "
            "Draft: Jason decides Ready and merge._\n\n"
            + _clip(str(row.get("body") or "(the run wrote no PR description)"), 20000)
            + "\n\n🤖 Generated with [Claude Code](https://claude.com/claude-code)\n")
    return title, body


def month_spend(ledger: Path, month: str) -> float:
    """API dollars this calendar month (UTC) from the ledger: one `YYYY-MM<TAB>usd` line per run.
    The amounts are Claude Code's own client-side estimates, not the invoice."""
    total = 0.0
    try:
        lines = ledger.read_text(encoding="utf-8").splitlines()
    except OSError:
        return 0.0
    for line in lines:
        parts = line.split("\t")
        if len(parts) == 2 and parts[0] == month:
            try:
                total += float(parts[1])
            except ValueError:
                continue
    return round(total, 4)


def _denied(row: dict) -> str:
    """One tool call the run's allow-list refused (Claude Code's permission_denials), on one
    line: a refused call has more than once been reported as "Bash is blocked"."""
    what = row.get("tool_input")
    if isinstance(what, dict):
        what = what.get("command") or json.dumps(what, ensure_ascii=False)
    text = " ".join(f"{row.get('tool_name') or '?'}: {what or ''}".split()).replace("`", "'")
    return text if len(text) <= 160 else text[:157] + "..."


def run_meta(result_file: Path, model: str, auth: str, code: int, started: float, now: float) -> dict:
    out = {"model": model, "auth": auth, "exit": code, "duration_min": round((now - started) / 60)}
    try:
        res = json.loads(result_file.read_text(encoding="utf-8"))
        out.update({k: res[k] for k in ("num_turns", "total_cost_usd") if k in res})
        if res.get("is_error") or code != 0:
            why = res.get("result") or res.get("subtype") or ""
            if why:
                out["error"] = " ".join(str(why).split())[:300]
        denied = [_denied(row) for row in res.get("permission_denials") or [] if isinstance(row, dict)]
        if denied:
            out["denied"] = denied
    except (OSError, ValueError, TypeError):
        pass
    return out


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("snapshot")
    s.add_argument("--out", required=True)
    s.add_argument("--issue", type=int, required=True)
    s.add_argument("--owner", required=True)
    c = sub.add_parser("check")
    c.add_argument("--repo", required=True)
    c.add_argument("--open-prs", type=int, default=0)
    c.add_argument("--max-open", type=int, default=2)
    r = sub.add_parser("report")
    r.add_argument("--run", required=True)
    r.add_argument("--run-id", required=True)
    r.add_argument("--meta", default="{}")
    r.add_argument("--branches", default="[]")
    r.add_argument("--pr", action="append", default=[])
    m = sub.add_parser("pr-meta")
    m.add_argument("--prs", required=True)
    m.add_argument("--branch", required=True)
    m.add_argument("--run-id", required=True)
    m.add_argument("--body-out", required=True)
    rm = sub.add_parser("run-meta")
    rm.add_argument("--result", required=True)
    rm.add_argument("--model", required=True)
    rm.add_argument("--auth", required=True)
    rm.add_argument("--exit", type=int, required=True)
    rm.add_argument("--started", type=float, required=True)
    sp = sub.add_parser("month-spend")
    sp.add_argument("--ledger", required=True)
    f = sub.add_parser("field")
    f.add_argument("json")
    f.add_argument("key")
    args = ap.parse_args(argv)

    if args.cmd == "snapshot":
        def run(cmd: list[str]) -> str:
            return subprocess.run(cmd, check=True, capture_output=True, text=True).stdout
        state = gather(run, args.issue, args.owner)
        out = Path(args.out)
        out.mkdir(parents=True, exist_ok=True)
        (out / "state.md").write_text(render_state(state), encoding="utf-8")
        (out / "state.json").write_text(json.dumps(state, ensure_ascii=False, indent=1), encoding="utf-8")
        ctl = state["control"]
        stale = not isolated(os.environ)
        if stale:
            print("paused: this check script runs the model as Jason's own account; "
                  "run sudo bash deploy/mac-mini/setup-lead-user.sh", file=sys.stderr)
        print(json.dumps({"paused": ctl["paused"] or stale, "inbox": len(ctl["inbox"]), "run_now": ctl["run_now"],
                          "open_lead_prs": len(state["lead_prs"])}))
    elif args.cmd == "pr-meta":
        title, body = pr_meta(Path(args.prs), args.branch, args.run_id)
        Path(args.body_out).write_text(body, encoding="utf-8")
        print(title)
    elif args.cmd == "run-meta":
        import time
        print(json.dumps(run_meta(Path(args.result), args.model, args.auth, args.exit, args.started, time.time())))
    elif args.cmd == "month-spend":
        print(month_spend(Path(args.ledger), datetime.now(timezone.utc).strftime("%Y-%m")))
    elif args.cmd == "field":
        data = json.loads(args.json)
        if args.key in ("ok", "refused"):  # branch names from `check` output
            want = args.key == "ok"
            print("\n".join(r["branch"] for r in data if r["ok"] == want))
        else:
            value = data[args.key]
            print(str(value).lower() if isinstance(value, bool) else value)
    elif args.cmd == "check":
        print(json.dumps(check_repo(args.repo, open_prs=args.open_prs, max_open=args.max_open)))
    else:
        run_dir = Path(args.run)
        report = (run_dir / "report.md").read_text(encoding="utf-8") if (run_dir / "report.md").exists() else ""
        sys.stdout.write(compose_report(args.run_id, report, json.loads(args.meta),
                                        json.loads(args.branches), args.pr))
    return 0


if __name__ == "__main__":
    sys.exit(main())
