"""A late wake catches up once. A delivery retry never runs discovery again."""
import sys
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "collectors"))
import scheduled as job


class Schedule(unittest.TestCase):
    def test_slot_boundaries(self):
        for value, expected in [
            ("2026-12-18T01:59:59+08:00", "2026-12-17T22:00:00+08:00"),
            ("2026-12-18T06:00:00+00:00", "2026-12-18T14:00:00+08:00"),
            ("2026-12-18T15:55:18+08:00", "2026-12-18T14:00:00+08:00"),
            ("2026-12-18T18:00:00+08:00", "2026-12-18T18:00:00+08:00"),
        ]:
            self.assertEqual(job.slot(datetime.fromisoformat(value)).isoformat(), expected)

    def test_single_scan_and_retry(self):
        with tempfile.TemporaryDirectory() as temp:
            local = Path(temp)
            now = datetime(2026, 12, 18, 6, 1, tzinfo=timezone.utc)
            stamp = now.isoformat()
            commands = []

            def execute(script, *args):
                commands.append(script)
                if script == "pipeline.py":
                    self.assertIn("--wait-for-searches", args)
                    job.write(local / "review.json", {"run": {"started":stamp, "finished":stamp}})
                    job.write(local / "health.json", {"completed":stamp})
                    return 1
                job.write(local / "status-receipt.json", {"completed":stamp, "result":"duplicate"})
                return 0

            self.assertEqual(job.run(local, now, execute), 1)
            self.assertEqual(job.run(local, now, execute), 0)
            self.assertEqual(job.run(local, now, execute), 0)
            self.assertEqual(commands, ["pipeline.py", "status_sync.py"])
            self.assertEqual(len(list((local / "scanner-cycles").glob("*.json"))), 1)
            job.write(local / "health.json", {"completed":"different"})
            self.assertEqual(job.run(local, now, execute), 1)
            self.assertEqual(len(commands), 2)
