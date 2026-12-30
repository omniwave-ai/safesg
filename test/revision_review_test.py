import json
from pathlib import Path
import sqlite3
import sys
import unittest
from unittest.mock import patch
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "collectors"))
import direct
import recheck
import revision_review as review
import verify

KEY = "https://www.sph.com.sg/media-centre/media-releases/notice"
ARTICLE = ("2026-01-01", "Updated notice", "A total of 100 customers had names disclosed. No fraud reported. " * 4)


class Review(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.db.row_factory = sqlite3.Row
        verify.prepare(self.db)
        recheck.prepare(self.db)
        self.grouped = {KEY: [({"url":KEY+"/"}, {"id":key}) for key in ("A","B")]}
        self.v = review.version(*ARTICLE)
        self.rows = []
        for old in ["old",self.v]:
            self.db.execute("INSERT INTO change_queue VALUES(?,?,?,?,NULL)",(KEY,old,"then",ARTICLE[0]))
            self.rows.append(dict(url=KEY, observed=old, reviewed=self.v,
                context=review.context(self.grouped[KEY]),
                disposition="verified" if old==self.v else "superseded",
                reasons=dict(A="Scope remains unchanged",B="Article cites a separate event")))
        self.db.commit()

    def process(self, rows):
        return review.apply(self.db,rows,self.grouped,{KEY:ARTICLE})

    def test_replay(self):
        self.assertEqual(self.process(self.rows),["superseded","verified"])
        self.assertEqual(self.process(self.rows),["already recorded"]*2)
        self.assertEqual(self.db.execute("SELECT count(*) FROM revision_reviews").fetchone()[0],2)

    def test_rollback_on_missing_context_or_changed_story(self):
        for change in [dict(reviewed="another",disposition="superseded"),dict(context="stale"),
                       dict(reasons={"A":"one incident checked"}),dict(disposition="superseded")]:
            with self.assertRaises(ValueError):
                self.process([self.rows[0],dict(self.rows[1],**change)])
            self.assertEqual(self.db.execute("SELECT count(*) FROM change_queue WHERE resolved IS NULL").fetchone()[0],2)

    def test_changes_to_material_facts_survive(self):
        d,t,b=ARTICLE
        old=review.signature(*ARTICLE)
        self.assertEqual(old, review.signature(d,t,"Your 2026 recap is here: Explore ST Rewind now   "+b))
        for change in [(d,t,b.replace("100","101")),(d,t,b.replace("No fraud","Fraud")),
                       (d,t,b+" Passwords also copied."),(d,t,b+" Service restored."),
                       ("2026-01-02",t,b),(d,"Corrected",b)]:
            self.assertNotEqual(old,review.signature(*change))

    def test_recurring_noise_and_later_correction(self):
        self.process(self.rows)
        self.db.execute("INSERT INTO candidates VALUES(?,?,?,?)",(KEY,"citation","2026-01-01","matched"))
        verify.save(self.db,KEY,ARTICLE[0],ARTICLE[1],"baseline " * 40)
        for suffix, count in [(" This article is more than 4 hours old",0),(" Fraud confirmed.",1)]:
            self.db.execute("UPDATE revisions SET checked='2020-01-01'")
            with patch.object(direct,"read",return_value=""),patch.object(direct,"article",
                 return_value=(*ARTICLE[:2],ARTICLE[2]+suffix)),patch.object(recheck.time,"sleep"):
                self.assertEqual(len(recheck.run(self.db,self.grouped,1)["changes"]),count)

    def test_news_furniture_does_not_change_body(self):
        page = '<meta property="article:published_time" content="2026-01-01T10:00:00Z"><main><h1>Notice</h1><p>'+ARTICLE[2]+'</p>{}</main>'
        a = direct.article(KEY+'/', page.format(""))
        b = direct.article(KEY+'/', page.format('<div class="ad-slot">New advertiser</div><div class="related-stories">Other event</div>'))
        self.assertEqual(a,b)

    def test_superseded_snapshot_can_be_reopened(self):
        old = (*ARTICLE[:2], ARTICLE[2]+" Correction to the number of customers.")
        self.db.execute("UPDATE change_queue SET observed=? WHERE observed='old'", (review.version(*old),))
        self.rows[0]["observed"]=review.version(*old)
        self.process(self.rows)
        self.db.execute("INSERT INTO candidates VALUES(?,?,?,?)",(KEY,"citation","2026-01-01","matched"))
        verify.save(self.db,KEY,ARTICLE[0],ARTICLE[1],"initial " * 50)
        with patch.object(direct,"read",return_value=""),patch.object(direct,"article",return_value=old),patch.object(recheck.time,"sleep"):
            self.assertEqual(len(recheck.run(self.db,self.grouped,1)["changes"]),1)
        self.assertEqual(self.db.execute("SELECT count(*) FROM revision_reviews").fetchone()[0],2)
