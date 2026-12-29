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
STORY = "https://sgkopitiam.com/public-incident-update"
STORY_BODY = (
    f'<link rel="canonical" href="{STORY}">'
    '<meta property="article:published_time" content="2026-11-14T11:30:00+08:00">'
    '<article><h1>Public incident update</h1><script type="application/ld+json">'
    '{"@type":"Article","url":"' + STORY + '","datePublished":"2026-11-09"}</script>'
    '<div class="article-body"><p>' + "Public news report. " * 15 + "</p></div></article>"
)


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

    def test_disputed_dates_stay_private_until_the_source_agrees(self):
        self.add(STORY, "sgkopitiam")
        result, snapshot, _ = self.run_cycle(lambda url: STORY_BODY)
        self.assertTrue(snapshot["cycle_ok"])
        self.assertEqual((result["fetched"], result["fetch_errors"], result["date_conflicts"]), (0, 1, 1))
        self.assertEqual(result["errors"], [])
        self.assertEqual(result["article_dates"], {"conflicts_this_cycle": 1, "unresolved": 1})
        self.assertNotIn(STORY.encode(), status_sync.encode(snapshot))
        self.assertNotIn("article_dates", snapshot)
        work = pipeline.export(self.db)[0]
        self.assertEqual(work["next_step"], "Resolve date conflict")
        for key in ("triage", "digest", "published"):
            self.assertIsNone(work[key])
        self.assertIn("2026-11-09, 2026-11-14", work["error"])
        again, _, n = self.run_cycle(lambda url: STORY_BODY)
        self.assertEqual((n, again["deferred_articles"], again["article_dates"]["unresolved"]), (0, 1, 1))
        self.db.execute("UPDATE evidence SET checked=?", ((datetime.now(timezone.utc) - timedelta(days=2)).isoformat(),))
        clear, _, _ = self.run_cycle(lambda url: STORY_BODY.replace("11-09", "11-14"))
        self.assertEqual((clear["fetched"], clear["article_dates"]["unresolved"]), (1, 0))
        self.assertEqual(pipeline.export(self.db)[0]["published"], "2026-11-14")

    def test_older_social_card_requires_agreement_with_visible_and_structured_date(self):
        page = STORY_BODY.replace("2026-11-14T", "2026-11-09T").replace(
            '2026-11-09"}', '2026-11-14"}'
        ).replace("<h1>", '<header><div class="dates"><span>Published '
                  '<time datetime="2026-11-14T00:49:00+08:00">14 Nov 2026, 00:49 SGT</time>'
                  '</span></div></header><h1>')
        self.assertEqual(direct.article(STORY, page)[0], "2026-11-14")
        for old, new in [("Published ", "Updated "), ("14 Nov", "13 Nov"),
                         ("14T00:", "12T00:"), ("09T11:", "15T11:")]:
            with self.subTest(change=new), self.assertRaises(direct.ArticleDateConflict):
                direct.article(STORY, page.replace(old, new))

    def test_date_conflict_cannot_mask_broken_pages_or_failed_sources(self):
        self.add(STORY, "sgkopitiam")
        _, snapshot, _ = self.run_cycle(lambda url: STORY_BODY, feed_error=True)
        self.assertFalse(snapshot["cycle_ok"])
        for body in (
            STORY_BODY.replace("2026-11-09", "2099-11-09"),
            STORY_BODY.replace("2026-11-09", "invalid"),
            STORY_BODY.replace(STORY, STORY + "-wrong"),
            STORY_BODY.replace("Public news report. ", ""),
            STORY_BODY.replace("article:published_time", "unrecognised").replace("datePublished", "dateModified"),
        ):
            self.db.execute("DELETE FROM evidence")
            report, snapshot, _ = self.run_cycle(lambda url: body)
            self.assertEqual(report["date_conflicts"], 0)
            self.assertFalse(snapshot["cycle_ok"])
        self.add(OTHER, "straits_times")
        def mixed(url):
            if url == STORY:
                return STORY_BODY
            raise TimeoutError("connection")
        report, snapshot, _ = self.run_cycle(mixed)
        self.assertEqual((report["fetch_errors"], report["date_conflicts"]), (2, 1))
        self.assertFalse(snapshot["cycle_ok"])
        self.assertIsNone(verify.retrieval_problem(PRIMARY, direct.ArticleDateConflict("conflict"))[0])

    def test_citation_and_recheck_keep_the_last_sound_evidence(self):
        self.add(STORY, "citation", "matched")
        with patch.object(crosscheck, "register"):
            report, snapshot, _ = self.run_cycle(lambda url: STORY_BODY, citations=2)
        self.assertTrue(snapshot["cycle_ok"])
        self.assertEqual(report["citation_fetch"]["date_conflicts"], 1)
        verify.save(self.db, STORY, DAY, "Earlier page", "Verified wording from the earlier edition. " * 3)
        before = dict(self.db.execute("SELECT * FROM evidence").fetchone())
        grouped = {STORY: [({"url": STORY, "published": datetime.now(direct.SGT).date().isoformat()},)]}
        with patch.object(direct, "read", return_value=STORY_BODY):
            result = recheck.run(self.db, grouped, 4, news_limit=2)
        self.assertEqual((result["failed"], result["date_conflicts"]), (1, 1))
        self.assertFalse(verify.retrieval_incomplete(result, "failed"))
        self.assertTrue(verify.date_dispute(result["unavailable"][0]["error"]))
        self.assertEqual(before, dict(self.db.execute("SELECT * FROM evidence").fetchone()))

    def test_saved_news_dates_stay_in_review_but_authority_conflicts_still_alert(self):
        for url, ok in [(STORY, True), (PRIMARY, False)]:
            audit_row = dict(url=url, conflicts=["SG-0001"], status="date conflict")
            with patch.object(crosscheck, "report", return_value=[audit_row]):
                report, snapshot, _ = self.run_cycle(lambda _: "")
            self.assertEqual(snapshot["cycle_ok"], ok)
            self.assertEqual(report["article_dates"]["unresolved"], int(ok))
            self.assertEqual(report["articles"][0]["conflicts"], ["SG-0001"])
            self.assertNotIn(url.encode(), status_sync.encode(snapshot))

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
