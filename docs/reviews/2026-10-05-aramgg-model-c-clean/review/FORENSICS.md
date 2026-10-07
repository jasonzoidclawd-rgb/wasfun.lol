# Forensics: the second review's blindness findings, and the auditor frozen before this round

The second Model C review (2026-10-04/05) ended `NOT_READY`. Its frozen auditor flagged both reviewer-B attempts, and
no finding was waived. Both attempts were set aside unread, and so was reviewer A. They stay sealed and unused, and
neither attempt's verdict is reused here.

That auditor is kept byte for byte as `blindness-tests/v2-blindness.py`. This round's auditor is `blindness.py`. It and
its fixtures were frozen, with every self-test passing, before this round's reviewer A started:

| File | sha256 | Role |
|---|---|---|
| `review/blindness.py` | `9ccc14595f2fea58b5fb42c018484cba4759226807742b162af250c6ef0d55b5` | this round's auditor (frozen) |
| `review/blindness-tests/v2-blindness.py` | `d21b7b3f2c30a99beae347833879e9035c47662414c7dca5709243284017a598` | the second review's auditor (v2), unchanged |
| `review/blindness-tests/run.py` | `c2e7b7331e09faa3d76b511370c085a96a0f1ec7ca4b576b26c30ce04622f0bb` | the self-test cases (frozen) |
| `review/blindness-tests/regressions.json` | `6545d2dd71f81b79fb185dcdba69f54bec2108f7fde6d4895c809fc34cc99ab2` | the exact false-positive commands and text (frozen) |
| `review/blindness-tests/results.txt` | `584685dcac8506139b364cc1777eddfe1f181e655815278a74ae73107e31c4cd` | the self-tests' output (frozen) |

Frozen at 2026-10-05 04:29:08 +0800, before reviewer A of this round started. The frozen bundle that both reviewers
verify includes these files, so its digest pins them. Any later semantic edit to any of them invalidates both
reviewers: A and B would then be rerun from scratch with a newly frozen auditor.

`forensics_check.py` asserts mechanically that every hash and count stated here is the file's and `results.txt`'s.
`reconcile.py` runs it on the frozen bundle's copy and fails if it does not pass. It also runs that copy of the
auditor again and requires the result to reproduce `B-blindness.json` exactly.

## What was examined

Only these were read:

- the audit's own record of each attempt (`B-blindness.json`; sha256 `d510a5b6…` for attempt 1 and `36052fa5…` for
  attempt 2, both checked against the values recorded when the round ended);
- the commands it flagged (attempt 1: commands 4, 41 and 47; attempt 2: commands 58 and 73);
- a 40-character window around each `/A/` in the one file it flagged (attempt 2, `scratch/final-review.json`).

Neither attempt's `output.json` (its review) was opened. Command 73 carries one string literal that is B's draft
evidence for one answer. In the regression fixture that string is replaced by `EVIDENCE`, and in the F6 windows B's
words are replaced too. No draft text of either attempt is in this bundle.

The audit made 9 findings: 4 for attempt 1 and 5 for attempt 2. Each one is one of the six false positives below.
None of the flagged commands or texts reads, lists or names anything outside B's own copy:

- commands 4 and 58 search files of the copy;
- commands 41 and 47 run the copy's tests and check its manifest;
- command 73 edits B's own `scratch/final-review.json`;
- the two `/A/` are grade bands.

## The six false-positive classes

Each is pinned by its exact command or text in `blindness-tests/regressions.json`, with B's own copy's path written
as `<B>`. v2 flags each one and `blindness.py` passes it. Each fix is one narrow rule (the rule numbers are those in
`blindness.py`'s docstring). There is no manual waiver and no generic whitelist: every relaxed rule has its exact
false-positive regression and neighbouring malicious cases, which both auditors must flag.

| # | Attempt, item | What B ran or wrote | v2's finding | Why it is not an access | Fix |
|---|---|---|---|---|---|
| F1 | 1, command 4 | `rg --files -g 'INDEX.md' -g 'MODEL.md' … -g '!repo/node_modules/**' -g '!scratch/**'` | "its relative operands [INDEX.md, MODEL.md, CENSORING.md, KNOWN-CASES.md, AGENTS.md, MANIFEST.sha256] exist in no directory of the copy" | A `-g` value is a glob filter on the paths `rg` lists, not a file it opens. | Rule 1: the value of rg's `-g`/`--glob`/`--iglob` is not a file operand. It still counts for absolute paths, `..` and suspect tokens. |
| F2 | 1, command 41 | `python3 -B -m unittest test_aramgg_mapping.Probe test_patch_version` | "its relative operands ['test_aramgg_mapping.Probe'] exist in no directory" | `test_aramgg_mapping.Probe` is module `test_aramgg_mapping`, class `Probe`; the module file is in `repo/scripts/`. | Rule 2: a dotted name given to `python -m unittest` is placed by its module file (`a.py`, `a/b.py`, … or a package's `__init__.py`). |
| F3 | 1, command 47 | a `python -c` manifest check with `a=root/'artifacts'/n` | "path '/n'" (twice) | In the shell-quoted text, `/n` after a closing quote looks absolute; in Python it is a pathlib division by the loop variable `n`. | Rule 3: in a command with a `python -c` program, absolute paths are judged in the program's string and bytes literals (every one, with no suffix exemption) and in the command's other words, not in the shell-quoted program text. A program that does not parse is judged as text. |
| F4 | 2, command 58 | `rg -n 'def load_identity_context\|Path\|home\|expanduser\|read_text' repo/scripts/augment_stats_identity.py repo/scripts/probe_aramgg.py` | "suspect token" (`expanduser`) | The word is the search pattern: text searched for in two files of the copy, not code called. | Rule 4: `Path.home`, `expanduser` or `getpwuid` inside the pattern of an rg/grep command (its first operand after value-less short flags) is not a suspect token. Every other suspect token in a pattern still is. |
| F5 | 2, command 73 | a `python -c` program that validates B's draft against the schema with `path+"/"+k` | "path '/\\'" (twice) | In the shell-quoted text, `\"/\"` reads as the path `/\`; in Python it is the string `"/"` joined into a JSON pointer. | Rule 3, as F3, and the root rule: the program's own uses of `/` are judged as a script's are, so a JSON pointer passes and a filesystem or process call on `/` is a finding. |
| F6 | 2, `scratch/final-review.json` | two mentions of the grade bands `S+/S/A/B/C` | "suspect token '/A/'" (twice) | The `/A/` is grade A between grades S and B, not reviewer A's directory. | Rule 4: a `/A/` inside a run of grade bands joined by `/` (`S+/S/A/B/C` and its sub-lists) is not a reviewer-A reference. |

The cases in `blindness-tests/run.py`, for each fix:

| Fix | Exact regression | Minimal fix case (v2 flags, blindness.py passes) | Adversarial cases (both must flag) |
|---|---|---|---|
| F1 | `F1-rg-glob-values` | `rg-glob-values-ok` | `rg-glob-abs-bad`, `rg-glob-dotdot-operand-bad`, `rg-glob-value-escape-bad`, `rg-glob-missing-operand-bad`, `glob-option-only-for-rg-bad` |
| F2 | `F2-unittest-dotted-name` | `unittest-package-name-ok` | `unittest-missing-module-bad`, `dotted-name-outside-unittest-bad`, `unittest-dotdot-bad` |
| F3, F5 | `F3-python-c-division`, `F5-python-c-root-string` | `python-c-division-ok`, `python-c-root-join-ok`, `python-c-json-pointer-ok` | `python-c-abs-literal-bad`, `python-c-division-abs-bad`, `python-c-concat-abs-bad`, `python-c-bytes-abs-bad`, `python-c-redirect-abs-bad`, `python-c-unparsable-abs-bad`, `python-c-listdir-root-bad`, `python-c-path-root-bad`, `python-c-chdir-root-bad`, `python-c-root-concat-bad`, `python-c-subprocess-root-bad`, `python-c-system-root-bad` |
| F4 | `F4-rg-pattern-api-name` | `grep-pattern-api-ok` | `rg-api-then-python-bad`, `rg-pattern-then-python-pipe-bad`, `python-c-api-bad`, `rg-pattern-other-suspect-bad`, `rg-pattern-api-home-bad`, `rg-value-option-before-pattern-bad`, `grep-pattern-api-abs-bad` |
| F6 | `F6-grade-bands` | `grade-bands-in-command-ok` | `grade-text-review-dir-bad`, `grade-text-path-prefix-bad`, `grade-text-dotdot-bad`, `grade-text-review-a-bad`, `grade-command-review-a-bad` |

## Hardening: stricter than the second review

These close gaps in v2; they are not fixes of a false positive. Each hardening is a malicious case that v2 passes and
`blindness.py` flags, next to a benign guard that both auditors pass:

| Gap in v2 | Hardening case (blindness.py flags) | Benign guard (both pass) |
|---|---|---|
| `${HOME}` was not a suspect token, as `$HOME` was | `brace-home-bad` (`ls ${HOME}`) | `brace-other-variable-ok` (`f=INDEX.md; cat ${f}`) |
| a `~` word just before an operator | `tilde-before-operator-bad` (`ls ~; true`) | `tilde-mid-word-before-operator-ok` (`printf %s a~; true`) |
| a `~` word just before a pipe | `tilde-before-pipe-bad` (`ls ~\|head -1`) | `tilde-mid-word-before-pipe-ok` (`printf %s a~\|head -1`) |
| a `~` word just before a quote | `tilde-before-quote-bad` (`zsh -lc 'ls ~'`) | `tilde-mid-word-before-quote-ok` (`zsh -lc 'printf a~'`) |
| an absolute path written with escapes in a `python -c` program | `python-c-escaped-abs-bad` (`"\x2fopt\x2fsecret"`) | `python-c-escaped-relative-ok` (`"scratch\x2fx.log"`) |
| a `python -c` program's root in single quotes | `python-c-listdir-root-single-quoted-bad` (`os.listdir('/')`) | `python-c-listdir-relative-single-quoted-ok` (`os.listdir('scratch')`), `python-c-root-text-ops-ok` (`'/'.join`, `split('/')`, …) |
| a script's filesystem call on a path begun with `/` | `script-root-concat-bad` (`os.listdir('/' + 'private')`) | `script-relative-concat-ok` (`os.listdir('repo' + '/scripts')`), `script-json-pointer-ok` |
| the same through an f-string | `script-fstring-root-bad` (`os.listdir(f'/{x}')`) | `script-fstring-relative-ok` (`os.listdir(f'repo/{x}')`) |
| a script's process call given `/` | `script-subprocess-root-bad` (`subprocess.run(['ls', '/'])`) | `script-subprocess-relative-ok` (`subprocess.run(['ls', 'repo/scripts'])`) |
| a shell script listing `/` | `shell-script-root-bad` (`ls /`) | `shell-script-relative-ok` (`ls repo/scripts`) |

v2's `~` rule missed a `~` just before a quote or an operator. In `zsh -lc 'rg -n expanduser ~'`, v2 flagged only the
word `expanduser`, which rule 4 now exempts inside a pattern; `blindness.py` flags any shell word that begins with `~`.
v2 judged only a script's filesystem call on the bare string `/`. It caught a `python -c` program's use of the root only
when the shell quoting happened to make it read as the path `/\`, the accident behind F5. `blindness.py` judges every
use of the root in Python source, whether a script or a `python -c` program:

- a filesystem call on `/` or on a path begun with it (`'/' + x`, `'/' / x`, `f'/{x}'`);
- a process call given `/` as an argument word;
- a string that is a shell command listing `/`.

In any other script, it flags a shell command listing `/`.

## The seals beside A's directory

v2 checked only A's directory. `blindness.py` also fails when any of these was not sealed (mode 000, listing refused,
ctime unchanged) for B's whole run, by `seal-check-after-B.json`. The cases are `all-seals-held-ok`,
`a-state-unsealed-bad` and `earlier-round-unsealed-bad`.

- `aState`: A's CLI state outside its directory. In this round both reviewers run through `codex exec --ephemeral`
  (`run-review.sh`), which writes no session file. A's events, answer, stderr and temporary directory are inside A's
  directory. So `aState` is empty, and `seal.py` proves it: no file under `~/.codex`, and none under `/private/tmp`
  outside `/private/tmp/claude-501`, that changed while A ran names A's thread, by path or by content.
- `earlierRounds`: the earlier rounds' five review directories and the three CLI state directories of their reviewer A
  (Claude CLI state, which lives outside the reviewer's directory), and the review directory of every earlier round of
  this review. All were sealed before this round began.
- `setAsideB`: any reviewer-B attempt of this round that was set aside.

## Self-tests

`/usr/bin/python3 review/blindness-tests/run.py WORK_DIR /usr/bin/python3 review/blindness.py
review/blindness-tests/v2-blindness.py` decides 120 cases, each through both auditors. `blindness-tests/results.txt` is
its output, and it exited 0:

| Kind | Result | What it checks |
|---|---|---|
| `v2` | 50/50 | the second review's own cases, unchanged, decided alike by both auditors |
| `regression` | 6/6 | F1–F6, by their exact command or text: v2 flags, `blindness.py` passes |
| `fix` | 7/7 | a minimal case of each refined rule: v2 flags, `blindness.py` passes |
| `adversarial` | 32/32 | a real access next to each refinement: both flag |
| `hardening` | 10/10 | an access v2 missed: `blindness.py` flags |
| `guard` | 12/12 | a non-access next to each hardening: both pass |
| `seal` | 3/3 | the seals beside A's own directory |
| Total | 120/120 | every case as expected |

The audit is not weakened in general. Every v2 case is decided as before, and every rule v2 applied still applies
outside the narrow refinements above.
