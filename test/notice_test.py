"""Local verification of prioritisation, follow-up rotation and missing evidence."""
import sys
import unittest
from datetime import datetime, timedelta
from pathlib import Path
from unittest.mock import patch
import sqlite3

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "collectors"))
import crosscheck
import notices
import direct
import verify
import recheck


class NoticeTests(unittest.TestCase):
    def test_undated_supporting_document_does_not_date_a_notice(self):
        url = "https://nss.org.sg/download/6464/#page=10"
        source = dict(url=url, published=None, role="Supporting document")
        grouped = {url: [(source, dict(id="SG-5155", updates=[]))]}
        report = dict(started="2026-12-17T05:00:00Z")
        self.assertEqual(notices.followups(grouped, report), [])
        db = sqlite3.connect(":memory:")
        self.addCleanup(db.close)
        verify.prepare(db)
        check = crosscheck.report(db, grouped)[0]
        self.assertEqual(check["status"], "manual")
        self.assertEqual(check["conflicts"], [])

    def test_first_seen_window_and_new_matching_headlines(self):
        rows = [dict(first_seen=day, disposition="review", source_class="news",
                     triage=None, published="2019-01-01")
                for day in ["missing", "2026-12-12T23:00:00Z", "2026-12-15T03:00:00Z"]]
        notices.prioritise(rows, "2026-12-15T04:00:00Z")
        self.assertEqual([r["new_24h"] for r in rows], [True, False, False])
        self.assertTrue(rows[0]["notice_check"])
        self.assertTrue(direct.TERMS.search("Members urged to reset their passwords"))
        self.assertTrue(direct.TERMS.search("Data security incident involving customer records"))
        self.assertFalse(direct.TERMS.search("Members urged to submit forms"))

    def test_notice_queue_checks_each_incident_once_and_keeps_changed_items(self):
        grouped = crosscheck.sources()
        old = next(url for url, uses in grouped.items() if any(
            r["id"] == "SG-2026" for source, r in uses))
        report = dict(started="2026-12-15T05:00:00Z", rechecks=dict(changes=[dict(url=old)]))
        jobs = notices.followups(grouped, report)
        self.assertEqual(len(jobs), len({r["id"] for r in jobs}))
        first = jobs[0]
        self.assertEqual(first["id"], "SG-2026")
        self.assertIsNone(first["notified"])
        self.assertIn("changed source", first["next_step"])
        self.assertIn("SG-0009", [j["id"] for j in jobs])
        self.assertIn("SG-0010", [j["id"] for j in jobs])

    def test_recent_articles_do_not_consume_historical_quota(self):
        db = sqlite3.connect(":memory:")
        self.addCleanup(db.close)
        db.row_factory = sqlite3.Row
        verify.prepare(db)
        today = datetime.now(direct.SGT).date()
        text = "A public statement on customer notification. " * 6
        def use(label, days):
            day = (today - timedelta(days=days)).isoformat()
            url = "https://www.sph.com.sg/media-centre/media-releases/" + label
            db.execute("INSERT INTO candidates VALUES(?,?,?,?)", (url, "citation", day, "matched"))
            verify.save(db, url, day, label, text)
            return url, [({"published": day, "url": url}, {"updates": []})]
        grouped = dict([use("older", 12), use("newer", 1)])
        def read(url, *_args, **_kwargs):
            return grouped[url][0][0]["published"], url.split("/")[-1], text
        with patch.object(direct, "read", return_value=""), patch.object(direct, "article", read), patch.object(recheck.time, "sleep"):
            self.assertEqual(recheck.run(db, grouped, 0)["attempts"], 0)
            result = recheck.run(db, grouped, 1)
            self.assertEqual((result["recent_attempts"], result["attempts"]), (1, 2))
            self.assertFalse(result["changes"])
            self.assertEqual(recheck.run(db, grouped, 1)["attempts"], 0)
            db.execute("UPDATE revisions SET checked=?", ((datetime.fromisoformat(verify.now()) - timedelta(hours=5)).isoformat(),))
            result = recheck.run(db, grouped, 1)
            self.assertEqual((result["recent_attempts"], result["attempts"]), (1, 1))

    def test_older_reported_cases_still_have_one_followup(self):
        base = dict(organisation="Example", updates=[], disclosed="2024-05-23")
        u = "https://example.com/statement"
        source = dict(url=u, published="2024-05-23")
        rows = [(source, dict(base, id="SG-9998", status="Reported")),
                (source, dict(base, id="SG-9999", status="Confirmed"))]
        jobs = notices.followups({u: rows}, dict(started="2026-12-28T05:00:00Z"))
        self.assertEqual([j["id"] for j in jobs], ["SG-9998"])
        self.assertIn("other publishers", jobs[0]["next_step"])
