"""Compare headcount with potential harm using a saved SafeSG edition, offline."""
import argparse
import csv
import hashlib
import json
from collections import defaultdict
from itertools import combinations
from pathlib import Path

BANDS = ("", "Limited", "Moderate", "High", "Very high")


def require(ok, label):
    if not ok:
        raise ValueError(label)


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def load(root):
    manifest = json.loads((root / "manifest.json").read_bytes())
    harm = json.loads((root / "harm-manifest.json").read_bytes())
    edition = manifest["version"]
    require(harm["edition"] == edition and harm["manifest_sha256"] == digest(root / "manifest.json"), "Mixed editions")
    for m, name in [(manifest, "incidents.json"), (harm, "harm.csv")]:
        require(digest(root / name) == m["sha256"][name], "File mismatch " + name)
    data = json.loads((root / "incidents.json").read_bytes())
    require(data["release"]["version"] == edition, "Wrong records")
    ratings = defaultdict(list)
    with (root / "harm.csv").open(encoding="utf-8", newline="") as f:
        for g in csv.DictReader(f):
            require(g["edition"] == edition and g["method_version"] == harm["method_version"], "Mixed ratings")
            require(bool(g["score"]) == bool(g["band"]), "Missing rating label")
            ratings[g["incident_id"]].append(BANDS.index(g["band"]))
    ids = {r["id"] for r in data["records"]}
    require(ids == set(ratings) and len(ids) == len(data["records"]) == manifest["records"], "Incident IDs")
    return manifest, harm, data["records"], ratings


def project(record, scores):
    size = record["profile"]["scale"]
    # A lower bound qualifies only when it proves the threshold was reached.
    p, q = size["people"], size["qualifier"]
    if size["basis"] == "Lower bound only" and record["impact"]:
        p, q = record["impact"]["value"], record["impact"]["qualifier"]
    require((p is None and not q) or (p > 0 and q in ("exact", "about", "at least", "over")), "Invalid population")
    return dict(id=record["id"], organisation=record["organisation"], status=record["status"],
                disclosed=(record.get("disclosed") or "")[:10], sector=record["sector"],
                people=p, qualifier=q, basis=size["basis"], scope=(record["impact"]["scope"] if size["basis"] == "Lower bound only" else record["geography"]["population_scope"]),
                groups=len(scores), rated=sum(bool(s) for s in scores), highest_observed=BANDS[max(scores)],
                all_rated=all(scores), all_high=min(scores) >= 3,
                any_high=max(scores) >= 3, very_high=max(scores) == 4)


def bucket(row, cutoff):
    n = row["people"]
    if n is None:
        return "unknown"
    if n + (row["qualifier"] == "over") >= cutoff:
        return "reaches"
    return "minimum_only" if row["qualifier"] in ("at least", "over") else "below"


def screen(rows, cutoff=500, flag="any_high"):
    groups = defaultdict(list)
    for r in rows:
        groups[bucket(r, cutoff)].append(r)
    return {k: {"records": len(groups[k]), "flagged": sum(r[flag] for r in groups[k]),
                "unrated": sum(not r["rated"] for r in groups[k])}
            for k in ("reaches", "below", "minimum_only", "unknown")}


def pairs(rows, same_sector=False):
    # Each pair contributes once. Comparisons reuse records and are not independent trials.
    sample = [r for r in rows if r["rated"] and r["people"] and r["qualifier"] in ("exact", "about")]
    out = dict(records=len(sample), size_tie=0, band_tie=0, larger_higher=0, smaller_higher=0)
    for a, b in combinations(sample, 2):
        if same_sector and a["sector"] != b["sector"]:
            continue
        small, big = sorted((a, b), key=lambda r: r["people"])
        diff = BANDS.index(big["highest_observed"]) - BANDS.index(small["highest_observed"])
        key = ("size_tie" if small["people"] == big["people"] else "band_tie" if diff == 0
               else "larger_higher" if diff > 0 else "smaller_higher")
        out[key] += 1
    return out


def analyse(root, out, quarter):
    manifest, harm, records, ratings = load(root)
    rows = [project(r, ratings[r["id"]]) for r in records]
    year, q = map(int, quarter.split("-Q"))
    require(1 <= q <= 4, "Bad quarter")
    start = f"{year:04}-{3*q-2:02}-01"
    end = f"{year + (q == 4):04}-{(3*q)%12 + 1:02}-01"
    through = manifest["through"]
    require(through >= start, "Edition precedes quarter")
    for r in rows:
        r["in_quarter"] = start <= r["disclosed"] < end and r["disclosed"] <= through
        r["screen_500"] = bucket(r, 500)
        r["record"] = "https://breaches.01-digital.com/releases/" + manifest["version"] + "/incidents/" + r["id"]
    cohorts = dict(all=rows, confirmed=[r for r in rows if r["status"] == "Confirmed"],
                   complete=[r for r in rows if r["all_rated"]],
                   single=[r for r in rows if r["groups"] == 1 and r["rated"]],
                   strict=[r for r in rows if r["qualifier"] == "exact" and r["all_rated"]
                           and r["status"] == "Confirmed" and r["basis"] == "Reported population"],
                   disclosures=[r for r in rows if r["disclosed"]],
                   quarter=[r for r in rows if r["in_quarter"]])
    results = dict(edition=manifest["version"], method=harm["method_version"], through=through,
                   quarter=quarter, start=start, end_exclusive=end, records=len(rows),
                   groups=sum(r["groups"] for r in rows), rated=sum(bool(r["rated"]) for r in rows),
                   partial=sum(bool(r["rated"]) and not r["all_rated"] for r in rows),
                   screens={name: screen(c) for name,c in cohorts.items()},
                   thresholds={str(n): screen(rows, n) for n in (100, 500, 1000, 10000)},
                   only_very_high=screen(rows, flag="very_high"), all_groups_high=screen(rows, flag="all_high"),
                   pairs={k: pairs(cohorts[k]) for k in ("all","complete","single","strict","disclosures")},
                   same_sector=pairs(rows, True))
    out.mkdir(parents=True, exist_ok=True)
    with (out / "headcount.csv").open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=list(rows[0]))
        writer.writeheader()
        for row in rows:
            writer.writerow({k: "'" + v if isinstance(v,str) and v.lstrip().startswith(("=", "+", "-", "@")) else v
                             for k,v in row.items()})
    (out / "results.json").write_text(json.dumps(results, indent=2) + "\n", encoding="utf-8")
    return results


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("edition", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--quarter", default="2026-Q4")
    args = parser.parse_args()
    results = analyse(args.edition, args.output, args.quarter)
    print(results["edition"], results["records"], "records", results["groups"], "groups")
