"""Three offline SafeSG examples. Run with Python 3.8+ in the extracted folder."""
import argparse
import collections
import datetime as dt
import json
from pathlib import Path
import statistics

ROOT = Path(__file__).resolve().parent


def read(name):
    return json.loads((ROOT / name).read_text(encoding="utf-8"))


def calendar_day(value):
    if "T" not in value:
        return dt.date.fromisoformat(value)
    moment = dt.datetime.fromisoformat(value.replace("Z", "+00:00"))
    if moment.tzinfo is None:
        raise ValueError("Expected offset")
    return moment.astimezone(dt.timezone(dt.timedelta(hours=8))).date()


def timing(records, dates):
    """Keep same-day disclosures, separate missing dates and flag reversed pairs."""
    pairs, missing, reversed_dates = [], [], []
    for row in records:
        start, end = dates[row["id"]], row["disclosed"]
        if not start or not end:
            missing.append(row["id"])
            continue
        days = (calendar_day(end) - calendar_day(start)).days
        if days < 0:
            reversed_dates.append(row["id"])
        else:
            pairs.append({"id": row["id"], "days": days})
    return {
        "interval": "Recorded discovery to first public disclosure, in calendar days",
        "total": len(records),
        "usable": len(pairs),
        "median_days": statistics.median(p["days"] for p in pairs) if pairs else None,
        "missing": missing,
        "reversed_dates": reversed_dates,
        "pairs": pairs,
    }


def suppliers(links):
    """Retain service and evidence links. Sharing a supplier cannot establish cause."""
    groups = collections.defaultdict(list)
    for row in links:
        groups[row["provider"]].append(row)
    return {"providers": dict(sorted(groups.items()))}


def coverage(records):
    """Compare listing routes within the register. Sector totals cannot measure risk."""
    groups = collections.defaultdict(collections.Counter)
    for row in records:
        groups[row["sector"]][row["listed_by"]] += 1
    return {"sectors": dict(sorted(groups.items()))}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("project", choices=("timing", "suppliers", "coverage"))
    args = parser.parse_args()
    register = read("incidents.json")
    records = register["records"]
    edition = register["edition"]
    ids = {r["id"] for r in records}
    if len(ids) != len(records):
        parser.error("Duplicate incident ID")
    if args.project == "coverage":
        result = coverage(records)
    else:
        source = read("discovery.json" if args.project == "timing" else "suppliers.json")
        if source["edition"] != edition:
            parser.error("Use files from the same edition")
        if args.project == "timing":
            if set(source["dates"]) != ids:
                parser.error("Mismatched discovery dates")
            result = timing(records, source["dates"])
        else:
            if any(row["id"] not in ids for row in source["links"]):
                parser.error("Unknown supplier link")
            result = suppliers(source["links"])
    print(json.dumps({"edition": edition, "project": args.project, **result}, indent=2))


if __name__ == "__main__":
    main()
