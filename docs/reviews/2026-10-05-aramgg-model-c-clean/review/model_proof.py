"""Proves which model served a reviewer's codex run, from the run's own stderr, without printing any of the review.

    python model_proof.py REVIEWER_DIR MODEL EFFORT

run-review.sh runs codex with RUST_LOG "codex_otel=info,tungstenite::protocol=trace,tungstenite::protocol::frame=off",
so REVIEWER_DIR/stderr.txt holds codex's telemetry and every websocket message it sent and received. Three levels:
- requested: the session's conversation_starts telemetry event: model, reasoning effort, sandbox, MCP servers;
- sent: every request as it went over the websocket (each frame sent is logged in Rust's Debug form of its bytes; the
  permessage-deflate stream is inflated here): its model and reasoning effort, and that the context codex itself put
  before the prompt (its developer messages) names nothing of the project, no memory and no earlier review;
- served: the server's own response objects as received (response.created, response.in_progress, response.completed,
  response.failed, response.incomplete), each naming the model that served it and the reasoning it applied, with
  any server event type or codex warning of a reroute or a fallback, and the server's error events.
  tungstenite logs every message it receives, the server's keepalive pings too: a ping's payload is a few bytes,
  logged as text or as "Binary Data<length=N>". A received message that is not a JSON object counts as a ping only
  when the client's next pong echoes it (the same length, and the same bytes when it is logged as text); any other is
  unparsed.
It also keeps the account's usage of its rate-limit windows, as the server reported it first and last in the run.
The proof holds ("ok") only when every level says MODEL at EFFORT, at least one response completed, every request sent
is answered by a response object or an error event, no received message is unparsed, codex's own count of completed
responses (its telemetry, errors excluded) is the trace's, no turn failed and nothing signals a reroute or a fallback.
Writes REVIEWER_DIR/init-and-usage.json (those fields and counts only) and prints one line.
"""
import json, re, sys, zlib
from pathlib import Path

d, MODEL, EFFORT = Path(sys.argv[1]), sys.argv[2], sys.argv[3]
field = lambda line, k: (re.search(r'(?<![\w.])' + re.escape(k) + r'=("[^"]*"|\S+)', line) or [None, None])[1]
unq = lambda v: v.strip('"') if isinstance(v, str) else v
RECEIVED = "tungstenite::protocol: Received message "
SENT = re.compile(r'tungstenite::protocol: Sending frame: Frame \{ header: FrameHeader \{ is_final: (\w+), rsv1: (\w+), '
                  r'.*?opcode: ([\w()]+), mask: [^}]*\}, payload: b"(.*)" \}$')
BINARY = re.compile(r"Binary Data<length=(\d+)>")
ESC = {"n": 10, "r": 13, "t": 9, "0": 0, "\\": 92, '"': 34, "'": 39}
PROJECT = re.compile(r"wasfun|mayhem|aramgg|rollout_summar|MEMORY\.md|memories/", re.I)
REROUTE = re.compile(r"rerout|routed to|fallback", re.I)


def unescape(s):
    """Rust's Debug form of a byte string: printable ASCII as is, \\xNN, \\n, \\r, \\t, \\0, \\\\, \\" and \\'."""
    out, i = bytearray(), 0
    while i < len(s):
        if s[i] != "\\":
            out.append(ord(s[i])); i += 1
        elif s[i + 1] == "x":
            out.append(int(s[i + 2:i + 4], 16)); i += 4
        else:
            out.append(ESC[s[i + 1]]); i += 2
    return bytes(out)


def texts(item):
    c = item.get("content")
    return [x.get("text") or "" for x in c if isinstance(x, dict)] if isinstance(c, list) else [str(c or "")]


starts, client_done, client_errors, sent, served, types, faster, signals, errors = [], [], 0, [], {}, set(), set(), [], []
limits = []  # (primary used %, secondary used %, primary reset epoch) as the server reported them
unparsed = undecoded = pings = 0
pings_pending = []  # received messages that are not a JSON object, oldest first: (length, bytes when logged as text)
inflate, partial, project_context, skills = zlib.decompressobj(-15), b"", [], set()
for line in (d / "stderr.txt").read_text(errors="replace").splitlines():
    if RECEIVED in line:
        rest = line.split(RECEIVED, 1)[1]
        try:
            o = json.loads(rest)
        except ValueError:
            o = None
        if not isinstance(o, dict):  # a ping, if the client's next pong echoes it
            b = BINARY.fullmatch(rest)
            pings_pending.append((int(b.group(1)), None) if b else (len(rest.encode()), rest.encode()))
            continue
        t = str(o.get("type"))
        types.add(t)
        r = o.get("response")
        if isinstance(r, dict):
            served.setdefault(r.get("id"), []).append({"type": t, "model": r.get("model"),
                                                       "effort": (r.get("reasoning") or {}).get("effort"), "status": r.get("status")})
        if t == "error":
            errors.append(str((o.get("error") or {}).get("type")))
            h = o.get("headers") or {}
            if "X-Codex-Primary-Used-Percent" in h:
                limits.append((h["X-Codex-Primary-Used-Percent"], h.get("X-Codex-Secondary-Used-Percent"), h.get("X-Codex-Primary-Reset-At")))
        if t == "codex.rate_limits":
            rl = o.get("rate_limits") or {}
            pr, se = rl.get("primary") or {}, rl.get("secondary") or {}
            limits.append((pr.get("used_percent"), se.get("used_percent"), pr.get("reset_at")))
        if t == "codex.response.metadata" and isinstance(o.get("headers"), dict):
            faster |= {v for k, v in o["headers"].items() if k.endswith("faster-model")}
        if REROUTE.search(t):
            signals.append(f"server event {t}")
        continue
    m = SENT.search(line)
    if m:
        final, rsv1, opcode, lit = m.groups()
        if opcode == "Control(Pong)":  # answers the oldest unanswered ping, echoing its payload
            echo = unescape(lit)
            n, payload = pings_pending.pop(0) if pings_pending else (None, None)
            if n == len(echo) and payload in (None, echo):
                pings += 1
            else:
                unparsed += 1
            continue
        if not opcode.startswith("Data"):
            continue  # ping, close: control frames, never compressed
        partial += unescape(lit)
        if final != "true":
            continue
        data = None
        for fresh in (False, True):  # a new connection starts a new compression context
            if fresh:
                inflate = zlib.decompressobj(-15)
            try:
                data = inflate.decompress(partial + b"\x00\x00\xff\xff") if rsv1 == "true" else partial
                break
            except zlib.error:
                data = None
        partial = b""
        try:
            req = json.loads(data)
        except (TypeError, ValueError):
            undecoded += 1
            continue
        if req.get("type") != "response.create":
            continue
        sent.append({"model": req.get("model"), "effort": (req.get("reasoning") or {}).get("effort")})
        for it in req.get("input") or []:
            if it.get("role") == "developer":
                for x in texts(it):
                    project_context += sorted({w.lower() for w in PROJECT.findall(x)})
                    skills |= set(re.findall(r"^- ([\w-]+): ", x, re.M)) if x.startswith("<skills_instructions>") else set()
        continue
    if "codex_otel.log_only" in line:  # each event is logged twice (log_only, trace_safe); count one
        if 'event.name="codex.conversation_starts"' in line:
            starts.append({k: unq(field(line, k)) for k in ("model", "slug", "reasoning_effort", "approval_policy", "sandbox_policy",
                                                             "mcp_servers", "provider_name", "originator", "app.version")})
        elif 'event.name="codex.sse_event"' in line and "event.kind=response.completed" in line:
            if field(line, "error.message") is None:
                client_done.append(unq(field(line, "model")))
            else:
                client_errors += 1
        continue
    if (" WARN " in line or " ERROR " in line) and REROUTE.search(line):
        signals.append(line[:200])
unparsed += len(pings_pending)  # never echoed: not a ping
events =[json.loads(l) for l in (d / "events.jsonl").read_text().splitlines() if l.startswith("{")]
turns = [e for e in events if e.get("type") == "turn.completed"]
objs = [o for v in served.values() for o in v]
completed = [k for k, v in served.items() if any(o["type"] == "response.completed" for o in v)]
doc = {
    "requested": {"conversationStarts": starts},
    "sent": {"requests": len(sent), "models": sorted({s["model"] for s in sent if s["model"]}),
             "efforts": sorted({s["effort"] for s in sent if s["effort"]}), "withoutModelOrEffort": sum(not (s["model"] and s["effort"]) for s in sent),
             "undecodedMessages": undecoded, "developerContextNamesProject": sorted(set(project_context)), "skillsListed": sorted(skills)},
    "served": {"responses": len(served), "completedResponses": len(completed), "objects": len(objs),
               "byType": {t: sum(o["type"] == t for o in objs) for t in sorted({o["type"] for o in objs})},
               "models": sorted({o["model"] for o in objs if o["model"]}), "efforts": sorted({o["effort"] for o in objs if o["effort"]}),
               "withoutModelOrEffort": sum(not (o["model"] and o["effort"]) for o in objs),
               "statuses": sorted({str(o["status"]) for o in objs}), "errorEvents": len(errors), "errorTypes": sorted(set(errors)),
               "pingsAnswered": pings, "unparsedMessages": unparsed},
    "client": {"responsesCompleted": len(client_done), "models": sorted({m for m in client_done if m}), "responsesErrored": client_errors},
    "serverEventTypes": sorted(types), "safetyBufferingFasterModelsOffered": sorted(faster),
    "rerouteOrFallbackSignals": signals,
    "errorItems": sum(1 for e in events if (e.get("item") or {}).get("type") == "error"),
    "turnsCompleted": len(turns), "turnsFailed": sum(e.get("type") == "turn.failed" for e in events),
    "usage": [t.get("usage") for t in turns],
    "rateLimits": {k: dict(zip(("primaryUsedPercent", "secondaryUsedPercent", "primaryResetAt"), x))
                   for k, x in (("first", limits[0]), ("last", limits[-1]))} if limits else {}}
s, v, c = doc["sent"], doc["served"], doc["client"]
doc["modelProof"] = {
    "requestedModels": sorted({x["model"] for x in starts}), "requestedEfforts": sorted({x["reasoning_effort"] for x in starts}),
    "sentModels": s["models"], "sentEfforts": s["efforts"], "servedModels": v["models"], "servedEfforts": v["efforts"],
    "fallback": signals or "none",
    "ok": bool(starts) and all((x["model"], x["slug"], x["reasoning_effort"], x["sandbox_policy"], x["mcp_servers"])
                               == (MODEL, MODEL, EFFORT, "workspace-write", "") for x in starts)
          and s["requests"] >= 1 and s["models"] == [MODEL] and s["efforts"] == [EFFORT] and not s["withoutModelOrEffort"]
          and not s["undecodedMessages"] and not s["developerContextNamesProject"]
          and v["completedResponses"] >= 1 and v["models"] == [MODEL] and v["efforts"] == [EFFORT] and not v["withoutModelOrEffort"]
          and not v["unparsedMessages"] and v["responses"] + v["errorEvents"] >= s["requests"]
          and v["completedResponses"] == c["responsesCompleted"] and c["models"] == [MODEL]
          and doc["turnsCompleted"] >= 1 and not doc["turnsFailed"] and not signals}
(d / "init-and-usage.json").write_text(json.dumps(doc, indent=1) + "\n")
p = doc["modelProof"]
print(f"model proof ok={p['ok']}: requested {p['requestedModels']}/{p['requestedEfforts']}, sent {s['requests']} requests "
      f"{p['sentModels']}/{p['sentEfforts']}, served {v['responses']} responses ({v['completedResponses']} completed, "
      f"{v['errorEvents']} error events {v['errorTypes']}, {v['pingsAnswered']} pings answered, {v['unparsedMessages']} "
      f"unparsed) {p['servedModels']}/{p['servedEfforts']}, client completed "
      f"{c['responsesCompleted']}, turns {doc['turnsCompleted']} completed {doc['turnsFailed']} failed, fallback {p['fallback']}")
