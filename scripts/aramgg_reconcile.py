#!/usr/bin/env python3
"""Reconcile the ARAMGG production-proof reviews deterministically.

`freeze` hashes the verifier bundle, the candidate and the raw archive into one
digest; both reviewers review that frozen bundle and name its digest.
`reconcile` re-hashes it (nothing may change after the freeze), reads each
review's structured block, compares the reviews question by question, applies
the final gate to the verifier's evidence and writes reconciliation.json. The
approval record `fetch_aramgg_stats.py --promote-candidate` requires is written
only when the verifier, Astra High, Herdr and the reconciliation are all PASS
with no confirmed blocker and no validator error.

Neither review defers to the other. A blocker both reviewers raise on the same
question is confirmed; a blocker only one raises is confirmed or rejected by a
recorded mechanical reproduction with its evidence (`confirmed` / `rejected`),
never by the other's opinion; `residual` or no reproduction leaves it
unresolved (NEEDS_REVIEW). A reviewer's FAIL is never turned into a PASS here.

Exit codes: 0 PASS, 1 FAIL, 2 NEEDS_REVIEW.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from pathlib import Path

PASS, FAIL, NEEDS_REVIEW = "PASS", "FAIL", "NEEDS_REVIEW"
VERDICTS = (PASS, FAIL, NEEDS_REVIEW)
EXIT = {PASS: 0, FAIL: 1, NEEDS_REVIEW: 2}
STATUSES = ("ok", "risk", "blocker")
QUESTIONS = tuple(f"Q{n}" for n in range(1, 21))
HUNT = tuple(f"H{n}" for n in range(1, 11))  # Herdr's own hunt list
REVIEWERS = {"astraHigh": QUESTIONS, "herdr": QUESTIONS + HUNT}
REPRODUCTION_RESULTS = ("confirmed", "rejected", "residual")  # the brief's dispositions


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def tree(root: Path, label: str) -> dict[str, str]:
    return {f"{label}/{p.relative_to(root).as_posix()}": sha256(p) for p in sorted(root.rglob("*")) if p.is_file()}


def freeze(bundle: Path, candidate: Path, archive: Path) -> dict:
    files = {**tree(bundle, "bundle"), **tree(candidate, "candidate"), **tree(archive, "archive")}
    return {"digest": hashlib.sha256(json.dumps(files, sort_keys=True).encode()).hexdigest(), "files": files}


def parse_review(text: str) -> tuple[dict | None, list[str], str | None]:
    """The review's last ```json block, its VERDICT lines, and why it cannot be read."""
    blocks = re.findall(r"```json[ \t]*\n(.*?)\n```", text, re.S)
    lines = re.findall(r"^\**VERDICT:?\**:?\s*\**(PASS|FAIL|NEEDS_REVIEW)\b", text, re.M)
    if not blocks:
        return None, lines, "no ```json block"
    try:
        review = json.loads(blocks[-1])
    except ValueError as exc:
        return None, lines, f"the json block does not parse: {exc}"
    return (review, lines, None) if isinstance(review, dict) else (None, lines, "the json block is not an object")


def review_problems(name: str, review: dict | None, lines: list[str], unreadable: str | None, digest: str) -> list[str]:
    if review is None:
        return [f"{name}: {unreadable}"]
    problems = []
    verdict = review.get("verdict")
    if verdict not in VERDICTS:
        problems.append(f"{name}: verdict {verdict!r}")
    if not lines or set(lines) != {verdict}:
        problems.append(f"{name}: VERDICT line(s) {lines} do not match the json verdict {verdict!r}")
    if review.get("bundleDigest") != digest:
        problems.append(f"{name}: reviewed bundle {review.get('bundleDigest')!r}, not the frozen {digest}")
    answers = review.get("answers") if isinstance(review.get("answers"), dict) else {}
    unanswered = [q for q in REVIEWERS[name] if not isinstance(answers.get(q), dict) or answers[q].get("status") not in STATUSES]
    if unanswered:
        problems.append(f"{name}: unanswered {unanswered}")
    blockers = review.get("confirmedBlockers")
    if not isinstance(blockers, list) or not all(isinstance(b, dict) for b in blockers):
        return problems + [f"{name}: confirmedBlockers is not a list of objects"]
    ids = [b.get("id") for b in blockers]
    if len(set(ids)) != len(ids) or not all(isinstance(i, str) and i for i in ids):
        problems.append(f"{name}: blocker ids {ids} are not unique names")
    blocker_refs = {q for q in REVIEWERS[name] if isinstance(answers.get(q), dict) and answers[q].get("status") == "blocker"}
    cited = set()
    for b in blockers:
        refs = b.get("refs")
        if not isinstance(refs, list) or not refs or not set(refs) <= blocker_refs:
            problems.append(f"{name}: blocker {b.get('id')!r} cites {refs}, not questions it answered as blockers")
        else:
            cited |= set(refs)
    if blocker_refs - cited:
        problems.append(f"{name}: blocker answers {sorted(blocker_refs - cited)} have no confirmed blocker")
    if verdict == PASS and blocker_refs:
        problems.append(f"{name}: PASS with blockers {sorted(blocker_refs)}")
    if verdict == FAIL and not blocker_refs:
        problems.append(f"{name}: FAIL names no blocker")
    return problems


def final_gate(evidence: dict, expected: int) -> dict[str, bool]:
    """The run's final gate, read from the verifier's structured evidence (never from prose)."""
    checks = evidence.get("checks") or {}

    def get(check: str, key: str):
        return (checks.get(check) or {}).get(key)

    return {
        "verifier PASS": evidence.get("verdict") == PASS,
        f"{expected} production champions": get("roster", "roster") == expected and get("roster", "expected") == expected,
        f"{expected} mapped": get("roster", "mapped") == expected,
        "0 missing": get("roster", "missing") == [],
        "0 duplicate champion ids": get("roster", "duplicates") == [],
        "0 duplicate pairs": get("pair-accounting", "duplicatePairs") == [],
        "0 unreviewed identities": get("identities", "unreviewed") == [] and get("identities", "unjustified") == [],
        "0 partial triplets": get("triplets", "partialTriplets") == [],
        "0 measured zero-game rows": get("zero-games", "zeroGameRowsInCandidate") == []
        and get("zero-games", "zeroGameGlobalRows") == [],
        "0 arithmetic mismatches": get("triplets", "arithmeticMismatchCount") == 0
        and get("triplets", "candidateMismatches") == [] and get("triplets", "countsOutOfRange") == [],
        "0 validator errors": get("feed-validator", "errors") == [],
        "semantics champion-specific": get("semantics", "semanticsStatus") == "champion-specific"
        and get("semantics", "status") == PASS,
        "one release": get("same-release", "status") == PASS,
        "one provider": get("provenance", "status") == PASS and get("legacy-leakage", "status") == PASS,
    }


def reconcile(frozen: dict, bundle: Path, candidate: Path, archive: Path, astra_text: str, herdr_text: str, *,
              herdr_prompt: str | None, reproductions: dict, expected: int) -> tuple[str, dict, dict | None]:
    integrity = []
    now = freeze(bundle, candidate, archive)
    if now["files"] != frozen.get("files") or now["digest"] != frozen.get("digest"):
        changed = sorted(set(now["files"].items()) ^ set((frozen.get("files") or {}).items()))
        integrity.append(f"the bundle changed after the freeze: {sorted({n for n, _ in changed})[:8]}")
    digest = frozen.get("digest")

    # Herdr's first pass is blind to Astra High: its recorded prompt never names Astra at all
    blind = herdr_prompt is not None and not re.search(r"astra", herdr_prompt, re.I)
    if herdr_prompt is None:
        integrity.append("Herdr's prompt was not recorded: its blindness to Astra High cannot be shown")
    elif not blind:
        integrity.append("Herdr's prompt names Astra High")

    reviews, invalid = {}, []
    for name, text in (("astraHigh", astra_text), ("herdr", herdr_text)):
        review, lines, unreadable = parse_review(text)
        invalid += review_problems(name, review, lines, unreadable, digest)
        reviews[name] = review or {}
    verdicts = {name: r.get("verdict") for name, r in reviews.items()}
    status = {name: {q: ((r.get("answers") or {}).get(q) or {}).get("status") for q in REVIEWERS[name]}
              for name, r in reviews.items()}

    agreed = {q: status["astraHigh"][q] for q in QUESTIONS if status["astraHigh"][q] == status["herdr"][q]}
    contradictions = [{"ref": q, "astraHigh": status["astraHigh"][q], "herdr": status["herdr"][q]}
                      for q in QUESTIONS if {status["astraHigh"][q], status["herdr"][q]} == {"ok", "blocker"}]
    only = {name: [{"ref": q, "status": s, "other": status[other].get(q)}
                   for q, s in status[name].items() if s in ("risk", "blocker") and status[other].get(q) != s]
            for name, other in (("astraHigh", "herdr"), ("herdr", "astraHigh"))}

    confirmed, rejected, unresolved = [], [], []
    disposition: dict[tuple[str, tuple], str] = {}
    for q in QUESTIONS:
        if status["astraHigh"][q] == status["herdr"][q] == "blocker":
            confirmed.append({"how": "both reviewers", "refs": [q], "claims": {
                name: [b.get("claim") for b in r.get("confirmedBlockers") or [] if q in (b.get("refs") or [])]
                for name, r in reviews.items()}})
    for name, other in (("astraHigh", "herdr"), ("herdr", "astraHigh")):
        for b in reviews[name].get("confirmedBlockers") or []:
            refs = b.get("refs") or []
            if refs and all(status[other].get(q) == "blocker" for q in refs):
                continue  # both reviewers: confirmed above
            key = f"{name}:{b.get('id')}"
            repro = reproductions.get(key)
            entry = {"reviewer": name, "id": b.get("id"), "refs": refs, "claim": b.get("claim"), "reproduction": repro}
            result = repro.get("result") if isinstance(repro, dict) and repro.get("command") and repro.get("evidence") else None
            disposition[(name, tuple(refs))] = result if result in REPRODUCTION_RESULTS else "unresolved"
            if result == "confirmed":
                confirmed.append({**entry, "how": "mechanical reproduction"})
            elif result == "rejected":
                rejected.append(entry)
            else:  # residual, or no reproduction with evidence: not mechanically resolved
                unresolved.append(entry)
    for name in only:
        for item in only[name]:
            item["disposition"] = "residual" if item["status"] == "risk" else next(
                (d for (who, refs), d in disposition.items() if who == name and item["ref"] in refs), "unresolved")

    evidence = json.loads((bundle / "evidence.json").read_text(encoding="utf-8"))
    gate = final_gate(evidence, expected)
    validator_errors = len(((evidence.get("checks") or {}).get("feed-validator") or {}).get("errors") or [])
    gate_failures = [k for k, ok in gate.items() if not ok]

    failures = integrity + ([f"{len(confirmed)} confirmed blockers"] if confirmed else []) \
        + ([f"final gate: {gate_failures}"] if gate_failures else [])
    open_items = invalid + [f"{e['reviewer']}:{e['id']} is not mechanically resolved" for e in unresolved] \
        + [f"{name} is {v}" for name, v in verdicts.items() if v != PASS]
    verdict = FAIL if failures else NEEDS_REVIEW if open_items else PASS
    reasons = failures + open_items

    report = {
        "verdict": verdict, "reasons": reasons, "freezeDigest": digest,
        "verdicts": {"verifier": evidence.get("verdict"), **verdicts, "reconciliation": verdict},
        "reviews": {"astraHigh": hashlib.sha256(astra_text.encode()).hexdigest(),
                    "herdr": hashlib.sha256(herdr_text.encode()).hexdigest()},
        "herdrBlind": blind, "invalidReviews": invalid,
        "agreed": agreed, "astraOnly": only["astraHigh"], "herdrOnly": only["herdr"], "contradictions": contradictions,
        "confirmedBlockers": confirmed, "rejected": rejected, "unresolved": unresolved,
        "finalGate": gate, "validatorErrors": validator_errors,
    }
    approval = None
    if verdict == PASS:
        files = {n.removeprefix("candidate/"): h for n, h in frozen["files"].items() if n.startswith("candidate/")}
        approval = {"verdicts": report["verdicts"], "confirmedBlockers": 0, "validatorErrors": validator_errors,
                    "files": files, "freezeDigest": digest, "reviews": report["reviews"], "finalGate": gate}
    return verdict, report, approval


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    sub = parser.add_subparsers(dest="command", required=True)
    f = sub.add_parser("freeze", help="hash the bundle, the candidate and the archive into one digest")
    r = sub.add_parser("reconcile", help="reconcile both reviews against the frozen bundle")
    for p in (f, r):
        p.add_argument("--bundle", type=Path, required=True)
        p.add_argument("--candidate", type=Path, required=True)
        p.add_argument("--archive", type=Path, required=True)
    f.add_argument("--out", type=Path, required=True)
    r.add_argument("--freeze", type=Path, required=True)
    r.add_argument("--astra", type=Path, required=True)
    r.add_argument("--herdr", type=Path, required=True)
    r.add_argument("--herdr-prompt", type=Path, default=None)
    r.add_argument("--reproductions", type=Path, default=None)
    r.add_argument("--expect-champions", type=int, default=173)
    r.add_argument("--out", type=Path, required=True)
    args = parser.parse_args(argv)
    if args.command == "freeze":
        doc = freeze(args.bundle, args.candidate, args.archive)
        args.out.write_text(json.dumps(doc, indent=2, sort_keys=True) + "\n", encoding="utf-8")
        print(f"frozen {len(doc['files'])} files: {doc['digest']}")
        return 0
    verdict, report, approval = reconcile(
        json.loads(args.freeze.read_text(encoding="utf-8")), args.bundle, args.candidate, args.archive,
        args.astra.read_text(encoding="utf-8"), args.herdr.read_text(encoding="utf-8"),
        herdr_prompt=args.herdr_prompt.read_text(encoding="utf-8") if args.herdr_prompt else None,
        reproductions=json.loads(args.reproductions.read_text(encoding="utf-8")) if args.reproductions else {},
        expected=args.expect_champions)
    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / "reconciliation.json").write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    if approval is not None:
        (args.out / "approval.json").write_text(json.dumps(approval, indent=2) + "\n", encoding="utf-8")
    for reason in report["reasons"]:
        print(f"- {reason}")
    print(f"VERDICT: {verdict}")
    return EXIT[verdict]


if __name__ == "__main__":
    sys.exit(main())
