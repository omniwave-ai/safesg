"""Run one private discovery and verification cycle, safe for a local scheduler."""
import argparse
import csv
import fcntl
import json
import os
import sqlite3
import subprocess
import sys
import discover
import discovery_review
import discovery_week
from discovery_review import headline_replay
import verify
import audit
from collections import Counter
from urllib.parse import urlsplit
import crosscheck
import direct
import recheck
import notices
import health
import status_sync
import impact
import population
import reassessment
import issuers
import timing


def export(db):
    entries = []
    by_id = {r["id"]: r for r in population.records()}
    hints = crosscheck.hints(db, by_id)
    for row in db.execute(
        """SELECT c.url, c.source, c.first_seen, c.disposition, e.checked,
                            e.published, e.title, e.digest, e.excerpt, e.error
                            FROM candidates c LEFT JOIN evidence e USING(url)
                            WHERE c.disposition IN ('review','hold','legacy-hold','indexed','retry')
                            ORDER BY c.first_seen DESC, c.url"""
    ):
        result = dict(row)
        # The review report never exports full article text or model excerpts.
        result.pop("excerpt")
        result["source"] = urlsplit(row["url"]).hostname
        pub = direct.publisher(row["url"])
        pdpc = result["source"] == verify.HOST
        result["source_class"] = "regulator" if pdpc else pub[1] if pub else "manual"
        names = hints.get(row["url"], [])
        result["possible_ids"] = " ".join(names)
        if names and row["digest"] and not row["error"]:
            result["assessment_signals"] = reassessment.signals(
                crosscheck.review_text(row["title"] or "", row["excerpt"] or "")
            )
        result["event_review"] = ""
        if names:
            result["event_review"] = (
                f"Source published {row['published'] or 'unknown'}. Name matches only. "
                "Check each service, event date and affected group for a separate incident "
                "or follow-up before comparing figures. "
                + " | ".join(crosscheck.event_context(by_id[k]) for k in names)
            )
        result["triage"] = None
        result["impact_review"] = None
        if row["digest"] and not row["error"]:
            label = db.execute(
                """SELECT classification FROM screenings
                                   WHERE url=? AND fingerprint=?""",
                (row["url"], verify.fingerprint(row)),
            ).fetchone()
            if label:
                result["triage"] = label[0]
                if label[0] != "other":
                    result["impact_review"] = impact.suggestion(
                        db, row, verify.impact_key(row)
                    )
        kind = audit.kind(row["title"]) if pdpc and row["title"] else None
        result["publication_type"] = kind
        if verify.date_dispute(row["error"]):
            task = "Resolve date conflict"
        elif row["error"] or row["disposition"] == "retry":
            task = "Recover source"
        elif row["disposition"] in ("hold", "legacy-hold"):
            task = "Resolve uncertainty"
        elif result["triage"] == "possible":
            task = "Review for Reported"
        elif pdpc and result["triage"] == "exposure":
            task = "Verify event identity" if names else "Check possible incident"
        elif pdpc and result["triage"] != "other":
            task = "Read full decision"
        elif kind in ("Review", "Investigation discontinued", "No breach found by PDPC"):
            task = "Check regulatory context"
        elif result["possible_ids"]:
            task = "Verify event identity"
        elif not pdpc and result["triage"] == "other":
            task = "Check context"
        elif not pdpc and result["triage"] == "exposure":
            task = "Check possible incident"
        elif row["disposition"] == "review":
            task = "Review new source"
        elif result["triage"] == "exposure":
            task = "Check possible incident"
        else:
            task = "Read full decision"
        result["next_step"] = task
        entries.append(result)
    order = [
        "Review for Reported",
        "Review new source",
        "Check possible incident",
        "Verify event identity",
        "Resolve uncertainty",
        "Resolve date conflict",
        "Recover source",
        "Read full decision",
        "Check regulatory context",
        "Check context",
    ]
    entries.sort(key=lambda r: r["published"] or r["first_seen"], reverse=True)
    entries.sort(key=lambda r: order.index(r["next_step"]))
    notices.prioritise(entries, verify.now())
    return entries


def spreadsheet_text(value):
    text = "" if value is None else str(value)
    return "'" + text if text.lstrip().startswith(("=", "+", "-", "@")) else text


def write_queue(path, rows, fields=None):
    fields = fields or (
        "next_step",
        "first_seen",
        "new_24h",
        "notice_check",
        "published",
        "title",
        "url",
        "source",
        "source_class",
        "possible_ids",
        "event_review",
        "disposition",
        "publication_type",
        "triage",
        "error",
    )
    tmp = path.with_suffix(".tmp")
    with tmp.open("w", newline="", encoding="utf-8") as out:
        writer = csv.writer(out)
        writer.writerow(fields)
        for row in rows:
            writer.writerow([spreadsheet_text(row.get(k)) for k in fields])
    tmp.replace(path)


def latest_checks(db, started):
    checks = {}
    for key in discover.SOURCES:
        row = db.execute(
            """select checked_at,count,error from checks where source=? and checked_at>=?
                          order by rowid desc limit 1""",
            (key, started),
        ).fetchone()
        checks[key] = dict(row) if row else {"error": "not checked"}
    return checks


def latest_signals(db, checks):
    # Filter out observations retained from earlier cycles, including a failed poll.
    rows = []
    for key in direct.MONITORS:
        check = checks[key]
        if check["error"] or not check["count"]:
            continue
        rows.extend(
            dict(row)
            for row in db.execute(
                "select monitor,service,started,last_seen from signals where monitor=? and last_seen=?",
                (key, check["checked_at"]),
            )
        )
    return rows


def harm_audit():
    result = subprocess.run(
        ["node", "scripts/harm-audit.mjs"],
        cwd=discover.ROOT,
        text=True,
        capture_output=True,
        timeout=20,
    )
    checks = json.loads(result.stdout)
    expected = len(list((discover.ROOT / "data/incidents").glob("*.json")))
    if (
        not expected
        or checks["checked"] != expected
        or checks["reviewed"] + len(checks["pending"]) + len(checks["invalid"]) != expected
        or result.returncode != (0 if checks["ok"] else 1)
    ):
        raise ValueError("Incomplete harm audit")
    if not checks["ok"]:
        checks["next_step"] = (
            "Run npm run review:harm on the editorial host. "
            "Check the affected IDs and edition before release."
        )
    return checks


def cycle(db, limit, batch, citations=0, refresh=0, *, sample=None):
    report = {"started": verify.now(), "errors": []}
    grouped = crosscheck.sources()
    stage = "discovery"
    try:
        report["discovery_ok"] = discover.main(sample=sample) == 0
        early = discover.ROOT / ".local/early-news.json"
        if early.exists():
            report["early_news"] = json.loads(early.read_text())
        if not report["discovery_ok"]:
            report["errors"].append("discovery incomplete, inspect checks table")
        stage = "article retrieval"
        report.update(verify.collect(db, limit))
        if verify.retrieval_incomplete(report):
            report["errors"].append("fetch incomplete, inspect review queue")
        if citations:
            crosscheck.register(db, grouped)
            report["citation_fetch"] = verify.collect(
                db, citations, True, citations_only=True
            )
            citation = report["citation_fetch"]
            if verify.retrieval_incomplete(citation):
                report["errors"].append("citation retrieval incomplete")
        report["rechecks"] = recheck.run(
            db, grouped, refresh, news_limit=2 if refresh else 0
        )
        if verify.retrieval_incomplete(report["rechecks"], "failed"):
            report["errors"].append("source recheck incomplete")
        stage = "classification"
        report["screened"] = verify.screen(db, batch, include_impact=True)
    except Exception as e:
        report["failure_stages"] = [stage]
        report["errors"].append(type(e).__name__ + " " + str(e)[:120])
    # Private backlog includes earlier denials even when no retry was due.
    pending = db.execute(
        """SELECT e.url,e.error FROM evidence e JOIN candidates c USING(url)
           WHERE e.error IS NOT NULL
           AND c.disposition IN ('review','hold','retry','matched','indexed')"""
    ).fetchall()
    pending.extend(report.get("rechecks", {}).get("unavailable", []))
    blocked, disputed = set(), set()
    for row in pending:
        if not verify.news_article(row["url"]):
            continue
        if row["error"] == verify.ARTICLE_DENIED:
            blocked.add(row["url"])
        elif verify.date_dispute(row["error"]):
            disputed.add(row["url"])
    retrievals = (report, report.get("citation_fetch", {}), report.get("rechecks", {}))
    report["article_access"] = {
        "denied_this_cycle": sum(part.get("blocked_articles", 0) for part in retrievals),
        "unresolved": len(blocked),
    }
    report["candidates_by_status"] = dict(
        db.execute("SELECT disposition,COUNT(*) FROM candidates GROUP BY disposition")
    )
    report["awaiting_codex"] = sum(
        1 for _ in verify.pending_review(db, include_impact=True)
    )
    report["publication_audit"] = audit.run(db)
    if report["publication_audit"]["conflicts"]:
        report["errors"].append("publication metadata mismatch")
    checks = latest_checks(db, report["started"])
    report["checks"] = checks
    report["outage_signals"] = latest_signals(db, checks)
    report["headline_leads"] = [
        dict(r)
        for r in db.execute(
            "select url,title,first_seen from rolling where first_seen>=? order by first_seen,url",
            (report["started"],),
        )
    ]
    articles = crosscheck.report(db, grouped)
    report["article_audit"] = dict(Counter(i["status"] for i in articles))
    replay = headline_replay(db, grouped)
    report["headline_replay"] = replay["counts"]
    report["headline_misses"] = replay["misses"]
    report["headline_cache_gaps"] = replay["cache_gaps"]
    report["articles"] = articles
    report["coverage"] = crosscheck.coverage(grouped, articles)
    # A newsroom can also show a different day from a saved citation.
    # Keep the original date and the affected IDs in the private citation audit.
    for article in articles:
        if article["conflicts"]:
            if verify.news_article(article["url"]):
                disputed.add(article["url"])
            else:
                report["errors"].append("article dates disagree")
    report["article_dates"] = {
        "conflicts_this_cycle": sum(part.get("date_conflicts", 0) for part in retrievals),
        "unresolved": len(disputed),
    }
    try:
        report["impact_audit"], report["impact_reviews"] = impact.audit(report)
        if report["impact_audit"]["failed"]:
            report["errors"].append(
                "Impact profile mismatch, inspect impact-review.csv"
            )
    except Exception as e:
        report["errors"].append("Impact audit incomplete: " + type(e).__name__)
    try:
        (
            report["population_audit"],
            report["population_reviews"],
            report["population_leads"],
        ) = population.report_for(db, population.records(), report)
        if report["population_audit"]["checked"] != report.get("impact_audit", {}).get(
            "checked"
        ):
            report["errors"].append("Incomplete population coverage")
    except Exception as e:
        report["errors"].append("Population audit incomplete: " + type(e).__name__)
    # Review the local edition on quiet cycles too. Publication issues and
    # unavailable audit tools belong in the private queue, outside scan health.
    try:
        report["harm_audit"] = harm_audit()
    except Exception as exc:
        report["harm_audit"] = {
            "ok": False,
            "error": type(exc).__name__,
            "next_step": (
                "Run node scripts/harm-audit.mjs in the scanner checkout. "
                "If the edition needs regeneration, run npm run review:harm on the editorial host."
            ),
        }
    try:
        tasks = notices.followups(grouped, report)
        report["notice_audit"] = {"followups": len(tasks), "next": [r["id"] for r in tasks[:3]]}
        report["notice_reviews"] = tasks
    except Exception as e:
        report["errors"].append("Notice checks incomplete: " + type(e).__name__)
    report["finished"] = verify.now()
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--fetch", type=int, default=10, choices=range(0, 51), metavar="0..50"
    )
    parser.add_argument(
        "--codex", type=int, default=0, choices=range(0, 13), metavar="0..12"
    )
    parser.add_argument(
        "--citations",
        type=int,
        default=0,
        choices=range(51),
        metavar="0..50",
        help="Also check missing article citations, including prior failures",
    )
    parser.add_argument(
        "--refresh",
        type=int,
        default=4,
        choices=range(13),
        metavar="0..12",
        help="Recheck cached notices daily, plus recent changes and weekly news. Zero disables all rechecks.",
    )
    parser.add_argument(
        "--wait-for-searches", action="store_true",
        help="Keep a new comparison week open until its six search outcomes arrive.",
    )
    args = parser.parse_args()
    os.umask(0o077)
    target = discover.ROOT / ".local"
    target.mkdir(exist_ok=True)
    with (target / "cycle.lock").open("a") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            sys.exit("Cycle already in progress")
        db = sqlite3.connect(target / "discovery.sqlite")
        db.row_factory = sqlite3.Row
        verify.prepare(db)
        sample = {}
        report = cycle(
            db, args.fetch, args.codex, args.citations, args.refresh, sample=sample
        )
        review = export(db)
        try:
            report["reassessments"] = reassessment.queue(
                population.records(), report.get("rechecks", {}).get("changes", []), review
            )
        except Exception as exc:
            report["reassessment_error"] = type(exc).__name__
        else:
            try:
                reassessment.attach_review_dates(db, report["reassessments"])
            except sqlite3.Error as exc:
                report["review_date_error"] = type(exc).__name__
        report["discovery_metrics"] = discovery_review.metrics(
            report, review, discovery_review.channels(db)
        )
        # A private measurement failure cannot suppress the queue or signed status.
        try:
            report["discovery_week"] = discovery_week.update(
                target, db, dict(run=report, items=review), sample,
                wait_for_searches=args.wait_for_searches,
            )
        except Exception as exc:
            report["discovery_week"] = {"error": type(exc).__name__}
        # Supplemental leads and clocks stay separate from signed feed health.
        try:
            report["issuer_review"] = issuers.monitor(db, verify.now)
        except Exception as exc:
            db.rollback()
            report["issuer_review"] = {"error": type(exc).__name__}
        try:
            index = timing.public_index()
            report["timing"] = timing.measure(db, population.records(), index, verify.now())
        except Exception as exc:
            db.rollback()
            report["timing_error"] = type(exc).__name__
        coverage = health.snapshot(db, report)
        db.close()
        write_queue(target / "worklist.csv", review)
        write_queue(target / "notice-review.csv", report.pop("notice_reviews", []), notices.FIELDS)
        if "population_reviews" in report:
            write_queue(
                target / "population-review.csv",
                report.pop("population_reviews"),
                population.REVIEW_FIELDS,
            )
            write_queue(
                target / "population-leads.csv",
                report.pop("population_leads"),
                population.LEAD_FIELDS,
            )
        report["impact_candidates"] = sum(
            r["impact_review"] is not None for r in review
        )
        if "impact_reviews" in report:
            write_queue(
                target / "impact-review.csv",
                report.pop("impact_reviews"),
                (
                    "id",
                    "organisation",
                    "priority",
                    "band",
                    "scale_basis",
                    "severity",
                    "exposure",
                    "source",
                    "review",
                ),
            )
        write_queue(
            target / "impact-leads.csv",
            [
                dict(
                    url=row["url"],
                    possible_ids=row["possible_ids"],
                    event_review=row["event_review"],
                    fields=" | ".join(row["impact_review"]["fields"]),
                    checks=" | ".join(row["impact_review"]["checks"]),
                    count_candidates=" | ".join(
                        row["impact_review"]["count_candidates"]
                    ),
                    missing=" | ".join(row["impact_review"]["missing"]),
                    review="Human review required",
                )
                for row in review
                if row["impact_review"] is not None
            ],
            (
                "url",
                "possible_ids",
                "event_review",
                "fields",
                "count_candidates",
                "checks",
                "missing",
                "review",
            ),
        )
        write_queue(
            target / "coverage.csv",
            report["coverage"],
            (
                "id",
                "organisation",
                "next_step",
                "urls",
                "dates_matched",
                "publisher_hosts",
                "reviewed_hosts",
                "primary_hosts",
                "figure_hits",
                "regulatory_url",
            ),
        )
        # A pending brief must never hold up collection or publish unreviewed data.
        try:
            draft = subprocess.run(
                ["node", "scripts/quarterly.mjs"], cwd=discover.ROOT,
                text=True, capture_output=True, check=True, timeout=20,
            )
            report["quarterly_drafts"] = json.loads(draft.stdout)
        except (OSError, subprocess.SubprocessError, ValueError) as exc:
            report["quarterly_error"] = type(exc).__name__
        stages = set(report.get("failure_stages", []))
        for error in report["errors"]:
            if error.startswith("discovery incomplete"):
                stages.add("discovery")
            elif error.startswith(("fetch incomplete", "citation retrieval", "source recheck")):
                stages.add("article retrieval")
            elif error.startswith(("Impact audit", "Population audit", "Notice checks")):
                stages.add("verification")
        report["failure_stages"] = sorted(stages or ({"verification"} if report["errors"] else set()))
        tmp = target / "review.tmp"
        tmp.write_text(
            json.dumps(dict(run=report, items=review), indent=2, ensure_ascii=False)
            + "\n"
        )
        tmp.replace(target / "review.json")
        with (target / "cycles.jsonl").open("a") as log:
            summary = {
                **{
                    k: v
                    for k, v in report.items()
                    if k
                    not in (
                        "timing",
                        "articles",
                        "checks",
                        "outage_signals",
                        "coverage",
                        "headline_leads",
                        "headline_misses",
                        "headline_cache_gaps",
                    )
                },
                "rechecks": {
                    k: len(v) if isinstance(v, list) else v
                    for k, v in report.get("rechecks", {}).items()
                },
                "outage_signals": len(report["outage_signals"]),
                "headline_leads": len(report["headline_leads"]),
                "checks_ok": sum(not x["error"] for x in report["checks"].values()),
                "publication_audit": {
                    k: len(v) if isinstance(v, list) else v
                    for k, v in report["publication_audit"].items()
                },
            }
            log.write(json.dumps(summary) + "\n")
        health.write(target / "health.json", coverage)
        # Send only check outcomes, after the queue, run log and health file are safe.
        # A delivery failure must never undo a scan or advance the public timestamp.
        delivery = status_sync.sync(target, coverage)
        print(json.dumps({**summary, "status_delivery": delivery}))
        return int(bool(report["errors"]) or delivery == "failed")


if __name__ == "__main__":
    sys.exit(main())
