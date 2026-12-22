import unittest
from scripts.headcount import bucket, pairs, screen


class Screening(unittest.TestCase):
    def test_minima_are_never_inferred_totals(self):
        inputs = [(None, None), (499, "at least"), (499, "over"), (500, "at least"),
                  (499, "exact"), (500, "about")]
        rows = [dict(people=n, qualifier=q, rated=1, any_high=True) for n,q in inputs]
        self.assertEqual([bucket(r, 500) for r in rows],
                         ["unknown","minimum_only","reaches","reaches","below","reaches"])
        self.assertEqual(sum(v["flagged"] for v in screen(rows).values()), len(rows))

    def test_pairs_set_aside_equal_counts_before_equal_bands(self):
        rows = [dict(people=n, qualifier=q, rated=int(bool(b)), highest_observed=b)
                for n,q,b in [(5,"exact","High"),(5,"exact","High"),(9,"about","High"),
                              (12,"exact","Moderate"),(99,"at least","High"),(100,"exact","")]]
        self.assertEqual(pairs(rows), dict(records=4,size_tie=1,band_tie=2,
                                           larger_higher=0,smaller_higher=3))
