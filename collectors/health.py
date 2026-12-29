"""Produce an allowlisted coverage snapshot. Never copy private report fields wholesale."""
import json
from contextlib import contextmanager, closing
from pathlib import Path
import discover
import direct
from scheduled import INTERVAL_HOURS

LABELS = {
    "pdpc": "PDPC decisions",
    "cna": "CNA Singapore",
    "cna_topic": "CNA data breach topic",
    "straits_times": "The Straits Times",
    "business_times": "The Business Times",
    "mothership": "Mothership",
    "ms_news": "MS News",
    "ms_news_search": "MS News search",
    "independent": "The Independent Singapore",
    "hsa": "Health Sciences Authority",
    "mddi": "MDDI",
    "moe": "Ministry of Education",
    "moh": "Ministry of Health",
    "csa": "Cyber Security Agency",
    "spf": "Singapore Police Force",
    "honk_sg": "Honk Radar Singapore",
    "cloudflare": "Cloudflare",
    "google_cloud": "Google Cloud",
}


def snapshot(db, report):
    if set(LABELS) != set(discover.SOURCES):
        raise ValueError("Source names need review")
    checks = []
    for key, name in LABELS.items():
        result = report["checks"].get(key, {})
        success = db.execute(
            "select max(checked_at) from checks where source=? and error is null and checked_at<=?",
            (key, report["finished"]),
        ).fetchone()[0]
        checks.append(
            dict(
                source=name,
                kind="Availability" if key in direct.MONITORS else "Publisher",
                checked=result.get("checked_at"),
                last_success=success,
                ok=bool(result.get("checked_at") and not result.get("error")),
            )
        )
    audit = report["article_audit"]
    return dict(
        completed=report["finished"],
        interval_hours=INTERVAL_HOURS,
        cycle_ok=not report["errors"] and all(c["ok"] for c in checks),
        checks=checks,
        citations={
            k: int(audit.get(k, 0))
            for k in (
                "date matches",
                "manual",
                "unavailable",
                "pending",
                "date conflict",
            )
        },
    )


def write(path, data):
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n")
    tmp.replace(path)


@contextmanager
def verified_snapshot():
    """Hold the cycle lock through validation and delivery or edition export."""
    import fcntl, sqlite3

    root = discover.ROOT
    local = root / ".local"
    with (local / "cycle.lock").open("r") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        run = json.loads((local / "review.json").read_text())["run"]
        summary = json.loads((local / "cycles.jsonl").read_text().splitlines()[-1])
        if any(run[k] != summary[k] for k in ("started", "finished")):
            raise SystemExit("Incomplete cycle")
        db = sqlite3.connect(
            (local / "discovery.sqlite").as_uri() + "?mode=ro", uri=True
        )
        with closing(db):
            data = snapshot(db, run)
        if data != json.loads((local / "health.json").read_text()):
            raise SystemExit("Health report mismatch")
        yield local, data


if __name__ == "__main__":
    # The dated download is independent of automatic status updates.
    with verified_snapshot() as (_, data):
        write(discover.ROOT / "data/health.json", data)
