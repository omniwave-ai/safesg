from pathlib import Path
import sys
import unittest
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "collectors"))
from reassessment import queue, signals


class Reassessment(unittest.TestCase):
    url = "https://example.org/report"
    records = [dict(id=k, sources=[dict(url="https://example.org/report/")]) for k in ("A", "B")]
    item = dict(url="https://example.org/new", possible_ids="A A C", disposition="review",
                digest="v1", source_class="regulator")

    def test_revision_keeps_each_version_and_event(self):
        changes = [dict(url=self.url, observed=v) for v in ("1", "2", "2")]
        rows = queue(self.records, changes, [dict(self.item, url=self.url)])
        self.assertEqual([(r["id"], r["version"]) for r in rows],
                         [("A","1"), ("A","2"), ("B","1"), ("B","2")])
        self.assertEqual(queue(self.records, [], [dict(self.item, url=self.url)]), [])

    def test_new_decision_requires_identity_check(self):
        rows = queue(self.records, [], [self.item, self.item])
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["review"], "Verify event identity")
        self.assertEqual(rows[0]["checks"], ["regulatory finding"])
        for changes in [dict(error="unavailable"),dict(disposition="indexed"),
                        dict(digest=None),dict(possible_ids="")]:
            self.assertFalse(queue(self.records, [], [dict(self.item, **changes)]))

    def test_negation_is_a_prompt_only(self):
        labels = signals("No fraud or stolen passwords. Backups restored for 200 users.")
        self.assertEqual(labels, ["details","disruption","exposure","misuse","scope"])
        row = dict(self.item, source_class="primary", assessment_signals=labels,
                   excerpt="private", impact_review=dict(fields=["consequence"]))
        tasks = queue(self.records, [], [row])
        self.assertIn("consequences", tasks[0]["checks"])
        self.assertNotIn("private", str(tasks))
        self.assertNotIn("score", tasks[0])

    def test_follow_up_fields_and_access(self):
        self.assertEqual(signals("Supporting documents were viewed"), ["details", "exposure"])
        self.assertEqual(signals("No exam results were accessed"), ["details", "exposure"])

    def test_only_matching_receipts_supply_dates(self):
        import sqlite3
        import json
        from reassessment import attach_review_dates
        db = sqlite3.connect(":memory:")
        tasks = queue(self.records, [dict(url=self.url, observed="v1")], [])
        attach_review_dates(db, tasks)
        self.assertTrue(all("lastSourceReview" not in t for t in tasks))
        db.execute("CREATE TABLE revision_reviews(url, decision)")
        for date in ["2026-12-02", "2026-12-01"]:
            receipt = json.dumps(dict(at=date, review=dict(reasons={"A":"reviewed"})))
            db.execute("INSERT INTO revision_reviews VALUES(?,?)", (self.url, receipt))
        attach_review_dates(db, tasks)
        self.assertEqual(tasks[0]["lastSourceReview"], "2026-12-02")
        self.assertNotIn("lastSourceReview", tasks[1])
        db.close()
