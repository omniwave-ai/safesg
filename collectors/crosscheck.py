"""Editorial evidence checks on cited direct articles. Does not infer a breach."""
from collections import defaultdict
from urllib.parse import urlsplit
import json, re, sqlite3, sys, argparse
import direct, discover, verify


def sources():
    grouped = defaultdict(list)
    for f in sorted((discover.ROOT / "data/incidents").glob("*.json")):
        r = json.loads(f.read_text())
        for source in r["sources"]:
            if source["publisher"] == "PDPC":
                continue
            grouped[discover.canonical(source["url"])].append((source, r))
    return grouped


def register(db, grouped):
    stamp = verify.now()
    with db:
        prior = db.execute(
            "select url from observations where source='citation'"
        ).fetchall()
        db.executemany(
            "delete from observations where source='citation' and url=?",
            [(k,) for k, in prior if k not in grouped],
        )
        for url, uses in grouped.items():
            origin = uses[0][0]["url"]
            if not direct.publisher(origin):
                continue
            db.execute(
                "INSERT OR IGNORE INTO candidates VALUES(?,?,?,'matched')",
                (url, "citation", stamp),
            )
            # A retired feed can discover a URL before it becomes an approved citation.
            # Only re-enable the specific public citation, leaving unrelated holds alone.
            db.execute(
                "UPDATE candidates SET disposition='matched' WHERE url=? AND disposition='legacy-retry'",
                (url,),
            )
            db.execute(
                "INSERT OR REPLACE INTO observations VALUES('citation',?,?,?)",
                (url, origin, stamp),
            )


def terms(record):
    names = [record["organisation"], *record.get("related", [])]
    for name in names:
        value = re.sub(
            r"\b(?:pte|ltd|limited|private)\b\.?", "", name, flags=re.I
        ).strip()
        if len(value) >= 3 or value in ("M1", "SP"):
            if re.search(r"[\u3400-\u9fff]", value):
                # Written Chinese typically has no word separators.
                yield re.compile(re.escape(value), re.I)
            else:
                # CASE is an association. Lowercase "case" is common in reporting.
                flags = 0 if value == "CASE" else re.I
                yield re.compile(r"(?<!\w)" + re.escape(value) + r"(?!\w)", flags)


def review_text(title, excerpt):
    """Use the headline and story before a recommendation rail for name hints only."""
    body = re.split(
        r"\b(?:more on this topic|related (?:stories|articles)|you may also like"
        r"|recommended for you|trending now)\b|\b(?:related|read also|also read)\s*:|延伸阅读",
        excerpt, maxsplit=1, flags=re.I,
    )[0]
    return title + " " + body


def event_context(record):
    """Only register fields. A publication can refer to several distinct events."""
    services = [
        supplier["service"]
        for supplier in record.get("profile", {}).get("facts", {}).get("suppliers", [])
        if supplier.get("service")
    ]
    parts = [record["id"], record["organisation"], record.get("title"), *services]
    parts.append("occurred " + (record.get("occurred") or "unknown"))
    for field in ("discovered", "disclosed"):
        if record.get(field):
            parts.append(field + " " + record[field])
    if (record.get("regulatory") or {}).get("published"):
        parts.append("PDPC publication " + record["regulatory"]["published"])
    return " · ".join(filter(None, parts))


def hints(db, by_id=None):
    # An organisation may have multiple events. Surface all, never merge by name.
    if by_id is None:
        by_id = {}
        for file in (discover.ROOT / "data/incidents").glob("*.json"):
            r = json.loads(file.read_text())
            by_id[r["id"]] = r
    terms_by_id = {k: list(terms(v)) for k, v in by_id.items()}
    links = {}
    for row in db.execute(
        """select c.url,e.title,e.excerpt from candidates c join evidence e using(url)
              where c.disposition in ('review','hold') and e.error is null"""
    ):
        url, title, excerpt = row
        if not direct.publisher(url) and urlsplit(url).hostname != verify.HOST:
            continue
        text = review_text(title or "", excerpt or "")
        links[url] = sorted(
            k
            for k, patterns in terms_by_id.items()
            if any(p.search(text) for p in patterns)
        )
    return links


def has_number(text, value):
    # A literal match only. Figures can have a different unit, time or scope.
    text = re.sub(r"(?<=\d),(?=\d{3}\b)", "", text)
    return bool(re.search(r"(?<![\w.])" + str(value) + r"(?!\w|\.\d)", text))


def coverage(grouped, articles):
    """Surface editorial gaps per incident without inferring reliability from volume."""
    checked = {article["url"]: article for article in articles}
    by_id = defaultdict(list)
    for url, uses in grouped.items():
        for source, r in uses:
            by_id[r["id"]].append((r, checked[url], source.get("role")))
    result = []
    for key, uses in sorted(by_id.items()):
        r = uses[0][0]
        reviewed = sorted(
            {
                urlsplit(a["url"]).hostname
                for _, a, role in uses
                if role and role != "Listing metadata"
            }
        )
        exact = [a for _, a, _ in uses if a["status"] == "date matches"]
        named = [a for a in exact if key in a["name_matches"]]
        hosts = sorted({urlsplit(a["url"]).hostname for a in named})
        if any(key in a["conflicts"] for _, a, _ in uses):
            action = "Resolve date conflict"
        elif reviewed:
            action = "Check direct source for updates"
        elif any(role == "Listing metadata" for _, a, role in uses):
            action = "Read full notice"
        elif not exact:
            action = "Read sources manually"
        elif not named:
            action = "Confirm organisation or alias"
        elif not any(a["source_class"] == "primary" for a in named) and not r.get(
            "regulatory"
        ):
            action = "Find or check original notice"
        elif r.get("impact") and not any(key in a["number_matches"] for a in named):
            action = "Check impact against full sources"
        else:
            action = "Review context and attribution"
        result.append(
            dict(
                id=key,
                organisation=r["organisation"],
                next_step=action,
                urls=len(uses),
                reviewed_hosts=" ".join(reviewed),
                dates_matched=len(exact),
                publisher_hosts=" ".join(hosts),
                primary_hosts=" ".join(
                    sorted(
                        {
                            urlsplit(a["url"]).hostname
                            for a in named
                            if a["source_class"] == "primary"
                        }
                    )
                ),
                figure_hits=sum(key in a["number_matches"] for a in named)
                if r.get("impact")
                else None,
                regulatory_url=r["regulatory"]["publication_url"]
                if r.get("regulatory")
                else None,
            )
        )
    return result


def report(db, grouped):
    items = []
    for url, uses in grouped.items():
        evidence = db.execute("select * from evidence where url=?", (url,)).fetchone()
        kind = direct.publisher(url) if any(s.get("published") for s, _ in uses) else None
        state = "manual"
        issues = []
        names = []
        numbers = []
        if kind:
            if not evidence or evidence["error"]:
                state = "unavailable" if evidence else "pending"
            else:
                state = "date matches"
                for source, record in uses:
                    if any(
                        p.search(evidence["title"] + " " + evidence["excerpt"])
                        for p in terms(record)
                    ):
                        names.append(record["id"])
                    if record.get("impact") and has_number(
                        evidence["title"] + " " + evidence["excerpt"],
                        record["impact"]["value"],
                    ):
                        numbers.append(record["id"])
                    if source["published"] and evidence["published"] != source["published"]:
                        issues.append(record["id"])
                if issues:
                    state = "date conflict"
        items.append(
            dict(
                url=url,
                source_class=kind[1] if kind else "manual",
                editorial_roles=sorted({s["role"] for s, r in uses if s.get("role")}),
                status=state,
                conflicts=issues,
                name_matches=names,
                number_matches=numbers,
                ids=[r["id"] for s, r in uses],
                observed_day=evidence["published"] if evidence else None,
                checked=evidence["checked"] if evidence else None,
                error=evidence["error"] if evidence else None,
            )
        )
    return items


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--fetch", type=int, default=20, choices=range(51), metavar="0..50"
    )
    args = parser.parse_args()
    target = discover.ROOT / ".local"
    target.mkdir(exist_ok=True)
    db = sqlite3.connect(target / "discovery.sqlite")
    db.row_factory = sqlite3.Row
    verify.prepare(db)
    grouped = sources()
    register(db, grouped)
    result = verify.collect(db, args.fetch, True, citations_only=True)
    items = report(db, grouped)
    db.close()
    print(
        result,
        {
            state: sum(i["status"] == state for i in items)
            for state in set(i["status"] for i in items)
        },
    )
    return int(bool(result["fetch_errors"]) or any(i["conflicts"] for i in items))


if __name__ == "__main__":
    sys.exit(main())
