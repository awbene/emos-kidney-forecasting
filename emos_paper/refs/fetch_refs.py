"""Fetch PubMed esummary records and format Vancouver references (authors up to 6, then et al.)."""
import json, subprocess, sys
PMIDS = ("26162677,34267223,22890468,28239173,27635668,25568178,40424522,37161365,39758155,40420108,35868537,"
         "43131633,39780007,33577550,35394862,18083464,22397946,31842878,26772608,38626948,36596836,30204154,"
         "34554658,34260843,40695651,40264961,30763612,17099194,31592444,30241973")
raw = subprocess.run(["curl", "-s", "-m", "60", "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed"
                      f"&retmode=json&id={PMIDS}"], capture_output=True, text=True).stdout
d = json.loads(raw)["result"]
out = {}
for u in d["uids"]:
    r = d[u]
    au = [a["name"] for a in r["authors"] if a.get("authtype") == "Author"]
    auth = ", ".join(au[:6]) + (", et al" if len(au) > 6 else "")
    title = r["title"].rstrip(".")
    vol, iss, pg = r.get("volume", ""), r.get("issue", ""), r.get("pages", "")
    loc = f"{r['pubdate'][:4]};{vol}" + (f"({iss})" if iss else "") + (f":{pg}" if pg else "")
    eloc = [x["value"] for x in r.get("articleids", []) if x["idtype"] == "doi"]
    out[u] = f"{auth}. {title}. {r['source']}. {loc}. PMID: {u}."
json.dump(out, open("pubmed_refs.json", "w"), indent=1)
for k, v in out.items():
    print(v)
print(len(out), "of", len(PMIDS.split(",")))
