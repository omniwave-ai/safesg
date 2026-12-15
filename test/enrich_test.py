"""Offline checks for private, original-source screening."""
from pathlib import Path
import json
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "collectors"))
import enrich


class EvidenceReview(unittest.TestCase):
    def setUp(self):
        url = "https://example.org/statement"
        self.record = dict(
            id="SG-1234",
            organisation="Test",
            title="Test incident",
            sources=[dict(url=url)],
        )
        raw = "Contact details of 32 employees were disclosed. Please contact fake@example.org for assistance."
        self.doc = dict(
            url=url,
            asset=url,
            kind="Organisation notice",
            text=raw,
            text_hash=enrich.digest(raw),
        )
        self.prepared = enrich.prepare(self.record, [self.doc])
        self.answer = dict(
            id="SG-1234",
            effect="disclosed",
            population="exact",
            fields=["contact"],
            certainty="established",
            effect_ref=1,
            fields_ref=1,
            count_ref=1,
        )

    def test_accepts_only_listed_intact_evidence(self):
        for docs in (
            [],
            [dict(self.doc, url="https://example.org/unrelated")],
            [dict(self.doc, text="altered")],
        ):
            with self.assertRaises(ValueError):
                enrich.prepare(self.record, docs)
        self.record["sources"][0]["role"] = "Listing metadata"
        with self.assertRaises(ValueError):
            enrich.prepare(self.record, [self.doc])

    def test_private_result_retains_pointers_and_no_body(self):
        def reviewer(payload, *args):
            self.assertNotIn("fake@example.org", json.dumps(payload))
            return dict(items=[self.answer])

        with tempfile.TemporaryDirectory() as tmp:
            self.assertEqual(enrich.run([self.prepared], Path(tmp), reviewer), 1)
            saved = json.loads((Path(tmp) / "SG-1234.json").read_text())
            self.assertEqual(saved["fingerprint"], self.prepared[2])
            self.assertEqual(saved["count_ref"], self.prepared[1][0])
            self.assertNotIn("32 employees", json.dumps(saved))
            self.assertEqual(
                self.doc["text"][
                    saved["count_ref"]["start"] : saved["count_ref"]["end"]
                ],
                self.doc["text"],
            )

    def test_bad_batch_cannot_write_partial_results(self):
        with tempfile.TemporaryDirectory() as tmp:
            for items in [
                [],
                [self.answer, self.answer],
                [dict(self.answer, effect_ref=True)],
                [dict(self.answer, count_ref=55)],
                [dict(self.answer, fields=["fiction"])],
            ]:
                with self.assertRaises(ValueError):
                    enrich.run(
                        [self.prepared], Path(tmp), lambda *args: dict(items=items)
                    )
                self.assertEqual(list(Path(tmp).iterdir()), [])

    def test_no_passage_no_claim(self):
        answer = dict(self.answer, effect_ref=0, count_ref=0, fields_ref=0)
        out = enrich.validate([self.prepared], dict(items=[answer]))["SG-1234"]
        self.assertEqual(
            (out["effect"], out["fields"], out["certainty"], out["population"]),
            ("unclear", [], "unknown", "absent"),
        )
