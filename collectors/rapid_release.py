"""Editorial host only. Consume private review signals without running the full scanner."""
import fcntl
from datetime import datetime
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import time

from urllib.request import Request, urlopen
import ssl
import certifi
import direct
import rapid
import rapid_editor
import publication

ROOT = rapid.ROOT
PRIVATE = ROOT / ".local"
STATE = PRIVATE / "rapid-release"
SITE = "https://breaches.01-digital.com/"
SSH = [
    "ssh",
    "-o",
    "BatchMode=yes",
    "-o",
    "StrictHostKeyChecking=yes",
    "-o",
    "ConnectTimeout=8",
    "mini",
]
REMOTE = "cd ~/Projects/safesg-collector && "
JOB = re.compile("[0-9a-f]{64}")
ISSUE = re.compile(r"SG-[0-9]{4,}")


def check(condition, message):
    if not condition:
        raise RuntimeError(message)


def read(path):
    return json.loads(path.read_bytes())


def output(*args, root=ROOT):
    return subprocess.check_output(args, cwd=root, timeout=45, text=True).strip()


def git(*args, root=ROOT):
    return output("git", *args, root=root)


def run(folder, log, *args, timeout=600):
    with log.open("ab") as fd:
        subprocess.run(
            args, cwd=folder, stdout=fd, stderr=fd, check=True, timeout=timeout
        )


def live(path):
    request = Request(
        SITE + path,
        headers={"User-Agent": "SafeSG verification/1.0 (+" + SITE + "research)"},
    )
    with urlopen(
        request, context=ssl.create_default_context(cafile=certifi.where()), timeout=45
    ) as response:
        check(
            response.status == 200 and response.url == SITE + path,
            "public endpoint unavailable",
        )
        return response.read()


def aligned(base, edition):
    check(
        git("rev-parse", "HEAD") == base and git("branch", "--show-current") == "main",
        "local base changed",
    )
    check(
        git("ls-remote", "origin", "refs/heads/main").split()[0] == base,
        "remote base changed",
    )
    check(
        json.loads(live("manifest.json"))["version"] == edition, "live edition changed"
    )
    check(
        output(*SSH, REMOTE + 'basename "$(readlink current)"') == base,
        "scanner not on main",
    )


def release_files(target):
    return {
        "data/incidents/" + target["id"] + ".json",
        "data/harm-scores.json",
        "data/incident-context.json",
        "data/release.json",
        "data/notices.json",
        "data/source-checks.json",
        "src/newsroom.json",
        "src/mark-reviews.json",
        "src/brands.json",
        "data/assessment-editions/" + target["version"] + ".json.gz",
        "data/editions/" + target["version"] + ".json.gz",
    }


def account(folder, target, job):
    """Check the actual exported rows, including every unchanged ID, before promotion."""
    previous = rapid.records()
    records = read(folder / "dist/incidents.json")["records"]
    after = {r["id"]: r for r in records}
    key = target["id"]
    check(ISSUE.fullmatch(key) and len(after) == len(records), "invalid incident ID")
    check(
        after[key] == read(folder / ".local/candidate.json")["record"],
        "unreviewed content",
    )
    if job["route"] == "new":
        check(
            key not in previous and len(after) == len(previous) + 1,
            "unexpected addition",
        )
    else:
        check(
            key == job["existing"] and len(after) == len(previous),
            "follow-up counted twice",
        )
        old, new = previous[key], after[key]
        check(
            new["updates"][:-1] == old["updates"]
            and new["sources"][:-2] == old["sources"],
            "existing updates changed",
        )
        for field in set(old) | set(new):
            if field not in {"updates", "sources", "revisions"}:
                check(old.get(field) == new.get(field), "earlier fact changed")
    check(
        all(after.get(k) == v for k, v in previous.items() if k != key),
        "unrelated edit",
    )


def prepare(folder, base, job, log):
    local = folder / ".local"
    local.mkdir(exist_ok=True)
    shutil.copy(PRIVATE / "harm-review.json", local / "harm-review.json")
    rapid.write(local / "signal.json", job)
    evidence = rapid_editor.assess(
        job, rapid.records(), datetime.now(direct.SGT).date()
    )
    rapid.write(local / "evidence.json", evidence)
    execute = lambda *args: run(folder, log, *args)
    transform = lambda action: execute("node", "scripts/rapid-edition.mjs", action)
    transform("prepare")
    target = read(local / "rapid-target.json")
    check(target["base"] == base and ISSUE.fullmatch(target["id"]), "wrong checkout")
    execute("node", "scripts/review.mjs", base, "--verified-release")
    transform("copy")
    execute("node", "scripts/editorial.mjs", "--check")
    audit = rapid_editor.audit(evidence, read(local / "candidate.json"))
    rapid.write(local / "audit.json", audit)
    execute("npm", "run", "build")
    account(folder, target, job)
    execute("npm", "run", "freeze")
    transform("checks")
    execute("npm", "run", "build")
    account(folder, target, job)
    execute("node", "scripts/harm-audit.mjs")
    execute(
        sys.executable,
        "-B",
        "-m",
        "unittest",
        "discover",
        "-s",
        "test",
        "-p",
        "*_test.py",
    )
    publication.content_checks(execute, folder / "dist", target["version"])
    execute("git", "add", "--", "data", "src")
    files = set(git("diff", "--cached", "--name-only", root=folder).splitlines())
    publication.validate_files(files, target["version"], [target["id"]])
    check(
        files <= release_files(target) and "data/release.json" in files,
        "release file scope",
    )
    execute("git", "diff", "--cached", "--check")
    check(not git("diff", "--name-only", root=folder), "unstaged work")
    return target


def promote(folder, job, target, log):
    local = folder / ".local"
    base, key = target["base"], target["id"]
    final = rapid_editor.originals(job)
    for a in read(local / "evidence.json")["sources"]:
        check(
            any(b["url"] == a["url"] and b["digest"] == a["digest"] for b in final),
            "publisher revised report during review",
        )
    aligned(base, target["before"])
    check(not git("status", "--porcelain"), "working tree busy")
    check(
        not (PRIVATE / "indexnow/pending.json").exists(), "check prior indexing request"
    )
    check(not (STATE / "in-flight.json").exists(), "reconcile prior promotion")
    run(folder, log, "git", "commit", "-m", "Publish verified reporting for " + key)
    head = git("rev-parse", "HEAD", root=folder)
    check(git("rev-parse", "HEAD^", root=folder) == base, "unexpected parent")
    progress = dict(job=job["key"], commit=head, target=target, phase="push")
    cleared = int(time.time() * 1000)
    flight = STATE / "in-flight.json"
    rapid.write(flight, progress)
    run(folder, log, "git", "push", "origin", "HEAD:refs/heads/main")
    check(
        git("ls-remote", "origin", "refs/heads/main").split()[0] == head,
        "concurrent publication",
    )
    progress["phase"] = "deploy"
    rapid.write(flight, progress)
    run(
        folder,
        log,
        os.environ["SAFESG_WRANGLER"],
        "deploy",
        "--name",
        "safesg",
        "--keep-vars",
    )
    progress["phase"] = "verify"
    rapid.write(flight, progress)
    for name in [
        "manifest.json",
        "incidents.json",
        "recent-events.json",
        "api/v1/incidents/" + key + ".json",
    ]:
        check(live(name) == (folder / "dist" / name).read_bytes(), "live mismatch")
    run(folder, log, "npm", "run", "check:live", "--", "--monitor")
    # Publish timing only after verifying the exact incident and live manifest.
    try:
        verified = int(time.time() * 1000)
        if 0 < job["created"] <= cleared <= verified:
            rapid.write(STATE / job["key"] / "timing.json", dict(
                incident=key, edition=target["version"], route=job["route"],
                signal_ms=job["created"], cleared_ms=cleared, live_check_ms=verified,
                signal_to_clearance_ms=cleared-job["created"],
                clearance_to_live_upper_ms=verified-cleared))
    except (KeyError, OSError, TypeError):
        # The release is live. A metric must not create a second promotion.
        pass
    check(
        git("rev-parse", "HEAD") == base and not git("status", "--porcelain"),
        "operator working",
    )
    run(ROOT, log, "git", "fetch", "origin", "main")
    check(git("rev-parse", "origin/main") == head, "main moved")
    run(ROOT, log, "git", "merge", "--ff-only", head)
    progress["phase"] = "scanner"
    rapid.write(flight, progress)
    # Use the isolated build, preserving any preview on the editorial machine.
    for name in ("scanner/mini.py", "indexnow/latest.json"):
        (local / name).parent.mkdir(exist_ok=True)
        shutil.copy(PRIVATE / name, local / name)
    run(folder, log, sys.executable, "-B", ".local/scanner/mini.py", "publish")
    aligned(head, target["version"])
    for name in ["latest.json", target["version"] + ".json"]:
        path = local / "indexnow" / name
        if path.exists():
            rapid.write(PRIVATE / "indexnow" / name, read(path))
    flight.replace(log.parent / "published.json")


def process(job, receipt):
    check(job["key"] == receipt.name and JOB.fullmatch(job["key"]), "invalid key")
    log = receipt / "checks.log"
    if job["route"] not in ("new", "update"):
        return job["route"]
    if time.time() * 1000 - job["created"] > 6 * rapid.HOUR:
        return "regular-review"
    check(not os.environ.get("CI"), "CI cannot publish")
    if (
        not os.environ.get("SAFESG_WRANGLER")
        or not Path(os.environ["SAFESG_WRANGLER"]).is_file()
    ):
        raise RuntimeError("missing deployment tool")
    base = git("rev-parse", "HEAD")
    aligned(base, read(ROOT / "data/release.json")["version"])
    origin = git("remote", "get-url", "origin")
    check(
        origin.removesuffix(".git")
        in (
            "git@github.com:omniwave-ai/safesg",
            "https://github.com/omniwave-ai/safesg",
        ),
        "unexpected repository",
    )
    with tempfile.TemporaryDirectory(dir=STATE) as temp:
        folder = Path(temp) / "checkout"
        run(
            ROOT,
            log,
            "git",
            "clone",
            "--local",
            "--no-hardlinks",
            "-q",
            str(ROOT),
            str(folder),
        )
        run(folder, log, "git", "remote", "set-url", "origin", origin)
        (folder / "node_modules").symlink_to(
            ROOT / "node_modules", target_is_directory=True
        )
        with (folder / ".git/info/exclude").open("a") as f:
            f.write("\n/node_modules\n")
        try:
            target = prepare(folder, base, job, log)
            promote(folder, job, target, log)
        finally:
            for filename in [
                "audit.json",
                "mark-checks.json",
                "verified-release.json",
                "rapid-target.json",
            ]:
                src = folder / ".local" / filename
                if src.exists():
                    shutil.copy(src, receipt / filename)
    return "published"


def consume():
    # Pinned SSH returns only job names and the requested private signal, never credentials.
    names = output(*SSH, REMOTE + "cd state/rapid/jobs && ls -1t").splitlines()
    now = int(time.time())
    rapid.write(STATE / "status.json", dict(checked=now, signals=len(names)))
    if (STATE / "in-flight.json").exists():
        return
    for name in names:
        key = name.removesuffix(".json")
        if not JOB.fullmatch(key) or name != key + ".json":
            continue
        folder = STATE / key
        folder.mkdir(exist_ok=True)
        path = folder / "result.json"
        previous = read(path) if path.exists() else {}
        if (folder / "published.json").exists():
            continue
        if previous and (previous["state"] != "retry" or now < previous["next"]):
            continue
        job = json.loads(output(*SSH, REMOTE + "cat state/rapid/jobs/" + name))
        rapid.write(folder / "signal.json", job)
        attempts = previous.get("attempts", 0) + 1
        try:
            outcome = process(job, folder)
            error = None
        except rapid_editor.Hold as e:
            outcome, error = "regular-review", str(e)
        except Exception as e:
            outcome = "retry" if attempts < 3 else "regular-review"
            error = type(e).__name__
            with (folder / "checks.log").open("a") as log:
                log.write(str(e)[:300] + "\n")
        rapid.write(
            path, dict(state=outcome, attempts=attempts, error=error, next=now + 300)
        )
        if job["route"] in ("new", "update"):
            break


if __name__ == "__main__":
    os.umask(0o077)
    STATE.mkdir(parents=True, exist_ok=True)
    with (STATE / "lock").open("a") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            # A regular edition is publishing. The inbox is durable and will be
            # compared with that edition on the next tick.
            sys.exit(0)
        consume()
