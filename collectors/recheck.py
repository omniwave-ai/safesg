"""Check for corrections to already cited original notices without overwriting evidence."""
from datetime import datetime, timezone, timedelta
import json
import time
import direct
import verify
import population
import revision_review


def prepare(db):
    revision_review.prepare(db)
    db.execute(
        """CREATE TABLE IF NOT EXISTS change_queue(
      url TEXT, observed TEXT, first_seen TEXT, source_day TEXT, resolved TEXT, PRIMARY KEY(url,observed))"""
    )
    db.execute(
        """CREATE TABLE IF NOT EXISTS revisions(
        url TEXT PRIMARY KEY, checked TEXT NOT NULL, state TEXT NOT NULL,
        baseline TEXT NOT NULL, observed TEXT, observed_day TEXT, error TEXT)"""
    )


def resolve(db, url, fingerprint, reason):
    """A receipt only applies to the exact version that was read."""
    if not reason.strip() or len(reason) > 250:
        raise ValueError("Supply a concise editorial reason")
    with db:
        result = db.execute(
            "update change_queue set resolved=? where url=? and observed=? and resolved is null",
            (
                json.dumps(dict(at=verify.now(), reason=reason.strip())),
                url,
                fingerprint,
            ),
        )
        if result.rowcount != 1:
            raise ValueError("No matching unresolved revision")


def run(db, grouped, limit, news_limit=0):
    population.prepare(db)
    prepare(db)
    cutoff = (datetime.now(timezone.utc) - timedelta(hours=24)).isoformat()
    news_cutoff = (datetime.now(timezone.utc) - timedelta(days=7)).isoformat()
    # Give recent statements their own rotation without taking the historical slots.
    now = datetime.now(timezone.utc)
    window = now.astimezone(direct.SGT).date()
    since = (window - timedelta(days=6)).isoformat()
    urgent_cutoff = (now - timedelta(hours=4)).isoformat()
    recent = []
    eligible = []
    reporting = []
    for url, uses in grouped.items():
        origin = uses[0][0]["url"]
        kind = direct.publisher(origin)
        if not kind or origin.rstrip("/") != url:
            continue
        news = kind[1] != "primary"
        fresh = limit > 0 and (not news or news_limit > 0) and any(
            since <= day <= window.isoformat()
            for use in uses
            for day in [use[0].get("published") or ""]
            + ([u["date"] for u in use[1].get("updates", []) if u["source"] == origin] if len(use) > 1 else [])
        )
        if news and not fresh and (
            not news_limit
            or not any(
                len(use) > 1
                and use[1].get("geography", {}).get("scope") == "Undisclosed"
                for use in uses
            )
        ):
            continue
        row = db.execute(
            """SELECT e.digest,e.published,e.title,r.checked,r.error
              FROM evidence e LEFT JOIN revisions r USING(url)
              WHERE e.url=? AND e.error is null AND e.digest IS NOT NULL
              AND (r.checked IS NULL OR r.checked<=?)""",
            (url, urgent_cutoff if fresh else news_cutoff if news else cutoff),
        ).fetchone()
        if row and not verify.cooling_down(url, row[3], row[4]):
            digest, day, title, checked, _ = row
            (recent if fresh else reporting if news else eligible).append(
                (checked or "", url, origin, digest, day, title)
            )
    count = errors = 0
    isolated = dict(blocked_articles=0, date_conflicts=0)
    priority = sorted(recent)[:min(limit, 4)]
    for _, url, origin, baseline, day, title in (
        priority + sorted(eligible)[:limit] + sorted(reporting)[:news_limit]
    ):
        observed = new_day = error = None
        count += 1
        try:
            new_day, new_title, body = direct.article(
                origin,
                direct.read(origin),
                previous_title=title,
                previous_digest=baseline,
            )
            observed = verify.digest(body)
            state = (
                "same"
                if (observed, new_day, new_title) == (baseline, day, title)
                else "changed"
            )
        except Exception as exc:
            errors += 1
            state = "unavailable"
            kind, error = verify.retrieval_problem(url, exc)
            if kind:
                isolated[kind] += 1
        with db:
            if observed and not error:
                key = revision_review.signature(new_day, new_title, body)
                previous = db.execute(
                    "SELECT signature FROM revision_baselines WHERE url=?", (url,)
                ).fetchone()
                if previous and previous[0] == key:
                    state = "same"
                db.execute("INSERT OR REPLACE INTO revision_baselines VALUES(?,?,?)",
                           (url, key, revision_review.version(new_day, new_title, body)))
            db.execute(
                "INSERT OR REPLACE INTO revisions VALUES(?,?,?,?,?,?,?)",
                (url, verify.now(), state, baseline, observed, new_day, error),
            )
            # Keep an unresolved change even if the next check fails or the page reverts.
            if state == "changed":
                fingerprint = revision_review.version(new_day, new_title, body)
                population.remember(db, url, fingerprint, body)
                # A retired snapshot can reappear. It was never verified on its own.
                db.execute("""UPDATE change_queue SET resolved=NULL, first_seen=?
                    WHERE url=? AND observed=? AND resolved IS NOT NULL
                    AND json_extract(resolved,'$.review.disposition')='superseded'""",
                    (verify.now(), url, fingerprint))
                db.execute(
                    """INSERT OR IGNORE INTO change_queue
                (url,observed,first_seen,source_day) VALUES(?,?,?,?)""",
                    (
                        url,
                        fingerprint,
                        verify.now(),
                        new_day,
                    ),
                )
        time.sleep(0.5)
    problems = [
        dict(row)
        for row in db.execute(
            """select url,checked,error from revisions
                 where state='unavailable' order by checked desc"""
        )
        if row["url"] in grouped
    ]
    changes = [
        dict(row)
        for row in db.execute(
            """select url,first_seen,source_day,observed from change_queue
                 where resolved is null order by first_seen desc"""
        )
        if row["url"] in grouped
    ]
    return dict(
        attempts=count,
        recent_attempts=len(priority),
        news_attempts=min(len(reporting), news_limit) + sum(direct.publisher(r[2])[1] != "primary" for r in priority),
        failed=errors,
        **isolated,
        unavailable=problems,
        changes=changes,
    )


if __name__ == "__main__":
    import argparse, fcntl, sqlite3
    from discover import ROOT

    cli = argparse.ArgumentParser(
        description="Record a review of one version in the private queue"
    )
    cli.add_argument("url")
    cli.add_argument("fingerprint")
    cli.add_argument("--reason", required=True)
    args = cli.parse_args()
    with (ROOT / ".local/cycle.lock").open("r") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        db = sqlite3.connect(
            (ROOT / ".local/discovery.sqlite").as_uri() + "?mode=rw", uri=True
        )
        resolve(db, args.url, args.fingerprint, args.reason)
        print("Recorded one review. The next cycle refreshes the report.")
