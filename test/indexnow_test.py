import fcntl
import json
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock

from scripts import indexnow as notify


class ReleaseNotifications(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.state = self.root / ".local/indexnow"
        self.previous = notify.BASELINE
        self.current = "2026-12-25.4"
        self.dist = self.root / "dist"
        self.directory = self.dist / "releases"
        self.remote = {}
        self.session = Mock()
        self.session.get.side_effect = lambda url, **kw: SimpleNamespace(
            status_code=200, content=self.remote[url], headers={})
        self.session.post.return_value.status_code = 200
        self.write(self.root / "src/design/indexnow.txt", b"test-key-0000")
        self.remote[notify.SITE + "/test-key-0000.txt"] = b"test-key-0000"
        self.write(self.directory / "index.json",
                   [{"version": v} for v in (self.current, self.previous)])
        self.write(self.root / "data/release.json", {"version": self.current})
        self.edition(self.previous, [1, 2, 3, 5])
        self.edition(self.current, [1, 2, 3, 4], corrected=True)
        self.urls = [notify.SITE + path for path in
                     ("/", "/incidents/SG-0002", "/incidents/SG-0003", "/incidents/SG-0004")]
        self.remote[notify.SITE + "/sitemap.xml"] = (
            "<urlset>" + "".join("<url><loc>" + url + "</loc></url>" for url in self.urls)
            + "</urlset>").encode()
        for url in self.urls:
            file = self.dist / ((url.split(notify.SITE + "/")[1] or "index") + ".html")
            html = f'<link rel="canonical" href="{url}"><main>record</main></html>'.encode()
            self.write(file, html)
            self.remote[url] = html.replace(b"</html>", b"<script></script></html>")

    def write(self, path, content):
        path.parent.mkdir(exist_ok=True, parents=True)
        data = content if isinstance(content, bytes) else json.dumps(content).encode()
        path.write_bytes(data)
        return data

    def edition(self, version, ids, corrected=False):
        folder = self.directory / version
        records = [{"id": f"SG-{n:04}", "changed": corrected and n == 2} for n in ids]
        data = self.write(folder / "incidents.json",
                          {"release": {"version": version}, "records": records})
        scores = self.write(folder / "harm.json", {"edition": version, "groups": [
            {"incident_id": "SG-0003", "score": 4 if corrected else 2}]})
        self.write(folder / "harm-manifest.json", {"sha256": {"harm.json": notify.digest(scores)}})
        manifest = self.write(folder / "manifest.json",
                              {"version": version, "records": len(ids),
                               "sha256": {"incidents.json": notify.digest(data)}})
        self.remote[notify.SITE + "/manifest.json"] = self.write(self.dist / "manifest.json", manifest)

    def publish(self):
        return notify.publish(self.root, self.session, submit=True)

    def test_notice_only_submission_once(self):
        url = notify.SITE + "/notices"
        sitemap = notify.SITE + "/sitemap.xml"
        self.remote[sitemap] = self.remote[sitemap].replace(
            b"</urlset>", f"<url><loc>{url}</loc></url></urlset>".encode())
        self.remote[url] = self.write(self.dist/"notices.html", f'<link rel="canonical" href="{url}"></html>'.encode())
        self.write(self.root/"data/advisories.json", [])
        self.assertIn(url, self.publish()["urls"])
        self.write(self.root/"data/advisories.json", [{"headline":"New guidance"}])
        self.assertEqual(self.publish()["urls"], [notify.SITE+"/", url])
        self.assertEqual(self.publish()["status"], "unchanged")
        self.assertEqual(self.session.post.call_count, 2)

    def test_only_new_corrected_and_harm_changes_once(self):
        self.assertEqual(self.publish()["status"], "accepted")
        self.assertEqual(self.publish()["status"], "unchanged")
        self.session.post.assert_called_once()
        self.assertEqual(self.session.post.call_args.kwargs["json"]["urlList"], self.urls)
        self.assertFalse(self.session.post.call_args.kwargs["allow_redirects"])

    def test_only_changed_indexable_profiles(self):
        self.publish()
        url = notify.SITE + "/organisations/example"
        sitemap = notify.SITE + "/sitemap.xml"
        self.remote[sitemap] = self.remote[sitemap].replace(
            b"</urlset>", f"<url><loc>{url}</loc></url></urlset>".encode())
        folder = self.dist / "organisations"
        self.write(folder / "single.html", b'<meta name="robots" content="noindex">')
        for text in ("First", "Second"):
            self.remote[url] = self.write(folder / "example.html",
                f'<link rel="canonical" href="{url}"><article class=library>{text}</article>'.encode())
            self.assertEqual(self.publish()["urls"], [notify.SITE + "/", url])
            self.assertEqual(self.publish()["status"], "unchanged")

    def test_read_only(self):
        self.assertEqual(notify.publish(self.root, self.session)["urls"], self.urls)
        self.session.post.assert_not_called()
        self.assertFalse((self.state / "latest.json").exists())

    def test_stale_or_unverified_release(self):
        for path in ("/manifest.json", "/test-key-0000.txt", "/sitemap.xml", "/incidents/SG-0002"):
            with self.subTest(path=path):
                before = self.remote[notify.SITE + path]
                self.remote[notify.SITE + path] = b"<wrong/>"
                with self.assertRaises(ValueError):
                    self.publish()
                self.remote[notify.SITE + path] = before
        self.session.post.assert_not_called()

    def test_no_incident_changes(self):
        self.edition(self.current, [1, 2, 3, 5])
        self.assertEqual(self.publish()["status"], "no-incident-changes")
        self.session.post.assert_not_called()

    def test_ambiguous_delivery_blocks_replay(self):
        self.session.post.side_effect = TimeoutError()
        with self.assertRaises(TimeoutError):
            self.publish()
        with self.assertRaisesRegex(ValueError, "unresolved"):
            self.publish()
        self.session.post.assert_called_once()

    def test_explicit_rejection_then_pending_acceptance(self):
        self.session.post.return_value.status_code = 403
        with self.assertRaisesRegex(RuntimeError, "403"):
            self.publish()
        self.session.post.return_value.status_code = 202
        self.assertEqual(self.publish()["status"], "accepted-pending-key-check")
        self.assertEqual(self.publish()["status"], "unchanged")
        self.assertEqual(self.session.post.call_count, 2)

    def test_simultaneous_publication(self):
        self.state.mkdir(parents=True)
        with (self.state / "lock").open("a") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            with self.assertRaises(BlockingIOError):
                self.publish()
        self.session.post.assert_not_called()

    def test_same_edition_edit_and_reversion_preserve_receipts(self):
        page = self.dist / "incidents/SG-0002.html"
        url = notify.SITE + "/incidents/SG-0002"
        self.write(self.dist / "incidents.json", {"records": [{"id":"SG-0002"}]})
        def edit(title, deck="First"):
            self.write(self.root / "src/newsroom.json", {"SG-0002":{"headline": title,"deck":deck}})
            self.remote[url] = self.write(page, f'<link rel="canonical" href="{url}"><h1>{title}</h1><p>{deck}</p></html>'.encode())
        edit("Original")
        self.publish()
        original = (self.state / (self.current + ".json")).read_bytes()
        for title, deck in [("New","First"),("New","Second"),("Original","First")]:
            edit(title, deck)
            self.assertEqual(self.publish()["urls"], [notify.SITE+"/",url])
            self.assertEqual(self.publish()["status"], "unchanged")
        self.assertEqual((self.state / (self.current + ".json")).read_bytes(), original)
        self.assertEqual(len(list(self.state.glob("*-copy-*.json"))),3)
        self.assertEqual(self.session.post.call_count,4)
