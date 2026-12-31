import base64
import json
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "collectors"))
import organisation_mark as marks

ICON = base64.b64decode(
    json.loads(Path("src/brands.json").read_text())["Advancer Global"]["icon"].split(
        ","
    )[1]
)
PAGE = b'<title>Example Company Limited</title><link rel="icon" href="/icon.png">'
REF = b'<a href="https://example.sg/">Example Company</a>'


class Discovery(unittest.TestCase):
    def discover(
        self, page=PAGE, reference=REF, image=ICON, selection=0, host="example.sg"
    ):
        def get(url, limit):
            if url == "https://association.sg/members":
                return "text/html", reference
            if url == "https://example.sg/":
                return "text/html", page
            self.assertEqual(url, "https://example.sg/icon.png")
            return "image/png", image

        def model(prompt, fields, images=None):
            if not images:
                return {
                    "homepage": "https://" + host + "/",
                    "reference": "https://association.sg/members",
                }
            self.assertEqual(images, [ICON])
            return {
                "index": selection,
                "organisation": "Example Company Pte Ltd",
                "reason": "Match",
            }

        return marks.lookup("Example Company", "Retail", get=get, ask=model)

    def test_artwork_needs_identity_independent_link_and_visual_match(self):
        result = self.discover()
        self.assertEqual(result["status"], "matched")
        self.assertEqual(base64.b64decode(result["image"]), ICON)
        self.assertEqual(result["source"], "https://example.sg/icon.png")
        for args in [
            {"page": PAGE.replace(b"Company", b"Company Holdings")},
            {"image": b"not a PNG"},
            {"reference": REF.replace(b"example.sg", b"example.sg.other.com")},
            {"selection": -1},
            {"selection": 1},
            {"reference": REF.replace(b"Example Company", b"Other Company")},
            {"page": PAGE.replace(b"/icon", b"https://publisher.sg/icon")},
        ]:
            self.assertNotIn("image", self.discover(**args))

    def test_lookup_rejects_local_networks_and_credentials(self):
        for url in [
            "http://example.sg/",
            "https://127.0.0.1/",
            "https://a:b@example.sg/",
            "https://example.sg:443/",
            "https://a.invalid/\n",
        ]:
            with self.assertRaises(ValueError):
                marks.origin(url)
        with patch.object(
            marks.socket, "gethostbyname", return_value="169.254.169.254"
        ), patch.object(marks.socket, "create_connection") as connect:
            with self.assertRaises(ValueError):
                marks.fetch("https://example.sg/", 1024)
            connect.assert_not_called()

    def test_named_issuer_uses_versioned_artwork_before_search(self):
        ref = "https://www.example.sg/news/statement"
        asset = "https://www.example.sg/logo.png?sfvrsn=a4fe0d94_1"
        reads = []
        def get(url, limit):
            reads.append(url)
            if url == "https://www.example.sg/":
                return "text/html", PAGE.replace(b"/icon.png", asset.encode())
            return "image/png", ICON
        def ask(prompt, fields, images):
            self.assertNotIn(ref, prompt)
            self.assertEqual(images, [ICON])
            return {"index": 0, "organisation": "Example Company", "reason": "Clear mark"}
        result = marks.lookup("Example Company", "Retail", [ref], get, ask)
        self.assertEqual(reads, ["https://www.example.sg/", asset])
        self.assertEqual(result["source"], asset)
        self.assertEqual(result["reference"], ref)
        self.assertEqual(result["status"], "matched")

    def test_reject_unrelated_queries_even_on_a_verified_site(self):
        for query in ("redirect=bad", "v=123&goto=other", "sfvrsn=a%20b", "sfvrsn=1#other"):
            page = PAGE.replace(b"/icon.png", ("/icon.png?" + query).encode())
            self.assertNotIn("image", self.discover(page=page))

    def test_notice_on_a_file_host_still_tries_independent_search(self):
        def get(url, limit):
            if url == "https://files.example.sg/":
                raise ValueError("No homepage")
            if url == "https://association.sg/members":
                return "text/html", REF
            return ("text/html", PAGE) if url.endswith("/") else ("image/png", ICON)
        def ask(prompt, fields, images=None):
            self.assertNotIn("notice.pdf", prompt)
            if not images:
                return {"homepage":"https://example.sg/", "reference":"https://association.sg/members"}
            return {"index":0, "organisation":"Example Company"}
        result = marks.lookup("Example Company", "Retail", ["https://files.example.sg/notice.pdf"], get, ask)
        self.assertEqual(result["status"], "matched")
