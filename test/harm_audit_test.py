"""Read-only assessment checks on the four-hour scanner, including quiet runs."""
from hashlib import sha256
import json
from pathlib import Path
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "collectors"))
import discover, health, pipeline, status_sync, verify


class HarmAudit(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        # The scanner checkout has no node_modules.
        shutil.copytree(ROOT / "src", self.root / "src")
        (self.root / "scripts").mkdir()
        for name in ("harm-audit.mjs", "harm-scores.mjs", "harm-release.mjs"):
            shutil.copy(ROOT / "scripts" / name, self.root / "scripts")
        (self.root / "package.json").write_text('{"type":"module"}')
        self.data = self.root / "data"
        (self.data / "incidents").mkdir(parents=True)
        (self.data / "release.json").write_text('{"version":"2026-12-19.9"}')
        self.dataset = {"method": "0.2", "basis_edition": "2026-12-19.9", "records": {}}

    def add(self, key, *groups):
        row = {"id": key, "sources": [{"url": "https://example.org/report"}]}
        path = self.data / "incidents" / (key + ".json")
        path.write_text(json.dumps(row, indent=2))
        if groups:
            self.dataset["records"][key] = {
                "revision": sha256(json.dumps(row, separators=(",", ":")).encode()).hexdigest(),
                "groups": groups,
            }
        return path

    def audit(self):
        (self.data / "harm-scores.json").write_text(json.dumps(self.dataset))

        def snapshot():
            return {p: p.read_bytes() for p in self.data.rglob("*.json")}

        before = snapshot()
        with patch.object(discover, "ROOT", self.root):
            result = pipeline.harm_audit()
        self.assertEqual(snapshot(), before)
        return result

    def test_documented_gaps_are_reviewed_and_counted_separately(self):
        gap = dict(group="Staff", score=None, sources=[0], gap="scope")
        rated = dict(group="Customers", score=80, sources=[0])
        self.add("SG-0001", gap)
        self.add("SG-0002", rated, gap)
        self.add("SG-0003", rated)
        result = self.audit()
        self.assertTrue(result["ok"])
        self.assertEqual(result["pending"], [])
        self.assertEqual((result["checked"], result["reviewed"]), (3, 3))
        self.assertEqual((result["with_score"], result["without_score"], result["partial"]), (2, 1, 1))
        self.assertEqual((result["groups"], result["scored_groups"]), (4, 2))

    def test_new_changed_invalid_and_retired_records_are_all_identified(self):
        group = dict(group="Staff", score=70, sources=[0])
        self.add("SG-0001")
        path = self.add("SG-0002", group)
        record = json.loads(path.read_text())
        record["sources"][0]["url"] += "/correction"
        path.write_text(json.dumps(record))
        self.add("SG-0003", dict(group, score=None))  # missing evidence gap
        self.add("SG-0004", dict(group, sources=[1]))  # non-existent citation
        self.add("SG-0005", group).unlink()
        self.add("SG-0006", group)
        result = self.audit()
        self.assertFalse(result["ok"])
        self.assertEqual(result["pending"], ["SG-0001", "SG-0002"])
        self.assertEqual(result["invalid"], ["SG-0003", "SG-0004"])
        self.assertEqual(result["orphaned"], ["SG-0005"])
        self.assertEqual((result["checked"], result["reviewed"]), (5, 1))
        self.assertIn("npm run review:harm", result["next_step"])

    def test_unexpected_private_fields_and_repeated_references_are_invalid(self):
        group = dict(group="Staff", score=70, sources=[0])
        self.add("SG-0001", dict(group, reason="private"))
        self.add("SG-0002", dict(group, sources=[0, 0]))
        self.assertEqual(self.audit()["invalid"], ["SG-0001", "SG-0002"])

    def test_wrong_edition_cannot_pass_with_matching_revisions(self):
        self.add("SG-0001", dict(group="Staff", score=70, sources=[0]))
        self.dataset["basis_edition"] = "2026-12-19.8"
        self.assertFalse(self.audit()["ok"])


class HarmCycle(unittest.TestCase):
    def test_audit_failure_is_private_and_does_not_hide_a_successful_scan(self):
        db = sqlite3.connect(":memory:")
        self.addCleanup(db.close)
        db.row_factory = sqlite3.Row
        verify.prepare(db)

        def scan(**kwargs):
            db.executemany(
                "INSERT INTO checks VALUES(?,?,?,?,?)",
                [(key, verify.now(), 0, None, None) for key in discover.SOURCES],
            )
            return 0

        with (
            patch.object(discover, "main", side_effect=scan),
            patch.object(pipeline.crosscheck, "sources", return_value={}),
            patch.object(pipeline.audit, "run", return_value={"conflicts": []}),
            patch.object(pipeline, "harm_audit", side_effect=subprocess.TimeoutExpired("private", 20)),
        ):
            report = pipeline.cycle(db, 0, 0)
        self.assertEqual(report["errors"], [])
        self.assertFalse(report["harm_audit"]["ok"])
        self.assertEqual(report["harm_audit"]["error"], "TimeoutExpired")
        self.assertIn("node scripts/harm-audit.mjs", report["harm_audit"]["next_step"])
        self.assertNotIn("private", str(report["harm_audit"]))
        snapshot = health.snapshot(db, report)
        self.assertTrue(snapshot["cycle_ok"])
        self.assertNotIn(b"harm_audit", status_sync.encode(snapshot))
