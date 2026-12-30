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

    def test_supplemental_sections_keep_original_checks_and_weekly_sample(self):
        import direct
        import discovery_review

        self.assertEqual(len(discover.SOURCES), 18)
        self.assertEqual(len(set(discovery_review.HOSTS.values())), 6)
        self.assertEqual(len(early.NEWS), 8)
        self.assertEqual(len(early.FAST_NEWS), 23)
        self.assertFalse(early.FAST_SECTIONS.keys() & direct.FEEDS.keys())
        db = sqlite3.connect(":memory:")
        self.addCleanup(db.close)
        discover.init(db)
        links = {
            "bt_companies": "https://www.businesstimes.com.sg/companies-markets/telcos-media-tech/breach",
            "zaobao": "https://www.zaobao.com.sg/news/singapore/story20261219-10177427",
            "zaobao_finance": "https://www.zaobao.com.sg/finance/singapore/story20261219-10178154",
            "asiaone": "https://www.asiaone.com/singapore/example",
        }
        row = dict(fingerprint="a" * 64, seen=100, changed=150)
        batch = dict(
            completed=200, checks={k: 200 for k in early.FAST_NEWS},
            entries=[dict(row, key=k, url=v) for k, v in links.items()],
            overflow=False,
        )
        batch["checks"]["cna"] = 403
        batch["entries"].extend([
            dict(row, key="zaobao", url=links["zaobao_finance"]),
            dict(row, key="unknown", url=links["asiaone"]),
            dict(row, key="asiaone", url=links["asiaone"].replace(".com/", ".com.invalid/")),
            dict(row, key="bt_companies", url=links["bt_companies"].replace("telcos-media-tech", "other")),
            dict(row, key="zaobao", url="https://["),
        ])
        outcome = early.process(db, batch, set(), set(), 300)
        self.assertEqual(outcome["added"], 4)
        self.assertEqual(outcome["rejected"], 5)
        self.assertEqual(outcome["failed"], ["cna"])
        self.assertEqual(db.execute("select count(*) from checks").fetchone()[0], 0)
        self.assertFalse(discovery_review.channels(db))
        old = {k: 200 for k in early.NEWS}
        previous = dict(batch, checks=old)
        self.assertEqual(early.process(db, previous, set(), set(), 300)["rejected"], 9)
        transition = {k: 200 for k in early.PREVIOUS_FAST_NEWS}
        self.assertEqual(len(transition), 12)
        self.assertEqual(early.process(db, dict(batch, checks=transition), set(), set(), 300)["added"], 0)
        for unexpected in [dict(old, unknown=200), dict(old, asiaone=200)]:
            with self.assertRaises(ValueError):
                early.process(db, dict(batch, checks=unexpected), set(), set(), 300)

    def test_supplemental_article_body_and_publication(self):
        import direct

        self.assertTrue(direct.news_hint("", "金融网络遭入侵 正调查个资是否外泄"))
        self.assertFalse(direct.news_hint("", "个人资料保护培训课程"))
        for url, article in [
            ("https://www.zaobao.com.sg/finance/singapore/story20261219-10178154",
             '<article><div class="articleBody"><p>TEXT</p></div></article>'),
            ("https://www.asiaone.com/singapore/example",
             '<div class="article-content"><div class="body"><p>TEXT</p></div></div>'),
            ("https://www.businesstimes.com.sg/companies-markets/telcos-media-tech/example",
             '<article><div class="typo-article-body"><p>TEXT</p></div></article>'),
        ]:
            story = "Reviewed article body. " * 10
            html = (
                f'<link rel="canonical" href="{url}">'
                '<meta property="article:published_time" content="2026-01-01T18:00:00Z">'
                '<main><h1>News</h1>' + article.replace("TEXT", story) +
                '<aside>Unrelated story</aside></main>'
            )
            self.assertEqual(direct.article(url, html), ("2026-01-02", "News", story.strip()))
            with self.assertRaises(ValueError):
                direct.article(url, html.replace(url, url + "-other"))
            with self.assertRaises(ValueError):
                direct.article(url, html.replace(story, ""))
            dated = (
                '<script type="application/ld+json">'
                '{"@type":"NewsArticle","url":"' + url + '",'
                '"datePublished":"2026-01-03T10:15:00+08:00"}</script>'
            )
            with self.assertRaises(ValueError):
                direct.article(url, dated + html)
            without_meta = html.replace("article:published_time", "article:modified_time")
            self.assertEqual(direct.article(url, dated + without_meta)[0], "2026-01-03")
            with self.assertRaises(ValueError):
                direct.article(url, dated.replace(url, url + "-other") + without_meta)

    def test_sgkopitiam_dates_and_paths(self):
        import direct

        url = "https://sgkopitiam.com/beyond-the-vines-yotpo-singapore-order-details/"
        self.assertTrue(early.approved_link("sgkopitiam", url))
        self.assertFalse(early.approved_link("sgkopitiam", url + "more/"))
        self.assertFalse(early.approved_link("sgkopitiam", url.replace(".com/", ".com.invalid/")))
        self.assertTrue(direct.news_hint("", "Provider breach exposed order details"))
        body = (
            f'<link rel="canonical" href="{url}">'
            '<script type="application/ld+json">'
            '{"@type":"Article","url":"' + url + '","datePublished":"2026-01-03",'
            '"dateModified":"2026-01-04"}</script><article><h1>Headline</h1>'
            '<div class="article-body"><p>' + "Test story. " * 18 + '</p></div></article>'
        )
        self.assertEqual(direct.article(url, body)[0], "2026-01-03")

class AuthorityTest(unittest.TestCase):
    def test_edge_authority_is_not_a_news_publisher(self):
        db = sqlite3.connect(":memory:")
        self.addCleanup(db.close)
        discover.init(db)
        entry = dict(key="official_moh", url="https://www.moh.gov.sg/newsroom/data-breach/",
                     seen=100, changed=120, fingerprint="a" * 64)
        batch = dict(completed=150, checks={k: 200 for k in early.FAST_NEWS},
                     overflow=False, entries=[entry, dict(entry, key="official_mddi")])
        first = early.process(db, batch, set(), set(), 160)
        self.assertEqual((first["added"], first["rejected"]), (1, 1))
        self.assertEqual(early.process(db, batch, set(), set(), 160)["added"], 0)
        self.assertFalse(db.execute("SELECT * FROM news_receipts").fetchall())
        self.assertTrue(early.direct.news_hint("", "部分个人资料被接触"))

class SupplementalInboxTests(unittest.TestCase):
    def test_sections_are_host_and_path_pinned(self):
        for key, domain, path in [
            ('official_imda', 'www.imda.gov.sg', '/resources/press-releases-factsheets-and-speeches/2026/data-breach'),
            ('official_pdpc', 'www.pdpc.gov.sg', '/media-events/data-breach'),
            ('st_business', 'www.straitstimes.com', '/business/data-breach'),
            ('bt_tech', 'www.businesstimes.com.sg', '/startups-tech/technology/data-breach'),
        ]:
            url = 'https://' + domain + path
            self.assertTrue(early.approved_link(key, url))
            self.assertFalse(early.approved_link(key, url+'?redirect=1'))
            self.assertFalse(early.approved_link(key, url.replace(domain,domain+'.example.com')))
            self.assertFalse(early.approved_link(key, url.replace(path,'/other/data-breach')))
        self.assertEqual(len(early.V2_NEWS),19)
        self.assertTrue(early.V2_NEWS < early.FAST_NEWS)

    def test_pdpc_statements_stop_at_declared_utf8_boundary(self):
        import json
        text = '<p>' + 'Public statement on the organisation’s response. ' * 7 + '</p>'
        chunk = '\n3f:T%x,%s' % (len(text.encode()),text)
        raw = '<h1>Statement</h1><span class="page-banner__date">Published on 13 Nov 2025</span>'
        raw += '<script>self.__next_f.push(' + json.dumps([1,chunk+'metadata outside']) + ')</script>'
        day,title,body = early.direct.article('https://www.pdpc.gov.sg/media-events/statement', raw)
        self.assertEqual(day, '2025-11-13')
        self.assertNotIn('outside', body)
        self.assertEqual(body,text[3:-4].strip())
