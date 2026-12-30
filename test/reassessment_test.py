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
