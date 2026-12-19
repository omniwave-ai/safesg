"""A publisher's mention of a brand is a private hint, never an event match."""
import sqlite3
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "collectors"))
import pipeline, population, verify

ARTICLE = "https://www.channelnewsasia.com/singapore/example-data-breach-123456"
ORIGINAL = "https://www.straitstimes.com/singapore/earlier-notice"


def record(key, name):
    return dict(
        id=key, organisation=name, title="Cloud storage access",
        occurred=None, discovered="2021-08-29", disclosed="2021-09-10",
        regulatory={"published": "2022-09-15"},
        sources=[{"url": ORIGINAL}],
        impact={"value": 500, "unit": "customers", "scope": "Unknown"},
        profile=dict(facts={"suppliers": [{"service": "Mobile sign-up"}]},
                     scale={"people": 500}),
        geography=dict(scope="Unknown", population_scope="Unknown",
                       comparisons=[], source=ORIGINAL),
    )


class EventReview(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.db.row_factory = sqlite3.Row
        verify.prepare(self.db)
        self.rows = [record("SG-0001", "Example Telco"), record("SG-0002", "Other Bank")]

    def review(self, title, story):
        self.db.execute(
            "INSERT INTO candidates VALUES(?,?,?,?)",
            (ARTICLE, "publisher", "2026-12-19T01:00:00Z", "review"),
        )
        verify.save(self.db, ARTICLE, "2026-12-19", title, story)
        with patch.object(population, "records", return_value=self.rows):
            item, = pipeline.export(self.db)
        self.assertEqual(item["next_step"], "Verify event identity")
        self.assertEqual(item["disposition"], "review")
        self.assertNotIn("excerpt", item)
        leads = population.report_for(self.db, self.rows, {})[2]
        for lead in leads:
            self.assertIn("Resolve event identity", lead["compare"])
            self.assertEqual((lead["counts"], lead["location_cues"]), ("", ""))
        return item, leads

    def test_new_service_and_unrelated_sidebar(self):
        item, (lead,) = self.review(
            "Example Telco reports contact centre breach",
            "Support files for fewer than 20 customers in Singapore were exposed. "
            "Related: Other Bank notified 400 people.",
        )
        self.assertEqual(item["possible_ids"], "SG-0001")
        for hint in ("2026-12-19", "occurred unknown", "discovered 2021-08-29",
                     "disclosed 2021-09-10", "PDPC publication 2022-09-15",
                     "Mobile sign-up", "Cloud storage access", "SG-0001"):
            self.assertIn(hint, item["event_review"])
        self.assertEqual(lead["unverified_source_cues"], "fewer than 20 customers | Singapore")

    def test_later_reporting_can_still_refer_to_an_earlier_event(self):
        item, (lead,) = self.review(
            "New ruling on a 2021 breach",
            "The decision covers the 500 customers affected by Example Telco’s 2021 cloud incident.",
        )
        self.assertEqual(item["possible_ids"], "SG-0001")
        self.assertIn("Check unit", lead["compare"])
        self.assertEqual(lead["source_day"], "2026-12-19")
        self.assertIn("2021-09-10", lead["event_review"])

    def test_distinct_organisations_in_a_roundup(self):
        item, leads = self.review(
            "Two notices issued this week",
            "Example Telco notified 200 customers. Other Bank reported 900 affected users.",
        )
        self.assertEqual(item["possible_ids"], "SG-0001 SG-0002")
        self.assertEqual(len(leads), 2)
        for lead in leads:
            self.assertIn("Separate organisations", lead["compare"])
