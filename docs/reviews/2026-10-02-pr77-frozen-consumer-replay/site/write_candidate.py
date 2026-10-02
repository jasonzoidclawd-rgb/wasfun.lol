#!/usr/bin/env python3
"""Write a replayed candidate into a DISPOSABLE worktree's data/internal by promotion's own write path.

The proof run's section 14 did the same in its scratch worktree: atomic_write_many of both feeds and both
snapshots, re-read identical, stats_snapshots.prune, validate_stats_feeds. promote_candidate itself is not
called: it needs an approval, and this round writes none before its gate. Refuses the normal checkout and the
implementation worktree.

    python3 write_candidate.py <candidate dir> <disposable worktree>
"""

import hashlib
import json
import sys
from pathlib import Path

candidate, worktree = Path(sys.argv[1]).resolve(), Path(sys.argv[2]).resolve()
for keep_out in ("Desktop/mayhem-oracle", "Desktop/mayhem-oracle-worktrees/wasfun-aramgg-frozen-fix"):
    if worktree == (Path.home() / keep_out).resolve():
        sys.exit(f"refused: {worktree} is not disposable")

sys.path.insert(0, str(worktree / "scripts"))
import fetch_aramgg_stats as lane  # noqa: E402  (the worktree's own code: the write path under review)
import stats_snapshots  # noqa: E402
import validate_stats_feeds  # noqa: E402

data_dir = worktree / "data" / "internal"
files = lane.candidate_files(candidate)
targets = {data_dir / name: (candidate / name).read_bytes() for name in files}
lane.recover_pending_transaction(data_dir)
lane.atomic_write_many(targets)
reread = {str(t.relative_to(worktree)): t.read_bytes() == data for t, data in targets.items()}
report = validate_stats_feeds.validate(data_dir)
print(json.dumps({
    "candidate": str(candidate), "worktree": str(worktree),
    "written": {str(t.relative_to(worktree)): hashlib.sha256(d).hexdigest() for t, d in targets.items()},
    "rereadIdentical": reread,
    "pruned": stats_snapshots.prune(data_dir / "stats-snapshots"),
    "validator": {"errors": report.errors, "warnings": report.warnings},
}, indent=1))
sys.exit(0 if all(reread.values()) and not report.errors else 1)
