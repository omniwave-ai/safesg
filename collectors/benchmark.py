"""Private comparison of closed discovery weeks. No network calls or queue writes."""
import argparse
from collections import Counter, defaultdict
import csv
from datetime import date, datetime, timedelta
import hashlib
import json
import os
from pathlib import Path
import tempfile

import discovery_review as audit
from direct import SGT

PUBLISHERS = {
    key: host
    for key, host in audit.HOSTS.items()
    if key not in {"cna_topic", "ms_news_search"}
}
STATES = {"complete", "partial", "blocked"}


def sample_digest(rows):
    # Bind the search receipt to the assessed items, excluding subsequent editorial decisions.
    labels = sorted(
        (url, row["published"][0], row["assessment"], row.get("event", ""))
        for url, row in rows.items()
    )
    return hashlib.sha256(json.dumps(labels).encode()).hexdigest()


def record_searches(local, monday, results, now):
    """Record actual searches after Sunday, before the first closing scan."""
    end = monday + timedelta(days=6)
    if monday.weekday() or now.tzinfo is None or now.astimezone(SGT).date() <= end:
        raise ValueError("Choose a completed Monday to Sunday week in Singapore")
    if set(results) != set(PUBLISHERS) or not set(results.values()) <= STATES:
        raise ValueError(
            "Record all six publisher outcomes as complete, partial or blocked"
        )
    folder = local / "discovery-weeks"
    folder.mkdir(mode=0o700, exist_ok=True)
    if (folder / f"week-{monday}.json").exists():
        raise ValueError("Week already closed")
    path = local / "discovery-sample.json"
    sample = {}
    for row in json.loads(path.read_text()) if path.exists() else []:
        if not monday <= date.fromisoformat(row["published"]) <= end:
            continue
        url = row["url"].rstrip("/")
        if url in sample or not audit.monitored(row["url"]):
            raise ValueError("Invalid or duplicate sample URL")
        sample[url] = dict(row, published=[row["published"]])
    receipt = dict(
        start=str(monday),
        end=str(end),
        searched=now.astimezone(SGT).isoformat(),
        publishers=results,
        sample_sha256=sample_digest(sample),
    )
    target = folder / f"search-{monday}.json"
    if target.exists():
        old = json.loads(target.read_text())
        if {**receipt, "searched": old["searched"]} != old:
            raise ValueError("Search receipt already exists with different evidence")
        return old
    with tempfile.NamedTemporaryFile("w", dir=folder, delete=False) as tmp:
        json.dump(receipt, tmp, sort_keys=True, indent=2)
    try:
        os.link(tmp.name, target)
    finally:
        os.unlink(tmp.name)
    return receipt


def receipt_for(folder, data):
    # Only attach the contemporaneous receipt. Never reconstruct one from later searches.
    path = folder / ("search-" + data["summary"]["start"] + ".json")
    if not path.exists():
        return None
    try:
        return json.loads(path.read_text())
    except (OSError, ValueError):
        return None


def valid_receipt(receipt, rows, start, end, finished):
    try:
        stamp = datetime.fromisoformat(receipt["searched"])
        sources = receipt["publishers"]
        return (
            stamp.tzinfo is not None
            and receipt["start"] == str(start)
            and receipt["end"] == str(end)
            and set(sources) == set(PUBLISHERS)
            and set(sources.values()) <= STATES
            and receipt["sample_sha256"] == sample_digest(rows)
            and end < stamp.astimezone(SGT).date()
            and stamp <= finished
        )
    except (KeyError, TypeError, AttributeError, ValueError):
        return False


def measure(data):
    summary = data["summary"]
    start = date.fromisoformat(summary["start"])
    end = date.fromisoformat(summary["end"])
    finished = datetime.fromisoformat(data["cycle_finished"].replace("Z", "+00:00"))
    closed = (
        not data.get("provisional")
        and start.weekday() == 0
        and end - start == timedelta(days=6)
        and finished.tzinfo is not None
        and finished.astimezone(SGT).date() > end
    )
    # One URL per sample item. Include missed, inaccessible and undated pickups in the denominator.
    reports = {
        u: r for u, r in data["independent"].items() if r["assessment"] == "report"
    }
    days = {str(start + timedelta(days=i)) for i in range(7)}
    checks = data["checks_by_day"]
    full_days = sum(
        all(
            checks.get(day, {}).get(k, {}).get("successful_windows") == 6
            for k, h in audit.HOSTS.items()
            if h == host
        )
        for day in days
        for host in PUBLISHERS.values()
    )
    windows = sum(
        checks.get(day, {}).get(key, {}).get("successful_windows", 0)
        for day in days
        for key in audit.HOSTS
    )
    receipt = data.get("search_receipt") or {}
    valid = closed and valid_receipt(receipt, data["independent"], start, end, finished)
    sources = receipt["publishers"] if valid else {}
    complete = sum(v == "complete" for v in sources.values()) if valid else 0
    events = defaultdict(list)
    for row in reports.values():
        if row.get("event"):
            events[row["event"]].append(row)
    # The frozen report keeps article receipts and repeated stories separate.
    # A day-level dateline cannot establish the hour of publication.
    delays = sorted(
        r["intake_to_model_seconds"] for r in reports.values()
        if type(r.get("intake_to_model_seconds")) is int and r["intake_to_model_seconds"] >= 0
    )
    gaps = Counter(
        (r["host"], r.get("outcome")) for r in reports.values()
        if r.get("outcome") in ("filtered", "unobserved")
    )
    counts = Counter(row.get("outcome") for row in reports.values())
    ungrouped = sum(not row.get("event") for row in reports.values())

    # Late polling must not improve last week's on-time numerator.
    def in_week(row):
        return row.get("feed_period") == "during" and row.get("feed_day") in (
            "same_day",
            "later",
        )

    observed = sum(in_week(r) for r in reports.values())
    same_day = sum(in_week(r) and r["feed_day"] == "same_day" for r in reports.values())
    events_seen = sum(any(in_week(r) for r in group) for group in events.values())
    events_same_day = sum(
        any(
            in_week(r) and r["feed_day"] == "same_day" and r["published"][0] == first
            for r in group
        )
        for group in events.values()
        for first in [min(r["published"][0] for r in group)]
    )
    unknown = sum(
        r["outcome"] == "observed"
        and r.get("feed_day") in (None, "unknown", "before_publication")
        for r in reports.values()
    )
    blocked = []
    if not closed:
        blocked.append("open_week")
    if full_days != 7 * len(PUBLISHERS):
        blocked.append("poll_gaps")
    if not valid:
        blocked.append("no_verified_search_receipt")
    elif complete < len(PUBLISHERS):
        blocked.append("search_gaps")
    if not reports:
        blocked.append("empty_sample")
    if ungrouped:
        blocked.append("ungrouped")
    if unknown:
        blocked.append("timing_gaps")
    if counts["insufficient_history"]:
        blocked.append("insufficient_history")

    def rate(n, d):
        return None if blocked or not d else round(100 * n / d, 1)

    return dict(
        start=str(start),
        end=str(end),
        comparable=not blocked,
        limits="|".join(blocked),
        publisher_days_full=full_days,
        publisher_days_expected=7 * len(PUBLISHERS),
        windows=windows,
        windows_expected=42 * len(audit.HOSTS),
        searches_complete=complete if valid else None,
        searches_expected=len(PUBLISHERS),
        searches_partial="|".join(
            sorted(k for k, v in sources.items() if v == "partial")
        ),
        searches_blocked="|".join(
            sorted(k for k, v in sources.items() if v == "blocked")
        ),
        zero_reports="|".join(
            sorted(
                k
                for k, v in sources.items()
                if v == "complete"
                and not any(r["host"] == PUBLISHERS[k] for r in reports.values())
            )
        ),
        reports=len(reports),
        intake_to_screen_timed=len(delays),
        intake_to_screen_median_seconds=(
            (delays[len(delays)//2]+delays[(len(delays)-1)//2])/2 if delays else None
        ),
        pickup_gaps_by_host="|".join(
            f"{host} {kind} {n}" for (host,kind),n in sorted(gaps.items())
        ),
        already_cited=len(reports.keys() & data["weekly"].keys()),
        observed_ever=counts["observed"],
        observed_in_week=observed,
        same_day=same_day,
        timing_unknown=unknown,
        after_week=sum(r.get("feed_period") == "later" for r in reports.values()),
        filtered=counts["filtered"],
        unobserved=counts["unobserved"],
        insufficient_history=counts["insufficient_history"],
        dated_copies=sum(r.get("retrieval") == "date_match" for r in reports.values()),
        failed_reads=sum(r.get("retrieval") == "failed" for r in reports.values()),
        unknown_reads=sum(
            r.get("retrieval") in (None, "no_receipt") for r in reports.values()
        ),
        incomplete_reads=sum(
            r.get("retrieval") == "incomplete" for r in reports.values()
        ),
        conflicting_reads=sum(
            r.get("retrieval") == "date_conflict" for r in reports.values()
        ),
        events=len(events),
        ungrouped=ungrouped,
        events_in_week=events_seen,
        events_same_day=events_same_day,
        report_percent=rate(observed, len(reports)),
        event_percent=rate(events_seen, len(events)),
        same_day_event_percent=rate(events_same_day, len(events)),
    )


def refresh(folder, preview=None):
    """Regenerate a private weekly series from immutable snapshots, never live candidate state."""
    rows = [
        measure(json.loads(path.read_text()))
        for path in sorted(folder.glob("week-????-??-??.json"))
    ]
    if preview is not None:
        if not preview.get("provisional"):
            raise ValueError("Expected an open preview")
        rows.append(measure(preview))
    if not rows:
        return None
    name = "benchmark-preview.csv" if preview is not None else "benchmark.csv"
    with tempfile.NamedTemporaryFile("w", dir=folder, newline="", delete=False) as tmp:
        writer = csv.DictWriter(tmp, fieldnames=rows[0].keys())
        writer.writeheader()
        writer.writerows(rows)
    os.replace(tmp.name, folder / name)
    return rows[-1]


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--record", type=date.fromisoformat, metavar="MONDAY")
    cli.add_argument("outcomes", nargs="*", metavar="PUBLISHER=STATUS")
    args = cli.parse_args()
    local = Path(__file__).resolve().parents[1] / ".local"
    if args.record:
        if len(args.outcomes) != len(PUBLISHERS):
            cli.error("Supply one outcome for each of " + ", ".join(sorted(PUBLISHERS)))
        result = record_searches(
            local,
            args.record,
            dict(s.split("=", 1) for s in args.outcomes),
            datetime.now(SGT),
        )
    elif args.outcomes:
        cli.error("Use --record MONDAY to record searches")
    else:
        result = refresh(local / "discovery-weeks")
    print(json.dumps(result, indent=2))
