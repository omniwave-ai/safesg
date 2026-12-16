"""Reconcile completed Singapore weeks against a separate sample. Never publish."""
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta
import hashlib
import json
import os
import re
import tempfile
from urllib.parse import urlsplit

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
            published=[str(day)], assessment=result, feeds=sorted(feeds.get(url, []))
        )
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
                item["outcome"] = "observed"
                item["intake_period"] = (
                    "unknown"
                    if not seen
                    else "later"
                    if local_stamp(seen).date() > end
                    else "earlier"
                    if local_stamp(seen).date() < start
                    else "during"
                )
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


def update(local, db, review, sample):
    """Write each closed Monday–Sunday period once. Retry missing output next run."""
    folder = local / "discovery-weeks"
    folder.mkdir(mode=0o700, exist_ok=True)
    observe(folder, sample)
    today = local_stamp(review["run"]["finished"]).date()
    end = today - timedelta(days=today.weekday() + 1)
    start = end - timedelta(days=6)
    target = folder / f"week-{start}.json"
    if target.exists():
        return read(target, {})["summary"]
    result = validation(
        local,
        db,
        review,
        start,
        end,
        crosscheck.sources(),
        local.parent / "data/editions",
    )
    save(target, result)
    return result["summary"]
