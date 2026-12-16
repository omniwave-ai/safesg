"""Recount a SafeSG quarterly CSV using only its frozen JSON and Python 3."""
import argparse
import calendar
import csv
from collections import Counter
from datetime import datetime, timedelta, timezone
import hashlib
import json
from pathlib import Path
import re


def day(value):
    if not value or len(value) == 10:
        return value or ""
    when = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if not when.tzinfo:
        raise ValueError("Missing time zone")
    return when.astimezone(timezone(timedelta(hours=8))).date().isoformat()


def check(path, directory=None):
    match = re.fullmatch(r"(\d{4})-q([1-4])\.csv", path.name)
    if not match:
        raise ValueError("Expected YYYY-qN.csv")
    year, quarter = map(int, match.groups())
    months = [f"{year}-{quarter * 3 - i:02}" for i in (2, 1, 0)]
    end = f"{months[-1]}-{calendar.monthrange(year, quarter * 3)[1]}"
    with path.open(encoding="utf-8-sig", newline="") as f:
        actual = list(csv.DictReader(f))
    if not actual and not directory:
        raise ValueError("For a quarter with no rows supply --edition-dir")
    version = actual[0]["edition"] if actual else directory.name
    if not re.fullmatch(r"\d{4}-\d\d-\d\d\.[1-9]\d*", version):
        raise ValueError("Invalid edition")
    folder = directory or path.parents[1] / "releases" / version
    raw = (folder / "incidents.json").read_bytes()
    manifest = json.loads((folder / "manifest.json").read_bytes())
    if hashlib.sha256(raw).hexdigest() != manifest["sha256"]["incidents.json"]:
        raise ValueError("Edition checksum mismatch")
    data = json.loads(raw)
    if (data["release"]["version"] != version or manifest["version"] != version
            or data["release"]["through"] < end):
        raise ValueError("Edition does not cover this quarter")
    expected = {}
    counts = {m: Counter() for m in months}
    publications = set()
    for row in data["records"]:
        pdpc = row.get("regulatory") or {}
        first, published = day(row["disclosed"]), day(pdpc.get("published"))
        shown = first or published
        if first[:7] not in months and published[:7] not in months:
            continue
        basis = "Public disclosure" if first else "PDPC publication"
        if shown[:7] in months:
            counts[shown[:7]][basis] += 1
        if published[:7] in months:
            publications.add(pdpc["publication_url"])
        key = row["id"]
        name = row["organisation"]
        expected[key] = dict(
            quarter=f"{year}-Q{quarter}", edition=version, id=key,
            organisation="'" + name if re.match(r"^\s*[=+@-]", name) else name,
            status=row["status"], disclosed=first,
            disclosure_source=row["citations"].get("disclosed") or "",
            pdpc_published=published, pdpc_source=pdpc.get("publication_url") or "",
            pdpc_notified=pdpc.get("notified_pdpc") or "", occurred=day(row["occurred"]),
            listed=shown, listed_by=basis,
            in_disclosures=str(first[:7] in months).lower(),
            in_publications=str(published[:7] in months).lower(),
            in_timeline=str(shown[:7] in months).lower(),
            record="https://breaches.01-digital.com/incidents/" + key,
        )
    for row in actual:
        if expected.pop(row["id"], None) != row:
            raise ValueError("Missing, repeated or different record " + row["id"])
    if expected:
        raise ValueError("Omitted IDs " + ", ".join(sorted(expected)))
    total = sum(counts.values(), Counter())
    print(version, path.name, "checked", len(actual), "rows")
    for month, tally in counts.items():
        print(month, sum(tally.values()), "listings", dict(tally))
    print(sum(total.values()), "listings,", total["Public disclosure"],
          "disclosures,", len(publications), "distinct PDPC publications")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv_file", type=Path)
    parser.add_argument("--edition-dir", type=Path, help="Directory with manifest.json and incidents.json")
    args = parser.parse_args()
    check(args.csv_file, args.edition_dir)
