"""Private follow-ups, uncertainty and refresh safety. No external access."""
import json, sqlite3, sys, unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "collectors"))
import direct, population, recheck, verify

ARTICLE = "https://www.channelnewsasia.com/singapore/example-data-breach-123456"
DAY = "2024-05-01"


def example(id):
    return dict(
        id=id,
        organisation="Example Company",
        related=["CASE"],
        sources=[dict(url=ARTICLE)],
        impact=None,
        profile=dict(facts={}, scale=dict(people=None)),
        geography=dict(
            scope="Undisclosed",
            population_scope="Undisclosed",
            comparisons=[],
            source=ARTICLE,
        ),
        disclosed=DAY,
    )


def page(text):
    return (
        '<meta property="article:published_time" content="2024-05-01T01:00:00Z"><article><h1>Notice</h1><p>'
        + text
        + " Original press account of data access and subsequent notices sent to the people involved."
        * 3
        + "</p></article>"
    )


class PopulationCheck(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.row_factory = sqlite3.Row
        self.addCleanup(self.db.close)
        verify.prepare(self.db)
        recheck.prepare(self.db)
        self.rows = [example("SG-0001"), example("SG-0002")]

    def item(self, url, words, disposition="review"):
        self.db.execute(
            "INSERT INTO candidates VALUES(?,?,?,?)",
            (url, "publisher", DAY, disposition),
        )
        verify.save(
            self.db,
            url,
            DAY,
            "Incident",
            words
            + " Statement regarding the discovery of a possible disclosure, subject to continuing review.",
        )

    def run_review(self, **report):
        return population.report_for(self.db, self.rows, report)

    def test_local_and_global_counts_keep_their_own_units(self):
        labels = population.signals(
            "Up to 1,450 Singapore accounts and about 1.3 million people worldwide. The 2026 investigation is ongoing."
        )
        self.assertEqual(labels["places"], ["Singapore", "Global"])
        self.assertEqual(
            labels["amounts"],
            [
                ("Up to 1,450 Singapore accounts", 1450),
                ("about 1.3 million people", 1300000),
            ],
        )
        self.assertEqual(
            population.signals("2026. No count yet. Singapore office.")["amounts"], []
        )

    def test_same_brand_distinct_events_and_duplicate_runs(self):
        self.item(
            ARTICLE + "1", "Example Company has now confirmed 200 users in Singapore."
        )
        original = json.dumps(self.rows)
        summary, reviews, leads = self.run_review()
        self.assertEqual(summary["checked"], 2)
        self.assertEqual({x["id"] for x in leads}, {"SG-0001", "SG-0002"})
        self.assertTrue(all("Resolve event identity" in x["compare"] for x in leads))
        self.assertEqual(leads, self.run_review()[2])
        self.assertEqual(json.dumps(self.rows), original)
        self.rows[0]["impact"] = dict(value=200, scope="Global", unit="records")
        self.assertIn("Check unit", self.run_review()[2][0]["compare"])
        self.rows[0]["impact"]["value"] = 180
        self.assertIn("Different figure", self.run_review()[2][0]["compare"])

    def test_false_positives_and_service_monitors(self):
        self.item(
            ARTICLE + "2",
            "Singapore case concerned 220,000 individuals in another organisation.",
        )
        self.item(
            ARTICLE + "3",
            "Royal Caribbean Cruises (Asia) featured in an unrelated coding case.",
        )
        self.item(ARTICLE, "Example Company originally reported 490 people.")
        self.item(direct.MONITORS["cloudflare"], "Example Company reported 800 users.")
        self.assertEqual(self.run_review()[2], [])

    def test_additional_source_requests_comparison_without_assuming_agreement(self):
        r = self.rows[0]
        extra = ARTICLE + "-later"
        r["sources"].append(dict(url=extra, role="Listing metadata"))
        self.assertEqual(population.comparison_status(r), "Look for another source")
        del r["sources"][1]["role"]
        summary = self.run_review()[0]
        self.assertEqual(summary["comparison_status"]["Compare linked sources"], 1)
        r["geography"]["comparisons"].append(dict(source=extra, relation="Context"))
        self.assertEqual(population.comparison_status(r), "Context only")
        r["geography"]["comparisons"][0]["relation"] = "Different estimate"
        self.assertEqual(population.comparison_status(r), "Figures compared")

    def test_new_pdpc_publication(self):
        self.item(
            "https://www.pdpc.gov.sg/organisations/regulations-decisions/enforcement-decisions/decision-new",
            "Example Company notified 21 affected customers after the earlier press report.",
        )
        self.assertEqual(len(self.run_review()[2]), 2)

    def test_news_recheck_keeps_baseline_and_unresolved_change(self):
        original = "Example Company announced an incident without a figure."
        self.item(ARTICLE, original, "matched")
        old = self.db.execute("SELECT digest FROM evidence").fetchone()[0]
        updated = page(original + " Now 123 customers in Singapore have been notified.")
        group = {ARTICLE: [(r["sources"][0], r) for r in self.rows]}
        with patch.object(recheck.time, "sleep"), patch.object(
            direct, "read", return_value=updated
        ):
            a = recheck.run(self.db, group, 4, news_limit=2)
            b = recheck.run(self.db, group, 4, news_limit=2)
            self.assertEqual((a["news_attempts"], b["news_attempts"]), (1, 0))
            self.assertEqual(len(b["changes"]), 1)
            leads = self.run_review(rechecks=b)[2]
            self.assertEqual(leads[0]["counts"], "123 customers")
            self.assertEqual(leads[0]["location_cues"], "Singapore")
            self.assertEqual(
                self.db.execute("SELECT digest FROM evidence").fetchone()[0], old
            )
            self.db.execute("UPDATE revisions SET checked='2000-01-01'")
            with patch.object(direct, "read", side_effect=ValueError("Unavailable")):
                failed = recheck.run(self.db, group, 4, news_limit=2)
            self.assertEqual(failed["failed"], 1)
            self.assertEqual(leads, self.run_review(rechecks=failed)[2])

    def test_manual_research_rotates_and_never_changes_public_record(self):
        with patch.object(population, "records", return_value=self.rows):
            self.assertTrue(population.receipt(self.db, "SG-0001", "unavailable"))
            self.assertFalse(population.receipt(self.db, "SG-0001", "unavailable"))
            self.assertEqual(self.run_review()[0]["search_next"], ["SG-0002"])
            for url in (
                "https://not-approved.example/news",
                "http://www.channelnewsasia.com/singapore/test",
                "https://www.channelnewsasia.com/singapore/test?q=secret",
            ):
                with self.assertRaises(ValueError):
                    population.receipt(self.db, "SG-0002", "lead", url, DAY)
            self.assertTrue(
                population.receipt(self.db, "SG-0002", "lead", ARTICLE, "2025-02-01")
            )
            summary, items, leads = self.run_review()
            self.assertEqual(summary["open_leads"], 1)
            self.assertEqual(leads[0]["signal"], "Targeted search")
            self.assertEqual(summary["by_scope"], {"Undisclosed": 2})

    def test_editorial_receipt_rotates_without_creating_a_lead(self):
        with patch.object(population, "records", return_value=self.rows):
            self.assertTrue(population.receipt(self.db, "SG-0001", "reviewed"))
            self.assertFalse(population.receipt(self.db, "SG-0001", "reviewed"))
            result, _, leads = self.run_review()
            self.assertEqual(result["search_next"], ["SG-0002"])
            self.assertEqual(leads, [])

    def test_public_help_centre_dates_and_identity(self):
        doc = dict(
            id=60602935826329,
            html_url=direct.LOVE,
            draft=False,
            locale="en-us",
            title="Notice",
            created_at="2024-05-01T01:00:00Z",
            updated_at="2024-05-02T02:00:00Z",
            body="<p>Public notice about customer data and review. </p>" * 5,
        )

        def article(**changes):
            return direct.article(
                direct.LOVE, json.dumps(dict(article={**doc, **changes}))
            )

        self.assertEqual(article()[0], DAY)
        for invalid in [
            dict(id=1),
            dict(draft=True),
            dict(html_url=ARTICLE),
            dict(updated_at="2020-01-01T01:00:00Z"),
        ]:
            with self.assertRaises(ValueError):
                article(**invalid)

    def test_cna_prior_extraction_requires_exact_digest(self):
        body = (
            page("An earlier article.")
            .replace(
                "<p>", '<div class="block-field-blocknodearticlefield-content"><p>'
            )
            .replace("</p>", "</p></div><footer>not part of the story</footer>")
        )
        full = direct.BeautifulSoup(body, "html.parser").article
        full.footer.decompose()
        old = " ".join(full.get_text(" ", strip=True).split())
        _, _, restored = direct.article(
            ARTICLE, body, previous_digest=verify.digest(old)
        )
        self.assertEqual(restored, old)
        _, _, new = direct.article(
            ARTICLE,
            body.replace("earlier", "updated"),
            previous_digest=verify.digest(old),
        )
        self.assertNotEqual(new, old)
        self.assertIn("updated", new)

class Prioritisation(unittest.TestCase):
    def test_population_size_with_rotation_and_missing_count_slot(self):
        with sqlite3.connect(":memory:") as db:
            db.row_factory = sqlite3.Row
            verify.prepare(db)
            rows = [example("SG-100" + str(i)) for i in range(5)]
            for r, people in zip(rows, [30, 600, 700, None]):
                r["impact"] = dict(value=900000 if not people else people, scope="Unknown")
                r["geography"].update(scope="Unknown", population_scope="Unknown" if people else "Other figures only")
                r["profile"]["scale"]["people"] = people
            result, ordered, _ = population.report_for(db, rows, {})
            self.assertEqual([r["people"] for r in ordered[:3]], [700, 600, 30])
            self.assertEqual(result["search_next"][:2], ["SG-1002", "SG-1004"])
            self.assertEqual(len(set(result["search_next"])), 3)
            db.execute("INSERT INTO scope_searches VALUES(?,?,?,?,?)",
                       ("SG-1002", "2020-01-01T00:00:00+00:00", "no-new-evidence", None, None))
            result = population.report_for(db, rows, {})[0]
            self.assertEqual(result["search_next"][0], "SG-1001")

    def test_largest_single_source_and_oldest_other_gap_both_get_a_turn(self):
        with sqlite3.connect(":memory:") as db:
            db.row_factory = sqlite3.Row
            verify.prepare(db)
            rows = [example("SG-300" + str(i)) for i in range(5)]
            for r, n, scope in zip(rows, [700, 100, 900, 800],
                                   ["Unknown", "Unknown", "Singapore service", "Singapore service"]):
                r["impact"] = dict(value=n, scope=scope)
                r["geography"].update(scope=scope, population_scope=scope)
                r["profile"]["scale"]["people"] = n
            rows[2]["geography"]["comparisons"] = [{"relation": "Context"}]
            audit, items, _ = population.report_for(db, rows, {})
            self.assertEqual(audit["search_next"], ["SG-3000", "SG-3004", "SG-3003"])
            self.assertEqual(audit["single_source_populations"], 3)
            self.assertEqual({x["id"]: x["single_source_rank"] for x in items if x["single_source_rank"]},
                             {"SG-3003": 1, "SG-3000": 2, "SG-3001": 3})
            for i in (1, 3):
                db.execute("INSERT INTO scope_searches VALUES(?,?,?,?,?)",
                           (rows[i]["id"], "2025-01-01T00:00:00+00:00", "no-new-evidence", None, None))
            self.assertEqual(population.report_for(db, rows, {})[0]["search_next"][-1], "SG-3002")

    def test_insurer_notice_uses_article_dateline_and_validates_identity(self):
        for url, wrapper, date_class, day in [
            ("https://singlife.com/en/about-us/newsroom/2026/alliance-medinet-cyber-incident",
             "newsroom-article", "newsroom-article_timestamp", "24 Oct 2024"),
            ("https://www.income.com.sg/about-us/corporate-information/advisory/alliance-medinet-cyber-incident",
             "article", "article-date", "24 October 2024")
        ]:
            html = (f'<meta property="article:published_time" content="2025-01-01T00:00:00Z">'
                    f'<div class="{wrapper}"><h1>Alliance Medinet cyber incident</h1>'
                    f'<span class="{date_class}">{day}</span><p>' + "Statement and updates. " * 10 + "</p></div>")
            self.assertEqual(direct.article(url, html)[0], "2024-10-24")
            with self.assertRaises(ValueError):
                direct.article(url, html.replace("Alliance Medinet", "Unrelated"))
            self.assertIsNone(direct.publisher(url + "/other"))

class SecondaryCoverage(unittest.TestCase):
    def test_old_article_uses_own_date_and_body(self):
        url = "https://mothership.sg/2023/12/yoasobi-concert-tickets-recovered-balloting/"
        body = ('<div class="content home"><div class="header"><h1>Ticket sales</h1>'
                '<div class="publish-info"><span class="publish-date">December 06, 2023, 12:17 PM</span></div>'
                '</div><div class="side-bar">December 7, 2023, 1:45 PM</div><div class="main-item">'
                '<div class="content-article-wrap">' + 'A reader described the ticket sales. ' * 6 + '</div></div></div>')
        day, title, text = direct.article(url, body)
        self.assertEqual((day, title), ("2023-12-06", "Ticket sales"))
        self.assertNotIn("December 7", text)
        with self.assertRaises(ValueError):
            direct.article(url, body.replace("publish-date", "other"))

    def test_cited_source_recovers_only_matching_retired_retry(self):
        import crosscheck
        with sqlite3.connect(":memory:") as db:
            verify.prepare(db)
            db.executemany("INSERT INTO candidates VALUES(?,?,?,?)",
                           [(u, "old", DAY, "legacy-retry") for u in (ARTICLE, ARTICLE + "1")])
            grouped = {ARTICLE: [({"url": ARTICLE}, {})]}
            crosscheck.register(db, grouped)
            crosscheck.register(db, grouped)
            self.assertEqual(dict(db.execute("SELECT url,disposition FROM candidates")),
                             {ARTICLE: "matched", ARTICLE + "1": "legacy-retry"})
