import json, sys, urllib.request, urllib.parse, os, re
OUT = sys.argv[1]
API = "https://wiki.leagueoflegends.com/en-us/api.php"
UA = {"User-Agent": "wasfunlolBot/1.0"}

def get(params):
    params = dict(params, format="json", formatversion="2")
    url = API + "?" + urllib.parse.urlencode(params)
    import time
    for i in range(6):
        try:
            import subprocess
            out = subprocess.run(["curl", "-sS", "--fail", "--compressed", "-A", UA["User-Agent"], url],
                                 capture_output=True, check=True, timeout=120).stdout
            return json.loads(out)
        except Exception as e:
            print("retry", i, e, file=sys.stderr); time.sleep(2 * (i + 1))
    raise RuntimeError("failed " + url)

def w(name, text):
    with open(os.path.join(OUT, name), "w") as f:
        f.write(text)

# 1a module raw + revid
d = get({"action": "query", "prop": "revisions", "titles": "Module:ChampionData/data",
         "rvprop": "ids|timestamp|content", "rvslots": "main"})
rev = d["query"]["pages"][0]["revisions"][0]
w("module.lua", rev["slots"]["main"]["content"])
w("module.revid", f'{rev["revid"]} {rev["timestamp"]}\n')

# 1b mayhem overrides section
sections = get({"action": "parse", "page": "ARAM: Mayhem", "prop": "sections|revid"})["parse"]
w("mayhem_sections.json", json.dumps(sections, indent=1))
idx = [s for s in sections["sections"] if "mode overrides" in s["line"].lower()]
for s in idx:
    p = get({"action": "parse", "page": "ARAM: Mayhem", "prop": "wikitext|revid", "section": s["index"]})["parse"]
    w("mayhem_overrides.wikitext", p["wikitext"])
    w("mayhem_overrides.revid", f'{p["revid"]} section={s["index"]} "{s["line"]}"\n')
    break
else:
    print("NO overrides section", [s["line"] for s in sections["sections"]])
# whole page too
p = get({"action": "parse", "page": "ARAM: Mayhem", "prop": "wikitext|revid"})["parse"]
w("mayhem_page.wikitext", p["wikitext"])

# 1c revisions since 2025-07-01
revs = {}
for t in ["Module:ChampionData/data", "ARAM: Mayhem"]:
    out, cont = [], {}
    while True:
        d = get(dict({"action": "query", "prop": "revisions", "titles": t, "rvprop": "ids|timestamp|comment|user",
                      "rvlimit": "500", "rvend": "2025-07-01T00:00:00Z"}, **cont))
        out += d["query"]["pages"][0].get("revisions", [])
        if "continue" not in d:
            break
        cont = d["continue"]
    revs[t] = out
w("wiki_revisions.json", json.dumps(revs, indent=1))
print({k: len(v) for k, v in revs.items()})

# 1d ARAM page sections
sections = get({"action": "parse", "page": "ARAM", "prop": "sections|revid"})["parse"]
w("aram_sections.json", json.dumps(sections, indent=1))
p = get({"action": "parse", "page": "ARAM", "prop": "wikitext|revid"})["parse"]
w("aram_page.wikitext", p["wikitext"])
w("aram_page.revid", f'{p["revid"]}\n')
for t in ["Yasuo/Patch history", "Corki/Patch history"]:
    try:
        p = get({"action": "parse", "page": t, "prop": "wikitext|revid"})["parse"]
        w(t.replace("/", "_").replace(" ", "_") + ".wikitext", p["wikitext"])
    except Exception as e:
        print(t, e)
print("ok")
