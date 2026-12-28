"""Private, deterministic follow-up tasks. No inferred contact, public writes or outreach."""
from datetime import datetime, timedelta
import json
import discover
import direct

FIELDS = ("id", "organisation", "latest", "stage", "notified", "next_step", "source")
CHECK = "Verify who, fields, direct notice date and channel, protective steps and help route"


def followups(grouped, report):
    today = datetime.fromisoformat(report["started"].replace("Z", "+00:00")).astimezone(direct.SGT).date()
    since = (today - timedelta(days=29)).isoformat()
    notes = json.loads((discover.ROOT / "data/notices.json").read_text())
    changed = {c["url"] for c in report.get("rechecks", {}).get("changes", [])}
    jobs = {}
    for url, uses in grouped.items():
        for source, r in uses:
            if source["published"] is None:
                continue
            day = max([str(r.get("disclosed") or "")[:10], source["published"]]
                      + [u["date"] for u in r["updates"] if u["source"] == source["url"]])
            if url not in changed and (day > today.isoformat() or (day < since and r.get("status") != "Reported")):
                continue
            review = notes.get(r["id"], {})
            stage = review.get("stage", "Unreviewed")
            if url in changed:
                rank, action = 0, "Read changed source and recheck public advice"
            elif r.get("status") == "Reported":
                rank, action = (4 if day < since else 1), "Recheck original, other publishers and issuer findings for confirmation or correction"
            elif not review or review["reviewed"] < day:
                rank, action = 1, CHECK
            elif stage in ("Contact planned", "Airline coordination", "Contact in stages"):
                rank, action = 2, "Check for delivery to each group and a dated follow-up"
            elif not r.get("notified") or not review.get("action") or not review.get("help"):
                rank, action = 3, "Look for later contact evidence, reader steps and support"
            else:
                continue
            # Keep one job per incident. A change beats a newer, unchanged citation.
            job = dict(id=r["id"], organisation=r["organisation"], latest=day, stage=stage,
                       notified=r.get("notified"), next_step=action, source=source["url"])
            key = (rank, -int(day.replace("-", "")), r["id"])
            if r["id"] not in jobs or key < jobs[r["id"]][0]:
                jobs[r["id"]] = key, job
    return [job for key, job in sorted(jobs.values(), key=lambda x: x[0])]


def prioritise(rows, stamp):
    """Flag newly seen material using observation time, even when publication is undated."""
    start = datetime.fromisoformat(stamp.replace("Z", "+00:00"))
    for r in rows:
        r["notice_check"] = CHECK if r["triage"] != "other" and r["source_class"] != "regulator" else ""
        if r["disposition"] in ("hold", "legacy-hold") or r["triage"] in ("possible", "unclear"):
            r["notice_check"] = (
                "Reopen original and search other publishers, SGX and regulators from "
                + (r.get("published") or "first disclosure")
                + ". Check each organisation, Singapore link, personal records, contrary findings and existing IDs."
            )
        try:
            seen = datetime.fromisoformat(r["first_seen"].replace("Z", "+00:00"))
        except (ValueError, AttributeError):
            r["new_24h"] = False
            continue
        r["new_24h"] = bool(seen.tzinfo and timedelta(0) <= start - seen <= timedelta(days=1))
    rows.sort(key=lambda r: not (r["new_24h"] and r["notice_check"] and r["disposition"] == "review"))
