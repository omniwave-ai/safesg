"""Private comparison prompts. No source text or inferred verdicts leave the scanner."""
from collections import defaultdict
import json
import re

import discover
import population

CUES = {
    "exposure": r"stolen|copied|exfiltrat|leak|published online|posted online|for sale|unauthori[sz]ed access|data theft|accessed|viewed|read by|downloaded|dark web",
    "details": r"nric|passport|addresses|passwords|phone numbers|bank accounts?|medical records?|identification numbers?|(?:verification|supporting|identity) documents?|account statements?|exam results?",
    "misuse": r"misuse|fraud|scam|phishing|identity theft|unauthori[sz]ed (?:transactions|payments)",
    "disruption": r"outage|interrupt|restor|recover|unavailable|ransomware|wiped|backups?",
    "scope": r"revised|updated (?:estimate|number)|additional (?:people|customers)|affected (?:count|population)",
    "correction": r"correct(?:ed|ion)|clarifi(?:ed|cation)|retract",
}


def signals(text):
    labels = [k for k, pattern in CUES.items() if re.search(pattern, text, re.I)]
    if population.AMOUNT.search(text):
        labels.append("scope")
    return sorted(set(labels))


def queue(records, changes, items):
    cited = defaultdict(set)
    ids = set()
    for r in records:
        ids.add(r["id"])
        for src in r["sources"]:
            cited[discover.canonical(src["url"])].add(r["id"])
    rows = {}

    def add(key, url, version, kind, checks):
        if key in ids and url and version:
            rows[(key, url, version)] = dict(
                id=key, url=url, version=version, review=kind, checks=sorted(checks)
            )

    for item in items:
        if item.get("error") or item.get("disposition") not in ("review", "hold"):
            continue
        url = discover.canonical(item["url"])
        checks = set(item.get("assessment_signals", []))
        if item.get("source_class") == "regulator":
            checks.add("regulatory finding")
        elif item.get("triage") == "other" and not checks:
            continue
        impact = item.get("impact_review") or {}
        for field in impact.get("fields", []):
            if field in ("sensitivity", "exposure", "scale", "consequence", "geography"):
                checks.add(dict(sensitivity="details", scale="scope", geography="scope",
                                consequence="consequences").get(field, field))
        if impact.get("count_candidates"):
            checks.add("scope")
        if checks:
            for key in set(item["possible_ids"].split()) - cited[url]:
                add(key, url, item.get("digest"), "Verify event identity", checks)
    for change in changes:
        url = discover.canonical(change["url"])
        for key in cited[url]:
            add(key, url, change["observed"], "Compare cited revision", ["source changed"])
    return sorted(rows.values(), key=lambda row: (row["review"], row["id"], row["url"]))


def attach_review_dates(db, tasks):
    """Only a dated decision for the same incident and source can supply a date."""
    if not tasks or not db.execute(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name='revision_reviews'"
    ).fetchone():
        return
    by_url = defaultdict(list)
    for task in tasks:
        by_url[discover.canonical(task["url"])].append(task)
    for url, raw in db.execute("SELECT url, decision FROM revision_reviews"):
        candidates = by_url.get(discover.canonical(url))
        if not candidates:
            continue
        try:
            receipt = json.loads(raw)
            at = receipt["at"]
            reasons = receipt["review"]["reasons"]
            if not isinstance(reasons, dict) or not isinstance(at, str):
                continue
        except (KeyError, ValueError, TypeError):
            continue
        for task in candidates:
            if task["id"] in reasons and at > task.get("lastSourceReview", ""):
                task["lastSourceReview"] = at
