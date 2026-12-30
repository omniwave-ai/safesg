"""Reconcile the private Cloudflare news inbox with local editorial review."""
from datetime import datetime, timezone
import hashlib
import hmac
import json
import re
import ssl
from urllib.parse import urlsplit
from transport import HTTPSHandler
from urllib.request import Request, build_opener

import certifi
import direct

ENDPOINT = "https://breaches.01-digital.com/private/discovery"
NEWS = {
    "cna",
    "cna_topic",
    "straits_times",
    "business_times",
    "ms_news",
    "ms_news_search",
    "mothership",
    "independent",
}


# Supplemental sections only poll on the Worker. NEWS stays the full collector's
# original eight feeds, used by the six-publisher weekly comparison.
FAST_SECTIONS = {
    "st_business": ("www.straitstimes.com", "/business/"),
    "bt_tech": ("www.businesstimes.com.sg", "/startups-tech/technology/"),
    "zaobao": ("www.zaobao.com.sg", "/news/singapore/"),
    "zaobao_finance": ("www.zaobao.com.sg", "/finance/singapore/"),
    "asiaone": ("www.asiaone.com", "/singapore/"),
    "bt_companies": ("www.businesstimes.com.sg", "/companies-markets/"),
    "sgkopitiam": ("sgkopitiam.com", "/"),
}
NEWS_SECTIONS = NEWS | set(FAST_SECTIONS)
PREVIOUS_FAST_NEWS = NEWS_SECTIONS - {"sgkopitiam", "bt_tech", "st_business"}
AUTHORITIES = {"official_" + k: k for k in ("mddi", "moh", "moe", "hsa", "csa", "spf")}
V2_NEWS = (NEWS_SECTIONS - {"bt_tech", "st_business"}) | set(AUTHORITIES)
# Keep supplemental official feeds separate from signed full-scan sources.
AUTHORITY_HOSTS = {key: urlsplit(direct.FEEDS[name]).netloc for key, name in AUTHORITIES.items()}
AUTHORITY_HOSTS.update(official_pdpc="www.pdpc.gov.sg", official_imda="www.imda.gov.sg")
AUTHORITIES = set(AUTHORITY_HOSTS)
FAST_NEWS = NEWS_SECTIONS | AUTHORITIES


def approved_link(key, url):
    if not isinstance(url, str) or len(url) > 700 or not url.startswith("https://"):
        return False
    try:
        if not direct.publisher(url):
            return False
        parsed = urlsplit(url)
    except ValueError:
        return False
    if key in AUTHORITIES:
        return (parsed.netloc == AUTHORITY_HOSTS[key]
                and direct.publisher(url)[1] == "primary")
    if key in FAST_SECTIONS:
        host, section = FAST_SECTIONS[key]
        return parsed.netloc == host and parsed.path.startswith(section)
    return key in NEWS and parsed.netloc == urlsplit(direct.FEEDS[key]).netloc


def read(settings, operation="read"):
    if settings.is_symlink() or settings.stat().st_mode & 0o077:
        raise ValueError("Signing file requires owner-only permissions")
    key = json.loads(settings.read_text())["SCAN_SIGNING_KEY"]
    if len(key) < 32 or operation not in ("collect", "read"):
        raise ValueError("Invalid discovery configuration")
    stamp = str(int(datetime.now(timezone.utc).timestamp() * 1000))
    body = f"private-discovery-v1|{stamp}|{operation}".encode("ascii")
    sig = hmac.new(key.encode("ascii"), body, hashlib.sha256).hexdigest()
    client = build_opener(
        HTTPSHandler(context=ssl.create_default_context(cafile=certifi.where())),
        direct.NoRedirect,
    )
    req = Request(
        ENDPOINT,
        data=b"",
        headers={
            "X-SafeSG-Time": stamp,
            "X-SafeSG-Sources": "3",
            "X-SafeSG-Operation": operation,
            "X-SafeSG-Signature": sig,
            "User-Agent": "SafeSG/1.0 (private discovery)",
        },
    )
    with client.open(req, timeout=35) as response:
        return json.loads(response.read(512000))


def observe_news(db, key, url, stamp):
    """Keep earliest recorded feed evidence, even when a citation came first."""
    db.execute(
        """insert into news_receipts(source,url,seen) values (?,?,?)
        on conflict(source,url) do update set seen=excluded.seen
        where julianday(excluded.seen) < julianday(news_receipts.seen)""",
        (key, url, stamp),
    )


def process(db, batch, known, indexed, now):
    if (
        not batch
        or not isinstance(batch.get("entries"), list)
        or len(batch["entries"]) > 300
    ):
        raise ValueError("Missing private discovery batch")
    completed = batch["completed"]
    if type(completed) is not int or completed > now + 60000:
        raise ValueError("Invalid batch time")
    checks = batch.get("checks")
    if (
        not isinstance(checks, dict)
        or set(checks) not in (NEWS, PREVIOUS_FAST_NEWS, PREVIOUS_FAST_NEWS | {"sgkopitiam"}, V2_NEWS, FAST_NEWS)
        or any(type(code) is not int for code in checks.values())
    ):
        raise ValueError("Unexpected fast source list")
    db.execute(
        """create table if not exists early_news(
        url text primary key, fingerprint text, changed integer, source text)"""
    )
    changed = []
    added = 0
    rejected = 0
    with db:
        for row in batch["entries"]:
            if not isinstance(row, dict):
                rejected += 1
                continue
            k, url = row.get("key"), row.get("url")
            if (
                not isinstance(k, str)
                or k not in checks
                or not approved_link(k, url)
                or not isinstance(row.get("fingerprint"), str)
                or not re.fullmatch(r"[0-9a-f]{64}", row["fingerprint"])
                or type(row.get("seen")) is not int
                or type(row.get("changed")) is not int
                or not 0 < row["seen"] <= row["changed"] <= completed
            ):
                rejected += 1
                continue
            normalized = url.rstrip("/")
            stamp = datetime.fromtimestamp(row["seen"] / 1000, timezone.utc).isoformat()
            if k not in AUTHORITIES:
                observe_news(db, k, normalized, stamp)
            prior = db.execute(
                "select fingerprint,changed from early_news where url=?", (normalized,)
            ).fetchone()
            if prior and prior[1] >= row["changed"]:
                continue
            if prior and prior[0] != row["fingerprint"]:
                changed.append(url)
            db.execute(
                "insert or replace into early_news values(?,?,?,?)",
                (normalized, row["fingerprint"], row["changed"], k),
            )
            if normalized in known or normalized in indexed:
                continue
            db.execute(
                "insert or ignore into observations values(?,?,?,?)",
                (k, normalized, url, stamp),
            )
            added += db.execute(
                "insert or ignore into candidates values(?,?,?,?)",
                (normalized, k, stamp, "review"),
            ).rowcount
    return dict(
        completed=completed,
        delayed=now - completed > 35 * 60000,
        added=added,
        changed=changed,
        rejected=rejected,
        overflow=batch["overflow"],
        failed=sorted(k for k, v in batch["checks"].items() if v not in (200, 304)),
    )


def sync(db, local, known, indexed):
    settings = local / "status-secrets.json"
    if not settings.exists():
        return {"disabled": True}
    try:
        batch = read(settings)
        return process(
            db,
            batch,
            known,
            indexed,
            int(datetime.now(timezone.utc).timestamp() * 1000),
        )
    except Exception as e:
        # Continue the independent full collection if this supplemental feed fails.
        return {"unavailable": type(e).__name__}
