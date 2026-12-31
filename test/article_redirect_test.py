import unittest
import sys
from pathlib import Path
from urllib.request import Request
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "collectors"))
import direct

class RedirectTests(unittest.TestCase):
    def test_redirects(self):
        a = "https://mothership.sg/2026/12/action-for-aids-ransom-demand-personal-data"
        b = a + "/"
        handler = direct.ArticleRedirect()
        self.assertEqual(handler.redirect_request(Request(a), None, 301, "", {}, b).full_url, b)
        with self.assertRaises(ValueError):
            handler.redirect_request(Request(b), None, 301, "", {}, a)
        for bad in (b+"?a=1", b+"#fragment", b.replace("https:", "http:"),
                    b.replace("2026", "2025"), b.replace("mothership.sg","news.mothership.sg"),
                    b.replace("action-for-aids","another-case")):
            self.assertFalse(direct.safe_move(a, bad))
        with self.assertRaises(ValueError):
            direct.ArticleRedirect().redirect_request(Request(a), None, 302, "", {}, b)
        old = "https://www.straitstimes.com/singapore/ersonal-data-of-more-than-200-people-compromised-in-police-e-services-breach"
        self.assertTrue(direct.safe_move(old, old.replace("/ersonal", "/personal")))
        self.assertFalse(direct.safe_move(old, old.replace("200", "201")))
        for feed in direct.FEEDS.values():
            self.assertFalse(direct.safe_move(feed,feed+"/"))

    def test_mothership_slash_identity(self):
        source = "https://mothership.sg/2026/12/action-for-aids-ransom-demand-personal-data"
        og = f'<meta property="og:url" content="{source}/">'
        direct.verify_destination(source, source+"/", og)
        for bad in ("", og+og, og.replace("aids","other"), '<link rel="canonical" href="/">'+og):
            with self.assertRaises(ValueError):
                direct.verify_destination(source, source+"/", bad)
        with self.assertRaises(ValueError):
            direct.verify_destination(source+"s", source+"/", og)
