"""Supplemental checks never promote a source to an approved incident."""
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
