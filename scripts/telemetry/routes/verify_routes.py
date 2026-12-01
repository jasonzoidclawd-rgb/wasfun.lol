#!/usr/bin/env python3
"""Independent recount of a routes.sql output from raw telemetry rows.

Written from method.md (the spec), not from routes.sql's logic. Takes the
routes the query chose as given and recounts every count the output reports:
champion totals, eligible rows, route rows (re-assigning each row by the
spec's rule), core-item and augment counts. The item catalog (finished flag,
canonical id) is read from routes.sql's VALUES list as data.

Prints only aggregate match counts and mismatching (champion, field) pairs;
no raw rows leave this script.

usage: verify_routes.py --out OUT.jsonl --sql routes.sql --patch 26.23
       [--psql "psql -h HOST -p PORT -d DB"] | [--rows rows.tsv]
"""
import argparse, collections, json, re, shlex, subprocess, sys

ap = argparse.ArgumentParser()
ap.add_argument('--out', required=True)
ap.add_argument('--sql', required=True)
ap.add_argument('--patch', required=True)
ap.add_argument('--psql', default='psql')
ap.add_argument('--rows', help='TSV: champion, augments (space-separated), items (space-separated)')
ap.add_argument('--canonical', action='store_true', help='match items by canonical id instead of item id')
ap.add_argument('--rule', choices=['spec', 'sql'], default='sql',
                help='row with 2+ route matches: sql (default) = sum of 1/share over hit core items divided by '
                     'core size, then more hits (routes.sql, and method.md step 4 since 2026-12-01); '
                     'spec = mean 1/share over hit items (method.md wording before 2026-12-01)')
a = ap.parse_args()
if not re.fullmatch(r'\d{2}\.\d{1,2}', a.patch):
    sys.exit(f'--patch must look like 26.23, got {a.patch!r}')

cat = {}
pat = re.compile(r"^\s*\('(\d+)', '(?:[^']|'')*', (true|false), '(\d+)'\)")
for line in open(a.sql):
    m = pat.match(line)
    if m:
        cat[m.group(1)] = (m.group(2) == 'true', m.group(3))
if not cat:
    sys.exit('no catalog rows parsed from --sql')

def key(i):
    return cat[i][1] if a.canonical else i

if a.rows:
    src = open(a.rows)
else:
    q = ("COPY (SELECT p.champion_slug, coalesce(array_to_string(p.augment_slugs, ' '), ''), "
         "coalesce(array_to_string(p.item_ids, ' '), '') FROM telemetry_participants p "
         "JOIN telemetry_matches m ON m.game_hash = p.game_hash "
         f"WHERE m.patch = '{a.patch}') TO STDOUT")
    # read-only session, so the recount can never write to the database it reads
    src = subprocess.run(shlex.split(a.psql) + ['-Atq', '-v', 'ON_ERROR_STOP=1',
                         '-c', 'SET default_transaction_read_only = on', '-c', q], check=True,
                         capture_output=True, text=True).stdout.splitlines()

champ_rows = collections.defaultdict(list)  # champ -> [(fin_keys frozenset, augs frozenset, eligible)]
for line in src:
    line = line.rstrip('\n')
    if not line:
        continue
    c, augs, items = (line.split('\t') + ['', ''])[:3]
    augs = frozenset(x for x in augs.split() if not x.startswith('roster-'))
    fin = frozenset(key(i) for i in set(items.split()) if i in cat and cat[i][0])
    champ_rows[c].append((fin, augs, len(fin) >= 2))

out = {}
for line in open(a.out):
    d = json.loads(line)
    out[d['champion_slug']] = d['routes']

compared = 0
mism = []
multi_match_rows = 0

def cmp(c, field, ours, theirs):
    global compared
    compared += 1
    if ours != theirs:
        mism.append((c, field, ours, theirs))

for c in sorted(set(out) | set(champ_rows)):
    if c not in out or c not in champ_rows:
        mism.append((c, 'champion present', c in champ_rows, c in out))
        continue
    R = out[c]
    rows = champ_rows[c]
    elig = [r for r in rows if r[2]]
    E = len(elig)
    acc = R['row_accounting']
    cmp(c, 'total_rows', len(rows), acc['total_rows'])
    cmp(c, 'eligible_rows', E, acc['eligible_rows'])
    item_cnt = collections.Counter(i for f, _, _ in elig for i in f)
    aug_cnt = collections.Counter(x for _, g, _ in elig for x in g)
    routes = R['routes']
    cores = {r['route_id']: frozenset(key(i) for i in r['core_items']) for r in routes}
    # assignment: >= 2 core hits; several matching routes -> --rule decides
    assigned = collections.defaultdict(list)
    for f, g, _ in elig:
        cand = []
        for rid, core in cores.items():
            hit = f & core
            if len(hit) >= 2:
                if a.rule == 'spec':
                    cand.append((sum(E / item_cnt[i] for i in hit) / len(hit), 0, -rid, rid))
                else:
                    cand.append((sum(E / item_cnt[i] for i in hit) / len(core), len(hit), -rid, rid))
        if not cand:
            continue
        if len(cand) > 1:
            multi_match_rows += 1
        assigned[max(cand)[3]].append((f, g))
    cmp(c, 'routed_rows', sum(len(v) for v in assigned.values()), acc['routed_rows'])
    for r in routes:
        rid = r['route_id']
        rr = assigned[rid]
        cmp(c, f'R{rid}.rows', len(rr), r['rows'])
        for d in r['core_items_detail']:
            k = key(d['item_id'])
            cmp(c, f'R{rid}.core {d["item_id"]}.rows_on_route', sum(1 for f, _ in rr if k in f), d['rows_on_route'])
            cmp(c, f'R{rid}.core {d["item_id"]}.champion_eligible_rows', item_cnt[k], d['champion_eligible_rows'])
        for k in r['key_augments']:
            cmp(c, f'R{rid}.aug {k["slug"]}.rows_on_route', sum(1 for _, g in rr if k['slug'] in g), k['rows_on_route'])
            cmp(c, f'R{rid}.aug {k["slug"]}.champion_eligible_rows', aug_cnt[k['slug']], k['champion_eligible_rows'])
    for x in R['augment_routing']:
        cmp(c, f'routing {x["slug"]}.champion_eligible_rows', aug_cnt[x['slug']], x['champion_eligible_rows'])
        if x['top_route_id'] is not None:
            cmp(c, f'routing {x["slug"]}.top_route_rows',
                sum(1 for _, g in assigned[x['top_route_id']] if x['slug'] in g), x['top_route_rows'])

print(f'champions: output {len(out)}, raw {len(champ_rows)}; item matching by {"canonical id" if a.canonical else "item id"}; rule {a.rule}')
print(f'numbers compared: {compared}; mismatches: {len(mism)}; rows matching 2+ routes: {multi_match_rows}')
by_field = collections.Counter(f.split('.')[-1] for _, f, _, _ in mism)
print('mismatches by field:', dict(by_field))
for m in mism[:40]:
    print('  ', m)
