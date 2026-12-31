"""Exercise the editorial handoff without touching public or host state."""
import copy
import sys
import tempfile
import unittest
from datetime import datetime
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "collectors"))
import coverage_queue as q

FINISHED = "2026-12-31T04:00:00+00:00"
NOW = int(datetime.fromisoformat(FINISHED).timestamp())
URL = "https://example.org/news/notice"
FEED = dict(edition="2026-12-31.2", items=[])
NOTICE = dict(url=URL, title="Customer notification changes", digest="second")
RECEIPT = dict(status="publish", target="SG-0082", day="2026-12-31", type="Update",
               reason="Singapore Pools changed SMS guidance.")
SCAN = dict(run=dict(finished=FINISHED, issuer_review=dict(checks={"pools":dict(errors=[])}, changes=[])),
            items=[dict(NOTICE, published="2026-12-24", first_seen=FINISHED, triage="other")])


class CoverageTests(unittest.TestCase):
    def test_existing_approval_reopens_and_requires_the_actual_preliminary_notice(self):
        state = {}
        key = q.enqueue(state, NOTICE, "possible", NOW)
        old = dict(status="approval", reviewed=NOW, retry=NOW+86400, reason="Earlier evidence for a preliminary report.")
        state["items"][key]["answer"] = old
        batch = q.outstanding(state, NOW)
        self.assertIn(key, batch)
        self.assertEqual(q.reconcile(state, NOW, FEED, FEED["edition"])["waiting"], 1)
        with self.assertRaises(ValueError):
            q.accept(state, batch, {key:old}, NOW)
        decision = dict(RECEIPT, type="Preliminary", target=URL, reason="Issuer has updated client guidance.")
        q.accept(state, batch, {key:decision}, NOW)
        item = dict(day=decision["day"], type="Preliminary", source=URL)
        for change, count in [({"type":"Report"},1), ({"day":"2026-12-29"},1), ({},0)]:
            live = dict(FEED, items=[dict(item, **change)])
            result = q.reconcile(state, NOW, live, FEED["edition"])
            self.assertEqual((result["missing"],result["held"]),(count,0))

    def test_context_and_old_article_new_date_stay_open(self):
        state = {}
        q.ingest(state, SCAN, {}, NOW)
        later = copy.deepcopy(SCAN)
        later["run"]["finished"] = "2027-01-04T00:00:00+00:00"
        later["items"] = []
        q.ingest(state, later, {}, NOW+86400)
        self.assertEqual(len(q.outstanding(state, NOW+86400)), 1)
        self.assertEqual(q.reconcile(state, NOW+86400, FEED, FEED["edition"])["overdue"], 1)

    def test_changed_notice_reopens_and_failed_fetch_preserves_last_good(self):
        state = {}
        def tick(rows, errors):
            q.refresh(state, NOW, {URL: "initial"}, [("pools", rows, errors)])
        tick([NOTICE], [])
        batch = q.outstanding(state, NOW)
        key, = batch
        q.accept(state, batch, {key: RECEIPT}, NOW)
        tick([], ["unavailable"])
        self.assertTrue(q.reconcile(state, NOW, FEED, FEED["edition"])["alerts"])
        self.assertEqual(state["notices"][URL], "second")
        tick([NOTICE], [])
        self.assertFalse(q.outstanding(state, NOW))
        tick([dict(NOTICE,digest="third")], [])
        self.assertEqual(len(q.outstanding(state, NOW)), 1)
        q.ingest(state, SCAN, {}, NOW)
        self.assertEqual(len(state["items"]), 2)

    def test_old_headline_or_wrong_edition_cannot_close_new_advice(self):
        state = {}
        key = q.enqueue(state, NOTICE, "issuer", NOW)
        q.accept(state, q.outstanding(state, NOW), {key: RECEIPT}, NOW)
        listing = dict(id="SG-0082", day="2026-12-29", type="Report")
        feed = dict(FEED,items=[listing])
        def missing(t=NOW):
            return q.reconcile(state,t,feed,FEED["edition"])["missing"]
        self.assertEqual(missing(),1)
        listing.update(day="2026-12-31")
        self.assertEqual(missing(),1)
        listing.update(type="Update")
        feed["edition"]="old"
        self.assertEqual(missing(),1)
        feed.update(edition=FEED["edition"])
        self.assertEqual(missing(),0)
        feed["items"]=[]
        self.assertEqual(missing(),1)
        self.assertEqual(missing(NOW+3*86400),0)

    def test_issuer_errors_not_hidden_by_full_feed_success(self):
        state, scan = {}, copy.deepcopy(SCAN)
        scan["run"].update(cycle_ok=True,issuer_review={"error":"Unavailable"})
        q.ingest(state,scan,{},NOW)
        self.assertIn("issuer checks incomplete", q.reconcile(state,NOW,FEED,FEED["edition"])["alerts"])

    def test_private_host_replay_held_decision_and_omission(self):
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp)/"publisher"
            work = base/"desk/.local"
            work.mkdir(parents=True)
            folder = base.parent/"safesg-collector/state"
            archive = folder/"scanner-cycles"
            archive.mkdir(parents=True)
            q.save(folder/"csa-review.json",{})
            q.save(work/"review.json", SCAN)
            q.begin(base,work,NOW)
            self.assertEqual(q.finish(base,work,NOW),1)
            self.assertEqual(len(q.load(base/"coverage.json")["items"]),1)
            key, = q.load(work/"coverage-inbox.json")
            q.save(work/"coverage-decisions.json", {"invented":RECEIPT})
            with self.assertRaises(ValueError):
                q.finish(base,work,NOW)
            q.save(work/"coverage-decisions.json", {key:dict(status="hold",reason="Awaiting a corrected article.")})
            self.assertEqual(q.finish(base,work,NOW),0)
            mid = copy.deepcopy(SCAN)
            mid["run"]["finished"] = "2026-12-31T06:00:00+00:00"
            mid["items"]=[]
            mid["run"]["issuer_review"]["changes"]=[dict(NOTICE,digest="new")]
            q.save(archive/"20261231-140000.json", mid)
            mid["run"]["finished"] = "2026-12-31T08:00:00+00:00"
            mid["run"]["issuer_review"]["changes"]=[]
            q.save(folder/"review.json", mid)
            with patch.object(q, "watch"):
                result=q.monitor(base,NOW+14400,FEED,FEED["edition"])
            self.assertEqual((result["held"],result["waiting"],result["overdue"]),(1,1,1))
            self.assertTrue(q.urgent(base,NOW+14400))
            q.save(work/"review.json",mid)
            q.begin(base,work,NOW+14400)
            self.assertFalse(q.urgent(base,NOW+14400))
            self.assertEqual(len(q.load(work/"coverage-inbox.json")),2)
