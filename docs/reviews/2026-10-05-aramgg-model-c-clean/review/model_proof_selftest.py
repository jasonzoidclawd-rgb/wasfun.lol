"""Self-test of model_proof.py on synthetic codex traces, in the log formats codex 0.160.0 writes.

    python model_proof_selftest.py

The regressions: a run long enough to receive the server's keepalive pings, each echoed by the client's next pong, is
proven (the first round's reviewer A received 20 such pings in 7 minutes: 17 logged as "Binary Data<length=4>", 3 as
text, and the proof counted them as unparsed); so is one whose ping payload happens to parse as JSON. The adversarial
neighbours: a received message that is not a JSON object and that no pong echoes (by length, and by bytes when logged as
text), a truncated response object, a pong with no ping, and a response object of another model each fail the proof.
Prints one line per case and exits 1 unless every case ends as expected.
"""
import json, subprocess, sys, tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
MODEL, EFFORT, TS = "gpt-6-astra", "medium", "2026-10-05T00:00:00.000000Z"
ESC = {10: "\\n", 13: "\\r", 9: "\\t", 0: "\\0", 92: "\\\\", 34: '\\"'}


def frame(opcode, payload):  # a frame codex sends, as tungstenite logs it: the payload in Rust's Debug form
    lit = "".join(ESC.get(x) or (chr(x) if 32 <= x < 127 else f"\\x{x:02x}") for x in payload)
    return (f"{TS} TRACE tungstenite::protocol: Sending frame: Frame {{ header: FrameHeader {{ is_final: true, rsv1: false, "
            f"rsv2: false, rsv3: false, opcode: {opcode}, mask: Some([1, 2, 3, 4]) }}, payload: b\"{lit}\" }}")


def received(text):
    return f"{TS} TRACE tungstenite::protocol: Received message {text}"


def response(kind, model=MODEL, status="completed"):
    return received(json.dumps({"type": kind, "response": {"id": "resp_1", "model": model, "reasoning": {"effort": EFFORT},
                                                           "status": status}}, separators=(",", ":")))


START = (f'{TS}  INFO codex_otel.log_only: event.name="codex.conversation_starts" provider_name=OpenAI '
         f'reasoning_effort="{EFFORT}" approval_policy=never sandbox_policy=workspace-write mcp_servers="" '
         f'app.version=0.160.0 originator=codex_exec model={MODEL} slug={MODEL}')
REQUEST = frame("Data(Text)", json.dumps({"type": "response.create", "model": MODEL, "reasoning": {"effort": EFFORT},
                                          "input": []}).encode())
DONE = f'{TS}  INFO codex_otel.log_only: event.name="codex.sse_event" event.kind=response.completed model={MODEL} slug={MODEL}'
EVENTS = [{"type": "thread.started", "thread_id": "t"}, {"type": "turn.started"},
          {"type": "turn.completed", "usage": {"input_tokens": 1, "output_tokens": 1}}]
PING = b"\x9a\x01\xff\x10"  # not UTF-8: logged as Binary Data<length=4>
TRUNCATED = '{"type":"response.completed","response":{"model":"gpt-6-luna"'
CASES = [  # name, lines received or sent between the request and its response, then: ok, pings answered, unparsed
    ("regression: no ping", [], True, 0, 0),
    ("regression: a binary and a text ping, each echoed by the next pong",
     [received("Binary Data<length=4>"), frame("Control(Pong)", PING), received("a1b2"), frame("Control(Pong)", b"a1b2")],
     True, 2, 0),
    ("regression: a ping whose payload parses as JSON", [received("1234"), frame("Control(Pong)", b"1234")], True, 1, 0),
    ("adversarial: a binary message no pong echoes", [received("Binary Data<length=4>")], False, 0, 1),
    ("adversarial: a JSON array no pong echoes", [received("[1,2]")], False, 0, 1),
    ("adversarial: a truncated response object of another model", [received(TRUNCATED)], False, 0, 1),
    ("adversarial: a truncated response object, then a ping and its pong",
     [received(TRUNCATED), received("Binary Data<length=4>"), frame("Control(Pong)", PING)], False, 0, 2),
    ("adversarial: a text ping the pong does not echo byte for byte", [received("abcd"), frame("Control(Pong)", b"abce")],
     False, 0, 1),
    ("adversarial: a binary ping the pong does not echo in length",
     [received("Binary Data<length=4>"), frame("Control(Pong)", PING + b"\x00")], False, 0, 1),
    ("adversarial: a pong with no ping", [frame("Control(Pong)", PING)], False, 0, 1),
    ("adversarial: a response object of another model", [response("response.completed", model="gpt-6-luna")], False, 0, 0),
]
failed = 0
with tempfile.TemporaryDirectory() as tmp:
    for i, (name, lines, ok, pings, unparsed) in enumerate(CASES):
        d = Path(tmp) / str(i)
        d.mkdir()
        trace = [START, REQUEST, *lines, response("response.created", status="in_progress"), response("response.completed"), DONE]
        (d / "stderr.txt").write_text("\n".join(trace) + "\n")
        (d / "events.jsonl").write_text("".join(json.dumps(e) + "\n" for e in EVENTS))
        r = subprocess.run([sys.executable, "-B", str(HERE / "model_proof.py"), str(d), MODEL, EFFORT], capture_output=True, text=True)
        u = json.loads((d / "init-and-usage.json").read_text()) if r.returncode == 0 else None
        got = u and (u["modelProof"]["ok"], u["served"]["pingsAnswered"], u["served"]["unparsedMessages"])
        good = got == (ok, pings, unparsed)
        failed += not good
        print(f"{'ok  ' if good else 'FAIL'} {name}: ok, pings, unparsed = {got or r.stderr.strip()[-200:]} (want {(ok, pings, unparsed)})")
print(f"MODEL-PROOF-SELFTEST {'PASS' if not failed else 'FAIL'} ({len(CASES) - failed}/{len(CASES)} cases as expected)")
sys.exit(1 if failed else 0)
