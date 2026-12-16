"""A change in official guidance is only a reason to read the original."""
import json
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "collectors"))
import advisories


class Guidance(unittest.TestCase):
    def test_recheck_and_partial_source(self):
        base = "https://www.csa.gov.sg/alerts-and-advisories/"
        stamp = "2026-12-16T05:00:00+00:00"

        def xml(updated):
            return (
                '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
                + "".join(
                    f"<url><loc>{base}{path}</loc><lastmod>{day}T00:00:00Z</lastmod></url>"
                    for path, day in [
                        ("alerts/al-2026-001/", updated),
                        ("advisories/older-item/", "2025-01-01"),
                        ("alerts/", "2026-12-14"),
                        ("advisories/redirect/?next=public", "2026-12-14"),
                        ("alerts/../../untrusted/", "2026-12-14"),
                    ]
                )
                + "</urlset>"
            )

        with tempfile.TemporaryDirectory() as root:
            p = Path(root) / "csa-review.json"
            result = advisories.update(p, xml("2026-12-14"), stamp)
            self.assertEqual(result, dict(listed=2, changed=1, review=1))
            self.assertEqual(
                advisories.update(p, xml("2026-12-14"), stamp)["changed"], 0
            )
            advisories.update(p, xml("2026-12-15"), stamp)
            data = json.loads(p.read_text())
            self.assertEqual(data["review"][0]["reason"], "changed")
            self.assertNotIn("published", data["review"][0])
            self.assertFalse(data["publication_authorised"])
            for invalid in (
                "<urlset/>",
                xml("2026-12-15").replace("advisories/older-item/", "other/"),
                "<!DOCTYPE test><urlset/>",
            ):
                with self.assertRaises(ValueError):
                    advisories.update(p, invalid, stamp)
                self.assertEqual(json.loads(p.read_text()), data)
            self.assertEqual(
                advisories.update(p, xml("2026-12-15"), "2027-01-01T00:00:00+00:00")[
                    "review"
                ],
                0,
            )
