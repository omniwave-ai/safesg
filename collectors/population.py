"""Private follow-up queue. Source signals request comparison, never change a record."""
import argparse
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
import fcntl
import json
import os
import re
import sqlite3
from urllib.parse import urlsplit

import crosscheck, direct, discover, verify

CUES = {
    "Singapore": r"\b(?:Singaporeans?|Singapore[- ](?:based|residents?|customers?|members?|users?|students?|subscribers?|patients?|accounts?|citizens?)|(?:people|individuals|users|customers|members|accounts|employees|students|patients|residents) (?:based |living )?in Singapore)\b",
    "Regional": r"\b(?:across Asia|in Asia(?:n markets)?|ASEAN|APAC|regional(?:ly)?|Southeast Asia)\b",
    "Global": r"\b(?:globally|global|worldwide|across the world|around the world)\b",
    "Multiple markets": r"\b(?:countries|markets|jurisdictions|overseas)\b",
}
# Capture a few words around the amount only from a closed vocabulary.
AMOUNT = re.compile(
    r"(?<![\d,.\w])(?:(?P<q>up to|about|approximately|at least|around|nearly|over|more than|fewer than|less than|possibly|as many as)\s+)?"
    r"(?P<n>\d{1,3}(?:,\d{3})+|\d{1,7}(?:\.\d+)?)(?:\s+(?P<m>million|thousand))?"
    r"\s+(?:(?:affected|local|potentially|Singapore(?:-based)?|registered|former|current|worldwide|global|active|inactive|merchant|bank|student|user|customer|flight|patient|booking|personal|data|school|of the)\s+){0,4}"
    r"(?P<u>people|persons?|individuals?|customers?|residents?|Singaporeans?|users?|employees?|staff|members?|workers?|students?|patients?|diners?|applicants?|parents?|clients?|guests?|passengers?|subscribers?|drivers?|policyholders?|donors?|accounts?|records?|profiles?|bookings?|addresses|sessions?|letters?|devices?|datasets?|entries|schools?)\b",
    re.I,
)
REVIEW_FIELDS = (
    "id",
    "organisation",
    "date",
    "scope",
    "population_scope",
    "population_group",
    "geography_rank",
    "single_source_rank",
    "people",
    "unit",
    "reported_value",
    "local_figures",
    "priority",
    "source",
    "comparisons",
    "comparison_status",
    "publisher_hosts",
    "last_search",
    "last_outcome",
    "leads",
)
LEAD_FIELDS = (
    "id",
    "organisation",
    "signal",
    "source_day",
    "url",
    "counts",
    "location_cues",
    "event_review",
    "unverified_source_cues",
    "compare",
    "match_count",
    "version",
)


def signals(text):
    amounts = []
    for m in AMOUNT.finditer(text):
        v = (
            Decimal(m["n"].replace(",", ""))
            * {"million": 1000000, "thousand": 1000, None: 1}[
                (m["m"] or "").lower() or None
            ]
        )
        if v <= 0 or v != int(v):
            continue
        if m[0] not in [x[0] for x in amounts]:
            amounts.append((m[0], int(v)))
        if len(amounts) >= 10:
            break
    return dict(
        amounts=amounts, places=[k for k, p in CUES.items() if re.search(p, text, re.I)]
    )


def prepare(db):
    db.executescript(
        """
 CREATE TABLE IF NOT EXISTS scope_changes(url TEXT, version TEXT, signals TEXT, PRIMARY KEY(url,version));
 CREATE TABLE IF NOT EXISTS scope_searches(id TEXT, checked TEXT, outcome TEXT, url TEXT, published TEXT,
 PRIMARY KEY(id,checked));
 """
    )


def remember(db, url, version, text):
    db.execute(
        "INSERT OR IGNORE INTO scope_changes VALUES(?,?,?)",
        (url, version, json.dumps(signals(text))),
    )


def records():
    return [
        json.loads(f.read_text())
        for f in sorted((discover.ROOT / "data/incidents").glob("*.json"))
    ]


def amounts(r):
    return [
        x
        for x in [
            r.get("impact"),
            *r.get("figures", []),
            r["profile"]["facts"].get("people"),
        ]
        if x
    ]


def priority(r):
    scope = r["geography"]["population_scope"]
    if scope == "Undisclosed":
        return "Seek first figure"
    if scope == "Other figures only":
        return "Seek distinct people count"
    if scope == "Unknown":
        return "Confirm geographic coverage"
    if scope == "Singapore service":
        return "Check local breakdown"
    if scope == "Singapore-specific":
        return "Check corrections"
    return (
        "Compare local breakdown"
        if any(x["scope"].startswith("Singapore") for x in amounts(r))
        else "Seek Singapore share"
    )


def comparison_status(r):
    comparisons = r["geography"]["comparisons"]
    if comparisons:
        if all(x["relation"] == "Context" for x in comparisons):
            return "Context only"
        return "Figures compared"
    if any(
        s["url"] != r["geography"]["source"] and s.get("role") != "Listing metadata"
        for s in r["sources"]
    ):
        return "Compare linked sources"
    return "Look for another source"


def new_material(db, rows, report):
    patterns = {r["id"]: list(crosscheck.terms(r)) for r in rows}

    def ids_for(text):
        return [id for id, ps in patterns.items() if any(p.search(text) for p in ps)]

    cited = defaultdict(set)
    for r in rows:
        for s in r["sources"]:
            cited[discover.canonical(s["url"])].add(r["id"])
    # A match never resolves which event a new publication describes.
    for url, day, title, excerpt, version in db.execute(
        """SELECT e.url,e.published,e.title,e.excerpt,e.digest
     FROM candidates c JOIN evidence e USING(url)
     WHERE e.error IS NULL AND c.disposition IN ('review','hold','indexed')"""
    ):
        if not verify.allowed(url):
            continue
        text = crosscheck.review_text(title, excerpt)
        found = signals(text)
        if not found["amounts"] and not found["places"]:
            continue
        matches = [id for id in ids_for(text) if id not in cited[url]]
        if matches:
            yield matches, url, day, version, "Unlinked source", found
    for item in report.get("headline_leads", []):
        matches = ids_for(item["title"])
        if matches:
            yield matches, item["url"], "", verify.digest(
                item["title"]
            ), "Rolling headline", signals(item["title"])
    for change in report.get("rechecks", {}).get("changes", []):
        url = change["url"]
        version = change["observed"]
        value = db.execute(
            "SELECT signals FROM scope_changes WHERE url=? AND version=?",
            (url, version),
        ).fetchone()
        yield sorted(cited[url]), url, change[
            "source_day"
        ], version, "Source changed", json.loads(value[0]) if value else signals("")
    for id, url, day in db.execute(
        "SELECT DISTINCT id,url,published FROM scope_searches WHERE outcome='lead'"
    ):
        # The same notice may be edited in place, including on a site needing manual access.
        r = next((r for r in rows if r["id"] == id), None)
        if r and not any(
            u["date"] >= day and u["source"] == url for u in r.get("updates", [])
        ):
            yield [id], url, day, verify.digest(url + day), "Targeted search", signals(
                ""
            )


def report_for(db, rows, report):
    prepare(db)
    by_id = {r["id"]: r for r in rows}
    leads = {}
    for ids, url, day, version, kind, f in new_material(db, rows, report):
        name_only = kind in ("Unlinked source", "Rolling headline")
        counts = " | ".join(k for k, _ in f["amounts"])
        places = " | ".join(f["places"])
        for id in ids:
            if id not in by_id:
                continue
            r = by_id[id]
            existing = {x["value"] for x in amounts(r)}
            values = {v for label, v in f["amounts"]}
            action = "Read full publication"
            if name_only:
                # Keep the article's cues separate until the event has been verified.
                action = "Resolve event identity. "
                if len({by_id[k]["organisation"] for k in ids}) > 1:
                    action += "Separate organisations and their figures."
                elif values & existing:
                    action += "Check unit and group even when a number repeats."
                elif values and existing:
                    action += "Different figures may describe separate events or subgroups."
                else:
                    action += "Check the service and affected group before comparing."
            elif values:
                action = (
                    "Check first figure"
                    if not existing
                    else "Different figure or subgroup"
                    if values - existing
                    else "Number repeats. Check unit and source lineage"
                )
            if not name_only and len(ids) > 1:
                action = "Resolve event identity. " + action
            leads[id, url, version] = dict(
                id=id,
                organisation=r["organisation"],
                signal=kind,
                source_day=day,
                url=url,
                version=version,
                counts="" if name_only else counts,
                location_cues="" if name_only else places,
                event_review=crosscheck.event_context(r) if name_only else "",
                unverified_source_cues=(
                    " | ".join(filter(None, (counts, places))) if name_only else ""
                ),
                compare=action,
                match_count=len(ids),
            )
    hits = Counter(i for i, url, v in leads)
    last = {
        id: (t, status)
        for id, t, status in db.execute(
            "SELECT id,checked,outcome FROM scope_searches ORDER BY checked"
        )
    }
    items = []
    for r in rows:
        id = r["id"]
        g = r["geography"]
        p = r["profile"]["scale"]
        a = r["impact"] or {}
        items.append(
            dict(
                id=id,
                organisation=r["organisation"],
                date=(r["disclosed"] or r["regulatory"]["published"])[:10],
                scope=g["scope"],
                population_scope=g["population_scope"],
                population_group=g.get("population_group", ""),
                geography_rank=None,
                single_source_rank=None,
                people=p["people"],
                unit=a.get("unit"),
                reported_value=a.get("value"),
                local_figures=sum(
                    x["scope"].startswith("Singapore") for x in amounts(r)
                ),
                priority=priority(r),
                source=g["source"],
                comparisons=len(g["comparisons"]),
                comparison_status=comparison_status(r),
                publisher_hosts=len(
                    {
                        urlsplit(s["url"]).hostname
                        for s in r["sources"]
                        if s.get("role") != "Listing metadata"
                    }
                ),
                last_search=last.get(id, ("", ""))[0],
                last_outcome=last.get(id, ("", ""))[1],
                leads=hits[id],
            )
        )
    # Reserve places for cases with no figure and for cases with wider or unclear geography.
    items.sort(
        key=lambda r: (
            r["last_search"],
            -date.fromisoformat(r["date"]).toordinal(),
            r["id"],
        )
    )
    # Rank only the population basis. An account total is never a proxy for people.
    uncertain = sorted(
        (r for r in items if r["population_scope"] == "Unknown" and r["people"]),
        key=lambda r: (-r["people"], r["id"]),
    )
    for rank, row in enumerate(uncertain, 1):
        row["geography_rank"] = rank
    # Keep single-source cases visible even after the geography becomes clearer.
    singles = sorted(
        (r for r in items if r["people"] and r["comparison_status"] == "Look for another source"),
        key=lambda r: (-r["people"], r["id"]),
    )
    for rank, row in enumerate(singles, 1):
        row["single_source_rank"] = rank
    now = datetime.now(timezone.utc)
    eligible = [
        r
        for r in items
        if not r["last_search"]
        or datetime.fromisoformat(r["last_search"])
        <= now - timedelta(days=1 if r["last_outcome"] == "unavailable" else 7)
    ]
    missing = [r for r in eligible if r["scope"] == "Undisclosed"]
    other = [
        r
        for r in eligible
        if r["scope"] != "Undisclosed" and r["population_scope"] != "Singapore-specific"
    ]
    # First search the largest geography gap within the least recently checked
    # cohort. Keep a missing-count slot and rotate the remaining evidence gaps.
    gaps = sorted(
        (r for r in other if r["geography_rank"]),
        key=lambda r: (r["last_search"][:10], r["geography_rank"]),
    )
    batch = gaps[:1] + missing[:1]
    # Rotate by oldest search day first so smaller populations remain eligible.
    # Within that day, prefer a missing second source to another repeated report.
    remaining = sorted(
        (r for r in eligible if r not in batch),
        key=lambda r: (
            r["last_search"][:10],
            r["single_source_rank"] is None,
            r["single_source_rank"] or 0,
        ),
    )
    for item in remaining:
        if len(batch) >= 3:
            break
        if item not in batch:
            batch.append(item)
    # The CSV doubles as the editor's largest-first backlog.
    items = uncertain + [r for r in items if not r["geography_rank"]]
    return (
        dict(
            checked=len(rows),
            by_scope=dict(Counter(x["scope"] for x in items)),
            by_population=dict(Counter(x["population_scope"] for x in items)),
            single_source_populations=len(singles),
            compared=sum(bool(x["comparisons"]) for x in items),
            comparison_status=dict(Counter(x["comparison_status"] for x in items)),
            open_leads=len(leads),
            search_next=[x["id"] for x in batch],
        ),
        items,
        sorted(leads.values(), key=lambda l: (l["id"], l["url"], l["version"])),
    )


def receipt(db, id, outcome, url=None, published=None):
    prepare(db)
    if not any(r["id"] == id for r in records()) or outcome not in (
        "lead",
        "no-new-evidence",
        "reviewed",
        "unavailable",
    ):
        raise ValueError("Invalid search receipt")
    if outcome == "lead":
        u = urlsplit(url or "")
        publishers = json.loads((discover.ROOT / "data/publishers.json").read_text())
        if (
            u.scheme != "https"
            or u.netloc not in publishers
            or not u.path.strip("/")
            or u.query
            or u.fragment
            or re.search(r"[\s<>@\\]", url)
            or not published
            or date.fromisoformat(published) > datetime.now(direct.SGT).date()
        ):
            raise ValueError("Require dated, approved publisher URL")
    elif url or published:
        raise ValueError("A URL and date require a lead")
    since = (datetime.now(timezone.utc) - timedelta(hours=4)).isoformat()
    with db:
        if db.execute(
            "SELECT 1 FROM scope_searches WHERE id=? AND checked>? AND outcome=? AND url IS ? AND published IS ?",
            (id, since, outcome, url, published),
        ).fetchone():
            return False
        db.execute(
            "INSERT INTO scope_searches VALUES(?,?,?,?,?)",
            (id, verify.now(), outcome, url, published),
        )
    return True


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("id")
    parser.add_argument("outcome", choices=["lead", "no-new-evidence", "reviewed", "unavailable"])
    parser.add_argument("--url")
    parser.add_argument("--published")
    args = parser.parse_args()
    folder = discover.ROOT / ".local"
    os.umask(0o077)
    with (folder / "cycle.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        db = sqlite3.connect(
            (folder / "discovery.sqlite").as_uri() + "?mode=rw", uri=True
        )
        print("Recorded" if receipt(db, **vars(args)) else "Already recorded")
        db.close()
