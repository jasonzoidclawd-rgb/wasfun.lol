"""Unseals reviewer A after reviewer B's blindness audit found nothing, and never before.

    python unseal.py REVIEW_DIR

Refuses unless REVIEW_DIR/B-blindness.json says B was blind with no finding and seal-check-after-B.json says every
seal held. Then gives back owner read, write and search to REVIEW_DIR/A and to each CLI state directory seal.py
sealed with it (earlier rounds stay sealed), and writes REVIEW_DIR/unseal.json. Prints nothing of A's review.
"""
import json, os, sys, time
from pathlib import Path

R = Path(sys.argv[1]).resolve()
audit = json.loads((R / "B-blindness.json").read_text())
check = json.loads((R / "seal-check-after-B.json").read_text())
if not (audit["blind"] and not audit["findings"] and check["allSealed"]):
    sys.exit(f"refusing to unseal: blind {audit['blind']}, findings {len(audit['findings'])}, allSealed {check['allSealed']}")
seal = json.loads((R / "seal.json").read_text())
done = []
for d in [str(R / "A")] + seal["aState"]:
    os.chmod(d, 0o700)
    done.append({"path": d, "mode": oct(os.stat(d).st_mode & 0o777), "listable": os.access(d, os.R_OK | os.X_OK)})
doc = {"unsealedAt": time.strftime("%Y-%m-%d %H:%M:%S +0800", time.localtime()), "blindnessAudit": "blind, 0 findings",
       "allSealedThroughB": True, "unsealed": done}
(R / "unseal.json").write_text(json.dumps(doc, indent=1) + "\n")
print(json.dumps(doc, indent=1))
