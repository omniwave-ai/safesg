"""Private, version-specific decisions for cited articles. Default to a read-only plan."""
import argparse
from contextlib import nullcontext
import fcntl
import json
import re
import sqlite3
from pathlib import Path

import crosscheck
import direct
import discover
import verify


def version(day, title, body):
    return verify.digest(json.dumps([day, title, verify.digest(body)]))


def signature(day, title, body):
    # Keep every factual paragraph, including caveats, corrections and new dates.
    # Strip only recognised publisher furniture, never the remainder after a heading.
    text = re.sub(r"\bThis article is more than \d+ (?:hours?|days?|weeks?|months?|years?) old\b"
                  r"|\bYour 20\d\d recap is here: Explore ST Rewind now\b"
                  r"|\bFollow us on (?:Whatsapp|Telegram) for the latest updates\b",
                  " ", body)
    return version(day, " ".join(title.split()), " ".join(text.split()))


def context(uses):
    return verify.digest(json.dumps(sorted((r["id"], verify.digest(json.dumps(
        r, sort_keys=True))) for _, r in uses)))


def prepare(db):
    db.execute("""CREATE TABLE IF NOT EXISTS revision_baselines(
        url TEXT PRIMARY KEY, signature TEXT NOT NULL, observed TEXT NOT NULL)""")
    db.execute("""CREATE TABLE IF NOT EXISTS revision_reviews(
        url TEXT, observed TEXT, decision TEXT NOT NULL,
        PRIMARY KEY(url, observed, decision))""")


def apply(db, decisions, grouped, current):
    """All new receipts in a single transaction. Prior identical receipts are idempotent."""
    results = []
    seen = set()
    with db:
        prepare(db)
        for item in decisions:
            url, old, reviewed = (item[k] for k in ("url", "observed", "reviewed"))
            if (url, old) in seen:
                raise ValueError("Duplicate version")
            seen.add((url, old))
            uses = grouped[url]
            ids = sorted({r["id"] for _, r in uses})
            reasons = item["reasons"]
            if (not ids or sorted(reasons) != ids or context(uses) != item["context"]
                    or not all(isinstance(s, str) and 12 <= len(s.strip()) <= 500 for s in reasons.values())):
                raise ValueError("Review every linked incident against the current register")
            disposition = "verified" if old == reviewed else "superseded"
            if item["disposition"] != disposition:
                raise ValueError("Historical versions cannot be marked verified by a different snapshot")
            row = db.execute("SELECT resolved, source_day FROM change_queue WHERE url=? AND observed=?",
                             (url, old)).fetchone()
            if not row:
                raise ValueError("Unknown version")
            if row[0]:
                prior = json.loads(row[0])
                if prior.get("review") != item:
                    raise ValueError("Existing receipt differs")
                results.append("already recorded")
                continue
            day, title, body = current[url]
            if version(day, title, body) != reviewed or (row[1] and day != row[1]):
                raise ValueError("Source changed or publication date differs. Reopen review")
            receipt = json.dumps(dict(at=verify.now(), review=item), ensure_ascii=False)
            db.execute("INSERT INTO revision_reviews VALUES(?,?,?)", (url, old, receipt))
            if db.execute("""UPDATE change_queue SET resolved=? WHERE url=? AND observed=?
                              AND resolved IS NULL""", (receipt, url, old)).rowcount != 1:
                raise ValueError("Version changed during review")
            db.execute("INSERT OR REPLACE INTO revision_baselines VALUES(?,?,?)",
                       (url, signature(day, title, body), reviewed))
            results.append(disposition)
    return results


def fetch(db, grouped, urls):
    current = {}
    for url in sorted(urls):
        origin = grouped[url][0][0]["url"]
        title, digest = db.execute("SELECT title,digest FROM evidence WHERE url=?", (url,)).fetchone()
        current[url] = direct.article(origin, direct.read(origin),
                                      previous_title=title, previous_digest=digest)
    return current


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("packet", type=Path)
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument("--draft", action="store_true", help="Create a private worksheet for pending URLs")
    modes.add_argument("--apply", action="store_true", help="Record decisions on the scanner host")
    args = parser.parse_args()
    rows = [] if args.draft else json.loads(args.packet.read_text())
    if not args.draft and not rows:
        parser.error("Empty review")
    local = discover.ROOT / ".local"
    grouped = crosscheck.sources()
    mode = "rw" if args.apply else "ro"
    with ((local / "cycle.lock").open("r") if args.apply else nullcontext()) as handle:
        if args.apply:
            fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
        db = sqlite3.connect((local / "discovery.sqlite").as_uri() + "?mode=" + mode, uri=True)
        if not args.apply:
            preview = sqlite3.connect(":memory:")
            db.backup(preview)
            db.close()
            db = preview
        if args.draft:
            import os
            os.umask(0o077)
            if not args.packet.resolve().is_relative_to(local.resolve()):
                parser.error("Keep review packets under .local")
            pending = [(u, v) for u, v in db.execute(
                "SELECT url, observed FROM change_queue WHERE resolved IS NULL ORDER BY url, observed"
            ) if u in grouped]
            pages = {}
            blocked = []
            for url in sorted({u for u, _ in pending}):
                try:
                    pages.update(fetch(db, grouped, [url]))
                except (ValueError, OSError, TypeError) as exc:
                    blocked.append(dict(url=url, error=type(exc).__name__))
            for url, old in pending:
                if url not in pages:
                    continue
                reviewed = version(*pages[url])
                rows.append(dict(url=url, observed=old, reviewed=reviewed,
                    context=context(grouped[url]), disposition="verified" if old == reviewed else "superseded",
                    reasons={r["id"]: "" for _, r in grouped[url]}))
            with args.packet.open("x") as f:
                json.dump(rows, f, indent=2)
            print(json.dumps(dict(templates=len(rows), unavailable=blocked)))
            db.close()
            return
        current = fetch(db, grouped, {r["url"] for r in rows})
        print(json.dumps(dict(applied=args.apply, results=apply(db, rows, grouped, current))))
        db.close()


if __name__ == "__main__":
    main()
