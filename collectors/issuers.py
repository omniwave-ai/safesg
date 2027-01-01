"""Fixed issuer desks and original notices. Discovery metadata stays private."""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from zoneinfo import ZoneInfo
import hashlib
import re
import ssl
from urllib.parse import urljoin, urlsplit
from urllib.request import Request, build_opener
from bs4 import BeautifulSoup
import direct

# The first three publish SGX announcements under the issuer's own control.
DESKS = {
    "advancer": ("https://advancer.listedcompany.com/announcements.html", r"/news\.html/id/[0-9]+"),
    "assembly": ("https://theassemblyplace.listedcompany.com/newsroom.html", r"/news\.html/id/[0-9]+"),
    "intraco": ("https://www.intraco.com.sg/newsroom", r"/view&id=[0-9]+"),
    "endowus": ("https://endowus.com/important-notices", r"/important-notices/[a-z0-9-]+"),
    "alvernia": ("https://mtalvernia.sg/news/", r"/news/[a-z0-9-]+/"),
}
NOTICES = {
    "pools": ("https://www.singaporepools.com.sg/en/pr/Pages/Cybersecurity2026.aspx", ".article-body"),
    "myrepublic": ("https://myrepublic.net/sg/data-breach-faq/", "article"),
    "beyond": ("https://www.beyondthevines.com/pages/security-notice", "#main-content"),
    "azalea": ("https://www.azalea.com.sg/incidentupdate", "article"),
}
TERM = re.compile(r"cyber|ransomware|unauthori[sz]ed|(?:data|security|privacy|IT)[ -]+(?:leak|breach|incident|security|intrusion|access|theft)|personal[ -]+(?:data|information)", re.I)
FILING = re.compile(r"/newsroom/\d{8}_\d{6}_[A-Za-z0-9]+_([A-Z0-9]{16})[.]\d+[.]pdf")
ALL = dict(DESKS, **NOTICES)


def read(url):
    # Only called with a fixed URL or a same-origin link validated by links().
    ctx = ssl.create_default_context()
    if direct.certifi:
        ctx.load_verify_locations(direct.certifi.where())
    client = build_opener(direct.HTTPSHandler(context=ctx), direct.NoRedirect)
    with client.open(Request(url, headers={"User-Agent": "SafeSG/1.0 (public notice review)"}), timeout=9) as response:
        if response.status != 200 or response.headers.get_content_type() != "text/html":
            raise ValueError("unavailable HTML")
        data = response.read(2_500_001)
        if len(data) > 2_500_000:
            raise ValueError("large response")
        return data.decode("utf-8-sig")


def links(key, html):
    base, pattern = DESKS[key]
    found, eligible = {}, 0
    for a in BeautifulSoup(html, "html.parser").select("a[href]"):
        url = urljoin(base, a["href"])
        u = urlsplit(url)
        if (u.scheme != "https" or u.netloc != urlsplit(base).netloc
                or u.query or u.fragment or not re.fullmatch(pattern, u.path)):
            continue
        eligible += 1
        title = " ".join(a.stripped_strings)
        if TERM.search(title + " " + u.path):
            found[url] = max(found.get(url, ""), title[:180], key=len)
    if not eligible:
        raise ValueError("empty issuer listing")
    return found


def intraco_links(html, fetch, today, failures):
    """Keep December notices in view while the SGX listing rolls over in January."""
    if today.month != 1:
        return links("intraco", html)
    main = BeautifulSoup(html, "html.parser").select_one("#main")
    years = [a["href"] for a in main.select(".dropdown-year a[href]")] if main else []
    if years[:2] != [f"newsroom&year={y}" for y in (today.year, today.year - 1)]:
        return links("intraco", html)
    try:
        current = links("intraco", html)
    except ValueError:
        # Accept an empty listing only when the page contains exactly the
        # standard heading and year selector. Unexpected content needs review.
        if main.select_one("a[href]:not(.dropdown-year a)") or not re.fullmatch(r"SGX Announcements By Year\s*:(?: \d{4})+",
                            " ".join(main.stripped_strings)):
            raise
        current = {}
    previous = DESKS["intraco"][0] + f"&year={today.year - 1}"
    # The previous page must still contain recognisable announcement links.
    try:
        older = links("intraco", fetch(previous))
    except Exception as exc:
        failures.append(type(exc).__name__)
        return current
    for url, title in older.items():
        current.setdefault(url, title)
    return current


def evidence(key, html):
    page = BeautifulSoup(html, "html.parser")
    filing = ""
    if key in ("advancer", "assembly"):
        ids = {m[1] for a in page.select("a[href]") if (m := FILING.fullmatch(a["href"]))}
        if len(ids) == 1:
            filing = "https://links.sgx.com/1.0.0/corporate-announcements/" + ids.pop()
    section = page.select_one(NOTICES[key][1] if key in NOTICES else {"intraco": ".main-content","alvernia": "section.resources"}.get(key, "body"))
    if not section:
        raise ValueError("no content")
    for node in section.select("script,style,nav,footer,noscript"):
        node.decompose()
    # Retain only a fingerprint of the relevant paragraphs and attachment paths.
    parts = [" ".join(p.stripped_strings) for p in section.select("p,li,h1,h2,h3,td")]
    relevant = [t for t in parts if TERM.search(t)]
    if not relevant:
        raise ValueError("notice text unavailable")
    if key in NOTICES or key in ("alvernia", "endowus"):
        relevant = parts
    attachments = sorted(a["href"] for a in section.select("a[href]") if ".pdf" in a["href"] or "attachment/download" in a["href"])
    return hashlib.sha256("\n".join(relevant + attachments).encode()).hexdigest(), filing


def check(key, fetch):
    url = ALL[key][0]
    rows, failures = [], []
    try:
        html = fetch(url)
        if key == "intraco":
            today = datetime.now(ZoneInfo("Asia/Singapore")).date()
            targets = intraco_links(html, fetch, today, failures)
        else:
            targets = links(key, html) if key in DESKS else {url: key}
        if len(targets) > 6:
            failures.append("listing truncated")
        for target, title in list(targets.items())[:6]:
            try:
                digest, filing = evidence(key, fetch(target) if key in DESKS else html)
            except Exception as exc:
                failures.append(type(exc).__name__)
                digest, filing = "", ""
            rows.append(dict(url=target, title=title, digest=digest, filing=filing))
    except Exception as exc:
        failures.append(type(exc).__name__)
    return key, rows, failures


def monitor(db, stamp, fetch=read, keys=None):
    db.execute("""CREATE TABLE IF NOT EXISTS issuer_receipts (
        url TEXT PRIMARY KEY, desk TEXT, first_seen TEXT, changed TEXT,
        checked TEXT, fingerprint TEXT, filing TEXT, title TEXT)""")
    checks, changes = {}, []
    with ThreadPoolExecutor(max_workers=3) as pool:
        for key, rows, errors in pool.map(lambda k: check(k, fetch), keys or ALL):
            observed = stamp() if callable(stamp) else stamp
            checks[key] = dict(items=len(rows), errors=errors)
            for row in rows:
                old = db.execute("SELECT fingerprint FROM issuer_receipts WHERE url=?", (row["url"],)).fetchone()
                if old and not row["digest"]:
                    continue
                if not old or row["digest"] != old[0]:
                    changes.append(dict(desk=key, **row, reason="first seen" if not old else "recheck"))
                db.execute("""INSERT INTO issuer_receipts VALUES(?,?,?,?,?,?,?,?)
                    ON CONFLICT(url) DO UPDATE SET checked=excluded.checked,
                    changed=CASE WHEN fingerprint!=excluded.fingerprint THEN excluded.changed ELSE changed END,
                    fingerprint=excluded.fingerprint, filing=excluded.filing, title=excluded.title""",
                    (row["url"], key, observed, observed, observed, row["digest"], row["filing"], row["title"]))
    db.commit()
    return dict(checks=checks, changes=changes)
