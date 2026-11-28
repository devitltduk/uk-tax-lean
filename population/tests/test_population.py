"""Tests of the synthetic population layer (not proved; the engine is).

Needs the engine: `lake build uktax` first. Without it the tests that need it
fail (they do not skip), so CI cannot pass without running them. Run with
    uv run --project population python -m unittest discover -s population/tests
"""

from __future__ import annotations

import pathlib
import sys
import unittest

import numpy as np

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
import model  # noqa: E402

N = 6_000


def _need_engine():
    if not model.DEFAULT_BINARY.exists():
        raise RuntimeError(f"the engine is missing ({model.DEFAULT_BINARY}): run `lake build uktax` first")


def _hand_population(units: list[model.Unit]) -> model.Population:
    """Hand-built units, computed by the engine, each with weight 1."""
    model.run_engine(units)
    return model.Population(units=units, weights=np.ones(len(units)), targets=[], fitted=np.zeros(0),
                            margins=model.load_margins(), seed=0)


def _employee(age: int, pay: float) -> model.Adult:
    return model.Adult(age=age, pay=pay, net_pay_pension=model.auto_enrolment_contribution(pay))


class PopulationTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        _need_engine()
        cls.pop = model.build(N, seed=7)

    def test_calibration_meets_every_published_target(self):
        # Catches a target the units cannot reach (an indicator that disagrees
        # with its target, contradictory targets) and a solver that stops early.
        target = np.array([t[1] for t in self.pop.targets])
        rel = np.abs(self.pop.fitted - target) / target
        worst = int(np.argmax(rel))
        self.assertLess(rel[worst], 1e-4, self.pop.targets[worst][0])
        # The fitted totals are the units' own: recount two of them directly.
        w = self.pop.weights
        uc = sum(wi for wi, u in zip(w, self.pop.units) if u.out["uc"] > 0)
        self.assertAlmostEqual(uc / 6_743_000, 1.0, places=4)
        # ONS: 4,667,501 people aged 16+ in Scotland, adults and 16-19 year
        # old dependent children alike.
        scot = sum(wi * (len(u.adults) + sum(1 for c in u.children if c >= 16))
                   for wi, u in zip(w, self.pop.units) if u.country == "scotland")
        self.assertAlmostEqual(scot / 4_667_501, 1.0, places=4)

    def test_same_seed_same_population(self):
        # Catches hidden randomness (unseeded draws, set or dict order, engine
        # chunks run in parallel coming back out of order) that would make
        # published figures unreproducible.
        again = model.build(N, seed=7)
        self.assertTrue(np.array_equal(self.pop.weights, again.weights))
        self.assertEqual([u.out["net"] for u in self.pop.units], [u.out["net"] for u in again.units])
        other = model.build(N, seed=8)
        self.assertFalse(np.array_equal(self.pop.weights, other.weights))

    def test_model_adjusted_net_income_is_the_engines(self):
        # Child Benefit (and so the HICBC) is put on the partner with the
        # higher adjusted net income as the model works it out before the
        # engine runs. Catches the two drifting apart (a deduction added to
        # the engine's inputs but not to `adjusted_net_income`).
        worst = max(abs(p["ani"] - model.adjusted_net_income(a))
                    for u in self.pop.units for a, p in zip(u.adults, u.out["people"]))
        self.assertLess(worst, 0.006)

    def test_personal_allowance_plus_10_percent(self):
        # Worked by hand: £1,257 more allowance saves a basic rate taxpayer
        # £251.40 and a higher rate one £502.80 (the higher rate threshold
        # moves with it); with ~32m basic and ~9m higher and additional rate
        # taxpayers that is roughly £12bn of income tax, less for those under
        # £13,827. Catches reforms not reaching the engine, a sign error, or a
        # wrong weighting. (HMRC's ready reckoner is not a check of this: it
        # includes behaviour, leaves out devolved income tax and is for later
        # years.)
        r = model.reform(self.pop, {"personal_allowance_pence": 1_382_700})
        self.assertLess(r["income_tax_change"], -9e9)
        self.assertGreater(r["income_tax_change"], -14e9)
        self.assertEqual(r["losers"], 0.0)
        # Most single basic rate taxpayers outside Scotland gain exactly £251.40.
        w = self.pop.weights
        singles = [(wi, d) for wi, d, u in zip(w, r["delta"], self.pop.units)
                   if len(u.adults) == 1 and u.out["tax"] > 0 and u.country != "scotland"]
        share = sum(wi for wi, d in singles if abs(d - 251.40) < 0.005) / sum(wi for wi, _ in singles)
        self.assertGreater(share, 0.5)
        # Nobody gains more than £950 an adult: £1,257 at the top 48 % rate
        # (£603.36) plus, at most, £1,257 of dividends moving from 35.75 % to
        # 10.75 % (£314.25) when the higher rate threshold moves up.
        max_gain = max(d / len(u.adults) for d, u in zip(r["delta"], self.pop.units))
        self.assertLessEqual(max_gain, 950.0)

    def test_basic_rate_up_one_point_raises_money(self):
        # Direction and size by hand: 1p on ~£700bn of basic rate income is
        # about £7bn of income tax; nobody gains.
        r = model.reform(self.pop, {"basic_rate_bp": 2_100})
        self.assertGreater(r["income_tax_change"], 5e9)
        self.assertLess(r["income_tax_change"], 10e9)
        self.assertEqual(r["winners"], 0.0)


class HandBuiltUnitsTest(unittest.TestCase):
    """Units built by hand, with answers worked out by hand."""

    @classmethod
    def setUpClass(cls):
        _need_engine()

    def test_each_indicator_counts_what_its_target_counts(self):
        # A Scottish couple, both working, with children aged 17 and 5 on
        # Child Benefit; and a single 22-year-old with no income living with
        # their parents, on Universal Credit. Every target, counted by hand.
        # Catches an indicator that counts a different unit from its target:
        # ONS's people aged 16+ include the 17-year-old (counting only the two
        # adults gave 2 and put 2m too many adults in the population).
        couple = model.Unit(kind="couple_children_2", adults=[_employee(45, 60_000), _employee(43, 25_000)],
                            children=[17, 5], country="scotland", london=False, tenure="owned",
                            cb_registered=True, uc_u=0.0)
        young = model.Unit(kind="single", adults=[model.Adult(age=22)], children=[], country="england",
                           london=False, tenure="with_parents", uc_u=0.0)
        pop = _hand_population([couple, young])
        m = pop.margins
        names = [t[0] for t in model.targets(m)]
        rows = model.indicators(pop.units, m)
        expected_couple = {
            "people aged 16+, Scotland": 3,
            "couple families": 1,
            "couples with 2 dependent children": 1,
            "children aged 5-10 in Child Benefit families": 1,
            "children aged 16+ in Child Benefit families": 1,
            "Child Benefit paid, families with 2 children": 1,
            "taxpayers, total income £20,000 to £30,000": 1,
            "taxpayers, total income £50,000 to £100,000": 1,
            "taxpayers, Scotland": 2,
        }
        expected_young = {
            "people aged 16+, England outside London": 1,
            "single adults living with their parents (lower bound)": 1,
            "Universal Credit households (with a payment)": 1,
        }
        for row, expected in ((rows[0], expected_couple), (rows[1], expected_young)):
            got = {name: v for name, v in zip(names, row) if v != 0}
            self.assertEqual(got, expected)

    def test_hicbc_falls_on_the_partner_with_the_higher_adjusted_net_income(self):
        # Head: pay £70,000, automatic-enrolment contribution £2,201.50, so
        # adjusted net income £67,798.50. Partner: £69,000 of property income,
        # no deductions: £69,000. The partner has the lower gross income but
        # the higher adjusted net income, so the charge is the partner's: 1 %
        # per £200 over £60,000, 45 % of the Child Benefit in whole pounds.
        # Child Benefit for one child: £27.05 a week for 53 Mondays in
        # 2026-27, £1,433.65; 45 % of £1,433 is £644.85, rounded down to £644
        # (on the head it would be 38 %, £544).
        u = model.Unit(kind="couple_children_1", adults=[_employee(40, 70_000), model.Adult(age=40, property_income=69_000)],
                       children=[3], country="england", london=False, tenure="owned", cb_registered=True)
        _hand_population([u])
        head, partner = u.out["people"]
        self.assertEqual(head["hicbc"], 0.0)
        self.assertEqual(u.out["child_benefit"], 1_433.65)
        self.assertEqual(partner["hicbc"], 644.0)

    def test_cliff_counts(self):
        # Funded hours are England's; Tax-Free Childcare is UK-wide. Lone
        # parents with a child of 3 and pay £99,000 (adjusted net income
        # £96,798.50, just below £100,000), one in England, one in Scotland:
        # both near the Tax-Free Childcare cliff, only the English one near the
        # funded-hours cliff.
        # The HICBC band asks about the higher earner: a couple with £65,000
        # and £85,000 of property income pays the full charge (it falls on the
        # £85,000), so it is not in the £60,000-£80,000 band.
        def lone(country):
            return model.Unit(kind="lone_parent_1", adults=[_employee(35, 99_000)], children=[3], country=country,
                              london=False, tenure="owned", cb_registered=True)
        over = model.Unit(kind="couple_children_1",
                          adults=[model.Adult(age=40, property_income=65_000), model.Adult(age=40, property_income=85_000)],
                          children=[8], country="england", london=False, tenure="owned", cb_registered=True)
        c = model.cliff_exposure(_hand_population([lone("england"), lone("scotland"), over]))
        self.assertEqual(c["childcare_below_cliff"], 2.0)
        self.assertEqual(c["funded_hours_below_cliff"], 1.0)
        self.assertEqual(c["hicbc_band"], 0.0)
        # All three pay the HICBC (the lone parents the full charge).
        self.assertEqual(c["hicbc_paying"], 3.0)

    def test_partner_earnings_for_universal_credit_are_net_of_pension(self):
        # Pay £20,000; automatic-enrolment contribution 5 % of £13,760 =
        # £688; income tax 20 % of (£19,312 - £12,570) = £1,348.40; NICs 8 % of
        # (£20,000 - £12,570) = £594.40. Net: £17,369.20 (without taking off
        # the pension it would be £18,057.20).
        b = _employee(30, 20_000)
        result = model._person_result(model._call(model.DEFAULT_BINARY, [model._base_input(b, "england", None)])[0])
        self.assertAlmostEqual(model.partner_uc_earnings(b, result), 17_369.20, places=2)


class BandSamplerTest(unittest.TestCase):
    def test_draws_stay_in_the_band_with_the_published_mean(self):
        # HMRC 2026-27, £50,000 to £100,000: £492,000m over 7.49m taxpayers.
        # Catches a bisection that runs the wrong way (mean at the wrong end).
        mean = 492_000e6 / 7.49e6
        draw = model.band_sampler(50_000, 100_000, mean)
        xs = [draw((i + 0.5) / 20_000) for i in range(20_000)]
        self.assertGreaterEqual(min(xs), 50_000)
        self.assertLess(max(xs), 100_000)
        self.assertAlmostEqual(sum(xs) / len(xs) / mean, 1.0, places=3)

    def test_open_top_band_has_the_published_mean(self):
        # £2,000,000 and over: £59,200m over 11,000 taxpayers, £5.38m each.
        # A Pareto tail with that mean has alpha = 5.3818 / 3.3818 = 1.5914
        # (worked by hand), so its median is £2m x 2^(1/1.5914) = £3,091,000.
        draw = model.band_sampler(2_000_000, None, 59_200e6 / 11_000)
        self.assertAlmostEqual(draw(0.5) / 3_091_000, 1.0, places=3)


if __name__ == "__main__":
    unittest.main()
