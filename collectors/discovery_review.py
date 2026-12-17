"""Private news reconciliation. The database is read-only and no report is published."""
import argparse
from collections import Counter, defaultdict
from contextlib import closing
from datetime import date, datetime, timedelta, timezone
import fcntl
import gzip
import json
import os
import sqlite3
import time
import tempfile
from urllib.parse import urlsplit

import crosscheck
import direct
import discover
import early


HOSTS = {
    key: "theindependent.sg"
    if key == "independent"
    else urlsplit(direct.FEEDS[key]).hostname
    for key in early.NEWS
}


def monitored(url):
    return urlsplit(url).hostname in HOSTS.values() and direct.publisher(url)


def headline_replay(db, grouped, check_missing=0):
    """Check cached headlines, optionally reading uncached published URLs in memory."""
    counts = {"matched": 0, "unmatched": 0, "unavailable": 0}
    misses, missing, checks = [], {}, {}
    for url in sorted(grouped):
        if not monitored(url):
            continue
        row = db.execute(
            "select title,error from evidence where url=?", (url,)
        ).fetchone()
        title = row[0] if row and not row[1] else None
        if not title:
            missing[url] = "uncached" if not row else "failed" if row[1] else "no title"
            if check_missing > 0 and not row:
                source = grouped[url][0][0]
                origin = source["url"]
                if monitored(origin) and discover.canonical(origin) == url:
                    check_missing -= 1
                    try:
                        day, current, _ = direct.article(origin, direct.read(origin))
                        if current and {
                            s.get("published") for s, _ in grouped[url]
                        } == {day}:
                            title = current
                            checks[url] = "verified"
                        else:
                            checks[url] = "check date or title"
                    except Exception as exc:
                        checks[url] = type(exc).__name__
                    time.sleep(0.5)
        if not title:
            counts["unavailable"] += 1
        elif direct.news_hint(urlsplit(url).path, title):
            counts["matched"] += 1
        else:
            counts["unmatched"] += 1
            misses.append(url)
    return dict(counts=counts, misses=misses, cache_gaps=missing, checks=checks)


def channels(db):
    """An imported citation or a name match is never a feed observation."""
    rows = "select source,url from observations"
    if has_receipts(db):
        rows += " union select source,url from news_receipts"
    if db.execute(
        "select 1 from sqlite_master where type='table' and name='early_news'"
    ).fetchone():
        rows += " union select source,url from early_news"
    by_url = defaultdict(set)
    for key, url in db.execute(rows):
        if (
            key in HOSTS
            and urlsplit(url).hostname == HOSTS[key]
            and direct.publisher(url)
        ):
            by_url[url].add(key)
    return by_url


def metrics(run, items, feeds):
    """Only compact aggregates go into the private cycle log."""
    finished = datetime.fromisoformat(run["finished"].replace("Z", "+00:00"))
    ages = defaultdict(list)
    for item in items:
        try:
            first = datetime.fromisoformat(
                (item["first_seen"] or "").replace("Z", "+00:00")
            )
        except ValueError:
            continue
        if first.tzinfo is not None and first <= finished:
            ages[item["disposition"]].append(int((finished - first).total_seconds()))
    return {
        "oldest_seconds": {key: max(values) for key, values in ages.items()},
        "failed_early_checks": run.get("early_news", {}).get("failed"),
        "failed_checks": sorted(k for k, v in run["checks"].items() if v.get("error")),
        "news_urls_observed": len(feeds),
        "news_urls_in_multiple_feeds": sum(len(keys) > 1 for keys in feeds.values()),
    }


def first_editions(folder, urls):
    """First surviving frozen file containing each citation, not publication time."""
    found = {}
    for path in sorted(
        folder.glob("*.json.gz"),
        key=lambda p: (p.name.split(".")[0], int(p.name.split(".")[1])),
    ):
        with gzip.open(path) as f:
            edition = json.loads(json.load(f)["incidents.json"])
        for record in edition["records"]:
            for source in record["sources"]:
                url = discover.canonical(source["url"])
                if url in urls:
                    found.setdefault(url, edition["release"]["version"])
    return found


def has_receipts(db):
    return (
        db.execute(
            "select 1 from sqlite_master where type='table' and name='news_receipts'"
        ).fetchone()
        is not None
    )


def stages(db, url, day, feeds):
    result = {}
    if feeds and has_receipts(db):
        stamps = [
            stamp
            for source, stamp in db.execute(
                "select source,seen from news_receipts where url=?", (url,)
            )
            if source in feeds
        ]
        if stamps:
            result["earliest_feed_receipt"] = min(
                stamps, key=lambda s: datetime.fromisoformat(s.replace("Z", "+00:00"))
            )
    # Exclude imports, including URLs initially seeded from the register.
    row = db.execute(
        """select c.source,c.first_seen,min(s.checked) from candidates c
           left join screenings s using(url) where c.url=? group by c.url""",
        (url,),
    ).fetchone()
    if not row or row[0] not in feeds:
        return result
    seen = datetime.fromisoformat(row[1].replace("Z", "+00:00"))
    if seen.tzinfo is None:
        return result
    lag = (seen.astimezone(direct.SGT).date() - date.fromisoformat(day)).days
    result.update(
        {
            "candidate_first_seen": row[1],
            "publication_to_intake_days": lag if lag >= 0 else None,
        }
    )
    if row[2]:
        screened = datetime.fromisoformat(row[2].replace("Z", "+00:00"))
        if screened.tzinfo is not None and screened >= seen:
            result["first_model_screen"] = row[2]
            result["intake_to_model_seconds"] = int((screened - seen).total_seconds())
    return result


def report(
    db, review, grouped, history, editions, check_missing=0, *, since=None, through=None
):
    run = review["run"]
    finished = datetime.fromisoformat(run["finished"].replace("Z", "+00:00"))
    end = through or finished.astimezone(direct.SGT).date()
    start = since or end - timedelta(days=6)
    feeds = channels(db)
    first_check = {}
    for key, stamp in db.execute(
        "select source,min(checked_at) from checks where error is null group by source"
    ):
        if key in HOSTS:
            local_day = (
                datetime.fromisoformat(stamp.replace("Z", "+00:00"))
                .astimezone(direct.SGT)
                .date()
            )
            host = HOSTS[key]
            first_check[host] = min(first_check.get(host, local_day), local_day)
    articles = {}
    for url, uses in grouped.items():
        days = sorted({s["published"] for s, _ in uses if s.get("published")})
        if not any(start.isoformat() <= d <= end.isoformat() for d in days):
            continue
        if monitored(url):
            keys = sorted(feeds.get(url, []))
            start_day = first_check.get(urlsplit(url).hostname)
            articles[url] = dict(
                kind="news",
                feeds=keys,
                first_successful_local_poll=start_day.isoformat()
                if start_day
                else None,
                **(stages(db, url, days[0], keys) if len(days) == 1 else {})
            )
        elif urlsplit(url).hostname == "links.sgx.com":
            articles[url] = dict(kind="filing")
        else:
            continue
        articles[url].update(published=days, ids=sorted({r["id"] for _, r in uses}))
    # A filing may have been reviewed before it was ever cited. Match exact URLs only.
    for receipt in history.get("receipts", []):
        if receipt["subject"] != "SGX" or receipt["outcome"] != "lead":
            continue
        day = receipt["published"]
        url = receipt["url"]
        if (
            start.isoformat() <= day <= end.isoformat()
            and urlsplit(url).hostname == "links.sgx.com"
        ):
            entry = articles.setdefault(
                url, dict(kind="filing", published=[day], ids=[])
            )
            entry["first_lead_receipt"] = min(
                receipt["checked"], entry.get("first_lead_receipt", receipt["checked"])
            )
    frozen = first_editions(editions, articles)
    for url, entry in articles.items():
        entry["first_frozen_edition"] = frozen.get(url)
    previously_filtered = {
        url: state
        for url, state in db.execute(
            "select url,disposition from candidates where disposition in ('context','excluded')"
        )
        if url in feeds
    }
    return dict(
        private=True,
        publication_authorised=False,
        generated_at=datetime.now(timezone.utc).isoformat(),
        cycle_finished=run["finished"],
        window_sgt=[start.isoformat(), end.isoformat()],
        metrics=metrics(run, review["items"], feeds),
        history_checked=history.get("checks", {}).get("started"),
        replay=headline_replay(db, grouped, check_missing),
        cited_news_seen=sum(bool(a.get("feeds")) for a in articles.values()),
        cited_news_total=sum(a["kind"] == "news" for a in articles.values()),
        weekly=articles,
        multiple_feeds={u: sorted(v) for u, v in feeds.items() if len(v) > 1},
        previous_outcomes=previously_filtered,
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--check-missing", type=int, choices=range(51), default=0, metavar="0..50"
    )
    args = parser.parse_args()
    os.umask(0o077)
    local = discover.ROOT / ".local"
    history = local / "historical-discovery.json"
    # Copy a consistent snapshot quickly. Do not hold the scheduled scan lock
    # while checking publishers or reading the frozen edition history.
    with closing(sqlite3.connect(":memory:")) as db:
        with (local / "cycle.lock").open("r") as lock:
            fcntl.flock(lock, fcntl.LOCK_SH | fcntl.LOCK_NB)
            uri = (local / "discovery.sqlite").as_uri() + "?mode=ro"
            with closing(sqlite3.connect(uri, uri=True)) as source:
                source.backup(db)
            review = json.loads((local / "review.json").read_text())
            archive = json.loads(history.read_text()) if history.exists() else {}
        db.execute("PRAGMA query_only=ON")
        result = report(
            db,
            review,
            crosscheck.sources(),
            archive,
            discover.ROOT / "data/editions",
            args.check_missing,
        )
    with tempfile.NamedTemporaryFile("w", dir=local, delete=False) as tmp:
        tmp.write(json.dumps(result, indent=2, sort_keys=True) + "\n")
    os.replace(tmp.name, local / "discovery-review.json")
    print(
        json.dumps(
            {
                "headlines": result["replay"]["counts"],
                "cache_gaps": dict(Counter(result["replay"]["cache_gaps"].values())),
                "cited_news_seen": result["cited_news_seen"],
                "cited_news_total": result["cited_news_total"],
            }
        )
    )


if __name__ == "__main__":
    main()
