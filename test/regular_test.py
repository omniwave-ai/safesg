"""Offline checks for repeated runs, evidence changes and held items."""
import sqlite3
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "collectors"))
import direct
import discover
import recheck
import verify

NOTICE = "https://www.sph.com.sg/media-centre/media-releases/notice/"
KEY = NOTICE.rstrip("/")
TEXT = (
    "This sample describes a dated public announcement affecting users in Singapore. "
    * 3
)
PAGE = (
    '<meta property="article:published_time" content="2024-02-10T10:00:00Z"><main><h1>Update</h1><p>'
    + TEXT
    + "</p></main>"
)


class RegularChecks(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.row_factory = sqlite3.Row
        self.addCleanup(self.db.close)
        verify.prepare(self.db)
        self.db.execute(
            "INSERT INTO candidates VALUES(?,?,?,?)",
            (KEY, "citation", "2024-02-10", "matched"),
        )
        verify.save(self.db, KEY, *direct.article(NOTICE, PAGE))
        self.grouped = {KEY: [({"url": NOTICE},)]}
        self.enter_sleep = patch.object(recheck.time, "sleep")
        self.enter_sleep.start()
        self.addCleanup(self.enter_sleep.stop)

    def test_rolling_headlines_are_hints_once_per_title_and_url(self):
        link = "https://www.straitstimes.com/singapore/st-live-news-as-it-happens13"
        for title, expected in [
            ("Data breach", 1),
            ("Data breach", 0),
            ("Passenger data exposed", 1),
            ("Unrelated", 0),
        ]:
            xml = f"<rss><channel><item><link>{link}</link><title>{title}</title></item></channel></rss>"
            info = discover.run(self.db, "straits_times", xml, set(), verify.now())
            self.assertEqual((info["new_links"], info["new_headlines"]), (0, expected))
        self.assertEqual(
            self.db.execute("select count(*) from rolling").fetchone()[0], 2
        )
        self.assertIsNone(
            self.db.execute("select 1 from candidates where url=?", (link,)).fetchone()
        )

    def test_cna_rolling_report_is_distinct_from_standalone_story(self):
        host = "https://www.channelnewsasia.com/singapore/"
        rolling = host + "cna-now-dec-16-live-blog-12345"
        article = host + "service-provider-data-breach-12346"
        xml = "<rss><channel>" + "".join(
            f"<item><link>{url}</link><title>Data breach</title></item>"
            for url in (rolling, article)
        ) + "</channel></rss>"
        for count in (1, 0):
            info = discover.run(self.db, "cna", xml, set(), verify.now())
            self.assertEqual((info["new_links"], info["new_headlines"]), (count, count))
        self.assertIsNone(
            self.db.execute("select 1 from candidates where url=?", (rolling,)).fetchone()
        )
        self.assertEqual(
            self.db.execute("select title from rolling where url=?", (rolling,)).fetchone()[0],
            "Data breach",
        )

    def test_dated_newsroom_updates_preserve_first_publication(self):
        import html, json

        url = "https://www.changiairport.com/en/corporate/our-media-hub/newsroom/2024/notice.html"

        def read(day, *dates):
            data = dict(
                type="mediarelease",
                detail=dict(
                    title="Public release",
                    publishdate=day + "T00:00:00Z",
                    newsTiles=[
                        dict(text=html.escape("<p><b>" + d + "</b> " + TEXT + "</p>"))
                        for d in dates
                    ],
                ),
            )
            page = '<div data-props="' + html.escape(json.dumps(data)) + '"></div>'
            return direct.article(url, page)

        first = "SINGAPORE, 1 March 2024"
        last = "Update SINGAPORE, 3 March 2024"
        old = read("2024-03-01", first)
        new = read("2024-03-03", last, first)
        self.assertEqual(new[:2], ("2024-03-01", old[1]))
        self.assertNotEqual(verify.digest(old[2]), verify.digest(new[2]))
        self.assertEqual(new, read("2024-03-03", first, last))
        for day, stamp in [
            ("2024-03-04", last),
            ("2024-03-01", "Missing dateline"),
            ("2099-03-01", "SINGAPORE, 1 March 2099"),
        ]:
            with self.assertRaises(ValueError):
                read(day, stamp, first)

    def recheck_page(self, page, advance=True):
        if advance:
            self.db.execute("UPDATE revisions SET checked='2020-01-01'")
        with patch.object(direct, "read", return_value=page) as fetch:
            result = recheck.run(self.db, self.grouped, 4)
            self.assertEqual(fetch.call_count, result["attempts"])
            return result

    def test_rechecks_keep_pending_changes_and_original_evidence(self):
        self.assertEqual(self.recheck_page(PAGE, False)["attempts"], 1)
        self.assertEqual(self.recheck_page(PAGE, False)["attempts"], 0)
        edited = PAGE.replace("sample", "amendment")
        for body in [edited, edited]:
            self.assertEqual(len(self.recheck_page(body)["changes"]), 1)
        failed = self.recheck_page("<main>Offline</main>")
        self.assertEqual(failed["failed"], 1)
        self.assertEqual(len(failed["changes"]), 1)
        self.assertEqual(len(failed["unavailable"]), 1)
        recovered = self.recheck_page(PAGE)
        self.assertEqual(recovered["unavailable"], [])
        self.assertEqual(len(recovered["changes"]), 1)
        self.assertEqual(
            self.db.execute("SELECT digest FROM evidence").fetchone()[0],
            verify.digest(direct.article(NOTICE, PAGE)[2]),
        )

    def test_metadata_corrections_remain_distinguishable(self):
        self.assertEqual(self.recheck_page(PAGE, False)["changes"], [])
        for n in [1, 2]:
            result = self.recheck_page(PAGE.replace("02-10", f"02-1{n}"))
            self.assertEqual(len(result["changes"]), n)

    def test_regulator_summary_change_reopens_review(self):
        url = discover.SOURCES["pdpc"] + "/fixture"
        self.db.execute(
            "INSERT INTO candidates VALUES(?,?,?,?)",
            (url, "pdpc", "2024-02-10", "indexed"),
        )
        receipt = {url: {"result": "context", "digest": verify.digest(TEXT)}}

        def status():
            discover.reconcile_review(self.db, receipt)
            return self.db.execute(
                "SELECT disposition FROM candidates WHERE url=?", (url,)
            ).fetchone()[0]

        self.assertEqual(status(), "indexed")
        verify.save(self.db, url, "2024-02-10", "Decision", TEXT)
        self.assertEqual(status(), "context")
        verify.save(self.db, url, "2024-02-10", "Decision", TEXT + " Updated.")
        self.assertEqual(status(), "indexed")

    def test_title_alias_requires_same_metadata_and_same_body(self):
        u = "https://www.moe.gov.sg/news/press-releases/20240419-incident"
        page = "<title>Original | MOE</title>" + PAGE
        original = "Original | MOE"
        self.assertEqual(direct.article(u, page, previous_title=original)[1], original)
        self.assertEqual(
            direct.article(
                u, page.replace("Original", "Correction"), previous_title=original
            )[1],
            "Update",
        )
        self.assertNotEqual(
            direct.article(u, page, previous_title=original)[2],
            direct.article(u, page.replace("sample", "new"), previous_title=original)[
                2
            ],
        )
        self.assertEqual(
            direct.article(NOTICE, page, previous_title=original)[1], "Update"
        )

    def test_resolution_is_bound_to_one_revision(self):
        pending = self.recheck_page(PAGE.replace("sample", "new"), False)["changes"][0]
        with self.assertRaises(ValueError):
            recheck.resolve(self.db, KEY, "different", "test")
        recheck.resolve(self.db, KEY, pending["observed"], "Checked article")
        self.assertEqual(
            self.recheck_page(PAGE.replace("sample", "new"))["changes"], []
        )
        self.assertEqual(
            len(self.recheck_page(PAGE.replace("sample", "newer"))["changes"]), 1
        )

    def test_health_excludes_private_fields_and_keeps_last_success(self):
        import health, json

        self.db.execute(
            "insert into checks values(?,?,?,?,?)",
            ("moe", "2024-02-01", 1, "private", None),
        )
        report = dict(
            finished="2024-02-02",
            article_audit={"unavailable": 4},
            errors=["private"],
            checks={"moe": {"checked_at": "2024-02-02", "error": "private"}},
            items=["private"],
        )
        snapshot = health.snapshot(self.db, report)
        self.assertNotIn("private", json.dumps(snapshot))
        self.assertFalse(snapshot["cycle_ok"])
        self.assertEqual(snapshot["citations"]["unavailable"], 4)
        row = next(
            x for x in snapshot["checks"] if x["source"] == "Ministry of Education"
        )
        self.assertEqual(row["last_success"], "2024-02-01")
        self.assertFalse(row["ok"])

    def test_instructure_uses_the_dated_update(self):
        url = "https://www.instructure.com/incident_update"
        notice = (
            "<main><h1>Incident</h1><p>Latest Update: 9/29/2024 " + TEXT + "</p></main>"
        )
        self.assertEqual(direct.article(url, notice)[0], "2024-09-29")
        with self.assertRaises(ValueError):
            direct.article(url, notice.replace("Latest Update:", "Prior event:"))


if __name__ == "__main__":
    unittest.main()


class ReviewedMoves(unittest.TestCase):
    def test_reviewed_articles_stay_on_publisher_and_keep_canonical_checks(self):
        for url, target in direct.ARTICLE_MOVES.items():
            self.assertEqual(direct.article_url(url), target)
            self.assertEqual(direct.publisher(url), direct.publisher(target))
            self.assertEqual(direct.article_url(target), target)
            # Canonical URLs can differ by a trailing slash on the same page.
            other = url if url.rstrip("/") != target.rstrip("/") else url + "-different"
            with self.assertRaisesRegex(ValueError, "unverified publisher"):
                direct.story_dates(target, direct.BeautifulSoup(
                    f'<link rel="canonical" href="{other}">', "html.parser"))
        with self.assertRaisesRegex(ValueError, "redirect requires review"):
            direct.NoRedirect().redirect_request(None)

    def test_unlisted_or_cross_publisher_moves_are_never_followed(self):
        url = "https://www.asiaone.com/singapore/unlisted"
        self.assertEqual(direct.article_url(url), url)
        with patch.dict(direct.ARTICLE_MOVES, {url: "https://www.businesstimes.com.sg/singapore/other"}):
            with self.assertRaises(ValueError):
                direct.article_url(url)
