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
    "govtech": ("https://www.tech.gov.sg/sitemap.xml", "/media/"),
    "mot": ("https://www.mot.gov.sg/sitemap.xml", "/news-resources/newsroom/"),
    "mindef": ("https://www.mindef.gov.sg/sitemap.xml", "/news-and-events/latest-releases/"),
    "msf": ("https://www.msf.gov.sg/sitemap.xml", "/media-room/article/"),
    "courts": ("https://www.elitigation.sg/gd/", "/gd/s/"),
}
COURT = r"/gd/s/20\d\d_SG[A-Z]{2,6}_\d{1,5}"
COURT_CITATIONS = {"SGHCA": "SGHC(A)"}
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
    citation = COURT_CITATIONS.get(court, court)
    if title != f"[{y}] {citation} {seq}":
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
    CREATE TABLE IF NOT EXISTS proposals(subject TEXT, url TEXT, published TEXT,
        disclosed TEXT, basis TEXT, pdpc TEXT, checked TEXT,
        PRIMARY KEY(subject,url,published,disclosed,basis));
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
                if item["field"] == "disclosed" and item.get("review") == "Proposed":
                    pending.add(item["id"])
    return pending


def context_for(local, records):
    """Only use private research hints that still match the same PDPC case."""
    path = local / "historical-context.json"
    hints = json.loads(path.read_text())["cases"] if path.exists() else {}
    context = {}
    for r in records:
        hint = hints.get(r["id"])
        if (
            hint
            and r.get("uuid")
            and hint.get("uuid") == r["uuid"]
            and hint.get("pdpc") == r["regulatory"]["publication_url"]
        ):
            context[r["id"]] = hint
    return context


def new_matches(local, records, checked, now):
    """Revisit new first-party and reporting matches, never fetch suggested URLs."""
    path = local / "review.json"
    if not path.exists():
        return {}
    known = {r["id"]: {s["url"] for s in r["sources"]} for r in records}
    matches = {}
    for item in json.loads(path.read_text())["items"]:
        if item.get("source_class") not in {"primary", "news", "independent"}:
            continue
        if item.get("error") or not item.get("published"):
            continue
        try:
            seen = datetime.fromisoformat(item["first_seen"])
            url = item["url"]
            validate_link("match", url)
            if (
                seen.tzinfo is None
                or seen > now
                or date.fromisoformat(item["published"]) > now.date()
            ):
                continue
        except (KeyError, TypeError, ValueError):
            continue
        for key in (item.get("possible_ids") or "").split():
            if key not in known or url in known[key]:
                continue
            if key in checked and seen <= datetime.fromisoformat(checked[key]):
                continue
            if key not in checked and seen < now - timedelta(days=1):
                continue
            matches.setdefault(key, set()).add(url)
    return {key: sorted(urls) for key, urls in matches.items()}


def latest(db):
    return dict(
        db.execute("select subject,max(checked) from searches group by subject")
    )


def proposals(db, records):
    """Keep conflicting evidence side by side until editorial review."""
    active = {r["id"]: r for r in records}
    rows = db.execute(
        "select subject, url, published, disclosed, basis, pdpc, checked from proposals p "
        "where not exists (select 1 from searches s where s.subject=p.subject "
        "and s.result='reopen' and s.checked>=p.checked) order by disclosed,subject,url"
    )
    return [
        dict(id=i, url=u, published=p, disclosed=d, basis=b, pdpc=a, checked=c)
        for i, u, p, d, b, a, c in rows
        if i in active
        and d < publication(active[i])
        and active[i]["regulatory"].get("publication_url") == a
    ]


def next_searches(db, records, now, pending=(), context=None, matches=None):
    context, matches = context or {}, matches or {}
    checked = latest(db)
    pending = set(pending) | {p["id"] for p in proposals(db, records)}
    leads = dict(
        db.execute(
            "select subject,min(published) from searches "
            "where result='lead' and published!='' group by subject"
        )
    )
    outcome = {
        i: result
        for i, c, result in db.execute("select subject,checked,result from searches")
        if c == checked.get(i)
    }
    followups, rest = [], []
    for r in records:
        i = r["id"]
        if i in pending:
            continue
        lead = context.get(i, {}).get("lead") or (
            i in leads and (not publication(r) or leads[i] < publication(r))
        )
        days = 2 if outcome.get(i) == "unavailable" else 7 if lead else 30
        if i in checked and i not in matches and outcome.get(i) != "reopen":
            if datetime.fromisoformat(checked[i]) + timedelta(days=days) > now:
                continue
        # Reserve capacity for both returning leads and fresh research.
        lane = followups if lead or i in matches or outcome.get(i) == "reopen" else rest
        lane.append(
            (
                i not in matches and outcome.get(i) != "reopen",
                i in checked,
                priority(r),
                -research_size(r),
                checked.get(i, ""),
                i,
            )
        )
    followups.sort()
    rest.sort()
    batch = followups[:1] + rest[:2]
    batch += (rest[2:] + followups[1:])[: 3 - len(batch)]
    return [row[-1] for row in sorted(batch, key=lambda x: (x[2], x[3], x[-1]))]


def brief(r, hint, matches):
    aliases = list(dict.fromkeys([*r.get("related", []), *hint.get("aliases", [])]))
    return dict(
        id=r["id"],
        organisation=r["organisation"],
        aliases=aliases,
        incident=r["title"],
        largest_figure=research_size(r),
        pdpc=r["regulatory"]["publication_url"],
        pdpc_published=publication(r),
        event_hint=hint.get("event_hint")
        or r.get("occurred")
        or r.get("discovered")
        or r["regulatory"].get("notified_pdpc"),
        # These dates narrow searches. None proves a public announcement.
        chronology={
            "incident": r.get("occurred"),
            "detection": r.get("discovered"),
            "pdpc_notified": r["regulatory"].get("notified_pdpc"),
        },
        prior_lead=bool(hint.get("lead")),
        question=hint.get(
            "question", "Find the earliest public account of this specific incident."
        ),
        prior_sources=hint.get("sources", []),
        new_matches=matches,
    )


def validate_link(subject, link, pinned=()):
    if not link or len(link) > 1800:
        raise ValueError("Need a verified link")
    hosts = set(json.loads((ROOT / "data/publishers.json").read_text()))
    hosts |= {urlsplit(u).hostname for u, _ in LISTS.values()}
    u = urlsplit(link)
    if (
        canonical(link) is None
        or (u.netloc not in hosts and link not in pinned)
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


BASES = ("public-notice", "original-report", "attributed-statement")


def record(
    db, now, subject, result, link, day, ids, *, disclosed=None, basis=None, pinned=()
):
    if subject != "SGX" and subject not in ids:
        raise ValueError("Unknown or already dated incident")
    if result not in ("lead", "unavailable", "no-new-evidence", "propose", "reopen"):
        raise ValueError("Unrecognised result")
    if result in ("propose", "lead"):
        if (
            not day
            or date.fromisoformat(day).isoformat() != day
            or day > now.date().isoformat()
        ):
            raise ValueError("Need a verified source date")
        validate_link(subject, link, pinned)
    elif link or day:
        raise ValueError("Unexpected source")
    if result != "propose" and (disclosed or basis):
        raise ValueError("Only a proposal may include a disclosure date")
    if subject == "SGX" and result in ("propose", "reopen"):
        raise ValueError("A proposal needs an incident")
    if result == "propose":
        r = ids[subject]
        pdpc = r["regulatory"]["publication_url"]
        if (
            basis not in BASES
            or not disclosed
            or date.fromisoformat(disclosed).isoformat() != disclosed
            or (r.get("occurred") and disclosed < r["occurred"][:10])
            or disclosed >= publication(r)
            or disclosed > day
            or (disclosed != day and basis != "attributed-statement")
            or urlsplit(link).hostname == "www.pdpc.gov.sg"
            or link == pdpc
        ):
            raise ValueError(
                "Need distinct dated public evidence before PDPC publication"
            )
    with db:
        if result == "propose":
            db.execute(
                "insert or replace into proposals values(?,?,?,?,?,?,?)",
                (subject, link, day, disclosed, basis, pdpc, now.isoformat()),
            )
        db.execute(
            "insert or ignore into searches values(?,?,?,?,?)",
            (subject, now.isoformat(), result, link or "", day or ""),
        )
        if subject == "SGX" and link:
            db.execute(
                "insert or ignore into leads values(?,?,?)",
                (link, "sgx", now.isoformat()),
            )


def report(db, checks, records, now, pending, context=None, matches=None):
    context, matches = context or {}, matches or {}
    batch = next_searches(db, records, now, pending, context, matches)
    by_id = {r["id"]: r for r in records}
    review = proposals(db, records)
    dates = {}
    for p in review:
        dates.setdefault(p["id"], set()).add(p["disclosed"])
    return dict(
        private=True,
        publication_authorised=False,
        checks=checks,
        missing_disclosures={
            "total": len(records),
            "pdpc_2019_2025": sum(not priority(r) for r in records),
            "dated_incident": sum(bool(r.get("occurred")) for r in records),
            "dated_detection": sum(bool(r.get("discovered")) for r in records),
            "dated_pdpc_notification": sum(
                bool((r.get("regulatory") or {}).get("notified_pdpc")) for r in records
            ),
        },
        search_next=batch,
        research_next=[
            brief(by_id[i], context.get(i, {}), matches.get(i, [])) for i in batch
        ],
        date_review=review,
        conflicts=sorted(i for i, days in dates.items() if len(days) > 1),
        review_matches={i: matches[i] for i in matches if i in dates or i in pending},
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
    arg.add_argument("--disclosed")
    arg.add_argument("--basis", choices=BASES)
    arg.add_argument(
        "--queue-only",
        action="store_true",
        help="Refresh private worklist without scanning",
    )
    args = arg.parse_args()
    if args.queue_only and args.subject:
        arg.error("Queue refresh takes no subject")
    local = ROOT / ".local"
    local.mkdir(exist_ok=True)
    now = datetime.now(direct.SGT)
    db = open_db(local / "history.sqlite")
    records = targets()
    pending = pending_dates(local)
    target = local / "historical-discovery.json"
    context = context_for(local, records)
    if args.subject:
        record(
            db,
            now,
            args.subject,
            args.result,
            args.url,
            args.published,
            {r["id"]: r for r in records},
            disclosed=args.disclosed,
            basis=args.basis,
            pinned=context.get(args.subject, {}).get("pinned", []),
        )
    elif args.url or args.published or args.disclosed or args.basis:
        arg.error("Provide subject and result")
    if args.subject or args.queue_only:
        checks = json.loads(target.read_text())["checks"] if target.exists() else {}
    else:
        checks = {"started": now.isoformat(), "sources": scan(db, now)}
    matches = new_matches(local, records, latest(db), now)
    result = report(db, checks, records, now, pending, context, matches)
    tmp = target.with_suffix(".tmp")
    tmp.write_text(json.dumps(result, indent=2) + "\n")
    tmp.replace(target)
    db.close()
    print(
        json.dumps(
            {
                "search_next": result["search_next"],
                "checks": checks,
                "proposals": len(result["date_review"]),
                "conflicts": result["conflicts"],
                "leads": len(result["leads"]),
            }
        )
    )
    return int(
        not args.subject
        and not args.queue_only
        and not all(c["ok"] for c in checks["sources"].values())
    )


if __name__ == "__main__":
    raise SystemExit(main())
