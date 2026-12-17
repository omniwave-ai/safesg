"""A denied article is a recovery task. Real scan failures remain visible."""
from datetime import datetime, timezone, timedelta
import json
from pathlib import Path
import sqlite3
import sys
import unittest
from unittest.mock import patch
from urllib.error import HTTPError

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "collectors"))
import audit, crosscheck, direct, discover, health, pipeline, recheck, status_sync, verify

ARTICLE = "https://theindependent.sg/briefing-on-personal-data"
OTHER = "https://www.straitstimes.com/singapore/service-data"
PRIMARY = "https://www.instructure.com/incident_update"
DAY = "2026-12-14"


def forbidden(url):
    return HTTPError(url, 403, "Forbidden", {}, None)


class ArticleAccess(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.row_factory = sqlite3.Row
        self.addCleanup(self.db.close)
        verify.prepare(self.db)
        for target, key, value in [
            (verify.time, "sleep", None),
            (crosscheck, "sources", {}),
            (audit, "run", {"conflicts": []}),
        ]:
            cm = patch.object(target, key, return_value=value)
            cm.start()
            self.addCleanup(cm.stop)

    def add(self, url, source="independent", disposition="review"):
        self.db.execute(
            "INSERT INTO candidates VALUES(?,?,?,?)", (url, source, DAY, disposition)
        )
        self.db.execute(
            "INSERT INTO observations VALUES(?,?,?,?)", (source, url, url, DAY)
        )

    def run_cycle(self, error, feed_error=False, citations=0):
        def scan(**kwargs):
            for k in discover.SOURCES:
                self.db.execute(
                    "INSERT INTO checks VALUES(?,?,?,?,?)",
                    (
                        k,
                        verify.now(),
                        0 if k in direct.MONITORS else 1,
                        None,
                        "failed" if feed_error and k == "independent" else None,
                    ),
                )
            return int(feed_error)

        with patch.object(discover, "main", side_effect=scan), patch.object(
            direct, "read", side_effect=error
        ) as read:
            result = pipeline.cycle(self.db, 10, 0, citations)
        return result, health.snapshot(self.db, result), read.call_count

    def test_403_private_no_screening_then_daily_retry_and_recovery(self):
        self.add(ARTICLE)
        result, snapshot, n = self.run_cycle(forbidden(ARTICLE))
        self.assertEqual((n, result["fetch_errors"], result["fetched"]), (1, 1, 0))
        self.assertEqual(result["errors"], [])
        self.assertTrue(snapshot["cycle_ok"])
        self.assertEqual(
            result["article_access"], dict(denied_this_cycle=1, unresolved=1)
        )
        self.assertNotIn(ARTICLE.encode(), status_sync.encode(snapshot))
        self.assertNotIn("article_access", json.dumps(snapshot))
        item = pipeline.export(self.db)[0]
        self.assertEqual(item["next_step"], "Recover source")
        self.assertIsNone(item["triage"])
        self.assertIsNone(item["digest"])
        next_run, _, n = self.run_cycle(forbidden(ARTICLE))
        self.assertEqual(
            (
                n,
                next_run["deferred_articles"],
                next_run["article_access"]["unresolved"],
            ),
            (0, 1, 1),
        )
        self.db.execute(
            "UPDATE evidence SET checked=?",
            ((datetime.now(timezone.utc) - timedelta(hours=25)).isoformat(),),
        )
        with patch.object(
            direct,
            "article",
            return_value=(DAY, "Story", "Public article with a dated statement. " * 4),
        ):
            recovered, snapshot, n = self.run_cycle(lambda url: "page")
        self.assertEqual(
            (n, recovered["fetched"], recovered["article_access"]["unresolved"]),
            (1, 1, 0),
        )
        self.assertTrue(snapshot["cycle_ok"])

    def test_a_denied_article_cannot_mask_another_error(self):
        self.add(ARTICLE)
        self.add(OTHER, "straits_times")

        def both(url):
            if url == ARTICLE:
                raise forbidden(url)
            raise TimeoutError("timeout")

        report, snapshot, n = self.run_cycle(both)
        self.assertEqual(
            (n, report["fetch_errors"], report["blocked_articles"]), (2, 2, 1)
        )
        self.assertFalse(snapshot["cycle_ok"])
        self.assertIn("fetch incomplete, inspect review queue", report["errors"])

    def test_feed_and_primary_denials_still_fail(self):
        self.add(PRIMARY, "citation")
        report, snapshot, n = self.run_cycle(forbidden(PRIMARY))
        self.assertEqual((n, report["blocked_articles"]), (1, 0))
        self.assertFalse(snapshot["cycle_ok"])
        self.db.execute("DELETE FROM evidence")
        self.db.execute("DELETE FROM candidates")
        self.add(ARTICLE)
        report, snapshot, n = self.run_cycle(forbidden(ARTICLE), feed_error=True)
        self.assertFalse(snapshot["cycle_ok"])
        self.assertEqual(report["blocked_articles"], 1)
        self.assertTrue(any(not c["ok"] for c in snapshot["checks"]))

    def test_citation_denied_is_unverified_and_earlier_copy_survives_recheck(self):
        self.add(ARTICLE, "citation", "matched")
        with patch.object(crosscheck, "register"):
            report, snapshot, n = self.run_cycle(forbidden(ARTICLE), citations=2)
        self.assertTrue(snapshot["cycle_ok"])
        self.assertEqual((n, report["citation_fetch"]["blocked_articles"]), (1, 1))
        verify.save(
            self.db,
            ARTICLE,
            DAY,
            "Earlier page",
            "Verified wording from the earlier edition. " * 3,
        )
        grouped = {
            ARTICLE: [
                (
                    {
                        "url": ARTICLE,
                        "published": datetime.now(direct.SGT).date().isoformat(),
                    },
                )
            ]
        }
        with patch.object(direct, "read", side_effect=forbidden(ARTICLE)):
            result = recheck.run(self.db, grouped, 4, news_limit=2)
        self.assertEqual((result["failed"], result["blocked_articles"]), (1, 1))
        self.assertEqual(len(result["unavailable"]), 1)
        self.assertEqual(
            self.db.execute("SELECT title FROM evidence").fetchone()[0], "Earlier page"
        )
        self.db.execute(
            "UPDATE revisions SET checked=?",
            ((datetime.now(timezone.utc) - timedelta(hours=5)).isoformat(),),
        )
        with patch.object(direct, "read") as read:
            recheck.run(self.db, grouped, 4, news_limit=2)
            read.assert_not_called()
