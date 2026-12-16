"""Private follow-up for missing dates, official releases, judgments and SGX filings."""
import argparse
from datetime import date, datetime, timedelta
import hashlib
import json
from pathlib import Path
import re
import sqlite3
import ssl
import time
from urllib.parse import urlsplit
from urllib.request import build_opener, HTTPSHandler, Request
from xml.etree import ElementTree
from bs4 import BeautifulSoup

import direct
from discover import ROOT, canonical

LISTS = {
    "cpib": ("https://www.cpib.gov.sg/sitemap.xml", "/press-room/"),
    "mha": ("https://www.mha.gov.sg/sitemap.xml", "/media-room/newsroom/"),
    "minlaw": ("https://www.mlaw.gov.sg/sitemap.xml", "/newsroom/"),
    "courts": ("https://www.elitigation.sg/gd/", "/gd/s/"),
}
COURT = r"/gd/s/20\d\d_SG[A-Z]{2,6}_\d{1,5}"
WORDS = re.compile(
    r"data (?:breach|leak|security incident|exfiltration)|ransomware|"
    r"cyber ?(?:security incident|attack)|unauthori[sz]ed (?:access|disclosure|use)|"
    r"(?:customer|subscriber|patient|medical|bank|inmate)s? (?:information|details|records|data)|"
    r"personal (?:information|data)|computer misuse|wrongful communication|"
    r"fraudulent registration of (?:prepaid )?sim|disclos\w* (?:of )?confidential",
    re.I,
)
JUDGMENT = re.compile(
    r"breach of (?:the )?personal data protection act|data breach|"
    r"unauthori[sz]ed (?:access|disclosure|use)|without authorisation|"
    r"computer misuse act|accessed (?:the )?(?:medical|bank|patient|customer) records",
    re.I,
)
DIGEST = lambda b: hashlib.sha256(b).hexdigest()


def valid(key, link):
    url, prefix = LISTS[key]
    u = urlsplit(link)
    return bool(
        link.startswith("https://" + urlsplit(url).netloc + prefix)
        and not u.query
        and not u.fragment
        and "?" not in link
        and "#" not in link
        and re.fullmatch(
            COURT if key == "courts" else re.escape(prefix) + r"(?:[\w-]+/)*[\w-]+/?",
            u.path,
            re.ASCII,
        )
    )


def read(link):
    if link not in [item[0] for item in LISTS.values()] and not valid("courts", link):
        raise ValueError("Unapproved URL")
    ctx = ssl.create_default_context()
    if direct.certifi:
        ctx.load_verify_locations(direct.certifi.where())
    opener = build_opener(HTTPSHandler(context=ctx), direct.NoRedirect)
    with opener.open(
        Request(link, headers={"User-Agent": "SafeSG/1.0 (public review)"}), timeout=12
    ) as r:
        body = r.read(5_000_001)
        if r.status != 200 or len(body) > 5_000_000:
            raise ValueError("Incomplete source")
        return body.decode("utf-8-sig")


def extract(key, body):
    if key == "courts":
        soup = BeautifulSoup(body, "html.parser")
        urls = [
            "https://www.elitigation.sg" + a["href"]
            for a in soup.select('a[href^="/gd/s/"]')
        ]
    else:
        if re.search("<!DOCTYPE|<!ENTITY", body, re.I):
            raise ValueError("Unexpected XML")
        urls = [e.text or "" for e in ElementTree.fromstring(body).findall(".//{*}loc")]
    approved = sorted({u for u in urls if valid(key, u)})
    if not approved:
        raise ValueError("Publisher listing unavailable")
    return [
        u
        for u in approved
        if key == "courts" or WORDS.search(re.sub("[-_]+", " ", urlsplit(u).path))
    ]


def judgment(url, body):
    if not valid("courts", url):
        raise ValueError("Unexpected judgment")
    soup = BeautifulSoup(body, "html.parser")
    title = soup.title.get_text(" ", strip=True) if soup.title else ""
    y, court, seq = url.rsplit("/", 1)[1].split("_")
    if title != f"[{y}] {court} {seq}":
        raise ValueError("Judgment identity mismatch")
    for el in soup.select("style,script,nav,footer"):
        el.decompose()
    plain = " ".join(soup.get_text(" ", strip=True).split())
    if len(plain) < 600:
        raise ValueError("Incomplete judgment")
    return bool(JUDGMENT.search(plain) and WORDS.search(plain))


def open_db(path):
    db = sqlite3.connect(path)
    db.executescript(
        """
    CREATE TABLE IF NOT EXISTS leads(url TEXT PRIMARY KEY, source TEXT, seen TEXT);
    CREATE TABLE IF NOT EXISTS decisions(url TEXT PRIMARY KEY, checked TEXT, digest TEXT);
    CREATE TABLE IF NOT EXISTS searches(subject TEXT, checked TEXT, result TEXT,
        url TEXT, published TEXT, UNIQUE(subject,checked,result,url));
    """
    )
    return db


def scan(db, now, fetch=read, wait=time.sleep):
    checks = {}
    for key, (link, _) in LISTS.items():
        result = checks[key] = dict(ok=False, added=0, fetched=0, failed=0)
        try:
            items = extract(key, fetch(link))
            result["listed"] = len(items)
            for u in items:
                if key == "courts":
                    if db.execute(
                        "select 1 from decisions where url=? and checked>?",
                        (u, (now - timedelta(days=7)).isoformat()),
                    ).fetchone():
                        continue
                    try:
                        wait(0.35)
                        body = fetch(u)
                        match = judgment(u, body)
                        result["fetched"] += 1
                        db.execute(
                            "insert or replace into decisions values (?,?,?)",
                            (u, now.isoformat(), DIGEST(body.encode())),
                        )
                        if not match:
                            continue
                    except Exception:
                        result["failed"] += 1
                        continue
                result["added"] += db.execute(
                    "insert or ignore into leads values(?,?,?)",
                    (u, key, now.isoformat()),
                ).rowcount
            result["ok"] = result["failed"] == 0
        except Exception as exc:
            result["error"] = type(exc).__name__
        db.commit()
    return checks


def targets():
    result = []
    for f in (ROOT / "data/incidents").glob("SG-*.json"):
        r = json.loads(f.read_text())
        pub = (r["regulatory"] or {}).get("published", "")
        if not r["disclosed"] and pub:
            result.append(r)
    return result


def research_size(r):
    """Prioritise the largest reported group without adding overlapping counts."""
    scale = (r.get("profile") or {}).get("scale") or {}
    figures = [r.get("impact") or {}, *(r.get("figures") or [])]
    # Document images can outnumber the people they describe.
    numbers = [f.get("value") or 0 for f in figures if f.get("unit") != "images"]
    return max([scale.get("people") or 0, *numbers])


def publication(r):
    return (r.get("regulatory") or {}).get("published", "")


def priority(r):
    return not ("2019" <= publication(r)[:4] <= "2025")


def pending_dates(local):
    pending = set()
    for name in ("historical-triangulation.json", "disclosure-review.json"):
        path = local / name
        if path.exists():
            for item in json.loads(path.read_text())["date_review"]:
                if item["field"] == "disclosed" and item.get("review") != "Group match":
                    pending.add(item["id"])
    return pending


def next_searches(db, records, now, pending=()):
    checked = dict(
        db.execute("select subject,max(checked) from searches group by subject")
    )
    # An article reporting a penalty must not retire an earlier-date search.
    leads = dict(
        db.execute(
            "select subject,min(published) from searches "
            "where result='lead' and published!='' group by subject"
        )
    )
    available = [
        r
        for r in records
        if not (
            r["id"] in leads
            and (not publication(r) or leads[r["id"]] < publication(r))
        )
        and r["id"] not in pending
        and checked.get(r["id"], "") < (now - timedelta(days=30)).isoformat()
    ]
    available.sort(
        key=lambda r: (
            priority(r),
            checked.get(r["id"], ""),
            -research_size(r),
            r["id"],
        )
    )
    return [r["id"] for r in available[:3]]


def record(db, now, subject, result, link, day, ids):
    if subject != "SGX" and subject not in ids:
        raise ValueError("Unknown or already dated incident")
    if result not in ("lead", "unavailable", "no-new-evidence"):
        raise ValueError("Unrecognised result")
    if result == "lead":
        if (
            not day
            or date.fromisoformat(day) > now.date()
            or not link
            or len(link) > 1800
        ):
            raise ValueError("Need a verified source date and link")
        hosts = set(json.loads((ROOT / "data/publishers.json").read_text()))
        hosts |= {urlsplit(u).hostname for u, _ in LISTS.values()}
        u = urlsplit(link)
        if (
            canonical(link) is None
            or u.netloc not in hosts
            or u.fragment
            or re.search(r"[\x00-\x20\\]", link)
            or ".." in link
            or "%" in u.netloc
            or not u.path.strip("/")
        ):
            raise ValueError("Invalid publisher link")
        if subject == "SGX" or u.netloc == "links.sgx.com":
            if not re.fullmatch(
                r"https://links\.sgx\.com/(?:FileOpen/[\w.%()-]+\.ashx\?App=Announcement&FileID=\d+|1\.0\.0/corporate-announcements/[\w]+(?:/[\w.%()-]+)?)",
                link,
                re.ASCII,
            ):
                raise ValueError("Original SGX filing required")
        elif u.query:
            raise ValueError("Remove query parameters")
    elif link or day:
        raise ValueError("Only a lead may include evidence")
    with db:
        db.execute(
            "insert or ignore into searches values(?,?,?,?,?)",
            (subject, now.isoformat(), result, link or "", day or ""),
        )
        if subject == "SGX" and link:
            db.execute(
                "insert or ignore into leads values(?,?,?)",
                (link, "sgx", now.isoformat()),
            )


def report(db, checks, records, now, pending):
    return dict(
        private=True,
        publication_authorised=False,
        checks=checks,
        search_next=next_searches(db, records, now, pending),
        leads=[
            dict(source=k, url=u, first_seen=t)
            for u, k, t in db.execute("select * from leads order by seen desc,url")
        ],
        receipts=[
            dict(subject=i, checked=c, outcome=o, url=u, published=d)
            for i, c, o, u, d in db.execute(
                "select * from searches order by checked desc"
            )
        ],
    )


def main():
    arg = argparse.ArgumentParser(description=__doc__)
    arg.add_argument("subject", nargs="?")
    arg.add_argument("result", nargs="?")
    arg.add_argument("--url")
    arg.add_argument("--published")
    args = arg.parse_args()
    local = ROOT / ".local"
    local.mkdir(exist_ok=True)
    now = datetime.now(direct.SGT)
    db = open_db(local / "history.sqlite")
    records = targets()
    pending = pending_dates(local)
    target = local / "historical-discovery.json"
    if args.subject:
        record(
            db,
            now,
            args.subject,
            args.result,
            args.url,
            args.published,
            {r["id"] for r in records},
        )
        checks = json.loads(target.read_text())["checks"] if target.exists() else {}
    else:
        if args.url or args.published:
            arg.error("Provide subject and result")
        checks = {"started": now.isoformat(), "sources": scan(db, now)}
    result = report(db, checks, records, now, pending)
    tmp = target.with_suffix(".tmp")
    tmp.write_text(json.dumps(result, indent=2) + "\n")
    tmp.replace(target)
    db.close()
    print(
        json.dumps(
            {
                "search_next": result["search_next"],
                "checks": checks,
                "leads": len(result["leads"]),
            }
        )
    )
    return int(
        not args.subject and not all(c["ok"] for c in checks["sources"].values())
    )


if __name__ == "__main__":
    raise SystemExit(main())
