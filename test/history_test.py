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
        self.assertEqual(4, sum(c["added"] for c in first.values()))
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
            ["SG-1001"],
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
            h.next_searches(self.db, rows, self.now), ["SG-0003", "SG-0002", "SG-0004"]
        )
        ids = {r["id"] for r in rows}
        for num, day in [(1, "2018-05-31"), (2, "2019-06-01"), (3, "2025-06-02")]:
            h.record(self.db, self.now, f"SG-{num:04}", "lead", self.url, day, ids)
        self.assertEqual(h.next_searches(self.db, rows, self.now), ["SG-0004"])
        self.assertEqual(
            h.next_searches(self.db, rows, self.now + timedelta(days=31)),
            ["SG-0003", "SG-0002", "SG-0004"],
        )

    def test_review_files_do_not_hide_group_leads(self):
        with tempfile.TemporaryDirectory() as root:
            local = Path(root)
            for filename, number in [
                ("historical-triangulation.json", 1), ("disclosure-review.json", 2)
            ]:
                rows = [
                    {"id": f"SG-{number:04}", "field": "disclosed", "review": "Proposed"},
                    {"id": "SG-0003", "field": "disclosed", "review": "Group match"},
                    {"id": "SG-0004", "field": "notified"},
                ]
                (local / filename).write_text(json.dumps({"date_review": rows}))
            self.assertEqual(h.pending_dates(local), {"SG-0001", "SG-0002"})
