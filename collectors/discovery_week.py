"""Reconcile completed Singapore weeks against a separate sample. Never publish."""
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta
import hashlib
import json
import os
import re
import tempfile
from urllib.parse import urlsplit

import benchmark
import crosscheck
import direct
import discovery_review as audit


def local_stamp(value):
    stamp = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if stamp.tzinfo is None:
        raise ValueError("Timestamp needs a timezone")
    return stamp.astimezone(direct.SGT)


def read(path, default):
    return json.loads(path.read_text()) if path.exists() else default


def save(path, data):
    with tempfile.NamedTemporaryFile("w", dir=path.parent, delete=False) as tmp:
        tmp.write(json.dumps(data, indent=2, sort_keys=True) + "\n")
    os.replace(tmp.name, path)


def digest(url):
    return hashlib.sha256(url.encode()).hexdigest()


def observe(folder, sample):
    """Retain URL hashes for dropped links and two daily examples per feed at most."""
    for key, (stamp, eligible, selected) in sample.items():
        day = local_stamp(stamp).date()
        file = folder / f"poll-{day}.json"
        data = read(file, {})
        row = data.setdefault(key, {"filtered": [], "examples": {}})
        row["filtered"] = sorted(
            set(row["filtered"]) | {digest(u) for u in eligible - selected}
        )
        # Independent of the headline matcher, queue and published register.
        # These are unreviewed examples, never classified as incidents.
        for url in eligible:
            group = (
                "topic"
                if re.search(
                    "cyber|breach|leak|privacy|personal-data|hack",
                    urlsplit(url).path,
                    re.I,
                )
                else "control"
            )
            old = row["examples"].get(group)
            if not old or digest(str(day) + url) < digest(str(day) + old["url"]):
                row["examples"][group] = dict(url=url, sampled=stamp)
        save(file, data)


def coverage(db, start, end, at):
    """Four-hour local check windows, never inferred from the newest scan."""
    slots = defaultdict(set)
    failures = Counter()
    checks = db.execute("select source,checked_at,error from checks")
    for key, stamp, error in checks:
        if key not in audit.HOSTS:
            continue
        instant = local_stamp(stamp)
        day = instant.date()
        if start <= day <= end and instant <= at:
            if error:
                failures[day, key] += 1
            else:
                slots[day, key].add(instant.hour // 4)
    result = {}
    for delta in range((end - start).days + 1):
        day = start + timedelta(days=delta)
        result[str(day)] = {
            k: dict(successful_windows=len(slots[day, k]), failures=failures[day, k])
            for k in sorted(audit.HOSTS)
        }
    return result


def poll_status(day, host, checks, today):
    if date.fromisoformat(day) >= today:
        return "day_open"
    channels = [checks[day][k] for k, h in audit.HOSTS.items() if h == host]
    if not any(check["successful_windows"] for check in channels):
        return (
            "failed" if any(check["failures"] for check in channels) else "no_history"
        )
    return "full" if all(c["successful_windows"] == 6 for c in channels) else "partial"


def retrieval(db, url, day, at):
    """A matching, dated cache entry is evidence of retrieval only."""
    row = db.execute(
        "select checked,published,digest,error from evidence where url=?", (url,)
    ).fetchone()
    if not row or not row[0] or local_stamp(row[0]) > at:
        return "no_receipt"
    if row[3]:
        return "failed"
    if not row[2] or not row[1]:
        return "incomplete"
    return "date_match" if row[1] == day else "date_conflict"


def period(day, start, end):
    if day is None:
        return "unknown"
    if day < start:
        return "earlier"
    return "during" if day <= end else "later"


def feed_day(first, published):
    if first is None:
        return "unknown"
    if first < published:
        return "before_publication"
    return "same_day" if first == published else "later"


def event_counts(reports):
    """Only group explicitly linked articles. Publishers can share a source."""
    groups = defaultdict(list)
    for row in reports:
        if "event" in row:
            groups[row["event"]].append(row)
    return dict(
        ungrouped_reports=sum("event" not in row for row in reports),
        total=len(groups),
        observed=sum(any(r["feeds"] for r in rows) for rows in groups.values()),
        observed_in_period=sum(
            any(r.get("feed_period") == "during" for r in rows)
            for rows in groups.values()
        ),
        multiple_hosts=sum(
            len({r["host"] for r in rows}) > 1 for rows in groups.values()
        ),
    )


def validation(local, db, review, start, end, grouped, editions):
    """Preserve the independent sample even when it overlaps the register."""
    at = local_stamp(review["run"]["finished"])
    history = read(local / "historical-discovery.json", {})
    data = audit.report(
        db, review, grouped, history, editions, since=start, through=end
    )
    feeds = audit.channels(db)
    checks = coverage(db, start, end, at)
    dropped = defaultdict(list)
    examples = []
    for day in checks:
        poll = read(local / "discovery-weeks" / f"poll-{day}.json", {})
        for key, item in poll.items():
            for code in item["filtered"]:
                dropped[code].append([day, key])
            for kind, example in item["examples"].items():
                channels = sorted(feeds.get(example["url"], []))
                examples.append(dict(feed=key, group=kind, feeds=channels, **example))
    independent = {}
    for source in read(local / "discovery-sample.json", []):
        day = date.fromisoformat(source["published"])
        if not start <= day <= end:
            continue
        url = source["url"].rstrip("/")
        if not audit.monitored(source["url"]) or url in independent:
            raise ValueError("Invalid or duplicate sample URL")
        result = source["assessment"]
        if result not in ("report", "context", "unrelated"):
            raise ValueError("Invalid sample label")
        independent[url] = dict(
            published=[str(day)],
            assessment=result,
            feeds=sorted(feeds.get(url, [])),
            host=urlsplit(url).hostname,
            retrieval=retrieval(db, url, str(day), at),
        )
        if "event" in source:
            event = source["event"]
            if (
                result != "report"
                or not isinstance(event, str)
                or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_-]{0,63}", event)
            ):
                raise ValueError("Invalid sample event")
            independent[url]["event"] = event
        independent[url].update(
            audit.stages(db, url, str(day), independent[url]["feeds"])
        )
        # A human decision must have its own explicit receipt, never a model time.
        if "decision" in source or "reviewed_at" in source:
            if (
                source.get("decision") not in ("include", "exclude", "hold")
                or not source.get("reviewed_at")
                or local_stamp(source["reviewed_at"]) > at
                or local_stamp(source["reviewed_at"]).date() < day
            ):
                raise ValueError("Invalid editorial receipt")
            independent[url].update(
                decision=source["decision"], reviewed_at=source["reviewed_at"]
            )
    news = {u: item for u, item in data["weekly"].items() if item["kind"] == "news"}
    for batch in (news, independent):
        for url, item in batch.items():
            if len(item["published"]) != 1:
                item["outcome"] = "date_conflict"
                continue
            day = item["published"][0]
            status = poll_status(day, urlsplit(url).hostname, checks, at.date())
            item["poll_coverage"] = status
            rejected = [x for x in dropped[digest(url)] if x[0] >= day]
            if rejected:
                item["filtered_on"] = rejected
            if item["feeds"]:
                # Lifetime observations may have arrived after the story or week.
                seen = item.get("candidate_first_seen")
                receipts = [
                    local_stamp(stamp).date()
                    for stamp in (seen, item.get("earliest_feed_receipt"))
                    if stamp and local_stamp(stamp) <= at
                ]
                first = min(receipts, default=None)
                item["feed_period"] = period(first, start, end)
                item["feed_day"] = feed_day(first, date.fromisoformat(day))
                item["outcome"] = "observed"
                intake = (
                    local_stamp(seen).date()
                    if seen and local_stamp(seen) <= at
                    else None
                )
                item["intake_period"] = period(intake, start, end)
            elif rejected:
                item["outcome"] = "filtered"
            elif status == "full":
                item["outcome"] = "unobserved"
            else:
                item["outcome"] = "insufficient_history"
    reports = [row for row in independent.values() if row["assessment"] == "report"]
    counts = dict(
        start=str(start),
        end=str(end),
        cited_news=dict(Counter(x["outcome"] for x in news.values())),
        sample_reports=dict(Counter(x["outcome"] for x in reports)),
        sample_retrieval=dict(Counter(x["retrieval"] for x in reports)),
        sample_feed_day=dict(
            Counter(x.get("feed_day", "no_feed_receipt") for x in reports)
        ),
        sample_events=event_counts(reports),
        sample_other=len(independent) - len(reports),
        sample_intake=dict(
            Counter(x["intake_period"] for x in reports if x["outcome"] == "observed")
        ),
        cited_intake=dict(
            Counter(
                x["intake_period"] for x in news.values() if x["outcome"] == "observed"
            )
        ),
        shared_urls=len(news.keys() & independent.keys()),
        unique_comparison_urls=len(news.keys() | independent.keys()),
        multiple_channels=sum(
            len(feeds.get(u, [])) > 1 for u in news.keys() | independent.keys()
        ),
        sampled_links=len(examples),
        coverage=dict(
            Counter(
                poll_status(day, host, checks, at.date())
                for day in checks
                for host in set(audit.HOSTS.values())
            )
        ),
    )
    # These supplementary aggregates describe the full snapshot.
    data["snapshot"] = {
        key: data.pop(key)
        for key in ("metrics", "replay", "multiple_feeds", "previous_outcomes")
    }
    data.update(
        summary=counts,
        checks_by_day=checks,
        independent=independent,
        unreviewed_examples=examples,
    )
    return data


def update(local, db, review, sample, *, wait_for_searches=False):
    """Write each closed Monday–Sunday period once. Retry missing output next run."""
    folder = local / "discovery-weeks"
    folder.mkdir(mode=0o700, exist_ok=True)
    observe(folder, sample)
    today = local_stamp(review["run"]["finished"]).date()
    end = today - timedelta(days=today.weekday() + 1)
    start = end - timedelta(days=6)
    target = folder / f"week-{start}.json"
    if target.exists():
        result = read(target, {})
    elif wait_for_searches and not (folder / f"search-{start}.json").exists():
        # Retain feed observations while the independent comparison is pending.
        # Never close a week or reuse a previous week's rate for this period.
        return dict(start=str(start), end=str(end), awaiting_searches=True, benchmark=None)
    else:
        result = validation(
            local,
            db,
            review,
            start,
            end,
            crosscheck.sources(),
            local.parent / "data/editions",
        )
        result["search_receipt"] = benchmark.receipt_for(folder, result)
        save(target, result)
    return {**result["summary"], "benchmark": benchmark.refresh(folder)}


def preview(local):
    """Read the current week through the latest cycle without closing it."""
    from contextlib import closing
    import fcntl
    import sqlite3

    with (local / "cycle.lock").open("r") as lock:
        fcntl.flock(lock, fcntl.LOCK_SH | fcntl.LOCK_NB)
        review = read(local / "review.json", {})
        today = local_stamp(review["run"]["finished"]).date()
        uri = (local / "discovery.sqlite").as_uri() + "?mode=ro"
        with closing(sqlite3.connect(uri, uri=True)) as db:
            result = validation(
                local,
                db,
                review,
                today - timedelta(days=today.weekday()),
                today,
                crosscheck.sources(),
                local.parent / "data/editions",
            )
    result["provisional"] = True
    return result


if __name__ == "__main__":
    from pathlib import Path

    local = Path(__file__).resolve().parents[1] / ".local"
    result = preview(local)
    save(local / "discovery-preview.json", result)
    metrics = benchmark.refresh(local / "discovery-weeks", result)
    print(
        json.dumps(
            dict(provisional=True, benchmark=metrics, **result["summary"]), indent=2
        )
    )
