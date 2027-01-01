"""Reproduce the Q3 2026 listing dates from the pinned public SafeSG archive."""
import csv
import gzip
import hashlib
import json
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

EDITION = "2026-12-16.7"
ARCHIVE = Path(__file__).resolve().parents[1] / "data" / "editions" / (EDITION + ".json.gz")
START, END = "2026-07-01", "2026-10-01"


def day(value):
    if not value or len(value) == 10:
        return value or ""
    stamp = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if stamp.tzinfo is None:
        raise ValueError("Timestamp requires an offset")
    return stamp.astimezone(timezone(timedelta(hours=8))).date().isoformat()


def listings(archive):
    manifest = json.loads(archive["manifest.json"])
    raw = archive["incidents.json"].encode("utf-8")
    if hashlib.sha256(raw).hexdigest() != manifest["sha256"]["incidents.json"]:
        raise ValueError("Incident checksum mismatch")
    data = json.loads(raw)
    if manifest["version"] != EDITION or data["release"]["version"] != EDITION:
        raise ValueError("Unexpected edition")
    rows = []
    seen = set()
    for record in data["records"]:
        key = record["id"]
        if key in seen:
            raise ValueError("Duplicate incident " + key)
        seen.add(key)
        pdpc = record["regulatory"] or {}
        disclosure = day(record["disclosed"])
        listed = disclosure or day(pdpc.get("published"))
        if START <= listed < END:
            basis = "Public disclosure" if disclosure else "PDPC publication"
            rows.append((key, listed, basis, day(pdpc.get("notified_pdpc"))))
    return sorted(rows, key=lambda row: (row[1], row[0]))


if __name__ == "__main__":
    with gzip.open(ARCHIVE, "rt", encoding="utf-8") as source:
        rows = listings(json.load(source))
    publications = [r for r in rows if r[2] == "PDPC publication"]
    earlier = sum(bool(row[3]) and row[3] < START for row in publications)
    writer = csv.writer(sys.stdout, lineterminator="\n")
    writer.writerow(["id", "listed", "listed_by", "notified_pdpc"])
    writer.writerows(rows)
    print(f"Edition {EDITION} · {len(rows)} listings · {len(rows)-len(publications)} by "
          f"disclosure · {len(publications)} by PDPC publication · {earlier} of the "
          "latter notified before July", file=sys.stderr)
