"""Closed Singapore weeks and private, independent publisher samples."""
from datetime import date
import json
from pathlib import Path
import sqlite3
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "collectors"))
import discover
import discovery_week as week
import early
import verify

MONDAY = "2026-12-13T16:00:00+00:00"
START = date(2026, 12, 7)
END = date(2026, 12, 13)
NEWS = "https://www.channelnewsasia.com/singapore/privacy-123"
ALT = "https://www.straitstimes.com/singapore/secondary"
OUT = "https://mustsharenews.com/other"


def review(now=MONDAY):
    return {"run": {"finished": now, "checks": {}}, "items": []}


def example(url, day="2026-12-10"):
    return {"url": url, "published": day, "assessment": "report"}


def xml(url, headline):
    return f"<rss><channel><item><title>{headline}</title><link>{url}</link></item></channel></rss>"


class CompletedWeek(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.local = Path(tmp.name) / ".local"
        self.folder = self.local / "discovery-weeks"
        self.folder.mkdir(parents=True)
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        verify.prepare(self.db)

    def validate(self, rows, now=MONDAY, start=START, end=END):
        week.save(self.local / "discovery-sample.json", rows)
        return week.validation(
            self.local, self.db, review(now), start, end, {}, self.local / "editions"
        )

    def test_only_completed_sgt_week_and_idempotent_private_output(self):
        with patch.object(week.crosscheck, "sources", return_value={}) as grouped:
            end = week.update(
                self.local, self.db, review("2026-12-13T15:59:59+00:00"), {}
            )
            self.assertEqual((end["start"], end["end"]), ("2026-11-30", "2026-12-06"))
            self.db.execute("pragma query_only=on")
            new = week.update(self.local, self.db, review(), {})
            self.assertEqual((new["start"], new["end"]), ("2026-12-07", "2026-12-13"))
            self.assertEqual(new["coverage"], {"no_history": 42})
            path = self.folder / "week-2026-12-07.json"
            self.assertFalse(json.loads(path.read_text())["publication_authorised"])
            self.assertEqual(path.stat().st_mode & 0o077, 0)
            self.assertEqual(week.update(self.local, self.db, review(), {}), new)
            self.assertEqual(grouped.call_count, 2)

    def test_unattended_scan_preserves_poll_until_independent_searches(self):
        with patch.object(week.crosscheck, "sources", return_value={}):
            sample = {"cna": (MONDAY, {NEWS}, {NEWS})}
            pending = week.update(self.local, self.db, review(), sample, wait_for_searches=True)
            self.assertTrue(pending["awaiting_searches"])
            self.assertIsNone(pending["benchmark"])
            self.assertFalse((self.folder / "week-2026-12-07.json").exists())
            self.assertTrue((self.folder / "poll-2026-12-14.json").exists())
            week.benchmark.record_searches(
                self.local, START, {k: "blocked" for k in week.benchmark.PUBLISHERS},
                week.local_stamp(MONDAY),
            )
            closed = week.update(self.local, self.db, review(), {}, wait_for_searches=True)
            self.assertFalse(closed["benchmark"]["comparable"])
            self.assertTrue((self.folder / "week-2026-12-07.json").exists())

    def test_daily_examples_are_bounded_independent_of_candidate_selection(self):
        prefix = "https://www.channelnewsasia.com/singapore/"
        links = [
            "cna-now-dec-12-live-blog-234",
            "privacy-123",
            "arts-439",
            "bus-237",
            "data-breach-456",
        ]
        rss = (
            "<rss><channel>"
            + "".join(
                f"<item><link>{prefix}{slug}</link><title>News update</title></item>"
                for slug in links
            )
            + "</channel></rss>"
        )
        sample = {}
        discover.run(self.db, "cna", rss, set(), "2026-12-09T16:01:00Z", sample=sample)
        week.observe(self.folder, sample)
        day = json.loads((self.folder / "poll-2026-12-10.json").read_text())
        self.assertEqual(set(day["cna"]["examples"]), {"topic", "control"})
        self.assertEqual(len(day["cna"]["filtered"]), 3)
        self.assertNotIn("live-blog", json.dumps(day))
        self.assertEqual(
            self.db.execute("select count(*) from candidates").fetchone()[0], 1
        )
        data = self.validate([])
        self.assertEqual(len(data["unreviewed_examples"]), 2)
        self.assertEqual(data["summary"]["sample_reports"], {})
        self.assertEqual(data["summary"]["unique_comparison_urls"], 0)

    def test_only_confirmed_filter_exclusion_is_a_rule_miss(self):
        sample = {}
        stamp = "2026-12-10T00:23:00+08:00"
        html = xml(NEWS, "Quarterly briefing")
        discover.run(self.db, "cna", html, set(), stamp, sample=sample)
        week.observe(self.folder, sample)
        week.observe(self.folder, sample)
        data = self.validate(
            [example(NEWS), example(ALT), dict(example(OUT), assessment="context")]
        )
        self.assertEqual(
            data["summary"]["sample_reports"],
            {"filtered": 1, "insufficient_history": 1},
        )
        self.assertEqual(data["independent"][NEWS]["poll_coverage"], "partial")
        self.assertEqual(data["independent"][ALT]["poll_coverage"], "no_history")
        self.assertEqual(data["summary"]["sample_other"], 1)
        self.assertEqual(len(data["unreviewed_examples"]), 1)
        self.assertNotIn("Quarterly briefing", json.dumps(data))
        self.assertEqual(
            self.db.execute("select count(*) from candidates").fetchone()[0], 0
        )
        # Recovery on a second channel preserves the earlier filter evidence.
        discover.run(self.db, "cna_topic", f'<a href="{NEWS}">News</a>', set(), stamp)
        after = self.validate([example(NEWS)])["independent"][NEWS]
        self.assertEqual(after["outcome"], "observed")
        self.assertEqual(after["filtered_on"], [["2026-12-10", "cna"]])
        self.assertNotIn("reviewed_at", after)

    def test_calendar_windows_failed_checks_duplicate_channels_and_late_receipts(self):
        for h in range(0, 24, 4):
            for key in ("cna", "straits_times"):
                self.db.execute(
                    "insert into checks values (?,?,0,null,null)",
                    (key, f"2026-12-10T{h:02}:10:00+08:00"),
                )
        self.db.execute(
            "insert into checks values ('cna_topic','2026-12-10T16:00:00+08:00',null,null,'failed')"
        )
        self.db.execute(
            "insert into checks values ('ms_news','2026-12-10T16:00:00+08:00',null,null,'failed')"
        )
        data = self.validate([example(NEWS), example(ALT), example(OUT)])
        self.assertEqual(data["independent"][OUT]["poll_coverage"], "failed")
        self.assertEqual(data["independent"][OUT]["outcome"], "insufficient_history")
        self.assertEqual(data["independent"][NEWS]["poll_coverage"], "partial")
        self.assertEqual(data["independent"][ALT]["outcome"], "unobserved")
        self.assertEqual(
            data["checks_by_day"]["2026-12-10"]["cna_topic"]["failures"], 1
        )
        preview = self.validate(
            [example(ALT)], "2026-12-10T15:00:00Z", START, date(2026, 12, 10)
        )
        self.assertEqual(preview["independent"][ALT]["poll_coverage"], "day_open")
        self.assertEqual(preview["independent"][ALT]["outcome"], "insufficient_history")
        discover.run(self.db, "cna_topic", f'<a href="{NEWS}">News</a>', set(), MONDAY)
        discover.run(self.db, "cna", xml(NEWS, "Data breach"), set(), MONDAY)
        sample = dict(example(NEWS), reviewed_at=MONDAY, decision="hold")
        week.save(self.local / "discovery-sample.json", [sample])
        grouped = {NEWS: [(example(NEWS), {"id": "SG-0001"})] * 2}
        data = week.validation(
            self.local, self.db, review(), START, END, grouped, self.local / "editions"
        )
        self.assertEqual(data["summary"]["unique_comparison_urls"], 1)
        self.assertEqual(data["summary"]["shared_urls"], 1)
        self.assertEqual(data["summary"]["multiple_channels"], 1)
        self.assertEqual(data["independent"][NEWS]["intake_period"], "later")
        self.assertEqual(data["independent"][NEWS]["reviewed_at"], MONDAY)

    def test_reports_retrieval_and_events_use_distinct_denominators(self):
        stamp = "2026-12-10T07:00:00Z"
        discover.run(self.db, "cna", xml(NEWS, "Data breach"), set(), stamp)
        self.db.executemany(
            "insert into evidence(url,checked,published,digest,error) values(?,?,?,?,?)",
            [
                (NEWS, stamp, "2026-12-10", "hash", None),
                (ALT, stamp, "2026-12-10", None, "403"),
                (OUT, stamp, "2026-12-09", "hash", None),
            ],
        )
        rows = [
            dict(example(NEWS), event="A"),
            dict(example(ALT), event="A"),
            dict(example(OUT), event="B"),
            example(NEWS + "4"),
        ]
        data = self.validate(rows)
        self.assertEqual(
            data["summary"]["sample_events"],
            dict(
                ungrouped_reports=1,
                total=2,
                observed=1,
                observed_in_period=1,
                multiple_hosts=1,
            ),
        )
        self.assertEqual(
            data["summary"]["sample_feed_day"], {"same_day": 1, "no_feed_receipt": 3}
        )
        self.assertEqual(
            data["summary"]["sample_retrieval"],
            dict(date_match=1, failed=1, date_conflict=1, no_receipt=1),
        )
        self.assertNotIn("decision", data["independent"][NEWS])

    def test_earliest_feed_receipt_survives_imports_replays_and_later_polls(self):
        self.db.execute(
            "insert into candidates values (?,?,?,?)",
            (NEWS, "citation", "2026-12-09T03:00:00Z", "matched"),
        )
        for stamp in ("2026-12-10T19:00:00Z", MONDAY):
            discover.run(self.db, "cna", xml(NEWS, "Data breach"), {NEWS}, stamp)
        rows = [dict(example(NEWS), event="A")]
        result = self.validate(rows)["independent"][NEWS]
        self.assertNotIn("candidate_first_seen", result)
        self.assertEqual(result["feed_day"], "later")
        self.assertEqual(result["intake_period"], "unknown")
        seen = int(week.local_stamp("2026-12-10T15:30:00Z").timestamp() * 1000)
        item = dict(
            url=NEWS, key="cna", fingerprint="7" * 64, seen=seen, changed=seen + 3000
        )
        batch = dict(
            entries=[item],
            completed=seen + 4000,
            checks={k: 200 for k in early.NEWS},
            overflow=False,
        )
        for _ in range(2):
            self.assertEqual(
                early.process(self.db, batch, {NEWS}, set(), seen + 5000)["added"], 0
            )
        result = self.validate(rows)["independent"][NEWS]
        self.assertEqual(result["feed_day"], "same_day")
        self.assertNotIn("candidate_first_seen", result)
        self.assertEqual(
            self.db.execute("select source from candidates").fetchall(), [("citation",)]
        )

    def test_preview_reads_legacy_database_and_leaves_week_open(self):
        self.db.execute("drop table news_receipts")
        self.db.commit()
        dest = sqlite3.connect(self.local / "discovery.sqlite")
        self.db.backup(dest)
        dest.close()
        (self.local / "cycle.lock").touch()
        week.save(self.local / "review.json", review("2026-12-10T17:00:00Z"))
        week.save(self.local / "discovery-sample.json", [example(NEWS)])
        with patch.object(week.crosscheck, "sources", return_value={}):
            result = week.preview(self.local)
        self.assertTrue(result["provisional"])
        self.assertEqual(result["window_sgt"], ["2026-12-07", "2026-12-11"])
        self.assertFalse(result["publication_authorised"])
        self.assertEqual(list(self.folder.iterdir()), [])

    def test_independent_sample_rejects_duplicate_unsupported_and_unearned_decision(
        self,
    ):
        for rows in (
            [example(NEWS), example(NEWS + "/")],
            [example("https://example.com/news")],
            [dict(example(NEWS), reviewed_at=MONDAY)],
            [dict(example(NEWS), decision="include")],
            [dict(example(NEWS), event="A B")],
            [dict(example(NEWS), event="A", assessment="context")],
            [
                dict(
                    example(NEWS),
                    decision="include",
                    reviewed_at="2026-12-15T12:00:00Z",
                )
            ],
        ):
            with self.assertRaises(ValueError):
                self.validate(rows)
