"""Run the full pipeline once in each two-hour Singapore slot on the scanner host."""
import argparse
import fcntl
import json
import os
import subprocess
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SGT = timezone(timedelta(hours=8))
INTERVAL_HOURS = json.loads((ROOT / "data/scan-schedule.json").read_bytes())["interval_hours"]
if type(INTERVAL_HOURS) is not int or INTERVAL_HOURS <= 0 or 24 % INTERVAL_HOURS:
    raise ValueError("The scan interval must divide a Singapore day evenly")
REPORT_LIMIT = 14 * (24 // INTERVAL_HOURS)


def slot(now):
    # Anchor to Singapore midnight even after a late wake or a manual retry.
    local = now.astimezone(SGT)
    return local.replace(
        hour=local.hour - local.hour % INTERVAL_HOURS, minute=0, second=0, microsecond=0
    )


def read(path):
    return json.loads(path.read_bytes()) if path.is_file() else {}


def write(path, data):
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False) + "\n")
    tmp.replace(path)


def delivered(local, finished):
    receipt = read(local / "status-receipt.json")
    return bool(finished) and receipt.get("completed") == finished and receipt.get(
        "result"
    ) in ("stored", "duplicate")


def step(local, now):
    current = read(local / "review.json").get("run", {})
    if not current or datetime.fromisoformat(current["started"]) < slot(now):
        return "scan"
    finished = current["finished"]
    if read(local / "health.json").get("completed") != finished:
        return "incomplete"
    return "done" if delivered(local, finished) else "deliver"


def run(local, now, execute, *, retry_incomplete=None):
    # The pipeline also holds cycle.lock. This outer lock covers the due check.
    with (local / "schedule.lock").open("a") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return 0
        action = step(local, now)
        if retry_incomplete is not None:
            # A manual retry must name the exact incomplete run it replaces.
            # Recheck under both the due guard and normal delivery rules.
            previous = read(local / "review.json").get("run", {})
            if (
                action != "done"
                or previous.get("finished") != retry_incomplete
                or read(local / "health.json").get("cycle_ok") is not False
            ):
                return 1
            action = "scan"
        if action == "done":
            # A signed failure is a real observation. Preserve it and allow one
            # recovery attempt within this slot, separately from delivery retries.
            health = read(local / "health.json")
            retry = local / "recovery-slot.json"
            failed = [row for row in health.get("checks", []) if row.get("ok") is False]
            if (health.get("cycle_ok") is not False or not failed
                    or read(retry).get("slot") == slot(now).isoformat()
                    or (now - datetime.fromisoformat(health["completed"])).total_seconds() < 600):
                return 0
            retry_incomplete = health["completed"]
            write(retry, {"slot": slot(now).isoformat(), "previous": retry_incomplete})
            action = "scan"
        if action == "incomplete":
            return 1
        if action == "scan":
            code = execute("pipeline.py", "--fetch", "12", "--codex", "10", "--wait-for-searches")
        else:
            code = execute("status_sync.py")
        report = read(local / "review.json")
        run_data = report.get("run", {})
        finished = run_data.get("finished")
        if not finished or finished == retry_incomplete or step(local, now) in ("incomplete", "scan"):
            return 1
        if action == "scan":
            # Preserve intermediate reports when the editorial machine is asleep.
            history = local / "scanner-cycles"
            history.mkdir(mode=0o700, exist_ok=True)
            name = datetime.fromisoformat(finished).astimezone(SGT).strftime("%Y%m%d-%H%M%S")
            write(history / (name + ".json"), report)
            for old in sorted(history.glob("????????-??????.json"))[:-REPORT_LIMIT]:
                old.unlink()
        ok = delivered(local, finished)
        write(local / "scheduler.json", dict(
            action=action, scheduled=slot(now).isoformat(), checked=now.isoformat(),
            finished=finished, delivered=ok, exit=code,
            edition=read(ROOT / "data/release.json").get("version"),
        ))
        return int(bool(code or not ok or run_data.get("errors")))


def execute(script, *args):
    return subprocess.run(
        [sys.executable, "-B", "collectors/" + script, *args], cwd=ROOT,
        timeout=1200, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    ).returncode


if __name__ == "__main__":
    os.umask(0o077)
    private = ROOT / ".local"
    if not (private / "status-secrets.json").is_file():
        sys.exit("Configure the private scanner before scheduling.")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--retry-incomplete", metavar="FINISHED",
        help="Run one fresh scan for the current slot after an incomplete signed result.",
    )
    args = parser.parse_args()
    sys.exit(run(private, datetime.now(SGT), execute, retry_incomplete=args.retry_incomplete))
