import sqlite3
import sys
from pathlib import Path
import unittest
sys.path.insert(0, str(Path(__file__).resolve().parents[1]/"collectors"))
import issuers
import timing

class IssuerTests(unittest.TestCase):
    def setUp(self):
        self.db=sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)

    def test_paths_and_identity(self):
        html = ('<a href="/news.html/id/46">Cyber incident</a>'
                '<a href="//elsewhere.example/news.html/id/55">Cyber</a>'
                '<a href="/news.html/id/11?a=1">Cyber</a>'
                '<a href="/news.html/id/42">Annual report</a>')
        url="https://advancer.listedcompany.com/news.html/id/46"
        self.assertEqual(list(issuers.links("advancer",html)),[url])
        def get(path):
            if path==url:
                return '<body><h2>Cyber incident</h2><a href="/newsroom/20261229_194853_43Q_QHY8ZQ70T0SCWNXC.1.pdf"></a></body>'
            return html
        x=issuers.monitor(self.db,"a",get,["advancer"])
        self.assertTrue(x['changes'][0]['filing'].endswith("/QHY8ZQ70T0SCWNXC"))
        self.assertEqual(issuers.monitor(self.db,"b",get,["advancer"])["changes"],[])

    def test_revision_and_error_are_isolated(self):
        def run(stamp,num):
            def read(url):
                if 'azalea' in url or not num: raise ValueError("offline")
                return f'<article><p>Data breach notice</p><p>About {num} records</p></article>'
            return issuers.monitor(self.db,stamp,read,['azalea','myrepublic'])
        self.assertEqual(len(run("a",10)["changes"]),1)
        self.assertEqual(run("b",0)["changes"],[])
        self.assertEqual(run("c",10)["changes"],[])
        self.assertEqual(run("d",20)["changes"][0]["reason"],"recheck")
        self.assertEqual(self.db.execute('select first_seen,changed from issuer_receipts').fetchone(),("a","d"))

    def test_clocks_exclude_followups_and_seeded_links(self):
        db=self.db
        db.executescript("""create table news_receipts(url,seen);create table screenings(url,checked);
          insert into news_receipts values('a','2026-12-29T05:00:00Z'),('b','2026-12-28T02:00:00Z');
          insert into screenings values('a','2026-12-29T05:03:00Z');""")
        r=dict(id="SG-9999",organisation="Test",disclosed="2026-12-29",
               sources=[dict(url="a",published="2026-12-29"),dict(url="b",published="2026-12-30")])
        def measure(hour):
            return timing.measure(db,[r],dict(records=[r],edition="test"),"2026-12-29T"+hour+":00:00Z")[0]
        a=measure("06")
        self.assertIsNone(a['disclosure_to_observation_s'])
        self.assertEqual(a["observation_to_screen_s"],180)
        self.assertEqual(measure("07")["observation_to_live_upper_s"],3600)
        db.execute("update news_receipts set seen='2026-12-29T06:55:00Z' where url='a'")
        self.assertIsNone(measure("08")["observation_to_live_upper_s"])
        db.execute('delete from news_receipts')
        self.assertEqual(measure("09")["flag"],"no matching receipt")

    def test_intraco_january_listing_and_december_updates(self):
        from datetime import date
        jan = date(2027, 1, 1)
        menu = ('<div id="main"><h1>SGX Announcements</h1>By Year : '
                '<ul class="dropdown-year"><li><a href="newsroom&year=2027">2027</a></li>'
                '<li><a href="newsroom&year=2026">2026</a></li></ul>')
        old = '<a href="/view&id=42">Cyber incident</a>'
        new = '<a href="/view&id=55">Cyber incident update</a>'
        previous = "https://www.intraco.com.sg/newsroom&year=2026"
        def fetch(url):
            self.assertEqual(url, previous)
            return old
        errors = []
        check = issuers.intraco_links
        self.assertEqual(check(menu+'</div>', fetch, jan, errors), issuers.links("intraco", old))
        self.assertEqual(list(check(menu+new+old+'</div>', fetch, jan, errors)),
                         list(issuers.links("intraco", new+old)))
        self.assertEqual(errors, [])
        for page, day in [("",jan),(menu+"Site error</div>",jan),(menu+"</div>",date(2027,2,1))]:
            with self.assertRaises(ValueError):
                check(page, fetch, day, errors)
        self.assertEqual(check(menu+new+'</div>', lambda _: "", jan, errors),
                         issuers.links("intraco", new))
        self.assertEqual(errors, ["ValueError"])
