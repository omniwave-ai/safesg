"""Offline checks on the only path from the scanner to public status."""
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root / "collectors"))
import status_sync


class StatusDelivery(unittest.TestCase):
    def setUp(self):
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        self.local = Path(d.name)
        self.cfg = self.local / "status-secrets.json"
        self.receipt = self.local / "status-receipt.json"
        self.data = json.loads((root / "data/health.json").read_text())
        self.data["candidate"] = self.data["checks"][0]["error"] = "unreviewed"

    def enable(self):
        self.cfg.write_text(json.dumps({"SCAN_SIGNING_KEY": "fixture-" * 6}))
        self.cfg.chmod(0o600)

    def test_only_public_results_on_wire(self):
        body = status_sync.encode(self.data)
        self.assertLess(len(body), 4096)
        for k in [b"unreviewed", b"citations", b"candidate", b"error"]:
            self.assertNotIn(k, body)
        _, ok, rows = json.loads(body)
        self.assertIs(ok, self.data["cycle_ok"])
        self.assertEqual(set(rows), set(status_sync.health.LABELS.values()))
        self.data["checks"][0]["source"] = "unreviewed"
        with self.assertRaises(ValueError):
            status_sync.encode(self.data)

    @patch("status_sync.send")
    def test_off_by_default_and_rejects_unsafe_permissions(self, send):
        self.assertEqual(status_sync.sync(self.local, self.data), "disabled")
        self.assertFalse(self.receipt.exists())
        self.enable()
        self.cfg.chmod(0o644)
        self.assertEqual(status_sync.sync(self.local, self.data), "failed")
        send.assert_not_called()

    @patch("status_sync.time.sleep")
    @patch("status_sync.send")
    def test_retry_receipt_is_bound_to_completion(self, send, sleep):
        self.enable()
        done = self.data["completed"]
        send.side_effect = [TimeoutError(), {"result": "duplicate", "completed": done}]
        self.assertEqual(status_sync.sync(self.local, self.data), "duplicate")
        self.assertEqual(send.call_count, 2)
        self.assertEqual(send.call_args_list[0], send.call_args_list[1])
        self.assertEqual(json.loads(self.receipt.read_text()), {"completed": done, "result": "duplicate"})
        send.side_effect = [{"result": "stored", "completed": "2000-01-01T00:00:00Z"}]
        self.assertEqual(status_sync.sync(self.local, self.data), "failed")

    @patch("status_sync.send")
    def test_rejection_does_not_resend_or_leak(self, send):
        self.enable()
        send.side_effect = HTTPError("https://example.org", 409, "unreviewed", {}, None)
        self.assertEqual(status_sync.sync(self.local, self.data), "failed")
        self.assertEqual(send.call_count, 1)
        log = self.receipt.read_text()
        self.assertNotIn("unreviewed", log)
        self.assertNotIn("fixture-", log)
        self.assertEqual(json.loads(log)["http"], 409)
