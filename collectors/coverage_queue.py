"""Private source-to-publication reconciliation for the editorial host.

The signed scan measures retrieval. This independent ledger keeps every recent
candidate (including context), even when it disappears from the next scan.
Only the host writes it. Reviewers receive a snapshot of outstanding versions.
"""
import fcntl
import hashlib
import json
import os
import re
import sqlite3
import tempfile
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path

SGT = timezone(timedelta(hours=8))


def day(stamp):
    return datetime.fromisoformat(stamp.replace("Z", "+00:00")).astimezone(SGT).date()


def enqueue(state, row, kind, now):
    url, digest = row["url"], row.get("digest")
    if not digest or not url.startswith("https://"):
        raise ValueError("Missing evidence version")
    key = hashlib.sha256((url + "\n" + digest).encode()).hexdigest()
    state.setdefault("items", {}).setdefault(key, {
        "url": url, "title": row.get("title") or "", "kind": kind,
        "published": row.get("published"), "digest": digest,
        "possible_ids": row.get("possible_ids") or "", "since": now,
    })
    return key


def ingest(state, scan, csa, now):
    run = scan["run"]
    if state.get("scan", "") >= run["finished"]:
        return
    start = day(run["finished"]) - timedelta(days=2)
    errors = []
    for row in scan["items"]:
        if row.get("source_class") == "regulator":
            continue  # Historical PDPC decisions have a separate publication audit.
        # A revised article may retain its original publication date.
        if (row.get("published") or "") < str(start) and day(row["first_seen"]) < start:
            continue
        if row.get("error") or not row.get("digest"):
            errors.append("recent article unavailable")
            continue
        enqueue(state, row, row.get("triage") or "unclassified", now)
    for row in run.get("rechecks", {}).get("changes", []):
        if day(row["first_seen"]) >= start:
            enqueue(state, dict(row, digest=row["observed"], published=row.get("source_day")), "revision", now)
    issuer = run.get("issuer_review") or {}
    if not issuer.get("checks") or issuer.get("error") or any(v.get("errors") for v in issuer.get("checks", {}).values()):
        errors.append("issuer checks incomplete")
    for row in issuer.get("changes", []):
        if row.get("digest"):
            enqueue(state, row, "issuer", now)
    for row in csa.get("review", []):
        if day(row["seen"]) >= start:
            enqueue(state, dict(row, digest=row["modified"] or row["seen"]), "CSA", now)
    state.update(scan=run["finished"], scan_errors=sorted(set(errors)))


def matches(item, decision):
    return (item.get("day") == decision["day"] and item.get("type") == decision["type"]
            and (item.get("id") or item.get("source")) == decision["target"])


def outstanding(state, now):
    result = {}
    for key, row in state.get("items", {}).items():
        answer = row.get("answer", {})
        missing = answer.get("status") == "publish" and not answer.get("verified") and now - answer["reviewed"] >= 1800
        if not answer or missing or (answer.get("retry") or float("inf")) <= now:
            result[key] = row
    return result


def accept(state, batch, answers, now):
    """Accept only decisions bound to the exact evidence in a review snapshot."""
    if not isinstance(answers, dict) or not set(answers) <= set(batch):
        raise ValueError("Unknown coverage decision")
    for key, answer in answers.items():
        row = state["items"][key]
        if row != batch[key]:
            raise ValueError("Stale coverage decision")
        status = answer["status"]
        reason = answer["reason"]
        if not isinstance(reason, str) or not 12 <= len(reason.strip()) <= 400:
            raise ValueError("Give an editorial reason")
        saved = dict(status=status, reason=reason, reviewed=now)
        if status == "publish":
            target, event = answer["target"], answer["type"]
            if event not in ("Report", "Update", "PDPC", "Advisory", "Preliminary"):
                raise ValueError("Invalid event type")
            if not (re.fullmatch(r"SG-[0-9]{4,}", target) or
                    (event in ("Advisory", "Preliminary") and target.startswith("https://"))):
                raise ValueError("Expected incident ID or advisory URL")
            saved.update(target=target, type=event, day=datetime.strptime(answer["day"], "%Y-%m-%d").date().isoformat())
        elif status in ("hold", "approval"):
            # Continue monitoring an open question after the ticker window.
            saved["retry"] = now + (7200 if status == "hold" else 86400)
        elif status not in ("context", "duplicate", "resolved"):
            raise ValueError("Unrecognised review outcome")
        row["answer"] = saved


def reconcile(state, now, feed, edition):
    alerts = list(state.get("scan_errors", [])) + list(state.get("watch_errors", []))
    today = datetime.fromtimestamp(now, SGT).date()
    current = feed.get("edition") == edition and isinstance(feed.get("items"), list)
    if not current:
        alerts.append("ticker edition unavailable or mismatched")
    due, held, waiting = 0, 0, 0
    missing = set()
    for row in state.get("items", {}).values():
        decision = row.get("answer", {})
        status = decision.get("status")
        if status == "publish":
            # A matching initial report cannot discharge a later correction.
            active = str(today - timedelta(days=2)) <= decision["day"] <= str(today)
            if not active and decision.get("verified"):
                continue
            if current and any(matches(item, decision) for item in feed["items"]):
                decision.setdefault("verified", now)
            else:
                missing.add((decision["day"], decision["type"], decision["target"]))
        elif status in ("hold", "approval"):
            held += 1
            if status == "approval":
                alerts.append("preliminary report needs approval")
            if now >= decision["retry"] + 3600:
                due += 1
        elif not status:
            waiting += 1
            if now - row["since"] >= (1800 if row["kind"] == "issuer" or row.get("attempted") else 5400):
                due += 1
    if due:
        alerts.append("editorial decisions overdue")
    if missing:
        alerts.append("approved items missing from live ticker")
    return dict(waiting=waiting, held=held, overdue=due, missing=len(missing),
                edition=edition, alerts=sorted(set(alerts)))


def load(path):
    return json.loads(path.read_bytes())


def save(path, data):
    with tempfile.NamedTemporaryFile(mode="w", dir=path.parent, delete=False) as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
        f.flush()
        os.fsync(f.fileno())
    os.replace(f.name, path)


def update(base, operation):
    ledger = base / "coverage.json"
    with (base / "coverage.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        state = load(ledger) if ledger.exists() else {}
        result = operation(state)
        save(ledger, state)
        return result


def catch_up(state, folder, latest, now):
    """Replay intervening receipts when the reviewer or health job was down."""
    csa = load(folder / "csa-review.json")
    last = state.get("scan")
    if last and latest["run"]["finished"] > last:
        after = day(last).strftime("%Y%m%d")
        for path in sorted((folder / "scanner-cycles").glob("*.json")):
            if path.stem[:8] >= after:
                scan = load(path)
                if scan["run"]["finished"] < latest["run"]["finished"]:
                    ingest(state, scan, csa, now)
    ingest(state, latest, csa, now)


def urgent(base, now):
    """Allow an off-cycle desk review once for a changed first-party notice."""
    def check(state):
        return any(row["kind"] == "issuer" and not row.get("answer") and
                   now - row.get("attempted", 0) >= 3600
                   for row in state.get("items", {}).values())
    return update(base, check)


def begin(base, work, now):
    def snapshot(state):
        scanner = base.parent / "safesg-collector/state"
        catch_up(state, scanner, load(work / "review.json"), now)
        batch = outstanding(state, now)
        for row in batch.values():
            row["attempted"] = now
        return batch
    batch = update(base, snapshot)
    save(base / "coverage-batch.json", batch)
    save(work / "coverage-inbox.json", batch)
    save(work / "coverage-decisions.json", {})


def finish(base, work, now):
    batch = load(base / "coverage-batch.json")
    answers = load(work / "coverage-decisions.json")
    update(base, lambda state: accept(state, batch, answers, now))
    # Keep omissions visible and eligible next cycle without holding up an
    # unrelated urgent correction.
    return len(batch) - len(answers)


def refresh(state, now, baselines, checks):
    """Update the fast notice watch independently of the collector's SQLite writer."""
    errors = []
    versions = state.setdefault("notices", {})
    for key, rows, failed in checks:
        if failed or not rows or not rows[0]["digest"]:
            errors.append("notice unavailable: " + key)
            continue
        row = rows[0]
        url = row["url"]
        if row["digest"] != versions.get(url, baselines.get(url)):
            enqueue(state, row, "issuer", now)
        versions[url] = row["digest"]
    state.update(watch_errors=errors, watched=now)


def watch(base, now):
    import issuers
    # Use the most recent successful collector fingerprint to bootstrap, so a
    # notice edited between the scan and installation is still detected.
    folder = base.parent / "safesg-collector/state"
    with sqlite3.connect((folder / "discovery.sqlite").as_uri() + "?mode=ro", uri=True) as db:
        baselines = dict(db.execute("SELECT url, fingerprint FROM issuer_receipts"))
    with ThreadPoolExecutor(max_workers=3) as pool:
        checks = list(pool.map(lambda key: issuers.check(key, issuers.read), issuers.NOTICES))
    update(base, lambda state: refresh(state, now, baselines, checks))


def monitor(base, now, feed, edition):
    folder = base.parent / "safesg-collector/state"
    scan = load(folder / "review.json")
    def poll(state):
        catch_up(state, folder, scan, now)
        return now - state.get("watched", 0) >= 900
    if update(base, poll):
        watch(base, now)
    return update(base, lambda state: reconcile(state, now, feed, edition))
