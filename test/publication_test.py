import hashlib
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import Mock, patch
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "collectors"))
import publication as pub


class PublicationTests(unittest.TestCase):
    def test_content_gate_never_runs_navigation_and_propagates_failures(self):
        with patch.object(pub, 'check_exports') as check:
            run = Mock()
            pub.content_checks(run, 'dist', '1')
            self.assertEqual([x.args for x in run.call_args_list],
                             [('npm', 'test'), ('node', 'scripts/search-check.mjs')])
            check.assert_called_once_with('dist', '1')
            run.side_effect = RuntimeError('bad evidence')
            with self.assertRaisesRegex(RuntimeError, 'bad evidence'):
                pub.content_checks(run, 'dist', '1')
            self.assertEqual(run.call_count, 3)

    def test_only_data_files_enter_automated_editions(self):
        files = {"data/release.json", "data/editions/e.json.gz",
                 "data/assessment-editions/e.json.gz", "data/incidents/SG-1234.json"}
        pub.validate_files(files, "e", ["SG-1234"])
        for path in ("src/style.css", "src/scanner.js", "package.json",
                     "test/verified-counts.test.mjs", "data/incidents/SG-9999.json"):
            with self.assertRaises(ValueError):
                pub.validate_files(files | {path}, "e", ["SG-1234"])

    def test_timeout_retry_is_bounded_and_assertions_are_not_retried(self):
        run = Mock(side_effect=[(1, 'Timeout 3500ms exceeded'), (0, ''),
                                (1, 'AssertionError'), (1, 'TimeoutError'),
                                (1, 'TimeoutError'), (0, '')])
        save = Mock()
        self.assertEqual(pub.browser_checks(run, save), ['check:hosted', 'check:mobile'])
        self.assertEqual([c.args[0] for c in run.call_args_list],
                         ['check','check','check:hosted','check:mobile','check:mobile','check:ticker'])
        self.assertEqual(save.call_count, 6)

    def test_stale_api_bad_checksum_and_duplicate_records_stop_release(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            def put(name, value):
                path = root / name
                path.parent.mkdir(exist_ok=True, parents=True)
                path.write_text(json.dumps(value))
                return hashlib.sha256(path.read_bytes()).hexdigest()
            record = {'id':'SG-1234'}
            (root / 'incidents').mkdir()
            (root / 'incidents/SG-1234.html').write_text("SG-1234")
            put('recent-events.json',dict(edition='e',items=[record]))
            put('api/v1/incidents/SG-1234.json',dict(edition='e',record=record))
            def manifest(rows):
                hashes = {'incidents.json':put('incidents.json',dict(records=rows)),
                          'notices.json':put('notices.json',[]), 'incidents.csv':put('incidents.csv',1)}
                put('manifest.json',dict(records=len(rows),version='e',sha256=hashes))
            manifest([record])
            pub.check_exports(root, 'e')
            put('notices.json',[{}])
            with self.assertRaisesRegex(ValueError, 'Export mismatch'):
                pub.check_exports(root, 'e')
            manifest([record,record])
            with self.assertRaisesRegex(ValueError,'duplicated'):
                pub.check_exports(root, 'e')
            manifest([record])
            put('api/v1/incidents/SG-1234.json',dict(edition='old',record=record))
            with self.assertRaisesRegex(ValueError,'Incident export mismatch'):
                pub.check_exports(root, 'e')
