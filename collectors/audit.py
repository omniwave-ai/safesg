"""Reconcile the public PDPC index with retrieved evidence. No incident inference."""
import json
from pathlib import Path

from discover import ROOT


def kind(title):
    value = title.casefold()
    if value.startswith("no breach"):
        return "No breach found by PDPC"
    if value.startswith("voluntary undertaking"):
        return "Undertaking"
    if value.startswith("discontinued"):
        return "Investigation discontinued"
    if value.startswith("outcome of a review"):
        return "Review"
    if value.startswith("breach of"):
        return "Decision"
    return "Unknown"


def reconcile(db, index, incidents, aliases):
    linked = {}
    for record in incidents:
        decision = record.get("regulatory")
        if decision:
            linked.setdefault(decision["publication_url"], []).append(record["id"])
    report = {"checked": 0, "unavailable": [], "conflicts": []}
    for entry in index:
        url = entry["url"]
        canonical = aliases.get(url, url)
        row = db.execute(
            "SELECT published,title FROM evidence WHERE url=? AND error IS NULL",
            (canonical,),
        ).fetchone()
        if not row:
            report["unavailable"].append(url)
            continue
        published, title = row
        report["checked"] += 1
        issues = []
        if published != entry["published"]:
            issues.append("publication date differs")
        if kind(title) != entry["type"]:
            issues.append("publication type differs")
        if url in linked and kind(title) not in ("Decision", "Undertaking", "No breach found by PDPC"):
            issues.append("check regulatory linkage")
        if issues:
            report["conflicts"].append(
                {"url": url, "issues": issues, "ids": linked.get(url, [])}
            )
    return report


def run(db):
    folder = ROOT / "data"
    index = json.loads((folder / "publications.json").read_text())
    incidents = [
        json.loads(f.read_text()) for f in (folder / "incidents").glob("*.json")
    ]
    aliases = json.loads((Path(__file__).parent / "aliases.json").read_text())
    return reconcile(db, index, incidents, aliases)
