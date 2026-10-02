# Round 3: Astra High and Herdr, question by question

Astra High PASS (review sha256 3683bc2c55b604d662718cb6482eb734b0633105e6dbf31e636c6a987062963c), Herdr PASS (review sha256 062e2ee609ce360a1141641d29c90d9e413276dc922bfd20eaf054e8f9cc271e), bundle cf877bd307ecd1a0d76bc09f00c80deb0e27a86bc87886a415a7fc6fe9ebb2fb. Dispositions are the reconcile tool's (recon/reconciliation.json).

| ref | Astra High | Herdr | disposition |
|---|---|---|---|
| Q1 | ok | ok | agreed |
| Q2 | ok | ok | agreed |
| Q3 | ok | ok | agreed |
| Q4 | ok | ok | agreed |
| Q5 | ok | ok | agreed |
| Q6 | ok | ok | agreed |
| Q7 | ok | ok | agreed |
| Q8 | ok | ok | agreed |
| Q9 | ok | ok | agreed |
| Q10 | risk | ok | residual |
| Q11 | ok | ok | agreed |
| Q12 | ok | ok | agreed |
| Q13 | risk | ok | residual |
| Q14 | ok | ok | agreed |
| Q15 | ok | ok | agreed |
| Q16 | ok | ok | agreed |
| Q17 | risk | risk | agreed |
| Q18 | ok | ok | agreed |
| Q19 | ok | ok | agreed |
| Q20 | risk | risk | agreed |
| H1 | - | ok | no finding (one reviewer, ok) |
| H2 | - | ok | no finding (one reviewer, ok) |
| H3 | - | ok | no finding (one reviewer, ok) |
| H4 | - | risk | residual |
| H5 | - | ok | no finding (one reviewer, ok) |
| H6 | - | ok | no finding (one reviewer, ok) |
| H7 | - | ok | no finding (one reviewer, ok) |
| H8 | - | risk | residual |
| H9 | - | ok | no finding (one reviewer, ok) |
| H10 | - | risk | residual |

Confirmed blockers: Astra High 0, Herdr 0; contradictions 0; unresolved 0.

## Q10 (Astra High risk, Herdr ok)

- Measured candidate pair rows by outcome patch (proof/candidate/champion-build-feed.json): {'26.17': 486, '26.18': 4142, '26.19': 15382, None: 72}
- The champion page mentions an outcome patch field: False (repo/src/app/[locale]/champions/[slug]/page.tsx)
- Herdr records the same fact as a residual risk (refs Q10): ['Champion WR cells omit outcome patch/date although the model retains them: 4142 measured rows are 26.18, 486 are 26.17, and 72 have no stated patch.']
- Both reviews agree on the fact; neither calls it a blocker. Disposition: residual (section 32 reports it).

## Q13 (Astra High risk, Herdr ok)

- repo/src/lib/score/pack.ts maps pair appearanceRate into `listed`: True; no-volume returns null: 2 places
- the same line is on origin/main (pre-existing, not changed by this branch): True
- frozen candidate crawl (proof/bundle/round/r3/site/candidate/pages-summary.json): 10 pages, grades unavailable on 10, pick-rate labels 0
- Herdr's H1/H4/H10 state the same no-volume null return. Both agree the path is inactive over this candidate and unchanged; neither calls it a blocker. Disposition: residual (restoring grades/history needs its own review).
