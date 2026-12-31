"""Direct publishers, official notices and independent service availability signals."""
from datetime import datetime, timedelta, timezone
from urllib.parse import urlsplit, urljoin, urlunsplit, unquote
from transport import HTTPSHandler
from urllib.request import Request, HTTPRedirectHandler, build_opener
from xml.etree import ElementTree as ET
from pathlib import Path
import hashlib, json, re, ssl
from html import unescape
from bs4 import BeautifulSoup

try:
    import certifi
except ImportError:
    certifi = None

# Fixed HTTPS entry points. Only reviewed publisher paths may be fetched.
FEEDS = {
    "cna": "https://www.channelnewsasia.com/api/v1/rss-outbound-feed?_format=xml&category=10416",
    "cna_topic": "https://www.channelnewsasia.com/topic/data-breach",
    "straits_times": "https://www.straitstimes.com/news/singapore/rss.xml",
    "business_times": "https://www.businesstimes.com.sg/rss/singapore",
    "mothership": "https://mothership.sg/feed/",
    "ms_news": "https://mustsharenews.com/feed/",
    "ms_news_search": "https://mustsharenews.com/?s=data+breach&feed=rss2",
    "independent": "https://theindependent.sg/feed.xml",
    "hsa": "https://www.hsa.gov.sg/sitemap.xml",
    "mddi": "https://www.mddi.gov.sg/sitemap.xml",
    "moe": "https://www.moe.gov.sg/sitemap.xml",
    "moh": "https://www.moh.gov.sg/sitemap.xml",
    "csa": "https://www.csa.gov.sg/sitemap.xml",
    "spf": "https://www.police.gov.sg/Media-Hub/News",
}
MONITORS = {
    "honk_sg": "https://radar.honkwatch.com/country/sg",
    "cloudflare": "https://www.cloudflarestatus.com/api/v2/incidents.json",
    "google_cloud": "https://status.cloud.google.com/incidents.json",
}
PUBLISHERS = {
    "www.imda.gov.sg": ("IMDA", "primary", r"/resources/press-releases-factsheets-and-speeches/(?:20\d{2}/)?[a-z0-9-]+/?"),
    "www.pdpc.gov.sg": ("PDPC", "primary", r"/media-events/[a-z0-9-]+/?"),
    "www.courts.com.sg": (
        "COURTS Singapore", "primary",
        r"/newsroom/2026/pdpc-official-holding-statement\.html",
    ),
    "www.mas.gov.sg": (
        "Monetary Authority of Singapore", "primary",
        r"/news/media-releases/2026/mas-statement-in-response-to-media-queries-regarding-cybersecurity-incidents-at-fis",
    ),
    "www.income.com.sg": (
        "Income Insurance", "primary",
        r"/about-us/corporate-information/advisory/alliance-medinet-cyber-incident",
    ),
    "singlife.com": (
        "Singlife", "primary", r"/en/about-us/newsroom/2026/alliance-medinet-cyber-incident",
    ),
    "lovebonito.zendesk.com": (
        "Love, Bonito",
        "primary",
        r"/hc/en-us/articles/60602935826329-Security-Incident-What-You-Need-to-Know",
    ),
    "ymca.org.sg": (
        "YMCA of Singapore",
        "primary",
        r"/notice-about-cyber-breach-involving-the-youth-for-causes/?",
    ),
    "www.sph.com.sg": (
        "SPH Media",
        "primary",
        r"/media-centre/media-releases/[a-z0-9-]+/?",
    ),
    "www.m1.com.sg": ("M1", "primary", r"/about-us/news-releases/20\d\d/[a-z0-9-]+"),
    "www.instructure.com": ("Instructure", "primary", r"/incident_update"),
    "corporate.starhub.com": (
        "StarHub",
        "primary",
        r"/about-us/newsroom/20\d\d/[a-z]+/[a-z0-9-]+\.html",
    ),
    "www.hsa.gov.sg": (
        "Health Sciences Authority",
        "primary",
        r"/announcements/[a-z0-9-]+/?",
    ),
    "www.tech.gov.sg": ("GovTech Singapore", "primary", r"/media/[a-z0-9-]+/?"),
    "www.mindef.gov.sg": (
        "MINDEF",
        "primary",
        r"/news-and-events/latest-releases/[a-z0-9_-]+/?",
    ),
    "www.fullertonhealth.com": ("Fullerton Health", "primary", r"/sg/[a-z0-9-]+/?"),
    "www.jcu.edu.sg": (
        "James Cook University Singapore",
        "primary",
        r"/personal-data-breach-notice",
    ),
    "www.changiairport.com": (
        "Changi Airport Group",
        "primary",
        r"/en/corporate/our-media-hub/newsroom/20[0-9]{2}/[a-z0-9-]+\.html",
    ),
    "www.computerweekly.com": (
        "Computer Weekly",
        "news",
        r"/news/[0-9]+/[a-zA-Z0-9-]+",
    ),
    "www.channelnewsasia.com": (
        "CNA", "news",
        r"/(?:singapore/[\w-]+-\d+|business/orangetee-data-security-breach-real-estate-2096391)",
    ),
    "www.straitstimes.com": (
        "The Straits Times",
        "news",
        r"/(?:(?:singapore|tech)/[\w/-]+|business/(?:[a-z0-9-]+/)?[a-z0-9-]+)",
    ),
    "www.businesstimes.com.sg": (
        "The Business Times", "news",
        r"/(?:startups-tech/technology/|singapore/(?:(?:economy-policy|smes)/)?|companies-markets/"
        r"(?:(?:banking-finance|capital-markets-currencies|consumer-healthcare|"
        r"energy-commodities|reits-property|telcos-media-tech|transport-logistics)/)?)"
        r"[a-z0-9][a-z0-9-]*",
    ),
    "www.zaobao.com.sg": (
        "Lianhe Zaobao", "news", r"/(?:news|finance)/singapore/story20[0-9]{6}-[0-9]{5,10}"
    ),
    "www.asiaone.com": ("AsiaOne", "news", r"/singapore/[a-z0-9][a-z0-9-]*"),
    "sgkopitiam.com": ("SG Kopitiam", "independent", r"/[a-z0-9]+(?:-[a-z0-9]+)+/?"),
    "mustsharenews.com": ("MS News", "independent", r"/[\w-]+/?"),
    "mothership.sg": ("Mothership", "independent", r"/20\d\d/\d\d/[\w-]+/?"),
    "theindependent.sg": ("The Independent Singapore", "independent", r"/[\w-]+/?"),
    "www.mddi.gov.sg": ("MDDI", "primary", r"/newsroom/[\w'()-]+/?"),
    "www.moh.gov.sg": ("Ministry of Health", "primary", r"/newsroom/[\w'()-]+/?"),
    "www.moe.gov.sg": (
        "Ministry of Education",
        "primary",
        r"/news/(?:press-releases|parliamentary-replies)/[\w-]+",
    ),
    "www.csa.gov.sg": (
        "CSA",
        "primary",
        r"/news-events/(?:(?:press-releases|news-articles)/[\w-]+/?|speeches/speech-by-mos-tan-kiat-how-at-the-launch-of-csa-cyber-essentials-and-cyber-trust-marks-on-29-march-2022/?)",
    ),
    "www.police.gov.sg": (
        "Singapore Police Force",
        "primary",
        r"/media-hub/news/20\d\d/\d\d/[\w-]+",
    ),
}
SGT = timezone(timedelta(hours=8))
TERMS = re.compile(
    r"\bbreach expos(?:ed|es)\b|"
    r"(?:customer|member|user|client|passenger)s? (?:warned|told|notified|urged).{0,45}(?:breach|leak|reset.{0,12}password)|personal (?:information|data) (?:accessed|obtained|taken)|data security incident|improper handling of personal information|passport data|passenger.{0,12} data|data (?:breach|leak|theft|expos|stolen|compromis)|cyber ?(?:attack|security incident|incident|breach)|ransomware|unauthori[sz]ed (?:access|disclosure|possession)|breach of two universities|mobile guardian|hiv registry|personal (?:information|data) (?:of|expos|leak|stolen|compromis)|(?:passport|customer|patient) (?:details|information|data) (?:stolen|expos|leak)|service disruption|service outage",
    re.I,
)


# Matched against publisher paths and headlines only. A match is a review lead.
EXTRA_TERMS = re.compile(
    "|".join(json.loads(Path(__file__).with_name("news-terms.json").read_text())), re.I
)


CHINESE_NEWS = re.compile(
    r"(?:资料|个资|数据|个人信息|账户|系统|网络|网站|服务器|数据库).{0,14}"
    r"(?:外泄|泄漏|泄露|被盗|遭窃|遭入侵|被入侵|被窃|被黑|遭攻击|遭骇|被非法访问|被接触|遭网络入侵)"
    r"|(?:泄露|泄漏|盗取|窃取).{0,12}(?:资料|个资|数据|个人信息)"
    r"|(?:网安|网络安全)(?:事故|事件)|网络攻击|遭网络入侵|勒索软件|黑客入侵"
)


def news_hint(path, title):
    text = re.sub("[-_]+", " ", path + " " + title)
    return bool(
        TERMS.search(text) or EXTRA_TERMS.search(text) or CHINESE_NEWS.search(title)
    )


def publisher(url):
    u = urlsplit(url)
    info = PUBLISHERS.get(u.netloc)
    if (
        u.scheme == "https"
        and info
        and not u.query
        and not u.fragment
        and re.fullmatch(info[2], unquote(u.path), re.ASCII)
        and "//" not in u.path
        and not re.search(r"%(?!27)|[\x00-\x20\\]", url)
    ):
        return info[:2]
    return None


# Reviewed headline changes. Preserve the observed URL in the evidence ledger.
# The destination must still be a valid article on the same publisher.
ARTICLE_MOVES = {
    "https://www.straitstimes.com/singapore/ersonal-data-of-more-than-200-people-compromised-in-police-e-services-breach":
        "https://www.straitstimes.com/singapore/personal-data-of-more-than-200-people-compromised-in-police-e-services-breach",
    "https://www.businesstimes.com.sg/companies-markets/banking-finance/spore-banks-may-lower-transaction-limits-will-compensate-customers-cyberattack-related-losses-abs":
        "https://www.businesstimes.com.sg/companies-markets/banking-finance/singapore-banks-may-lower-transaction-limits-will-compensate-cyberattack-linked-losses-abs",
    "https://mothership.sg/2026/12/action-for-aids-ransom-demand-personal-data":
        "https://mothership.sg/2026/12/action-for-aids-ransom-demand-personal-data/",
    "https://www.businesstimes.com.sg/companies-markets/banking-finance/singapore-banks-take-additional-precautions-compensate-account-losses-amid-wave-cyberattacks-abs":
        "https://www.businesstimes.com.sg/companies-markets/banking-finance/singapore-banks-may-lower-transaction-limits-will-compensate-cyberattack-linked-losses-abs",
    "https://www.businesstimes.com.sg/companies-markets/singapore-banks-take-additional-precautions-compensate-losses-amid-wave-cyberattacks-abs":
        "https://www.businesstimes.com.sg/companies-markets/banking-finance/singapore-banks-take-additional-precautions-compensate-losses-amid-wave-cyberattacks-abs",
    "https://www.businesstimes.com.sg/companies-markets/endowus-latest-be-hit-data-breach-wave-cyberattacks":
        "https://www.businesstimes.com.sg/companies-markets/endowus-hit-data-breach-wave-cyberattacks",
    "https://www.businesstimes.com.sg/singapore/singapore-pools-becomes-latest-victim-data-breach-almost-500000-customers-data-compromised":
        "https://www.businesstimes.com.sg/singapore/singapore-pools-endowus-among-latest-be-hit-cyberattacks",
    "https://www.channelnewsasia.com/singapore/cna-now-dec-29-live-blog-cuba-6739686":
        "https://www.channelnewsasia.com/singapore/cna-now-dec-29-live-blog-cybersecurity-6739686",
    "https://www.businesstimes.com.sg/singapore/singapore-pools-latest-victim-data-breach-almost-500000-customers-data-compromised":
        "https://www.businesstimes.com.sg/singapore/singapore-pools-endowus-among-latest-be-hit-cyberattacks",
    "https://www.businesstimes.com.sg/singapore/gleneagles-mount-elizabeth-and-parkway-east-hospital-sites-down-after-cyber-breach-discovered":
        "https://www.businesstimes.com.sg/singapore/ihh-sites-breached-websites-mount-elizabeth-and-sister-hospitals-taken-offline-precaution",
    "https://www.straitstimes.com/singapore/test-results-sexual-history-potentially-extracted-in-data-breach-says-action-for-aids-singapore":
        "https://www.straitstimes.com/singapore/action-for-aids-singapore-warns-of-data-breach-test-results-sexual-history-offered-for-sale-online",
    "https://www.businesstimes.com.sg/singapore/gleneagles-mount-elizabeth-and-parkway-east-hospital-sites-down-after-cyberbreach-discovered":
        "https://www.businesstimes.com.sg/singapore/ihh-sites-breached-websites-mount-elizabeth-and-sister-hospitals-taken-offline-precaution",
    "https://www.businesstimes.com.sg/singapore/maybank-singapore-pools-what-you-need-know-about-cyberattacks-week":
        "https://www.businesstimes.com.sg/startups-tech/technology/maybank-singapore-pools-what-you-need-know-about-cyberattacks-hitting-spore",
    "https://www.businesstimes.com.sg/singapore/singapore-pools-endowus-among-others-hit-cyberattacks-week":
        "https://www.businesstimes.com.sg/singapore/singapore-pools-endowus-among-latest-be-hit-cyberattacks",
    "https://www.businesstimes.com.sg/singapore/singapore-pools-endowus-among-others-hit-cyber-attacks-week":
        "https://www.businesstimes.com.sg/singapore/singapore-pools-endowus-among-latest-be-hit-cyberattacks",
    "https://www.businesstimes.com.sg/companies-markets/endowus-latest-be-hit-data-breach-amid-wave-cyberattacks":
        "https://www.businesstimes.com.sg/companies-markets/endowus-hit-data-breach-wave-cyberattacks",
    "https://www.asiaone.com/singapore/maybank-singapore-cybersecurity-incident":
        "https://www.asiaone.com/singapore/maybank-singapore-cyberattack-incident",
    "https://www.businesstimes.com.sg/companies-markets/banking-finance/china-payment-accounts-hit-christmas-eve-cyberattacks-report":
        "https://www.businesstimes.com.sg/companies-markets/banking-finance/ai-powered-hack-hits-over-50-chinese-payment-firms-report",
    "https://www.businesstimes.com.sg/companies-markets/1-1-million-affected-unauthorised-access-nhg-health-customer-management-system":
        "https://www.businesstimes.com.sg/companies-markets/cyberattacks-nhg-health-affect-1-1-million-people",
    "https://www.businesstimes.com.sg/companies-markets/personal-information-1-1-million-people-affected-breach-nhg-health-customer-management-system":
        "https://www.businesstimes.com.sg/companies-markets/cyberattacks-nhg-health-affect-1-1-million-people",
    "https://www.asiaone.com/singapore/1m-cybersecurity-breach-nhg-health-synapxe":
        "https://www.asiaone.com/singapore/nhg-data-breach",
    "https://www.businesstimes.com.sg/singapore/recent-data-breaches-involved-use-ai-agentic-offensive-frameworks-such-artex-police-csa":
        "https://www.businesstimes.com.sg/singapore/recent-data-breaches-involved-use-ai-tools-such-artex-suspects-overseas-police-csa",
    "https://www.asiaone.com/singapore/data-breaches-ai-tools-police-csa":
        "https://www.asiaone.com/singapore/csa-police-ai-data-breaches",
}


def article_url(url):
    target = ARTICLE_MOVES.get(url)
    if target is None:
        return url
    if not publisher(target) or urlsplit(target).netloc != urlsplit(url).netloc:
        raise ValueError("invalid reviewed destination")
    return target


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        raise ValueError("redirect requires review")


class ArticleBody(str):
    """Carry the canonical destination without replacing the observed evidence key."""


def safe_move(source, target):
    a, b = urlsplit(source), urlsplit(target)
    info = publisher(source)
    if (not info or info[1] not in ("news", "independent") or publisher(target) != info
            or a.netloc != b.netloc or source == target):
        return False
    left, right = a.path.rstrip("/"), b.path.rstrip("/")
    if left == right:
        return True
    # Allow minor headline corrections only within the same editorial section.
    from difflib import SequenceMatcher
    parent, old = left.rsplit("/", 1)
    section, new = right.rsplit("/", 1)
    return (parent == section and min(len(old), len(new)) >= 32
            and re.findall(r"[0-9]+", old) == re.findall(r"[0-9]+", new)
            and SequenceMatcher(None, old, new, autojunk=False).ratio() >= .94)


def verify_destination(source, target, body):
    soup = BeautifulSoup(body, "html.parser")
    links = soup.select('link[rel="canonical"]')
    key = "href"
    # Mothership identifies its articles with og:url. Only trust it for slash changes.
    if (not links and urlsplit(source).netloc == "mothership.sg"
            and source.rstrip("/") == target.rstrip("/")):
        links = soup.select('meta[property="og:url"]')
        key = "content"
    if len(links) != 1 or links[0].get(key, "").rstrip("/") != target.rstrip("/"):
        raise ValueError("unverified redirect destination")


class ArticleRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if (code not in (301, 308) or getattr(self, "target", None)
                or not safe_move(req.full_url, newurl)):
            raise ValueError("redirect requires review")
        self.target = newurl
        return super().redirect_request(req, fp, code, msg, headers, newurl)


LOVE = "https://lovebonito.zendesk.com/hc/en-us/articles/60602935826329-Security-Incident-What-You-Need-to-Know"
LOVE_API = "https://lovebonito.zendesk.com/api/v2/help_center/en-us/articles/60602935826329.json"


def read(url):
    if url not in [*FEEDS.values(), *MONITORS.values()] and not publisher(url):
        raise ValueError("not an approved source")
    ctx = ssl.create_default_context()
    if certifi:
        ctx.load_verify_locations(certifi.where())
    moves = ArticleRedirect() if publisher(url) and url not in FEEDS.values() and url != LOVE else NoRedirect()
    client = build_opener(HTTPSHandler(context=ctx), moves)
    req = Request(
        LOVE_API if url == LOVE else article_url(url),
        headers={"User-Agent": "SafeSG/0.3 (public source review)"},
    )
    with client.open(req, timeout=16) as r:
        if r.status != 200:
            raise ValueError("incomplete response")
        if (
            url not in FEEDS.values()
            and publisher(url)
            and r.headers.get_content_type()
            != ("application/json" if url == LOVE else "text/html")
        ):
            raise ValueError("article is not HTML")
        data = r.read(5_000_001)
        if len(data) > 5_000_000:
            raise ValueError("response too large")
        body = ArticleBody(data.decode("utf-8-sig"))
        if getattr(moves, "target", None):
            verify_destination(article_url(url), moves.target, body)
            body.destination = moves.target
        return body


def feed(key, body, *, headlines=None, eligible=None):
    base = FEEDS[key]
    host = urlsplit(base).netloc
    if key == "independent":
        host = "theindependent.sg"
    if key in ("cna_topic", "spf"):
        html = BeautifulSoup(body, "html.parser")
        entries = [
            (urljoin(base, a["href"]), a.get_text(" ", strip=True))
            for a in html.select("a[href]")
        ]
    else:
        if re.search("<!DOCTYPE|<!ENTITY", body, re.I):
            raise ValueError("unexpected XML")
        root = ET.fromstring(body)
        if root.tag.endswith("urlset"):
            entries = [(e.text or "", "") for e in root.findall(".//{*}loc")]
        else:
            entries = [
                (e.findtext("link") or "", e.findtext("title") or "")
                for e in root.findall(".//item")
            ]
    links = set()
    approved = 0
    for url, title in entries:
        u = urlsplit(url)
        if u.netloc != host:
            continue
        link = urlunsplit((u.scheme, u.netloc, u.path, "", ""))
        if not publisher(link):
            continue
        approved += 1
        # A rolling blog can republish a new headline under yesterday's URL.
        # Keep these hints separate from stable articles and their publication dates.
        if (
            key == "straits_times"
            and re.fullmatch(r"/singapore/st-live-news-as-it-happens[0-9]*", u.path)
        ) or (
            key in ("cna", "cna_topic")
            and re.fullmatch(r"/singapore/cna-now-[a-z0-9-]+-live-blog-[0-9]+/?", u.path)
        ):
            if headlines is not None and news_hint("", title):
                headlines.add((link, " ".join(title.split())[:280]))
            continue
        if key in ("csa", "mddi") and re.search(
            r"/(?:[\d]+th-iteration|csa-joins-|speech-by-|csa-\d+-survey|international-counter-|inter-agency-|launch-of-the-|singapore-hosted-|singapore-contributes-|nationwide-cyber-|csa-leads-|phishing-and-ransomware|ransomware-and-phishing|ransomware-incidents-online-)",
            u.path,
        ):
            continue
        # Keep a private comparison sample before applying headline rules.
        if eligible is not None:
            eligible.add(link.rstrip("/"))
        if key == "cna_topic" or news_hint(u.path, title) or (key == "mothership" and u.path.rstrip("/").endswith("-cybersecurity")):
            links.add(link)
    if not approved:
        raise ValueError("No recognisable publisher entries")
    return links


def sgt_day(value):
    dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if dt.tzinfo is None:
        raise ValueError("ambiguous source timezone")
    return dt.astimezone(SGT).date().isoformat()


def changi_release(soup):
    """The newsroom prepends dated updates to the original public release."""
    for node in soup.select("div[data-props]"):
        raw = node["data-props"]
        if "mediarelease" not in raw:
            continue
        detail = json.loads(raw).get("detail") or {}
        if not detail.get("newsTiles"):
            continue
        latest = sgt_day(detail["publishdate"])
        title = " ".join(detail["title"].split())
        blocks = []
        for tile in detail["newsTiles"]:
            page = BeautifulSoup(unescape(tile.get("text") or ""), "html.parser")
            body = " ".join(page.get_text(" ", strip=True).split())
            if not body:
                continue
            stamp = re.search(
                r"\bSINGAPORE,\s*(\d{1,2} [A-Za-z]+ 20\d\d)\b", body[:220], re.I
            )
            if not stamp:
                raise ValueError("undated newsroom section")
            blocks.append(
                (datetime.strptime(stamp[1], "%d %B %Y").date().isoformat(), body)
            )
        blocks.sort()
        if (
            not blocks
            or not title
            or len(blocks[0][1]) < 160
            or blocks[-1][0] != latest
            or latest > datetime.now(SGT).date().isoformat()
        ):
            raise ValueError("inconsistent newsroom release")
        return blocks[0][0], title[:280], " ".join(text for _, text in blocks)
    raise ValueError("missing newsroom release")


# Exclude links to other incidents in recommendation rails and rotating ads.
STORY_BODY = {
    "Lianhe Zaobao": "article .articleBody p",
    "AsiaOne": "main .article-content .body p",
    "The Business Times": "article .typo-article-body > p",
    "SG Kopitiam": "article .article-body p",
}


class ArticleDateConflict(ValueError):
    """A readable, verified news page gives different publication days in SGT."""


def story_dates(url, soup):
    """Only accept publication metadata bound to the requested article."""
    canonical = soup.select_one('link[rel="canonical"]')
    if not canonical or canonical.get("href", "").rstrip("/") != url.rstrip("/"):
        raise ValueError("unverified publisher page")
    dates = {
        sgt_day(meta["content"])
        for meta in soup.select('meta[property="article:published_time"][content]')
    }
    structured = set()
    for script in soup.select('script[type="application/ld+json"]'):
        try:
            item = json.loads(script.string or "")
        except json.JSONDecodeError:
            continue
        if (
            isinstance(item, dict)
            and item.get("@type") in ("NewsArticle", "Article")
            and item.get("url") == url
            and item.get("datePublished")
        ):
            value = item["datePublished"]
            if urlsplit(url).hostname == "sgkopitiam.com" and re.fullmatch(r"20\d{2}-\d{2}-\d{2}", value):
                # Older SG Kopitiam articles explicitly give only a local date.
                structured.add(datetime.strptime(value, "%Y-%m-%d").date().isoformat())
            else:
                structured.add(sgt_day(value))
    # SG Kopitiam sometimes retains an older social-card timestamp. Require
    # the article's labelled byline, machine time and canonical JSON-LD to agree.
    if (urlsplit(url).hostname == "sgkopitiam.com" and len(dates) == 1
            and len(structured) == 1 and min(dates) < min(structured)):
        stamps = soup.select("article header .dates span > time[datetime]")
        if len(stamps) == 1:
            stamp = stamps[0]
            label = stamp.parent.get_text(" ", strip=True)
            try:
                day = datetime.strptime(label, "Published %d %b %Y, %H:%M SGT").date().isoformat()
                if day in structured and sgt_day(stamp["datetime"]) == day:
                    dates.clear()
            except (ValueError, OverflowError):
                pass
    dates.update(structured)
    if not dates:
        raise ValueError("missing article date")
    if max(dates) > datetime.now(SGT).date().isoformat():
        raise ValueError("future publication date")
    return dates


def pdpc_text(html, *, media=False):
    """Parse the displayed dateline and public text on the PDPC publishing template."""

    page = BeautifulSoup(html, "html.parser")
    stamp = page.select_one(".page-banner__date")
    if not (stamp and page.h1):
        raise ValueError("missing publication metadata")
    published = datetime.strptime(
        stamp.get_text(strip=True).split("on")[-1].strip(), "%d %b %Y"
    )
    data = "".join(
        json.loads(x)[1]
        for x in re.findall(r"self\.__next_f\.push\((\[1,.*?\])\)</script>", html)
    )
    chunks = [
        json.loads(m)
        for m in re.findall(r'"data":\{"content":("(?:[^"\\]|\\.)*")', data)
    ]
    if media:
        # PDPC statements include a length-prefixed HTML block followed by page
        # controls. Read its UTF-8 byte length without executing page scripts.
        for block in re.finditer(r"\n\w+:T([0-9a-f]+),(?=<)", data):
            length = int(block[1], 16)
            raw = data[block.end():].encode()[:length]
            if len(raw) != length:
                raise ValueError("incomplete PDPC media block")
            chunks.append(raw.decode())
    else:
        chunks += re.findall(r"\n\w+:T[\da-f]+,(<.*?)(?=\n\w+:(?:\[|T)|$)", data, re.S)
    if not chunks:
        raise ValueError("missing PDPC text")
    summary = BeautifulSoup(max(chunks, key=len), "html.parser").get_text(
        " ", strip=True
    )
    return (
        published.date().isoformat(),
        page.h1.get_text(strip=True),
        re.sub(r"\s+", " ", summary).strip(),
    )


def article(url, body, *, previous_title=None, previous_digest=None):
    info = publisher(url)
    if not info:
        raise ValueError("unapproved article")
    if info[0] == "PDPC":
        day, title, text = pdpc_text(body, media=True)
        if len(text) < 160 or day > datetime.now(SGT).date().isoformat():
            raise ValueError("incomplete PDPC statement")
        return day, title, text
    if url == LOVE:
        # Use the publisher's public article metadata for the original creation day.
        a = json.loads(body)["article"]
        if (
            a["id"] != 60602935826329
            or a["html_url"] != url
            or a.get("draft") is not False
            or a["locale"] != "en-us"
        ):
            raise ValueError("unverified help centre article")
        day = sgt_day(a["created_at"])
        updated = sgt_day(a["updated_at"])
        text = " ".join(
            BeautifulSoup(a["body"], "html.parser").get_text(" ", strip=True).split()
        )
        title = a["title"].strip()
        if (
            not day <= updated <= datetime.now(SGT).date().isoformat()
            or len(text) < 160
            or not title
        ):
            raise ValueError("incomplete support article")
        return day, title[:280], text
    soup = BeautifulSoup(body, "html.parser")
    if info[0] == "Changi Airport Group":
        return changi_release(soup)
    h = soup.select_one("main h1") or soup.select_one("h1")
    title = h.get_text(" ", strip=True) if h else ""
    # Older MOE baselines used the document title instead of the visible headline.
    # Continue comparing the same element only when the old value still exists.
    if (
        info[0] == "Ministry of Education"
        and soup.title
        and previous_title
        and soup.title.get_text(" ", strip=True)[:280] == previous_title
    ):
        title = previous_title
    if not title or title == "Article Banner":
        title = soup.title.get_text(" ", strip=True) if soup.title else ""
    node = (
        soup.select_one("main")
        if info[1] == "primary" or info[0] in ("Mothership", "Lianhe Zaobao")
        else soup.select_one("article") or soup.select_one("main")
    ) or soup.select_one("article")
    # Read JSON-LD before stripping scripts, but only classify the disagreement
    # as editorial after the headline and article body have also passed validation.
    dates = story_dates(getattr(body, "destination", article_url(url)), soup) if info[0] in STORY_BODY else None
    notice_date = None
    if info[0] == "Mothership" and node is None:
        # Older articles keep the publication date in a separate header.
        node = soup.select_one(".content.home > .main-item > .content-article-wrap")
        header = soup.select_one(".content.home > .header")
        stamp = header.select_one(".publish-info .publish-date") if header else None
        if not node or not stamp or not header.select_one("h1"):
            raise ValueError("unverified Mothership article")
        title = header.select_one("h1").get_text(" ", strip=True)
        dt = datetime.strptime(" ".join(stamp.stripped_strings), "%B %d, %Y, %I:%M %p")
        notice_date = dt.date().isoformat()
    if info[0] == "Monetary Authority of Singapore":
        if not node or not re.search(r"cybersecurity incidents at financial institutions", title, re.I):
            raise ValueError("MAS statement unavailable")
    if info[0] in ("Income Insurance", "Singlife"):
        # Both notices show an explicit dateline. The generic site timestamp can move.
        wrapper, selector = (
            (".article", ".article-date")
            if info[0] == "Income Insurance"
            else (".newsroom-article", ".newsroom-article_timestamp")
        )
        node = soup.select_one(wrapper)
        if not node or not node.select_one("h1") or not node.select_one(selector):
            raise ValueError("missing insurer notice")
        title = node.select_one("h1").get_text(" ", strip=True)
        if "alliance medinet" not in title.lower():
            raise ValueError("wrong insurer notice")
        value = node.select_one(selector).get_text(" ", strip=True)
        fmt = "%d %B %Y" if info[0] == "Income Insurance" else "%d %b %Y"
        notice_date = datetime.strptime(value, fmt).date().isoformat()
    if info[0] == "CNA" and node:
        # Avoid story recommendations and subscription text in the excerpt.
        if previous_digest:
            # Older CNA baselines included the surrounding article. Accept only an exact match.
            for element in node.select(
                "script,style,nav,aside,footer,form,button,.related-articles,.recommended-articles,"
                ".advertisement,.ad-slot,[data-ad-slot],.related-stories,.article-recommendations"
            ):
                element.decompose()
            legacy = " ".join(node.get_text(" ", strip=True).split())
            if hashlib.sha256(legacy.encode()).hexdigest() != previous_digest:
                node = (
                    node.select_one(".block-field-blocknodearticlefield-content")
                    or node
                )
        else:
            node = node.select_one(".block-field-blocknodearticlefield-content") or node
    if info[0] == "YMCA of Singapore":
        node = soup.select_one('body > .elementor[data-elementor-type="wp-post"]')
    if info[0] == "M1":
        node = next(
            (
                part
                for part in soup.select(".cmp-text")
                if re.search(
                    r"Singapore,? \d{1,2} \w+ 20\d\d", part.get_text(" ", strip=True)
                )
            ),
            None,
        )
    if info[0] == "StarHub":
        node = soup.select_one(".main .primary-column")
    if info[0] == "Fullerton Health":
        node = soup.select_one(".elementor-location-single")
    if not node:
        raise ValueError("article content unavailable")
    for x in node.select(
        "script,style,nav,aside,footer,form,button,.related-articles,.recommended-articles,"
        ".advertisement,.ad-slot,[data-ad-slot],.related-stories,.article-recommendations"
    ):
        x.decompose()
    text = " ".join(node.get_text(" ", strip=True).split())
    if info[0] == "The Business Times":
        # The recommendations rail changes throughout the day, independently of the story.
        text = text.partition(" TRENDING NOW ")[0].strip()
    if info[0] in STORY_BODY:
        for item in node.select(".bff-recommend-article, .related, .recommendations"):
            item.decompose()
        paragraphs = node.select(STORY_BODY[info[0]])
        story = " ".join(" ".join(p.stripped_strings) for p in paragraphs)
        # Preserve an exact match against an existing full-page fingerprint.
        # For new or changed articles, compare only the publisher's story body.
        if not previous_digest or hashlib.sha256(text.encode()).hexdigest() != previous_digest:
            text = " ".join(story.split())
    if (
        len(text) < (100 if info[0] == "Lianhe Zaobao" else 160)
        or not title
        or re.search(
            "access denied|just a moment|verify you are human|page not found",
            title,
            re.I,
        )
    ):
        raise ValueError("insufficient public text")
    meta = soup.select_one('meta[property="article:published_time"]')
    stamp = re.search(r'"datePublished"\s*:\s*"([^"]+)"', body)
    if dates:
        if len(dates) > 1:
            raise ArticleDateConflict(", ".join(sorted(dates)))
        day = dates.pop()
    elif notice_date:
        day = notice_date
    elif meta or stamp:
        day = sgt_day(meta["content"] if meta else stamp[1])
    elif info[0] == "Instructure":
        update = re.search(r"Latest Update:\s*(\d{1,2}/\d{1,2}/20\d\d)", text[:140])
        if not update:
            raise ValueError("missing provider update date")
        day = datetime.strptime(update[1], "%m/%d/%Y").date().isoformat()
    elif info[0] == "Mothership":
        m = re.search(r"(\w+ \d{1,2}, 20\d\d), \d+:\d+ [AP]M", text)
        if not m:
            raise ValueError("missing publisher date")
        day = datetime.strptime(m[1], "%B %d, %Y").date().isoformat()
    elif info[1] == "primary":
        m = re.search(r"\b(\d{1,2} [A-Za-z]+ 20\d\d)\b", text[:430])
        if not m:
            raise ValueError("missing notice date")
        day = (
            datetime.strptime(
                m[1], "%d %b %Y" if len(m[1].split()[1]) == 3 else "%d %B %Y"
            )
            .date()
            .isoformat()
        )
    else:
        raise ValueError("missing publication date")
    if day > datetime.now(SGT).date().isoformat():
        raise ValueError("future publication date")
    return day, title[:280], text


def signals(key, body):
    if key == "honk_sg":
        # Only the local service status panel. Never parse the news ticker.
        panel = BeautifulSoup(body, "html.parser").select_one("section#problems-now")
        if (
            not panel
            or not panel.select_one("#country-now")
            or "Singapore" not in panel.get_text()
        ):
            raise ValueError("missing Singapore outage panel")
        rows = []
        for item in panel.select("li.rd-now-incident"):
            service = item.select_one(".rd-who").get_text(" ", strip=True)
            message = item.select_one(".rd-now-what").get_text(" ", strip=True)
            start = item.select_one("time[datetime]")["datetime"]
            sgt_day(start)
            rows.append((service, start, message))
        if not rows and not re.search(
            r"no (?:current |confirmed |major )?(?:outages|incidents|problems)|0 incidents",
            panel.get_text(" ", strip=True),
            re.I,
        ):
            raise ValueError("outage status unconfirmed")
        return rows
    data = json.loads(body)
    cloudflare = key == "cloudflare"
    entries = data["incidents"] if cloudflare else data
    if not isinstance(entries, list) or not entries:
        raise ValueError("missing provider history")
    rows = []
    for item in entries:
        start = item["created_at" if cloudflare else "begin"]
        sgt_day(start)
        if not re.search(
            r"\b(?:Singapore|asia-southeast1|SIN)\b", json.dumps(item), re.I
        ):
            continue
        if cloudflare:
            service = "Cloudflare"
            message = item["name"] + " · " + item["status"]
        else:
            service = item["service_name"]
            message = (
                item["external_desc"] + " · " + ("ended" if item.get("end") else "open")
            )
        rows.append((service, start, message[:320]))
    return rows


def monitor(db, key, body, stamp):
    rows = signals(key, body)
    fp = hashlib.sha256(json.dumps(rows, sort_keys=True).encode()).hexdigest()
    with db:
        db.execute(
            """CREATE TABLE IF NOT EXISTS signals(
        monitor TEXT,service TEXT,started TEXT,message TEXT,first_seen TEXT,last_seen TEXT,
        PRIMARY KEY(monitor,service,started))"""
        )
        for service, start, message in rows:
            db.execute(
                """INSERT INTO signals VALUES (?,?,?,?,?,?)
            ON CONFLICT(monitor,service,started) DO UPDATE SET
            last_seen=excluded.last_seen, message=excluded.message""",
                (key, service, start, message, stamp, stamp),
            )
        db.execute(
            "insert into checks values(?,?,?,?,NULL)", (key, stamp, len(rows), fp)
        )
    return dict(source=key, signals=len(rows))
