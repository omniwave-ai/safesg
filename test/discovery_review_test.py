"""Offline private discovery checks, including Cloudflare replay after an outage."""
from pathlib import Path
import gzip
import json
import sqlite3
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "collectors"))
import discover
import discovery_review as audit
import early
import verify


NEWS = "https://www.channelnewsasia.com/singapore/story-123"
ALT = "https://mustsharenews.com/other"
SGX = "https://links.sgx.com/1.0.0/corporate-announcements/EXAMPLE"
DAY = "2026-01-02"
AT = DAY + "T01:00:00+00:00"


def uses(url, day=DAY):
    return [({"url": url, "published": day}, {"id": "SG-0001"})]


class DiscoveryReview(unittest.TestCase):
    def setUp(self):
        root = tempfile.TemporaryDirectory()
        self.addCleanup(root.cleanup)
        self.path = Path(root.name)
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        verify.prepare(self.db)

    def test_missing_is_distinct_from_rejection_and_refresh_never_seeds_queue(self):
        other = "https://example.com/story"
        self.db.execute("insert into evidence(url,error) values(?,?)", (ALT, "blocked"))
        grouped = {u: uses(u) for u in [NEWS, ALT, other]}
        self.db.execute("pragma query_only=on")
        with patch.object(audit.direct, "read") as read, patch.object(
            audit.time, "sleep"
        ):
            result = audit.headline_replay(self.db, grouped)
            self.assertEqual(result["cache_gaps"], {ALT: "failed", NEWS: "uncached"})
            read.assert_not_called()
            read.return_value = (
                f'<meta property="article:published_time" content="{AT}">'
                "<h1>Customer records exposed</h1><article>"
                + "Example text. " * 25
                + "</article>"
            )
            result = audit.headline_replay(self.db, grouped, check_missing=1)
            read.assert_called_once_with(NEWS)
            self.assertEqual(result["checks"], {NEWS: "verified"})
            self.assertEqual(
                result["counts"], dict(matched=1, unmatched=0, unavailable=1)
            )
            self.assertNotIn("Example text", json.dumps(result))
            grouped[NEWS] = uses(NEWS, "2025-12-20")
            result = audit.headline_replay(self.db, grouped, check_missing=1)
            self.assertEqual(result["counts"]["unavailable"], 2)
            read.side_effect = TimeoutError()
            result = audit.headline_replay(self.db, grouped, check_missing=1)
            self.assertEqual(result["checks"], {NEWS: "TimeoutError"})
        self.assertEqual(
            self.db.execute("select count(*) from candidates").fetchone()[0], 0
        )

    def test_offline_catch_up_deduplicates_sources_and_preserves_age(self):
        row = dict(url=NEWS, key="cna", fingerprint="2" * 64, seen=100, changed=200)
        batch = dict(
            completed=300,
            checks={k: 200 for k in early.NEWS},
            entries=[row],
            overflow=False,
        )
        self.assertEqual(early.process(self.db, batch, set(), set(), 350)["added"], 1)
        before = self.db.execute("select * from candidates").fetchall()
        (self.path / "status-secrets.json").touch()
        with patch.object(early, "read", side_effect=TimeoutError()):
            self.assertEqual(
                early.sync(self.db, self.path, set(), set()),
                {"unavailable": "TimeoutError"},
            )
        self.assertEqual(before, self.db.execute("select * from candidates").fetchall())
        discover.run(self.db, "cna_topic", f'<a href="{NEWS}">Item</a>', set(), AT)
        batch["entries"].append(dict(row, url=NEWS + "4"))
        for count in (1, 0):
            self.assertEqual(
                early.process(self.db, batch, set(), set(), 360)["added"], count
            )
        self.assertEqual(
            self.db.execute("select * from candidates where url=?", (NEWS,)).fetchall(),
            before,
        )
        self.assertEqual(
            self.db.execute("select count(*) from candidates").fetchone()[0], 2
        )
        self.assertEqual(audit.channels(self.db)[NEWS], {"cna", "cna_topic"})

    def test_week_reconciles_citations_filings_and_screening_without_inventing_times(
        self,
    ):
        for version in ["2026-01-02.1", "2026-01-01.10", "2026-01-01.9"]:
            edition = {
                "release": {"version": version},
                "records": [{"sources": [{"url": NEWS}]}],
            }
            with gzip.open(self.path / (version + ".json.gz"), "wt") as f:
                json.dump({"incidents.json": json.dumps(edition)}, f)
        start = "2026-01-01T16:30:00+00:00"  # 2 Jan in Singapore
        discover.run(self.db, "cna_topic", f'<a href="{NEWS}">Item</a>', set(), start)
        self.db.execute("insert into screenings(url,checked) values(?,?)", (NEWS, AT))
        self.db.execute(
            "insert into candidates values (?,?,?,?)",
            (ALT, "citation", start, "matched"),
        )
        self.db.execute(
            "insert into observations values (?,?,?,?)", ("citation", ALT, ALT, start)
        )
        self.db.execute(
            "insert into observations values (?,?,?,?)", ("cna", ALT, ALT, start)
        )
        self.db.execute(
            "insert into candidates values (?,?,?,?)",
            (NEWS + "5", "cna", start, "excluded"),
        )
        self.db.execute(
            "insert into observations values (?,?,?,?)",
            ("cna", NEWS + "5", NEWS + "5", start),
        )
        self.db.execute("pragma query_only=on")
        result = audit.report(
            self.db,
            {
                "run": {
                    "finished": AT,
                    "checks": {"cna": {"error": None}, "ms_news": {"error": "timeout"}},
                },
                "items": [
                    {"first_seen": start, "disposition": "review"},
                    {"first_seen": "bad", "disposition": "hold"},
                ],
            },
            {
                NEWS: uses(NEWS) * 2,
                ALT: uses(ALT),
                NEWS + "5": uses(NEWS + "5", "2025-12-26"),
            },
            {
                "receipts": [
                    {
                        "subject": "SGX",
                        "outcome": "lead",
                        "published": DAY,
                        "url": SGX,
                        "checked": AT,
                    }
                ]
            },
            self.path,
        )
        self.assertEqual(result["window_sgt"], ["2025-12-27", DAY])
        self.assertEqual(result["metrics"]["failed_checks"], ["ms_news"])
        self.assertEqual(result["metrics"]["oldest_seconds"], {"review": 30600})
        self.assertEqual(result["cited_news_total"], 2)
        self.assertEqual(result["cited_news_seen"], 1)
        self.assertEqual(result["previous_outcomes"], {NEWS + "5": "excluded"})
        rows = result["weekly"]
        self.assertEqual(rows[NEWS]["first_frozen_edition"], "2026-01-01.9")
        self.assertEqual(rows[NEWS]["publication_to_intake_days"], 0)
        self.assertEqual(rows[NEWS]["intake_to_model_seconds"], 30600)
        self.assertNotIn("candidate_first_seen", rows[ALT])
        self.assertEqual(rows[SGX]["first_lead_receipt"], AT)
        self.assertFalse(result["publication_authorised"])
