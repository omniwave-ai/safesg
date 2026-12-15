"""Offline checks for source-bound impact triage and the editorial handoff."""
import json
from pathlib import Path
import sqlite3
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "collectors"))
import impact
import verify
import pipeline
import discover

URL = discover.SOURCES["pdpc"] + "/impact-test"
DAY = "2026-03-02"
SCALE = "about 340,000 diners and 74 merchant accounts"
LIMIT = "No evidence of further access was found."
TEXT = "The incident involved " + SCALE + ". " + LIMIT


class ImpactTriage(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.db.row_factory = sqlite3.Row
        verify.prepare(self.db)
        self.db.execute(
            "insert into candidates values (?,?,?,?)", (URL, "pdpc", DAY, "review")
        )
        verify.save(self.db, URL, DAY, "Sample disclosure", TEXT)

    def result(self, items):
        return {
            "items": [
                dict(
                    id=i["id"],
                    classification="exposure",
                    evidence=LIMIT,
                    claims=[
                        dict(kind="scale", passage=SCALE),
                        dict(kind="uncertainty", passage=LIMIT),
                    ],
                )
                for i in items
            ]
        }

    def test_extract_and_reuse(self):
        self.assertEqual(verify.screen(self.db, 1, self.result, include_impact=True), 1)
        entry = pipeline.export(self.db)[0]["impact_review"]
        self.assertEqual(
            entry["count_candidates"], ["about 340,000 diners", "74 merchant accounts"]
        )
        self.assertIn("Keep original units", entry["checks"])
        self.assertIn("Check uncertainty or negation", entry["checks"])
        self.assertNotIn(LIMIT, json.dumps(entry))
        offsets = self.db.execute("select claims from impact_screenings").fetchone()[0]
        self.assertNotIn(SCALE, offsets)
        self.assertEqual(
            verify.screen(self.db, 1, lambda _: self.fail(), include_impact=True), 0
        )
        verify.save(
            self.db, URL, DAY, "Sample disclosure", TEXT + " The count has changed."
        )
        self.assertIsNone(pipeline.export(self.db)[0]["impact_review"])
        self.assertEqual(
            len(list(verify.pending_review(self.db, include_impact=True))), 1
        )

    def test_reject_unsupported_and_duplicates_atomically(self):
        for field in [
            dict(kind="scale", passage=SCALE),
            dict(kind="supplier", passage="an invented company name"),
            dict(kind="exposure", passage=LIMIT, rating="Low"),
        ]:

            def invalid(items):
                response = self.result(items)
                response["items"][0]["claims"].append(field)
                return response

            with self.assertRaises(ValueError):
                verify.screen(self.db, 1, invalid, include_impact=True)
        for table in ("screenings", "impact_screenings"):
            self.assertEqual(
                self.db.execute("select count(*) from " + table).fetchone()[0], 0
            )
        for text in ("Contact person@example.org now", "Identifier S1234567A appeared"):
            with self.assertRaises(ValueError):
                impact.grounded(
                    [dict(kind="sensitivity", passage=text)], text, "exposure"
                )
        with self.assertRaises(ValueError):
            impact.grounded([dict(kind="scale", passage=SCALE)], TEXT, "other")

    def test_open_legacy_leads_get_one_upgrade(self):
        def legacy(items):
            response = self.result(items)
            del response["items"][0]["claims"]
            return response

        verify.screen(self.db, 1, legacy)
        self.db.execute("update candidates set disposition='indexed'")
        self.assertEqual(verify.screen(self.db, 1, self.result, include_impact=True), 0)
        self.db.execute("update candidates set disposition='review'")
        self.assertEqual(verify.screen(self.db, 1, self.result, include_impact=True), 1)
        self.assertEqual(verify.screen(self.db, 1, self.result, include_impact=True), 0)
        with patch.object(impact, "INSTRUCTION", impact.INSTRUCTION + " Updated."):
            self.assertIsNone(pipeline.export(self.db)[0]["impact_review"])
            self.assertEqual(
                len(list(verify.pending_review(self.db, include_impact=True))), 1
            )

    def test_report_bounds_and_source_alerts(self):
        self.assertEqual(
            impact.count_phrases("Up to 1.7 million passengers in 2026."),
            ["Up to 1.7 million passengers"],
        )
        self.assertIn(
            "Verify count bounds", impact.review_flags({"scale": "at least 500 people"})
        )
        file = next((discover.ROOT / "data/incidents").glob("*.json"))
        record = json.loads(file.read_text())
        report, rows = impact.audit(
            {"articles": [dict(url=record["sources"][0]["url"], status="unavailable")]}
        )
        self.assertEqual(report["checked"], len(rows))
        self.assertFalse(report["failed"])
        self.assertGreaterEqual(report["source_alerts"], 1)
        self.assertTrue(rows[0]["priority"].startswith("Recheck source"))
