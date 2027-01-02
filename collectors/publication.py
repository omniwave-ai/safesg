"""Checks for data-only editions. Never retry writes, evidence checks or deployments."""
import hashlib
import json
import re
import subprocess
from pathlib import Path

CONTENT = {
    "data/" + key + ".json" for key in (
        "release", "harm-scores", "incident-context", "notices", "advisories",
        "source-checks", "publishers", "notice-requests",
    )
} | {"src/newsroom.json", "src/brands.json", "src/mark-reviews.json"}
ACCOUNTING = "test/verified-counts.test.mjs"
BROWSERS = ("check", "check:hosted", "check:mobile", "check:ticker")


def validate_files(names, edition, ids, *, generated_test=False):
    allowed = CONTENT | {"data/incidents/" + key + ".json" for key in ids}
    archives = {f"data/{folder}/{edition}.json.gz" for folder in ("editions", "assessment-editions")}
    if generated_test:
        allowed = allowed | {ACCOUNTING}
    if not names <= allowed | archives or not archives | {"data/release.json"} <= names:
        raise ValueError("Unexpected or incomplete content release")


def check_exports(dist, edition):
    """Match the frozen checksums, API, static pages and ticker to the same edition."""
    def read(name):
        return json.loads((dist / name).read_bytes())

    manifest = read("manifest.json")
    if manifest["version"] != edition or read("recent-events.json")["edition"] != edition:
        raise ValueError("Unexpected edition")
    if not {"incidents.json", "notices.json", "incidents.csv"} <= manifest["sha256"].keys():
        raise ValueError("Missing export checksums")
    for name, digest in manifest["sha256"].items():
        if Path(name).name != name or hashlib.sha256((dist / name).read_bytes()).hexdigest() != digest:
            raise ValueError("Export mismatch: " + name)
    rows = read("incidents.json")["records"]
    keys = {row["id"] for row in rows}
    if not rows or len(keys) != len(rows) or len(rows) != manifest["records"]:
        raise ValueError("Missing or duplicated incident")
    for row in rows:
        key = row["id"]
        if not re.fullmatch(r"SG-[0-9]{4,}", key):
            raise ValueError("Invalid incident ID")
        single = read(f"api/v1/incidents/{key}.json")
        if single["edition"] != edition or single["record"] != row:
            raise ValueError("Incident export mismatch: " + key)
        if key not in (dist / "incidents" / (key + ".html")).read_text():
            raise ValueError("Missing incident page: " + key)
    for item in read("recent-events.json")["items"]:
        if item.get("id") is not None and item["id"] not in keys:
            raise ValueError("Unknown ticker incident")


def content_checks(execute, dist, edition):
    execute("npm", "test")
    execute("node", "scripts/search-check.mjs")
    check_exports(dist, edition)


def browser_checks(run, record):
    """Repeat only an individual timed-out browser suite, once, in a fresh process."""
    failures = []
    for suite in BROWSERS:
        for attempt in (1, 2):
            try:
                code, output = run(suite)
                transient = bool(re.search(r"TimeoutError|Timeout \d+ms exceeded|target closed", output, re.I))
            except subprocess.TimeoutExpired:
                code, transient = 124, True
            record(suite, attempt, code)
            if not code:
                break
            if attempt == 2 or not transient:
                failures.append(suite)
                break
    return failures
