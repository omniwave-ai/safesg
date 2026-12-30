"""Discovery run. Store public link candidates locally. Never publish from here."""
from datetime import datetime, timezone
import direct
import advisories
import early
from pathlib import Path
import hashlib, json, sqlite3, sys, time, ssl, re

try:
    import certifi
except ImportError:
    certifi = None
from urllib.parse import urlsplit, urlunsplit
from urllib.request import build_opener, Request
from transport import HTTPSHandler

ROOT = Path(__file__).resolve().parents[1]
PDPC_PATH = "/organisations/regulations-decisions/enforcement-decisions"
SOURCES = {
    "pdpc": "https://www.pdpc.gov.sg" + PDPC_PATH,
    **direct.FEEDS,
    **direct.MONITORS,
}


def canonical(raw):
    u = urlsplit(raw)
    if (
        u.scheme != "https"
        or not u.hostname
        or u.username
        or u.password
        or "@" in u.path
    ):
        return None
    return urlunsplit(("https", u.netloc.lower(), u.path.rstrip("/"), u.query, ""))


def extract(key, body, *, headlines=None, eligible=None):
    if key == "pdpc":
        # The public listing embeds relative decision URLs in its page data.
        slugs = re.findall(re.escape(PDPC_PATH) + r'/([a-zA-Z0-9_-]+)(?=["\\])', body)
        urls = [SOURCES["pdpc"] + "/" + slug for slug in slugs]
    else:
        return direct.feed(key, body, headlines=headlines, eligible=eligible)
    result = {v for raw in urls if (v := canonical(raw))}
    if not result:
        raise ValueError("No public evidence links. Check the response and parser.")
    return result


def fetch(key):
    if key != "pdpc":
        return direct.read(SOURCES[key])
    req = Request(
        SOURCES[key], headers={"User-Agent": "SafeSG/0.1 (public source review)"}
    )
    ctx = ssl.create_default_context()
    if certifi:
        ctx.load_verify_locations(certifi.where())
    with build_opener(HTTPSHandler(context=ctx)).open(req, timeout=16) as r:
        if urlsplit(r.url).hostname != urlsplit(SOURCES[key]).hostname:
            raise ValueError("Unexpected host")
        body = r.read(5000001)
        if len(body) > 5000000:
            raise ValueError("Size limit exceeded")
        return body.decode("utf-8")


def run(store, key, body, known, stamp, indexed=frozenset(), *, sample=None):
    if key in direct.MONITORS:
        return direct.monitor(store, key, body, stamp)
    headlines = set()
    eligible = set() if sample is not None and key in early.NEWS else None
    links = extract(key, body, headlines=headlines, eligible=eligible)
    last = store.execute(
        "select count from checks where source=? and error is null order by rowid desc limit 1",
        (key,),
    ).fetchone()
    if key == "pdpc" and last and len(links) * 2 < last[0]:
        raise ValueError("Large unexplained fall in link count")
    with store:
        added = 0
        hints = 0
        for url, title in sorted(headlines):
            digest = hashlib.sha256(title.encode()).hexdigest()
            hints += store.execute(
                "INSERT OR IGNORE INTO rolling VALUES(?,?,?,?)",
                (url, digest, title, stamp),
            ).rowcount
        linked = 0
        for url in sorted(links):
            normalized = canonical(url)
            if not normalized:
                continue
            linked += int(normalized in known)
            if key in early.NEWS:
                early.observe_news(store, key, normalized, stamp)
            store.execute(
                """INSERT INTO observations VALUES(?,?,?,?)
             ON CONFLICT(source,url) DO UPDATE SET checked=excluded.checked,
             original_url=excluded.original_url""",
                (key, normalized, url, stamp),
            )
            cursor = store.execute(
                "insert or ignore into candidates values (?,?,?,?)",
                (
                    normalized,
                    key,
                    stamp,
                    "matched"
                    if normalized in known
                    else "indexed"
                    if normalized in indexed
                    else "review",
                ),
            )
            added += cursor.rowcount
            # A parked lead becomes eligible only when a direct feed actually lists it.
            store.execute(
                """UPDATE candidates SET source=?, disposition=?
                          WHERE url=? AND disposition IN ('legacy-hold','legacy-retry','legacy-review')""",
                (
                    key,
                    "matched"
                    if normalized in known
                    else "indexed"
                    if normalized in indexed
                    else "review",
                    normalized,
                ),
            )
        store.execute(
            "insert into checks values(?,?,?,?,NULL)",
            (
                key,
                stamp,
                len(links),
                hashlib.sha256("\n".join(sorted(links)).encode()).hexdigest(),
            ),
        )
    if eligible is not None:
        sample[key] = (stamp, eligible, {canonical(u) for u in links})
    return dict(
        source=key,
        links=len(links),
        new_links=added,
        linked_before=linked,
        new_headlines=hints,
    )


def init(db):
    db.executescript(
        """
    CREATE TABLE IF NOT EXISTS rolling(url TEXT, digest TEXT, title TEXT, first_seen TEXT, PRIMARY KEY(url,digest));
    CREATE TABLE IF NOT EXISTS candidates(url TEXT PRIMARY KEY, source TEXT, first_seen TEXT, disposition TEXT);
    CREATE TABLE IF NOT EXISTS observations(source TEXT,url TEXT,original_url TEXT,checked TEXT,PRIMARY KEY(source,url));
    CREATE TABLE IF NOT EXISTS news_receipts(source TEXT,url TEXT,seen TEXT,PRIMARY KEY(source,url));
    CREATE TABLE IF NOT EXISTS checks(source TEXT, checked_at TEXT, count INTEGER, fingerprint TEXT, error TEXT);
    """
    )


def reconcile_review(db, decisions):
    # Only apply editorial outcomes to the exact regulator summary reviewed.
    with db:
        for url, receipt in decisions.items():
            status = {"context": "context", "hold": "hold"}[receipt["result"]]
            db.execute(
                """update candidates set disposition=? where url=? and disposition='indexed'
            and exists(select 1 from evidence where url=? and digest=? and error is null)""",
                (status, url, url, receipt["digest"]),
            )
            db.execute(
                """update candidates set disposition='indexed' where url=? and disposition in ('context','hold')
            and exists(select 1 from evidence where url=? and digest<>? and error is null)""",
                (url, url, receipt["digest"]),
            )


def main(*, sample=None):
    target = ROOT / ".local"
    target.mkdir(exist_ok=True)
    db = sqlite3.connect(target / "discovery.sqlite")
    init(db)
    known = {
        canonical(s["url"])
        for f in (ROOT / "data/incidents").glob("*.json")
        for s in json.loads(f.read_text())["sources"]
    }
    indexed = {
        canonical(r["url"])
        for r in json.loads((ROOT / "data/publications.json").read_text())
    }
    aliases = json.loads((ROOT / "collectors/aliases.json").read_text())
    known |= {new for old, new in aliases.items() if old in known}
    holds = json.loads((ROOT / "collectors/holds.json").read_text())
    with db:
        db.executemany(
            "update candidates set disposition='indexed' where url=? and disposition='review'",
            [(v,) for v in indexed],
        )
        db.executemany(
            "update candidates set disposition='matched' where url=? and disposition in ('review','indexed','hold','legacy-hold','retry')",
            [(v,) for v in known],
        )
    report = early.sync(db, target, known, indexed)
    # Replay independent archive receipts even if the live inbox failed.
    if (target / "status-secrets.json").exists():
        import recovery
        report["recovery"] = recovery.sync(db, target / "status-secrets.json", known, indexed)
    report["checked"] = datetime.now(timezone.utc).isoformat()
    tmp = target / "early-news.tmp"
    tmp.write_text(json.dumps(report, indent=2) + "\n")
    tmp.replace(target / "early-news.json")
    success = True
    for key in SOURCES:
        stamp = datetime.now(timezone.utc).isoformat()
        for i in range(2):
            try:
                body = fetch(key)
                result = run(db, key, body, known, stamp, indexed, sample=sample)
                print(json.dumps(result))
                if key == "csa":
                    # An optional guidance review must never alter incident coverage.
                    try:
                        guidance = advisories.update(target / "csa-review.json", body, stamp)
                        print(json.dumps({"csa_guidance": guidance}))
                    except Exception as exc:
                        print("CSA guidance unavailable", type(exc).__name__, file=sys.stderr)
                break
            except Exception as e:
                if i == 0:
                    time.sleep(2)
                    continue
                msg = type(e).__name__ + " " + str(e)[:120]
                with db:
                    db.execute(
                        "insert into checks values(?,?,NULL,NULL,?)", (key, stamp, msg)
                    )
                success = False
                print(key, msg, file=sys.stderr)
    with db:
        db.executemany(
            "update candidates set disposition='hold' where url=? and disposition='indexed'",
            [(u,) for u in holds],
        )
    if db.execute(
        "select 1 from sqlite_master where type='table' and name='evidence'"
    ).fetchone():
        reconcile_review(
            db, json.loads((ROOT / "collectors/decisions.json").read_text())
        )
    print(
        "Unclassified links, excluding indexed and held items:",
        db.execute(
            "select count(*) from candidates where disposition='review'"
        ).fetchone()[0],
    )
    db.close()
    return 0 if success else 1


if __name__ == "__main__":
    sys.exit(main())
