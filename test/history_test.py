"""Supplemental checks never promote a source to an approved incident."""
import json
import tempfile
import sys
import unittest
from pathlib import Path
from datetime import datetime, timedelta

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "collectors"))
import history as h


class Followups(unittest.TestCase):
    def setUp(self):
        self.db = h.open_db(":memory:")
        self.addCleanup(self.db.close)
        self.now = datetime.now(h.direct.SGT)
        self.url = "https://www.elitigation.sg/gd/s/2025_SGHC_99991"

    def test_appellate_division_citation_matches_only_its_exact_identity(self):
        url = "https://www.elitigation.sg/gd/s/2026_SGHCA_32"
        body = "<p>" + "sample " * 110 + "</p>"
        page = "<title>[2026] SGHC(A) 32</title>" + body
        self.assertFalse(h.judgment(url, page))
        self.assertTrue(h.judgment(url, page + "<p>Data breach</p>"))
        for citation in (
            "[2025] SGHC(A) 32",
            "[2026] SGHC(A) 33",
            "[2026] SGHC 32",
            "[2026] SGHCA 32",
            "[2026] SGHC(A) 32 extra",
        ):
            with self.subTest(citation=citation), self.assertRaisesRegex(
                ValueError, "Judgment identity mismatch"
            ):
                h.judgment(url, f"<title>{citation}</title>" + body)
        with self.assertRaisesRegex(ValueError, "Judgment identity mismatch"):
            h.judgment(url.replace("SGHCA", "SGHC"), page)

    def test_judgment_and_repeat(self):
        page = (
            "<title>[2025] SGHC 99991</title><p>"
            + "sample " * 110
            + "accessed the medical records of patients without authorisation.</p>"
        )
        self.assertTrue(h.judgment(self.url, page))
        with self.assertRaises(ValueError):
            h.judgment(self.url, page.replace("99991", "99992"))
        with self.assertRaises(ValueError):
            h.extract("courts", '<a href="https://fake/gd/s/2025_SGHC_99991">A</a>')

        def read(url):
            if url == self.url:
                return page
            if "elitigation" in url:
                return '<a href="/gd/s/2025_SGHC_99991">Example</a>'
            key = next(k for k, (u, _) in h.LISTS.items() if u == url)
            return (
                "<urlset><url><loc>https://"
                + h.urlsplit(url).hostname
                + h.LISTS[key][1]
                + "data-breach/</loc></url></urlset>"
            )

        first = h.scan(self.db, self.now, read, lambda _: None)
        self.assertEqual(len(h.LISTS), sum(c["added"] for c in first.values()))
        for key in ("mot", "mindef", "govtech", "msf"):
            self.assertEqual(first[key]["added"], 1)
            self.assertFalse(h.valid(key, "https://www.example.com/media/data-breach/"))
        second = h.scan(self.db, self.now, read, lambda _: None)
        self.assertEqual(0, sum(c["added"] for c in second.values()))
        self.assertEqual(0, second["courts"]["fetched"])
        bad = h.scan(self.db, self.now + timedelta(days=8), lambda _: "unavailable")
        self.assertTrue(all(not c["ok"] for c in bad.values()))

    def test_dates_and_hosts(self):
        ids = {"SG-1001", "SG-1002"}
        records = [{"id": i} for i in ids]
        self.assertEqual(
            h.next_searches(self.db, records, self.now, {"SG-1001"}), ["SG-1002"]
        )
        h.record(self.db, self.now, "SG-1001", "unavailable", None, None, ids)
        self.assertEqual(h.next_searches(self.db, records, self.now), ["SG-1002"])
        link = "https://links.sgx.com/1.0.0/corporate-announcements/AB12"
        for url in [
            self.url,
            link + "?x=1",
            link.replace("links.sgx.com", "example.com"),
            link + "#payload",
        ]:
            with self.assertRaises(ValueError):
                h.record(self.db, self.now, "SGX", "lead", url, "2021-01-01", ids)
        h.record(self.db, self.now, "SGX", "lead", link, "2021-01-01", ids)
        h.record(self.db, self.now, "SG-1002", "lead", self.url, "2025-01-21", ids)
        self.assertEqual(
            h.next_searches(self.db, records, self.now + timedelta(days=31)),
            ["SG-1001", "SG-1002"],
        )
        with self.assertRaises(ValueError):
            h.record(self.db, self.now, "SG-1001", "lead", self.url, "2999-01-01", ids)
        self.assertFalse(h.valid("cpib", "https://www.cpib.gov.sg/press-room/../../"))

    def test_priority_and_archive(self):
        def incident(n, year, *sizes):
            return {
                "id": f"SG-{n:04}",
                "regulatory": {"published": f"{year}-06-01"},
                "figures": [{"value": size, "unit": "users"} for size in sizes],
            }

        rows = [
            incident(1, 2018, 2000),
            incident(2, 2019, 100, 40),
            incident(3, 2025, 120),
            incident(4, 2026, 4000),
        ]
        self.assertEqual(h.research_size(rows[1]), 100)
        self.assertEqual(
            h.next_searches(self.db, rows, self.now), ["SG-0004", "SG-0001", "SG-0003"]
        )
        ids = {r["id"] for r in rows}
        for num, day in [(1, "2018-05-31"), (2, "2019-06-01"), (3, "2025-06-02")]:
            h.record(self.db, self.now, f"SG-{num:04}", "lead", self.url, day, ids)
        self.assertEqual(h.next_searches(self.db, rows, self.now), ["SG-0004"])
        self.assertEqual(
            h.next_searches(self.db, rows, self.now + timedelta(days=31)),
            ["SG-0004", "SG-0001", "SG-0003"],
        )

    def test_review_files_do_not_hide_group_leads(self):
        with tempfile.TemporaryDirectory() as root:
            local = Path(root)
            for filename, number in [
                ("historical-triangulation.json", 1),
                ("disclosure-review.json", 2),
            ]:
                rows = [
                    {
                        "id": f"SG-{number:04}",
                        "field": "disclosed",
                        "review": "Proposed",
                    },
                    {"id": "SG-0003", "field": "disclosed", "review": "Group match"},
                    {"id": "SG-0004", "field": "notified"},
                ]
                (local / filename).write_text(json.dumps({"date_review": rows}))
            self.assertEqual(h.pending_dates(local), {"SG-0001", "SG-0002"})

    def sample(self):
        return {
            "id": "SG-0001",
            "uuid": "stable",
            "organisation": "Test",
            "related": ["Test App"],
            "title": "Service incident",
            "occurred": "2024-12-01",
            "sources": [],
            "regulatory": {
                "published": "2025-01-01",
                "publication_url": "https://www.pdpc.gov.sg/decision",
            },
        }

    def test_returning_lead_does_not_starve_first_checks(self):
        rows = [
            dict(self.sample(), id=f"SG-{j:04}", impact={"value": j})
            for j in range(1, 6)
        ]
        hints = {r["id"]: {"lead": True} for r in rows[:2]}
        batch = h.next_searches(self.db, rows, self.now, context=hints)
        self.assertEqual(batch, ["SG-0005", "SG-0004", "SG-0002"])
        for i, outcome in enumerate(["lead", "unavailable", "no-new-evidence"]):
            h.record(
                self.db,
                self.now,
                rows[i]["id"],
                outcome,
                self.url if i == 0 else None,
                "2021-01-01" if i == 0 else None,
                {r["id"] for r in rows},
            )

        def at(n):
            return h.next_searches(self.db, rows[:3], self.now + timedelta(days=n))

        self.assertEqual(at(1), [])
        self.assertEqual(at(2), ["SG-0002"])
        self.assertEqual(at(7), ["SG-0002", "SG-0001"])
        self.assertEqual(at(30), ["SG-0003", "SG-0002", "SG-0001"])

    def test_proposals_require_public_evidence_and_preserve_conflicts(self):
        r = self.sample()
        k = r["id"]

        def propose(
            disclosed, basis="original-report", published="2024-12-30", url=self.url
        ):
            h.record(
                self.db,
                self.now,
                k,
                "propose",
                url,
                published,
                {k: r},
                disclosed=disclosed,
                basis=basis,
            )

        for args in [
            ("2024-12-30", "private-notification"),
            ("2024-11-15", "attributed-statement"),
            ("2024-12-29",),
            ("2024-12-31", "attributed-statement"),
            ("2025-01-01", "original-report", "2025-01-01"),
            (
                "2024-12-30",
                "public-notice",
                "2024-12-30",
                r["regulatory"]["publication_url"],
            ),
        ]:
            with self.assertRaises(ValueError):
                propose(*args)
        self.assertFalse(h.proposals(self.db, [r]))
        propose("2024-12-30")
        propose("2024-12-30")
        propose("2024-12-28", "attributed-statement", "2025-02-01")
        report = h.report(self.db, {}, [r], self.now, ())
        self.assertFalse(report["publication_authorised"])
        self.assertEqual(len(report["date_review"]), 2)
        self.assertEqual(report["conflicts"], [k])
        self.assertEqual(report["search_next"], [])
        self.assertEqual(h.proposals(self.db, []), [])
        h.record(self.db, self.now + timedelta(minutes=1), k, "reopen", None, None, {k})
        self.assertFalse(h.proposals(self.db, [r]))
        self.assertEqual(
            h.next_searches(self.db, [r], self.now + timedelta(minutes=2)), [k]
        )

    def test_context_and_new_matches(self):
        r = self.sample()
        k = r["id"]
        link = "https://www.channelnewsasia.com/singapore/example-report"
        pin = "https://web.archive.org/web/20200912110735/https://example.org/"
        with tempfile.TemporaryDirectory() as root:
            local = Path(root)
            hint = {
                "uuid": r["uuid"],
                "pdpc": r["regulatory"]["publication_url"],
                "aliases": ["Test App", "Service"],
                "pinned": [pin],
            }
            (local / "historical-context.json").write_text(
                json.dumps({"cases": {k: hint}})
            )
            self.assertFalse(h.context_for(local, [dict(r, uuid="different")]))
            ctx = h.context_for(local, [r])
            h.validate_link(k, pin, ctx[k]["pinned"])
            for url in (pin, pin + "?tracking=yes", pin + "extra"):
                with self.assertRaises(ValueError):
                    h.validate_link(k, url, [] if url == pin else [pin])
            item = dict(
                url=link,
                first_seen=self.now.isoformat(),
                source_class="news",
                published="2024-12-30",
                possible_ids=k + " SG-0033",
            )
            items = [
                item,
                item,
                dict(item, url=link + "-other", source_class="outage"),
                dict(item, url=link + "-bad", error="failed"),
                dict(item, url="https://example.org/hint"),
            ]
            (local / "review.json").write_text(json.dumps({"items": items}))
            h.record(
                self.db,
                self.now - timedelta(hours=4),
                k,
                "no-new-evidence",
                None,
                None,
                {k},
            )
            matches = h.new_matches(local, [r], h.latest(self.db), self.now)
            self.assertEqual(matches, {k: [link]})
            queue = h.report(self.db, {}, [r], self.now, (), ctx, matches)
            self.assertEqual(
                queue["research_next"][0]["aliases"], ["Test App", "Service"]
            )
            self.assertEqual(queue["search_next"], [k])
            self.assertFalse(
                h.new_matches(local, [r], {k: self.now.isoformat()}, self.now)
            )
            self.assertFalse(
                h.new_matches(local, [dict(r, sources=[{"url": link}])], {}, self.now)
            )
