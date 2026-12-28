"""Offline fixtures for discovery, publication reconciliation and Codex guardrails."""
import json
import sqlite3
import sys
import unittest
from unittest.mock import patch
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "collectors"))
import audit
import discover
import verify
import pipeline

SUMMARY = "An acknowledged disclosure involved records of customers in Singapore. The date of access is unknown."
URL = discover.SOURCES["pdpc"] + "/test-case"
DATE = "2024-06-07"


class TestTriage(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.row_factory = sqlite3.Row
        verify.prepare(self.db)
        self.db.execute(
            "INSERT INTO candidates VALUES(?,?,?,?)", (URL, "pdpc", DATE, "review")
        )
        verify.save(
            self.db, URL, DATE, "Breach of Protection Obligation by Test", SUMMARY
        )

    def tearDown(self):
        self.db.close()

    def test_page_fixture(self):
        blob = json.dumps(
            {"data": {"content": "<p>" + SUMMARY + "</p>"}}, separators=(",", ":")
        )
        body = (
            '<h1>Example</h1><span class="page-banner__date">Published on 07 Jun 2024</span>'
            "<script>self.__next_f.push(" + json.dumps([1, blob]) + ")</script>"
        )
        self.assertEqual(verify.parse(body), (DATE, "Example", SUMMARY))
        with self.assertRaises(ValueError):
            verify.parse("<h1>Maintenance</h1>")

    def test_link_discovery(self):
        value = discover.PDPC_PATH + "/test-case"
        listing = json.dumps(json.dumps({"url": value}))
        self.assertEqual(discover.extract("pdpc", listing), {URL})
        self.assertEqual(
            discover.run(self.db, "pdpc", listing, set(), DATE)["new_links"], 0
        )
        with self.assertRaises(ValueError):
            discover.extract("pdpc", "changed page")
        with self.assertRaises(ValueError):
            verify.StopRedirect().redirect_request(None)

    def test_bounded(self):
        self.assertTrue(verify.allowed(URL))
        for url in (
            "http://www.pdpc.gov.sg" + verify.PREFIX + "x",
            URL + "?next=1",
            URL + "#x",
            URL + "/other",
            URL.replace("gov.sg", "gov.sg.example.org"),
            URL.replace("www.", "user@www."),
            "https://www.pdpc.gov.sg/assets/id",
            URL + "/../file",
        ):
            self.assertFalse(verify.allowed(url))
        self.db.execute(
            "INSERT INTO candidates VALUES('https://example.org/articles','untrusted','today','review')"
        )
        with patch.object(
            verify, "get", side_effect=AssertionError("unexpected fetch")
        ):
            self.assertEqual(verify.collect(self.db, 12)["fetched"], 0)

    def test_batch_is_atomic(self):
        item = {
            "id": 1,
            "classification": "exposure",
            "evidence": "An acknowledged disclosure",
        }
        for result in (
            [],
            [item, item],
            [dict(item, id=2)],
            [dict(item, id=True)],
            [dict(item, classification="verified")],
            [dict(item, evidence="an invented sentence")],
            [dict(item, command="anything")],
        ):
            with self.assertRaises(ValueError):
                verify.screen(self.db, 1, lambda inputs: {"items": result})
            self.assertEqual(
                self.db.execute("SELECT COUNT(*) FROM screenings").fetchone()[0], 0
            )

    def test_quote_retry_bounded_and_validated(self):
        row = dict(id=1, classification="exposure", claims=[])
        bad = {"items": [dict(row, evidence="Unsupported sample quote")]}
        valid = {"items": [dict(row, evidence="An acknowledged disclosure")]}
        with patch.object(verify, "classify", side_effect=[bad, bad]) as model:
            with self.assertRaises(verify.UngroundedQuote):
                verify.screen(self.db, 1, include_impact=True)
            self.assertEqual(model.call_count, 2)
            for table in ("screenings", "impact_screenings"):
                self.assertEqual(self.db.execute(f"select count(*) from {table}").fetchone()[0], 0)
        with patch.object(verify, "classify", side_effect=[bad, valid]) as model:
            self.assertEqual(verify.screen(self.db, 1, include_impact=True), 1)
            self.assertEqual(model.call_count, 2)
            self.assertNotIn("Unsupported sample quote", model.call_args.args[1])
            self.assertEqual(verify.screen(self.db, 1, include_impact=True), 0)

    def test_incident_review_is_independent_of_pdpa_finding(self):
        verify.save(
            self.db, URL, DATE, "No Breach of Protection Obligation by Test", SUMMARY
        )
        verify.screen(
            self.db,
            1,
            lambda inputs: {
                "items": [
                    dict(
                        id=1,
                        classification="exposure",
                        evidence="An acknowledged disclosure",
                    )
                ]
            },
        )
        row = pipeline.export(self.db)[0]
        self.assertEqual(row["publication_type"], "No breach found by PDPC")
        self.assertEqual(row["next_step"], "Check possible incident")
        for label, step in [("possible", "Review for Reported"), ("unclear", "Read full decision"), ("other", "Check regulatory context")]:
            self.db.execute("UPDATE screenings SET classification=?", (label,))
            self.assertEqual(pipeline.export(self.db)[0]["next_step"], step)
        self.assertEqual(pipeline.spreadsheet_text(" =SUM(1)"), "' =SUM(1)")

    def test_replay_and_invalidation(self):
        def model(inputs):
            self.assertEqual(len(inputs), 1)
            self.assertEqual(set(inputs[0]), {"id", "text"})
            return {
                "items": [
                    {
                        "id": inputs[0]["id"],
                        "classification": "exposure",
                        "evidence": "An acknowledged disclosure",
                    }
                ]
            }

        self.assertEqual(verify.screen(self.db, 1, model), 1)
        self.assertEqual(verify.screen(self.db, 1, model), 0)
        report = pipeline.export(self.db)[0]
        self.assertNotIn("excerpt", report)
        self.assertEqual(report["triage"], "exposure")
        self.assertEqual(report["disposition"], "review")
        verify.save(
            self.db, URL, DATE, "Test", SUMMARY + " Additional facts published."
        )
        self.assertIsNone(pipeline.export(self.db)[0]["triage"])
        self.assertEqual(verify.screen(self.db, 1, model), 1)

    def test_reconcile_missing_mismatched_and_aliased(self):
        entry = {"url": URL, "published": DATE, "type": "Decision"}
        for key in ("published", "type"):
            self.assertTrue(
                audit.reconcile(self.db, [{**entry, key: "wrong"}], [], {})["conflicts"]
            )
        alias = {"url": URL + "-alias", "published": DATE, "type": "Decision"}
        self.assertTrue(audit.reconcile(self.db, [alias], [], {})["unavailable"])
        self.assertFalse(
            audit.reconcile(self.db, [alias], [], {alias["url"]: URL})["conflicts"]
        )
        verify.save(
            self.db, URL, DATE, "No Breach of Protection Obligation by Test", SUMMARY
        )
        rows = [{"id": "test", "regulatory": {"publication_url": URL}}]
        self.assertTrue(audit.reconcile(self.db, [entry], rows, {})["conflicts"])
        entry["type"] = "No breach found by PDPC"
        self.assertFalse(audit.reconcile(self.db, [entry], rows, {})["conflicts"])

    def test_offline_failure_does_not_change_register(self):
        with patch.object(discover, "main", return_value=1), patch.object(
            audit, "run", return_value={"conflicts": []}
        ), patch.object(verify, "screen", side_effect=RuntimeError("offline")):
            result = pipeline.cycle(self.db, 0, 1)
            self.assertEqual(len(result["errors"]), 2)
            self.assertEqual(result["candidates_by_status"], {"review": 1})


if __name__ == "__main__":
    unittest.main()
