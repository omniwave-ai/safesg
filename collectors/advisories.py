"""Keep CSA guidance candidates separate from the breach register and status feed."""
from datetime import datetime, timedelta
import json
import re
from xml.etree import ElementTree

ITEM = re.compile(
    r"https://www\.csa\.gov\.sg/alerts-and-advisories/(alerts|advisories)/[a-z0-9-]+/"
)


def index(body):
    if re.search("<!DOCTYPE|<!ENTITY", body, re.I):
        raise ValueError("Unexpected XML")
    links = {}
    for node in ElementTree.fromstring(body).findall("{*}url"):
        url = node.findtext("{*}loc", "")
        if not ITEM.fullmatch(url):
            continue
        raw = node.findtext("{*}lastmod")
        stamp = datetime.fromisoformat(raw.replace("Z", "+00:00")) if raw else None
        if stamp and not stamp.tzinfo:
            raise ValueError("Missing timezone")
        links[url] = stamp.isoformat() if stamp else None
    if {ITEM.fullmatch(url)[1] for url in links} != {"alerts", "advisories"}:
        raise ValueError("Incomplete CSA listings")
    return links


def update(path, body, stamp):
    """Use lastmod only for change detection. It is not a publication date."""
    now = datetime.fromisoformat(stamp)
    current = index(body)
    old = json.loads(path.read_text()) if path.exists() else {}
    previous = old.get("index", {})
    if len(current) < len(previous) * 0.8:
        raise ValueError("Unexpected drop in CSA listings")
    changed = {
        row["url"]: row
        for row in old.get("review", [])
        if row["url"] in current
        and datetime.fromisoformat(row["seen"]) >= now - timedelta(days=14)
    }
    new = 0
    for url, modified in sorted(current.items()):
        if url in previous and modified == previous[url]:
            continue
        if not previous and (
            not modified
            or not now - timedelta(days=7) <= datetime.fromisoformat(modified) <= now
        ):
            continue
        kind = ITEM.fullmatch(url)[1]
        changed[url] = dict(
            url=url,
            section=kind,
            seen=stamp,
            modified=modified,
            reason="initial"
            if not previous
            else "changed"
            if url in previous
            else "new",
        )
        new += 1
    review = sorted(
        changed.values(), key=lambda a: (a["seen"], a["modified"] or ""), reverse=True
    )
    result = dict(
        private=True,
        publication_authorised=False,
        checked=stamp,
        changed=new,
        review=review,
        index=current,
    )
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(result, indent=2) + "\n")
    tmp.replace(path)
    return dict(listed=len(current), changed=new, review=len(review))
