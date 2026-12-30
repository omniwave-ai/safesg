import json
import sys
import tempfile
import unittest
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "collectors"))
import rapid, rapid_editor as editor

DAY = "2026-12-29"
NOW = 1798517706000
SOURCES = [
    (
        "cna",
        "https://www.channelnewsasia.com/singapore/endowus-data-breach-personal-information-funds-6740586",
    ),
    ("cna_topic", "https://www.channelnewsasia.com/singapore/other-headline-6740777"),
    (
        "bt_companies",
        "https://www.businesstimes.com.sg/companies-markets/endowus-latest-be-hit-data-breach-amid-wave-cyberattacks",
    ),
]
TEXT = "Endowus confirmed that personal data was downloaded from its document store."
REG = {
    "SG-0081": {
        "id": "SG-0081",
        "organisation": "Endowus",
        "related": ["Nightfall"],
        "title": "Client files downloaded",
        "disclosed": "2026-12-28",
        "status": "Confirmed",
        "sources": [],
        "updates": [],
    }
}


def read(key, url):
    return dict(
        url=url,
        key=key,
        publisher=rapid.direct.publisher(url)[0],
        published=DAY,
        title="Endowus incident",
        body=TEXT,
        fresh=True,
        digest=rapid.verify.digest(url),
    )


def classify(packet, *args):
    return {
        "stories": [
            dict(
                organisation="Endowus",
                existing="",
                event="download",
                match="new",
                articles=[
                    dict(index=i, quote=TEXT) for i in range(len(packet["articles"]))
                ],
            )
        ]
    }


def batch(items, now=NOW):
    return dict(
        completed=now,
        entries=[
            dict(key=k, url=u, fingerprint="1" * 64, changed=now, seen=now)
            for k, u in items
        ],
    )


class Trigger(unittest.TestCase):
    def test_next_inbox_read_not_full_scan_and_no_repeat(self):
        with tempfile.TemporaryDirectory() as t:
            home = Path(t)
            first = batch(SOURCES[:2])
            rapid.tick(home, first, NOW, {}, read, self.fail)
            second = batch(SOURCES[2:], NOW + 1000)
            second["entries"].extend(first["entries"])
            result = rapid.tick(home, second, NOW + 1000, {}, read, classify)
            self.assertEqual(result["groups"], 1)
            rapid.tick(home, second, NOW + 1000, {}, self.fail, self.fail)
            second["completed"] += 1
            rapid.tick(home, second, NOW + 1001, {}, self.fail, self.fail)
            self.assertEqual(len(list((home / "jobs").glob("*.json"))), 1)
            self.assertFalse((home / "review.json").exists())

    def test_old_and_unapproved_articles_do_not_trigger(self):
        with tempfile.TemporaryDirectory() as t:
            b = batch(SOURCES + [("cna", "https://wrong.example/x")])
            b["entries"][2]["seen"] = b["entries"][2]["changed"] = NOW - 49 * rapid.HOUR
            result = rapid.tick(Path(t), b, NOW, {}, read, self.fail)
            self.assertEqual(result["articles"], 2)
            with self.assertRaises(ValueError):
                rapid.tick(Path(t), b, NOW + rapid.HOUR, {}, self.fail, self.fail)

    def test_failed_article_is_retried_without_discarding_partner(self):
        with tempfile.TemporaryDirectory() as t:
            b = batch(SOURCES[::2])

            def intermittent(k, u):
                if k == "cna":
                    raise TimeoutError
                return read(k, u)

            self.assertTrue(
                rapid.tick(Path(t), b, NOW, {}, intermittent, self.fail)["pending"]
            )
            self.assertEqual(
                rapid.tick(Path(t), b, NOW + 1000, {}, read, classify)["groups"], 1
            )

    def test_known_name_and_known_citation_never_auto_create(self):
        rows = [read(*x) for x in SOURCES[::2]]
        self.assertEqual(rapid.groups(rows, REG, classify)[0]["route"], "hold")
        same = {"SG-0081": dict(REG["SG-0081"], sources=rows)}
        self.assertEqual(rapid.groups(rows, same, classify)[0]["route"], "repeat")
        rows[1]["digest"] = rows[0]["digest"]
        self.assertFalse(rapid.groups(rows, {}, self.fail))
        self.assertEqual(rapid.matches("Nightfall", [], REG)[0], {"SG-0081"})

    def test_cannot_invent_evidence(self):
        rows = [read(*x) for x in SOURCES[::2]]
        rows[0]["body"] = "Different event"
        self.assertEqual(rapid.groups(rows, {}, classify), [])


class Release(unittest.TestCase):
    def setUp(self):
        self.rows = [read(*x) for x in SOURCES[::2]]
        self.job = dict(
            route="new", existing="", organisation="Endowus", articles=self.rows
        )
        self.draft = dict(
            decision="new",
            existing="",
            organisation="Endowus",
            supplier="",
            date=DAY,
            information=["Names"],
            evidence=[
                dict(index=i, quote=TEXT, scope="Client data.", origin=origin)
                for i, origin in enumerate(
                    ["Client notification", "Authority interview"]
                )
            ],
        )

    def check(self, registry):
        return editor.check(
            self.job, self.draft, self.rows, registry, date.fromisoformat(DAY)
        )

    def test_unavailable_partner_retains_two_originals_and_duplicate_guard(self):
        from urllib.error import HTTPError

        blocked = read(*SOURCES[1])
        job = dict(self.job, articles=[blocked] + self.rows)
        for problem in [HTTPError(blocked["url"], 403, "Forbidden", {}, None),
                        ValueError("redirect requires review"), TimeoutError()]:
            def fetch(k, url):
                if url == blocked["url"]:
                    raise problem
                return read(k, url)
            self.assertEqual(editor.originals(job, fetch), self.rows)
            with self.assertRaises(type(problem)):
                editor.originals(dict(job, articles=[blocked, self.rows[0]]), fetch)
            prior = {"SG-0081": dict(REG["SG-0081"], sources=[blocked])}
            with self.assertRaisesRegex(editor.Hold, "possible duplicate"):
                editor.assess(dict(job, organisation="Another brand"), prior,
                              date.fromisoformat(DAY), fetch, self.fail)

    def test_date_conflict_is_not_treated_as_an_outage(self):
        third = dict(read(*SOURCES[1]), published="2026-12-25")
        with self.assertRaisesRegex(editor.Hold, "changed date"):
            editor.originals(dict(self.job, articles=self.rows+[third]), read)

    def test_publication_between_signal_and_review(self):
        with self.assertRaises(editor.Hold):
            editor.assess(self.job, REG, date.fromisoformat(DAY), read, self.fail)
        with self.assertRaises(editor.Hold):
            self.check(REG)

    def test_only_new_development_can_update_the_existing_id(self):
        self.job.update(route="update", existing="SG-0081")
        self.draft.update(decision="update", existing="SG-0081")
        self.assertEqual(self.check(REG), self.rows)
        with self.assertRaises(editor.Hold):
            self.check({"SG-0081": dict(REG["SG-0081"], updates=[dict(date=DAY)])})
        self.draft["existing"] = "SG-0009"
        with self.assertRaises(editor.Hold):
            self.check(REG)

    def test_same_origin_or_unverified_quote_cannot_pass(self):
        self.assertEqual(self.check({}), self.rows)
        self.draft["evidence"][1]["origin"] = "Client notification"
        with self.assertRaises(editor.Hold):
            self.check({})
        self.draft["evidence"][1].update(
            origin="Authority statement", quote="Completely fabricated statement"
        )
        with self.assertRaises(editor.Hold):
            self.check({})

    def test_editorial_disagreement_stays_private(self):
        with self.assertRaises(editor.Hold):
            editor.audit(dict(draft=self.draft), {}, lambda *_: dict(result="hold"))


class Delivery(unittest.TestCase):
    def test_consumed_once_and_interrupted_release_blocks_another_push(self):
        from unittest.mock import patch
        import rapid_release as release

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            key = "f" * 64

            def fetch(*args):
                if "cat state" in args[-1]:
                    return json.dumps(dict(key=key, route="update"))
                return key + ".json"

            with patch.object(release, "STATE", root), patch.object(
                release, "output", fetch
            ), patch.object(release, "process", return_value="published") as run:
                pending = root / "in-flight.json"
                pending.write_text("{}")
                release.consume()
                run.assert_not_called()
                pending.unlink()
                release.consume()
                release.consume()
                self.assertEqual(run.call_count, 1)

    def test_duplicate_source_or_new_edition_blocks_wrong_result(self):
        import rapid_release as release
        from unittest.mock import patch

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "dist").mkdir()
            (root / ".local").mkdir()
            row = dict(REG["SG-0081"])
            rapid.write(root / ".local/candidate.json", dict(record=row))
            rapid.write(root / "dist/incidents.json", dict(records=[row]))
            with patch.object(rapid, "records", return_value=REG), self.assertRaises(
                RuntimeError
            ):
                release.account(root, dict(id="SG-0081"), dict(route="new"))

    def test_repeated_group_in_one_inbox_enqueues_once(self):
        with tempfile.TemporaryDirectory() as tmp:
            def duplicate(packet, *args):
                items = classify(packet)["stories"]
                return {"stories": items + items}

            result = rapid.tick(
                Path(tmp), batch(SOURCES[::2]), NOW, {}, read, duplicate
            )
            self.assertEqual((result["groups"], result["enqueued"]), (1, 1))
