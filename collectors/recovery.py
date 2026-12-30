"""Read-only signed access to independent continuity receipts."""
from datetime import datetime, timezone
import hashlib, hmac, json, re, ssl, time
from urllib.request import Request, build_opener
import certifi
import direct
from transport import HTTPSHandler

ENDPOINT = "https://breaches.01-digital.com/private/continuity"


def read(settings, operation="backup"):
    if settings.is_symlink() or settings.stat().st_mode & 0o077:
        raise ValueError("Signing file requires owner-only permissions")
    key = json.loads(settings.read_text())["SCAN_SIGNING_KEY"]
    if len(key) < 32 or operation not in {"backup", "health"}:
        raise ValueError("Invalid continuity request")
    token = hmac.new(key.encode(), b"safesg-continuity-v1", hashlib.sha256).hexdigest()
    stamp = str(int(time.time() * 1000))
    sig = hmac.new(token.encode(), f"{stamp}|{operation}".encode(), hashlib.sha256).hexdigest()
    client = build_opener(HTTPSHandler(context=ssl.create_default_context(cafile=certifi.where())), direct.NoRedirect)
    req = Request(ENDPOINT, data=b"", headers={
        "User-Agent": "SafeSG/1.0 (private continuity)",
        "X-Time": stamp, "X-Operation": operation, "X-Signature": sig,
    })
    with client.open(req, timeout=18) as resp:
        return json.loads(resp.read(2200000))

SOURCES = {
    "STindex": {"straits_times", "st_business"},
    "BTindex": {"business_times", "bt_tech"},
    "CNAindex": {"cna"},
    "ZBindex": {"zaobao", "zaobao_finance"},
}
DECISION = re.compile(r"https://www\.pdpc\.gov\.sg/organisations/regulations-decisions/enforcement-decisions/[a-zA-Z0-9_-]+")


def reconcile(db, batch, known, indexed, now):
    """Backfill missing observations, never advance signed scan times or reopen a disposition."""
    from early import approved_link, observe_news
    if not batch or not isinstance(batch.get("entries"), list) or len(batch["entries"]) > 1200:
        raise ValueError("Invalid archive")
    end = batch["checked"]
    if type(end) is not int or not 0 < end <= now + 60000:
        raise ValueError("Invalid archive time")
    report = dict(checked=end, delayed=now-end > 35*60000, overflow=batch["overflow"],
                  added=0, signals=0, failed=sorted(k for k,v in batch["checks"].items() if not v["ok"]))
    with db:
        db.execute("""CREATE TABLE IF NOT EXISTS recovery_receipts(
           channel TEXT, url TEXT, first_seen TEXT, last_change TEXT, PRIMARY KEY(channel,url))""")
        db.execute("""CREATE TABLE IF NOT EXISTS signals(
           monitor TEXT,service TEXT,started TEXT,message TEXT,first_seen TEXT,last_seen TEXT,
           PRIMARY KEY(monitor,service,started))""")
        for row in batch["entries"]:
            key, source = row.get("key"), row["channel"]
            if not 0 < row["seen"] <= row["changed"] <= row["last"] <= end:
                raise ValueError("Invalid receipt time")
            stamp, change, last = [datetime.fromtimestamp(row[k]/1000, timezone.utc).isoformat()
                                   for k in ("seen", "changed", "last")]
            if source in direct.MONITORS:
                service, started, message = row["service"], row["started"], row["message"]
                direct.sgt_day(started)
                if any(not isinstance(v,str) or not 0 < len(v) <= 320 for v in (service,started,message)):
                    raise ValueError("Invalid provider signal")
                report["signals"] += db.execute("""INSERT INTO signals VALUES (?,?,?,?,?,?)
                    ON CONFLICT(monitor,service,started) DO UPDATE SET
                    first_seen=min(first_seen,excluded.first_seen),
                    message=CASE WHEN excluded.last_seen>last_seen THEN excluded.message ELSE message END,
                    last_seen=max(last_seen,excluded.last_seen)
                    WHERE excluded.last_seen>last_seen OR excluded.first_seen<first_seen""",
                    (source,service,started,message,stamp,last)).rowcount
                continue
            url = row["url"]
            if source == "pdpc":
                if key != source or not DECISION.fullmatch(url):
                    raise ValueError("Invalid decision")
            elif key not in SOURCES.get(source,()) or not approved_link(key,url):
                raise ValueError("Invalid recovery link")
            else:
                observe_news(db,key,url,stamp)
            changed = db.execute("""INSERT INTO recovery_receipts VALUES(?,?,?,?)
                    ON CONFLICT(channel,url) DO UPDATE SET last_change=excluded.last_change
                    WHERE excluded.last_change>last_change""",(source,url,stamp,change)).rowcount
            if not changed or url in known or url in indexed:
                continue
            db.execute("INSERT OR IGNORE INTO observations VALUES(?,?,?,?)",(key,url,url,stamp))
            report["added"] += db.execute("INSERT OR IGNORE INTO candidates VALUES(?,?,?,?)",
                                         (url,key,stamp,"review")).rowcount
    return report


def sync(db, settings, known, indexed):
    try:
        return reconcile(db, read(settings), known, indexed, int(time.time()*1000))
    except Exception as exc:
        return {"unavailable": type(exc).__name__}
