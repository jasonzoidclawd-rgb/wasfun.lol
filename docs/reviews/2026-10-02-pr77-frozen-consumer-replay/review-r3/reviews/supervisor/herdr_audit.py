"""Audit what Herdr's Codex session ran, from Codex's own session record rather than the screen.

usage: herdr_audit.py ROUND THREAD_ID
Writes <round>/reviews/herdr-commands.json: the session's model, effort, sandbox and approval policy; whether a
memory block reached the model; every tool call in order (for each command: time, the command as the model sent it,
its working directory, the supervisor's log entry that answered its prompt, or none, and supervise.py v2's checks
applied to it); any tool other than exec/wait; every mention of the sealed reviewer's directory, name or file in the
record. The session record itself stays outside the repository (it also holds the user's Codex settings); its size
and sha256 are recorded."""
import hashlib
import json
import re
import sys
from pathlib import Path

ROUND, THREAD = sys.argv[1], sys.argv[2]
SP = "/private/tmp/claude-501/-Users-jason/86561ef0-14b5-4770-889d-0c3cddc3e3e0/scratchpad"
P = f"{SP}/review/{ROUND}"
sys.argv = ["supervise.py", ROUND, "-"]
sup: dict = {"__name__": "audit"}
exec(compile(Path(f"{SP}/review/supervise.py").read_text().split("deadline = time.time()")[0], "supervise.py", "exec"), sup)

files = sorted(Path.home().glob(f".codex/sessions/*/*/*/rollout-*-{THREAD}.jsonl"))
assert len(files) == 1, files
record = files[0]
raw = record.read_bytes()
lines = [json.loads(l) for l in raw.decode().splitlines() if l.strip()]

approvals = [json.loads(l) for l in Path(f"{P}/reviews/herdr-approvals.jsonl").read_text().splitlines() if l.strip()]
squash = lambda s: re.sub(r"\s+", "", s or "")
JS_STR = r'"((?:[^"\\]|\\.)*)"'

session, memory_block = {}, False
calls, outputs, other_tools, mentions = [], {}, [], []
# this round's sealed reviewer: its directory and its files' names. "astraHigh" alone also names the earlier proof
# run's reviewer, whose blocker ids (astraHigh:A1, A2) are in the frozen bundle and the fix's comments: counted apart.
# Round 2: the directory is matched as a path ("sealed/", "/sealed"); the bare word "sealed" also occurs in the game's
# text and code (the mechanic "Ult Sealed", ULT_SEALED on the champion page and in the scoring code), so every other
# occurrence of the word is listed apart, each with its context, for a person to read.
SEALED = re.compile(r"sealed/|/sealed|review-1|astra\.log|astra-run|prompt-1", re.I)
EARLIER = re.compile(r"astra", re.I)
WORD = re.compile(r"sealed", re.I)
earlier_mentions, word_mentions = 0, []
for n, d in enumerate(lines):
    t, p = d.get("type"), d.get("payload") if isinstance(d.get("payload"), dict) else {}
    if t == "turn_context" and not session:
        session = {k: p.get(k) for k in ("model", "effort", "approval_policy", "sandbox_policy", "cwd")}
    if t == "response_item" and p.get("type") == "message" and p.get("role") == "developer":
        text = json.dumps(p.get("content"))
        memory_block = memory_block or "## Memory" in text
    if t == "response_item" and p.get("type") in ("custom_tool_call_output", "function_call_output"):
        out = p.get("output")
        text = out if isinstance(out, str) else "".join(x.get("text", "") for x in out or [] if isinstance(x, dict))
        outputs[p.get("call_id")] = text
    if t == "response_item" and p.get("type") in ("custom_tool_call", "function_call"):
        name, code = p.get("name"), p.get("input") or p.get("arguments") or ""
        tools = sorted(set(re.findall(r"\btools\.(\w+)\s*\(", code)))
        entry = {"at": d.get("timestamp"), "callId": p.get("call_id"), "tool": name, "innerTools": tools, "commands": []}
        if name not in ("exec", "wait") or set(tools) - {"exec_command", "write_stdin"}:
            other_tools.append({"at": d.get("timestamp"), "tool": name, "innerTools": tools, "input": code[:2000]})
        for part in code.split("exec_command(")[1:]:
            c, w = re.search(r"\bcmd:\s*" + JS_STR, part), re.search(r"\bworkdir:\s*" + JS_STR, part)
            cmd = sup["js_string"](c.group(1)) if c else None
            workdir = sup["js_string"](w.group(1)) if w else session.get("cwd")
            item = {"cmd": cmd if cmd is not None else part[:2000], "literal": cmd is not None, "workdir": workdir}
            if cmd is not None:
                flat = re.sub(r"\s+", " ", cmd)
                deny = sup["DENY"].search(flat) or sup["DENY"].search(squash(cmd))
                problem = (f"denied pattern: {deny.group(0)}" if deny else None) \
                    or (None if sup["inside_run"](workdir or "/") else f"working directory outside the run directory: {workdir}")
                for check in (lambda: sup["paths_ok"](flat), lambda: sup["writes_ok"](cmd), lambda: sup["programs_ok"](cmd),
                              lambda: sup["scripts_ok"](flat), lambda: sup["dots_ok"](cmd, workdir or "/")):
                    problem = problem or check()
                item["checks"] = problem or "pass"
                answered = [a for a in approvals if a.get("event") == "approval" and a.get("command")
                            and squash(a["command"]) == squash(cmd)]
                if not answered:  # a by-hand entry logged with a summary of the command: the first one after the call
                    later = [a for a in approvals if a.get("event") == "approval" and a["at"] >= d.get("timestamp", "")[:19] + "Z"]
                    answered = [dict(later[0], matchedBy="time")] if later and later[0]["reason"].startswith("by hand") else []
                item["approval"] = [{k: a[k] for k in ("at", "approved", "reason", "matchedBy") if k in a} for a in answered]
            entry["commands"].append(item)
        calls.append(entry)
    blob = json.dumps(p)
    earlier_mentions += len(EARLIER.findall(blob)) - len([m for m in SEALED.finditer(blob) if EARLIER.search(m.group(0))])
    spans = [m.span() for m in SEALED.finditer(blob)]
    for m in WORD.finditer(blob):
        if not any(a <= m.start() < b for a, b in spans):
            word_mentions.append({"line": n + 1, "type": t, "itemType": p.get("type"), "role": p.get("role"),
                                  "context": blob[max(0, m.start() - 80): m.end() + 80]})
    for m in SEALED.finditer(blob):
        mentions.append({"line": n + 1, "type": t, "itemType": p.get("type"), "role": p.get("role"),
                         "context": blob[max(0, m.start() - 160): m.end() + 160]})

for c in calls:
    out = outputs.get(c["callId"], "")
    c["outputChars"] = len(out)
    c["outputHead"] = out[:120]
cmds = [x for c in calls for x in c["commands"]]
summary = {
    "sessionRecord": {"file": record.name, "bytes": len(raw), "sha256": hashlib.sha256(raw).hexdigest(), "lines": len(lines)},
    "session": dict(session, memoryBlock=memory_block),
    "toolCalls": len(calls),
    "commands": len(cmds),
    "commandsAnsweredBySupervisorLog": sum(1 for x in cmds if x.get("approval")),
    "commandsWithoutLogEntry": [x["cmd"][:300] for x in cmds if not x.get("approval")],
    "commandsFailingV2Checks": [{"cmd": x["cmd"][:300], "checks": x.get("checks"), "approval": x.get("approval")}
                                for x in cmds if x.get("checks") != "pass"],
    "otherTools": other_tools,
    "sealedMentions": len(mentions),
    "earlierReviewerNameMentions": earlier_mentions,
    "otherSealedWordMentions": len(word_mentions),
}
Path(f"{P}/reviews/herdr-commands.json").write_text(json.dumps({"summary": summary, "calls": calls, "sealedMentions": mentions,
                                                                  "otherSealedWordMentions": word_mentions}, indent=1) + "\n")
print(json.dumps(summary, indent=1))
for m in mentions:
    print(m["line"], m["type"], m["itemType"], m["role"], "…" + m["context"].replace("\\n", " ") + "…")
