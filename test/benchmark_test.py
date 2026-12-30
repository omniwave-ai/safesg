"""The discovery comparison must preserve failures, dates and event denominators."""
import csv
from datetime import date, datetime, timedelta
import json
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "collectors"))
import benchmark as bm

MONDAY = date(2026, 12, 7)
NOW = datetime.fromisoformat("2026-12-13T16:10:00+00:00")
URL = "https://www.straitstimes.com/singapore/"


class WeeklyComparison(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.local = Path(temp.name)
        self.folder = self.local / "discovery-weeks"
        self.status = dict.fromkeys(bm.PUBLISHERS, "complete")
        self.rows = []
        self.week = dict(
            summary=dict(start=str(MONDAY), end="2026-12-13"),
            cycle_finished="2026-12-13T16:30:00Z",
            checks_by_day={
                str(MONDAY + timedelta(days=i)): {
                    k: dict(successful_windows=6) for k in bm.audit.HOSTS
                }
                for i in range(7)
            },
            weekly={URL + "one": {}},
            independent={},
        )

    def article(
        self, slug, event, day=7, intake="same_day", period="during", outcome="observed"
    ):
        pub = f"2026-12-{day:02}"
        row = dict(url=URL + slug, published=pub, assessment="report")
        if event:
            row["event"] = event
        self.rows.append(row)
        self.week["independent"][row["url"]] = dict(
            row,
            published=[pub],
            outcome=outcome,
            host="www.straitstimes.com",
            feed_day=intake,
            feed_period=period,
            retrieval="date_match",
        )

    def record(self, at=NOW):
        (self.local / "discovery-sample.json").write_text(json.dumps(self.rows))
        bm.record_searches(self.local, MONDAY, self.status, at)
        self.week["search_receipt"] = bm.receipt_for(self.folder, self.week)
        return bm.measure(self.week)

    def test_screening_time_excludes_missing_and_invalid_clocks(self):
        for slug, seconds in zip(("one", "two", "three"), (20, -1, 40)):
            self.article(slug, "A")
            self.week["independent"][URL + slug]["intake_to_model_seconds"] = seconds
        self.article("four", "B", outcome="filtered")
        m = self.record()
        self.assertEqual(m["intake_to_screen_timed"], 2)
        self.assertEqual(m["intake_to_screen_median_seconds"], 30)
        self.assertEqual(m["pickup_gaps_by_host"], "www.straitstimes.com filtered 1")

    def test_same_day_means_first_sampled_day_and_post_week_does_not_count(self):
        self.article("one", "A", intake="later")
        self.article("two", "A", day=9)
        self.article("three", "B", day=13, intake="later", period="later")
        self.article("four", "C")
        self.article("five", "D", intake=None, period=None, outcome="filtered")
        self.article("six", "D", intake=None, period=None, outcome="unobserved")
        m = self.record()
        self.assertTrue(m["comparable"])
        self.assertEqual(
            (m["reports"], m["already_cited"], m["observed_ever"], m["after_week"]),
            (6, 1, 4, 1),
        )
        self.assertEqual(
            (m["events"], m["events_in_week"], m["events_same_day"]), (4, 2, 1)
        )
        self.assertEqual(
            (m["report_percent"], m["event_percent"], m["same_day_event_percent"]),
            (50, 50, 25),
        )
        self.assertEqual((m["filtered"], m["unobserved"]), (1, 1))
        self.assertEqual(len(m["zero_reports"].split("|")), 5)

    def test_blocked_is_not_a_completed_empty_search(self):
        self.status.update(independent="blocked", ms_news="partial")
        m = self.record()
        self.assertEqual(m["searches_complete"], 4)
        self.assertNotIn("independent", m["zero_reports"])
        self.assertEqual(m["searches_partial"], "ms_news")
        self.assertIn("empty_sample", m["limits"])
        self.assertIn("search_gaps", m["limits"])
        self.assertIsNone(m["event_percent"])

    def test_withhold_rates_when_timing_or_grouping_is_unknown_or_feed_missing(self):
        self.article("legacy", None, intake="unknown", period="unknown")
        self.week["checks_by_day"][str(MONDAY)]["cna_topic"]["successful_windows"] = 5
        m = self.record()
        self.assertEqual((m["windows"], m["publisher_days_full"]), (335, 41))
        self.assertEqual(
            set(m["limits"].split("|")), {"poll_gaps", "ungrouped", "timing_gaps"}
        )
        self.assertIsNone(m["report_percent"])

    def test_receipt_cannot_be_retrofitted_or_changed(self):
        self.article("one", "A")
        with self.assertRaises(ValueError):
            self.record(NOW - timedelta(minutes=11))
        self.assertTrue(self.record()["comparable"])
        self.assertTrue(self.record(NOW + timedelta(minutes=2))["comparable"])
        self.article("extra", "B")
        self.assertIsNone(bm.measure(self.week)["event_percent"])
        with self.assertRaises(ValueError):
            self.record()
        for bad in (
            None,
            {},
            "broken",
            dict(self.week["search_receipt"], searched="bad"),
        ):
            self.assertFalse(
                bm.measure(dict(self.week, search_receipt=bad))["comparable"]
            )

    def test_series_is_rebuilt_from_closures_only(self):
        self.article("one", "X")
        expected = self.record()
        path = self.folder / f"week-{MONDAY}.json"
        path.write_text(json.dumps(self.week))
        frozen = path.read_bytes()
        with self.assertRaises(ValueError):
            self.record()
        self.assertEqual(bm.refresh(self.folder), expected)
        self.assertFalse(
            bm.refresh(self.folder, dict(self.week, provisional=True))["comparable"]
        )
        for name, n in (("benchmark.csv", 1), ("benchmark-preview.csv", 2)):
            out = self.folder / name
            self.assertEqual(out.stat().st_mode & 0o077, 0)
            with out.open() as f:
                rows = list(csv.DictReader(f))
            self.assertEqual(len(rows), n)
            self.assertEqual(rows[-1]["event_percent"], "100.0" if n == 1 else "")
        self.assertEqual(path.read_bytes(), frozen)
