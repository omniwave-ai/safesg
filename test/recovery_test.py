import sqlite3
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'collectors'))
import discover
import recovery


class Recovery(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(':memory:')
        self.addCleanup(self.db.close)
        discover.init(self.db)
        self.news = dict(channel='STindex',key='straits_times',url='https://www.straitstimes.com/singapore/business-breach',seen=100,changed=100,last=100)
        self.decision = dict(self.news,channel='pdpc',key='pdpc',url=discover.SOURCES['pdpc']+'/example')

    def replay(self,*items):
        return recovery.reconcile(self.db,dict(checked=400,checks={},entries=list(items),overflow=False),set(),set(),500)

    def test_recovery_without_inventing_full_checks(self):
        self.assertEqual(self.replay(self.news,self.decision)['added'],2)
        self.db.execute("update candidates set disposition='hold'")
        self.assertEqual(self.replay(dict(self.news,changed=200,last=300),self.decision)['added'],0)
        self.assertEqual(self.db.execute('select distinct disposition from candidates').fetchall(),[('hold',)])
        self.assertEqual(self.db.execute('select count(*) from checks').fetchone()[0],0)
        self.assertEqual(self.db.execute('select count(*) from news_receipts').fetchone()[0],1)

    def test_monitor_does_not_create_incident(self):
        signal=dict(channel='cloudflare',service='Cloudflare',started='2026-12-29T01:00:00Z',message='resolved',seen=100,last=200,changed=200)
        self.assertEqual(self.replay(signal)['signals'],1)
        self.assertEqual(self.replay(dict(signal,last=100,changed=100,message='open'))['signals'],0)
        self.assertEqual(self.db.execute('select message from signals').fetchone()[0],'resolved')
        self.assertEqual(self.db.execute('select count(*) from candidates').fetchone()[0],0)

    def test_wrong_host_and_invalid_time_rollback(self):
        for bad in [dict(self.news,url='https://example.org/'),dict(self.decision,channel='STindex'),dict(self.news,seen=401)]:
            with self.assertRaises(ValueError):
                self.replay(self.news,bad)
            self.assertEqual(self.db.execute('select count(*) from candidates').fetchone()[0],0)
