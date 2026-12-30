"""Private observation clocks. No disclosure date is converted to midnight."""
from datetime import datetime, timezone, timedelta
import json
import ssl
from urllib.request import Request, build_opener
import direct

API = "https://breaches.01-digital.com/api/v1/incidents.json"


def instant(text):
    value = datetime.fromisoformat(text.replace("Z", "+00:00"))
    if value.tzinfo is None:
        raise ValueError("time zone required")
    return value.astimezone(timezone.utc)


def public_index():
    ctx = ssl.create_default_context()
    if direct.certifi:
        ctx.load_verify_locations(direct.certifi.where())
    client = build_opener(direct.HTTPSHandler(context=ctx), direct.NoRedirect)
    with client.open(Request(API, headers={"User-Agent": "SafeSG verification/1.0 (+https://breaches.01-digital.com/research)", "Cache-Control": "no-cache"}), timeout=10) as response:
        if response.status != 200 or response.headers.get_content_type() != "application/json":
            raise ValueError("unverified public index")
        data = json.loads(response.read(3_000_000))
    if data["api_version"] != 1 or not data["records"]:
        raise ValueError("empty public index")
    return data


def seconds(start, end):
    return int((end - start).total_seconds()) if start and end and start <= end else None


def measure(db, rows, index, stamp):
    now = instant(stamp)
    visible = {r["id"]: r["organisation"] for r in index["records"]}
    db.execute("""CREATE TABLE IF NOT EXISTS public_receipts (
        incident TEXT PRIMARY KEY, edition TEXT, first_live TEXT)""")
    db.execute("CREATE TABLE IF NOT EXISTS timing_start (singleton INTEGER PRIMARY KEY, stamp TEXT)")
    db.execute("INSERT OR IGNORE INTO timing_start VALUES(1,?)", (stamp,))
    start = instant(db.execute("SELECT stamp FROM timing_start WHERE singleton=1").fetchone()[0])
    tables = {r[0] for r in db.execute("select name from sqlite_master where type='table'")}
    receipts, screens = {}, {}
    if "news_receipts" in tables:
        for url, value in db.execute("select url,seen from news_receipts"):
            if instant(value) <= now:
                receipts[url] = min(receipts.get(url, now), instant(value))
    if "issuer_receipts" in tables:
        for url, value in db.execute("select url,first_seen from issuer_receipts"):
            if instant(value) <= now:
                receipts[url] = min(receipts.get(url) or now, instant(value))
    if "screenings" in tables:
        for url, value in db.execute("select url,checked from screenings"):
            if value and instant(value) <= now:
                screens[url] = min(screens.get(url, now), instant(value))
    result = []
    for r in rows:
        day = r.get("disclosed")
        if not day or day[:10] < (now.astimezone(direct.SGT).date()-timedelta(days=89)).isoformat():
            continue
        key = r["id"]
        if visible.get(key) == r["organisation"]:
            db.execute("insert or ignore into public_receipts values(?,?,?)", (key,index["edition"],stamp))
        receipt = db.execute("select first_live,edition from public_receipts where incident=?", (key,)).fetchone()
        live = instant(receipt[0]) if receipt else None
        # Do not substitute later follow-ups or seed imports for discovery.
        urls = {s["url"] for s in r["sources"] if s.get("published") == day[:10]}
        observed_url = min((u for u in urls if receipts.get(u)),
                           key=lambda u: (receipts[u], u), default=None)
        seen = receipts.get(observed_url)
        screened_url = min((u for u in urls if u in screens and receipts.get(u)
                            and receipts[u] <= screens[u]),
                           key=lambda u: (screens[u], u), default=None)
        screened = screens.get(screened_url)
        dated = instant(day) if "T" in day else None
        result.append(dict(id=key, initial_snapshot=bool(live and live == start), disclosed=day, observed=seen and seen.isoformat(),
            observed_url=observed_url, screened_url=screened_url,
            screened=screened and screened.isoformat(), verified_live=receipt and receipt[0],
            edition=receipt and receipt[1], disclosure_to_observation_s=seconds(dated, seen),
            observation_to_screen_s=seconds(seen, screened), observation_to_live_upper_s=seconds(seen, live),
            flag="no matching receipt" if not seen else "not yet verified" if not live else
            "receipt after live check" if seen > live else "upper bound"))
    db.commit()
    return result
