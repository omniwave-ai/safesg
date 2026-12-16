"""Publisher discovery, source reconciliation and outage isolation. No network."""
from pathlib import Path
from unittest.mock import patch
import json
import sqlite3
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "collectors"))
import discover, direct, verify, pipeline, crosscheck

STORY = "https://mustsharenews.com/example-data-breach/"
STAMP = "2024-02-13T16:43:00Z"
DAY = "2024-02-14"
TEXT = (
    "Example Services acknowledged a Singapore customer data breach after being notified by the service provider. "
    * 2
)
HTML = f'<meta property="article:published_time" content="{STAMP}"><h1>Company statement</h1><article>{TEXT}<aside>unrelated</aside></article>'


def rss(url=STORY, title="Data breach"):
    return f"<rss><channel><item><link>{url}</link><title>{title}</title></item></channel></rss>"


class TestQueue(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.row_factory = sqlite3.Row
        verify.prepare(self.db)
        self.addCleanup(self.db.close)

    def test_replay_and_failure(self):
        for count in [1, 0]:
            self.assertEqual(
                discover.run(self.db, "ms_news", rss(STORY + "?ref=1"), set(), STAMP)[
                    "new_links"
                ],
                count,
            )
        with self.assertRaises(ValueError):
            discover.extract("ms_news", "<html>Blocked</html>")
        self.assertEqual(
            discover.extract(
                "ms_news", rss("https://mustsharenews.com/events/", "Culture")
            ),
            set(),
        )
        self.assertEqual(
            self.db.execute("SELECT count(*) FROM candidates").fetchone()[0], 1
        )
        self.assertEqual(
            self.db.execute("select original_url from observations").fetchone()[0],
            STORY,
        )

    def test_indirect_news_headlines(self):
        samples = json.loads(Path(__file__).with_name("headlines.json").read_text())
        url = "https://mustsharenews.com/story/"
        for key, examples in samples.items():
            for title in examples:
                expected = {url} if key == "include" else set()
                self.assertEqual(discover.extract("ms_news", rss(url, title)), expected, title)

    def test_keyword_replay_distinguishes_missing_headlines(self):
        prefix = "https://mustsharenews.com/"
        urls = [prefix + k for k in ("alpha", "beta", "gamma")]
        for url, title in zip(urls, ["Records exposed", "Annual report"]):
            self.db.execute("insert into evidence(url,title) values(?,?)", (url, title))
        result = pipeline.headline_replay(self.db, urls + [direct.FEEDS["moh"]])
        self.assertEqual(result["counts"], dict(matched=1, unmatched=1, unavailable=1))
        self.assertEqual(result["misses"], [urls[1]])
        self.assertEqual(self.db.execute("select count(*) from candidates").fetchone()[0], 0)

    def test_direct_feeds(self):
        self.assertEqual(
            discover.extract(
                "cna_topic", '<a href="/singapore/event-12345">Incident</a>'
            ),
            {"https://www.channelnewsasia.com/singapore/event-12345"},
        )
        release = "https://www.moh.gov.sg/newsroom/personal-data-leaked/"
        xml = f'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>{release}</loc></url><url><loc>{STORY}</loc></url></urlset>'
        self.assertEqual(discover.extract("moh", xml), {release})
        self.assertEqual(direct.publisher(release)[1], "primary")
        self.assertEqual(direct.publisher(STORY)[1], "independent")
        for body in (
            rss(release),
            rss("https://mustsharenews.com.evil.invalid/report/"),
            "<!DOCTYPE rss>" + rss(),
        ):
            with self.assertRaises(ValueError):
                discover.extract("ms_news", body)
        for u in (
            *direct.MONITORS.values(),
            STORY + "extra/",
            STORY + "?query",
            STORY.replace("https:", "http:"),
            STORY.replace("https://", "https://person@"),
            "https://mustsharenews.com/%2e%2e/",
        ):
            self.assertFalse(verify.allowed(u))
        with self.assertRaises(ValueError):
            direct.NoRedirect().redirect_request(None)

    def test_parsing_and_boundary(self):
        day, title, text = direct.article(STORY, HTML)
        self.assertEqual(day, DAY)
        self.assertNotIn("unrelated", text)
        with self.assertRaises(ValueError):
            direct.sgt_day("2024-01-01T15:00:00")
        with self.assertRaises(ValueError):
            direct.article(STORY, HTML.replace("Company statement", "Access denied"))
        with self.assertRaises(ValueError):
            direct.article(STORY, "<h1>Unavailable</h1>")
        release = "https://www.moe.gov.sg/news/press-releases/example"
        self.assertEqual(
            direct.article(
                release,
                "<h1></h1><main><h1>Official notice</h1>14 Feb 2024 "
                + TEXT
                + "</main>",
            )[:2],
            (DAY, "Official notice"),
        )

    def test_collection_requires_origin_and_screening_is_private(self):
        key = STORY.rstrip("/")
        self.db.execute(
            "insert into candidates values (?,?,?,'review')", (key, "untrusted", STAMP)
        )
        with patch.object(direct, "read", return_value=HTML) as read, patch.object(
            verify.time, "sleep"
        ):
            self.assertEqual(verify.collect(self.db, 4)["fetched"], 0)
            read.assert_not_called()
            discover.run(self.db, "ms_news", rss(), set(), STAMP)
            self.assertEqual(verify.collect(self.db, 4)["fetched"], 1)
            read.assert_called_once_with(STORY)
            self.assertEqual(verify.collect(self.db, 4)["fetched"], 0)
        with patch.object(
            verify,
            "classify",
            return_value={
                "items": [
                    dict(
                        id=1,
                        classification="exposure",
                        evidence="Singapore customer data breach",
                    )
                ]
            },
        ) as model:
            self.assertEqual(verify.screen(self.db, 3), 1)
            self.assertEqual(model.call_args.args[1], verify.ARTICLE_PROMPT)
            self.assertEqual(verify.screen(self.db, 3), 0)
        row = pipeline.export(self.db)[0]
        self.assertEqual(row["source"], "mustsharenews.com")
        self.assertEqual(row["disposition"], "review")
        self.assertNotIn("excerpt", row)
        self.assertEqual(row["source_class"], "independent")
        self.assertIsNone(row["publication_type"])
        verify.save(
            self.db,
            key,
            DAY,
            "Article",
            TEXT + " The password was DEMOVALUE. mail@example.com",
        )
        excerpt = self.db.execute("select excerpt from evidence").fetchone()[0]
        self.assertNotIn("DEMOVALUE", excerpt)
        self.assertNotIn("mail@", excerpt)

    def test_crosscheck_flags_conflicts_without_merging(self):
        key = STORY.rstrip("/")
        ref = dict(url=STORY, published=DAY)
        uses = {
            key: [
                (ref, dict(id="A", organisation="Example Services")),
                (ref, dict(id="B", organisation="Other Service")),
            ]
        }
        crosscheck.register(self.db, uses)
        self.assertEqual(crosscheck.report(self.db, uses)[0]["status"], "pending")
        verify.save(self.db, key, DAY, "Headline", TEXT)
        result = crosscheck.report(self.db, uses)[0]
        self.assertEqual(result["name_matches"], ["A"])
        self.assertEqual(result["status"], "date matches")
        ref["published"] = "2024-02-12"
        self.assertEqual(crosscheck.report(self.db, uses)[0]["conflicts"], ["A", "B"])
        crosscheck.register(self.db, {})
        self.assertEqual(
            self.db.execute("select count(*) from observations").fetchone()[0], 0
        )

    def test_coverage_deduplicates_publisher_hosts(self):
        self.assertTrue(crosscheck.has_number("Observed 1,240,000 accounts.", 1240000))
        self.assertFalse(crosscheck.has_number("Observed 1,240,000 accounts.", 240))
        self.assertFalse(crosscheck.has_number("Observed 2.5 million accounts.", 2))
        record = dict(id="A", organisation="Example Services", impact={"value": 1400})
        grouped = {}
        for u in (STORY, STORY.rstrip("/") + "-follow-up/"):
            url = u.rstrip("/")
            grouped[url] = [(dict(url=u, published=DAY), record)]
            verify.save(
                self.db, url, DAY, "Example Services", TEXT + " 1,400 accounts."
            )
        reports = crosscheck.report(self.db, grouped)
        row = crosscheck.coverage(grouped, reports)[0]
        self.assertEqual(row["figure_hits"], 2)
        self.assertEqual(row["publisher_hosts"], "mustsharenews.com")
        self.assertEqual(row["next_step"], "Find or check original notice")
        self.assertEqual(pipeline.spreadsheet_text(0), "0")

    def test_monitor_only_and_stale_exclusion(self):
        row = f'<li class="rd-now-incident"><span class="rd-who">Test Service</span><span class="rd-now-what">Interruption</span><time datetime="{STAMP}"></time></li>'
        panel = '<section id="problems-now">Singapore<div id="country-now">{}</div></section>'
        for _ in range(2):
            result = discover.run(
                self.db, "honk_sg", panel.format(row) + row, set(), STAMP
            )
            self.assertEqual(result["signals"], 1)
        self.assertEqual(
            self.db.execute("select count(*) from candidates").fetchone()[0], 0
        )
        self.assertEqual(
            self.db.execute("select count(*) from signals").fetchone()[0], 1
        )
        self.assertEqual(
            len(
                pipeline.latest_signals(self.db, pipeline.latest_checks(self.db, STAMP))
            ),
            1,
        )
        self.assertFalse(
            pipeline.latest_signals(
                self.db, pipeline.latest_checks(self.db, "2024-02-16")
            )
        )
        self.assertFalse(
            direct.signals("honk_sg", panel.format("No current incidents"))
        )
        with self.assertRaises(ValueError):
            direct.signals("honk_sg", panel.format("Loading"))
        with self.assertRaises(ValueError):
            direct.signals("cloudflare", '{"incidents":[]}')
        provider = dict(
            begin=STAMP, service_name="Service", external_desc="asia-southeast1"
        )
        self.assertEqual(len(direct.signals("google_cloud", json.dumps([provider]))), 1)
        provider["external_desc"] = "asia-southeast2"
        self.assertEqual(direct.signals("google_cloud", json.dumps([provider])), [])
        status = dict(created_at=STAMP, name="Singapore (SIN)", status="resolved")
        self.assertEqual(
            len(direct.signals("cloudflare", json.dumps(dict(incidents=[status])))), 1
        )


if __name__ == "__main__":
    unittest.main()
