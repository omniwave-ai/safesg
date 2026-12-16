import sqlite3
import sys
from pathlib import Path
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "collectors"))
import discover
import early


class EarlyTest(unittest.TestCase):
    def test_reconcile_idempotent_new_known_and_changed(self):
        db = sqlite3.connect(":memory:")
        self.addCleanup(db.close)
        discover.init(db)
        url = "https://www.channelnewsasia.com/singapore/test-data-breach-123"
        item = dict(url=url, key="cna", fingerprint="2" * 64, seen=100, changed=200)
        batch = dict(
            completed=300,
            checks={k: 200 for k in early.NEWS},
            entries=[item, dict(item, url=url + "4"), dict(item, key="business_times")],
            overflow=False,
        )

        def run():
            return early.process(db, batch, {url + "4"}, set(), 400)

        self.assertEqual(run()["added"], 1)
        self.assertEqual(run()["added"], 0)
        self.assertEqual(run()["rejected"], 1)
        item.update(fingerprint="3" * 64, changed=300)
        self.assertEqual(run()["changed"], [url])
        self.assertEqual(run()["changed"], [])
        self.assertEqual(
            db.execute("select disposition from candidates").fetchall(), [("review",)]
        )
        self.assertEqual(db.execute("select count(*) from checks").fetchone()[0], 0)
        self.assertTrue(
            early.process(db, batch, {url + "4"}, set(), 2200000)["delayed"]
        )
        with self.assertRaises(ValueError):
            early.process(db, None, set(), set(), 400)
