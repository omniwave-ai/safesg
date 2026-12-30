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
            ("2026-12-18T01:59:59+08:00", "2026-12-18T00:00:00+08:00"),
            ("2026-12-18T06:00:00+00:00", "2026-12-18T14:00:00+08:00"),
            ("2026-12-18T15:55:18+08:00", "2026-12-18T14:00:00+08:00"),
            ("2026-12-18T18:00:00+08:00", "2026-12-18T18:00:00+08:00"),
        ]:
            self.assertEqual(job.slot(datetime.fromisoformat(value)).isoformat(), expected)

    def test_quarter_hour_ticks_run_once_per_even_hour_in_singapore(self):
        self.assertEqual(job.INTERVAL_HOURS, 2)
        with tempfile.TemporaryDirectory() as temp:
            local = Path(temp)
            calls = []

            def execute(script, *args):
                self.assertEqual(script, "pipeline.py")
                calls.append(now.hour)
                stamp = now.isoformat()
                job.write(local / "review.json", {"run": {"started": stamp, "finished": stamp}})
                job.write(local / "health.json", {"completed": stamp})
                job.write(local / "status-receipt.json", {"completed": stamp, "result": "stored"})
                return 0

            for hour in range(24):
                for minute in (0, 15, 30, 45):
                    now = datetime(2026, 12, 29, hour, minute, tzinfo=job.SGT)
                    self.assertEqual(job.run(local, now, execute), 0)
            self.assertEqual(calls, list(range(0, 24, 2)))
            now = datetime(2026, 12, 30, 0, 15, tzinfo=job.SGT)
            self.assertEqual(job.run(local, now, execute), 0)
            self.assertEqual(calls[-1], 0)
            self.assertEqual(len(calls), 13)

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

    def test_manual_retry_requires_exact_incomplete_receipt_and_a_new_scan(self):
        with tempfile.TemporaryDirectory() as temp:
            local = Path(temp)
            now = datetime.fromisoformat("2026-12-20T07:30:00+00:00")
            prior = "2026-12-20T06:00:42+00:00"
            calls = []

            def report(stamp, ok):
                job.write(local / "review.json", {"run": {"started": stamp, "finished": stamp}})
                job.write(local / "health.json", {"completed": stamp, "cycle_ok": ok})
                job.write(local / "status-receipt.json", {"completed": stamp, "result": "stored"})

            def execute(script, *args):
                calls.append(script)
                report(now.isoformat(), True)
                return 0

            report(prior, False)
            self.assertEqual(job.run(local, now, execute), 0)
            self.assertEqual(job.run(local, now, execute, retry_incomplete="wrong"), 1)
            self.assertEqual(job.run(local, now, lambda *a: 1, retry_incomplete=prior), 1)
            self.assertFalse((local / "scheduler.json").exists())
            self.assertEqual(job.run(local, now, execute, retry_incomplete=prior), 0)
            self.assertEqual(job.run(local, now, execute, retry_incomplete=prior), 1)
            self.assertEqual(job.run(local, now, execute, retry_incomplete=now.isoformat()), 1)
            self.assertEqual(job.run(local, now, execute), 0)
            self.assertEqual(calls, ["pipeline.py"])
            self.assertEqual(job.read(local / "scheduler.json")["finished"], now.isoformat())
            self.assertEqual(job.step(local, datetime.fromisoformat("2026-12-20T08:00:00+00:00")), "scan")

class UnavailableSources(unittest.TestCase):
    def test_one_automatic_retry_per_slot_after_signed_source_failure(self):
        with tempfile.TemporaryDirectory() as tmp:
            local = Path(tmp)
            calls = []
            def execute(script, *args):
                calls.append(script)
                stamp = now.isoformat()
                job.write(local/'review.json', {'run': {'started': stamp, 'finished': stamp,
                                                       'errors': ['failed']}})
                job.write(local/'health.json', {'completed': stamp, 'cycle_ok': False,
                                               'checks': [{'ok': False}]})
                job.write(local/'status-receipt.json', {'completed': stamp, 'result':'stored'})
                return 1
            for minute in (0, 5, 15, 30, 45):
                now = datetime(2026,12,30,10,minute,tzinfo=job.SGT)
                job.run(local, now, execute)
            self.assertEqual(calls,['pipeline.py','pipeline.py'])
            self.assertEqual(len(list((local/'scanner-cycles').glob('*.json'))),2)
