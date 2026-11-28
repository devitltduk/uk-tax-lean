import UkTax.TaxParams

/-!
# The thresholds had they risen with inflation

`TaxParams.cpiUprated` is the 2026-27 parameter set with the income tax and
employee NIC thresholds that have been frozen replaced by what they would be had
each risen every April by the consumer prices index, as ITA 2007 s21 and s57 do by
default for the basic rate limit and the personal allowance. Everything else in
the set (the rates, the £100,000 income limit, the HICBC, the Scottish limits, the
savings and dividend allowances) is the 2026-27 figure. Comparing a household's
income tax and NICs under `TaxParams.y2026` and under `cpiUprated` gives what the
freeze costs it in 2026-27; both sides are worked out by the same model.

What was frozen, and since when (legislation.gov.uk; GOV.UK rates and thresholds):

* the personal allowance, £12,570 since 2021-22 (ITA 2007 s35(1); FA 2021 s5 for
  2022-23 to 2025-26, extended by FA 2023 s5 and FA 2026 s10);
* the basic rate limit, £37,700 since 2021-22 (ITA 2007 s10(5); the same Acts);
* the higher rate limit is not a figure of its own (s10(5A): twice the personal
  allowance plus the £100,000 income limit), so it moves with the allowance;
* the Class 1 upper earnings limit, £50,270 a year since 2021-22, kept equal to the
  point at which higher rate tax starts (allowance plus basic rate limit);
* the Class 1 primary threshold, £12,570 a year since 6 July 2022 (it was £9,568 in
  2021-22, £9,880 from April 2022), so uprated from 2023-24 only.

The £100,000 income limit for the allowance (s35(2)) has never been indexed and
s57 does not index it, so it stays £100,000 on both sides.

**Inflation.** ONS series D7G7, "CPI annual rate 00: all items" (September figures,
the month s21 and s57 use), to one decimal place as published
<https://www.ons.gov.uk/economy/inflationandpriceindices/timeseries/d7g7/mm23>:
September 2021 3.1 %, September 2022 10.1 %, September 2023 6.7 %,
September 2024 1.7 %, September 2025 3.8 %. The tax year starting in April of
year Y uses the September of year Y - 1.

**Rounding.** As the statute says for each: the personal allowance is rounded up
to a multiple of £10 (s57(3)), the basic rate limit up to a multiple of £100
(s21(3)). The NIC thresholds have no statutory uprating rule (they are set each
year by regulations under SSCBA 1992 s5); here the annual figure is rounded to the
nearest pound, and the monthly and weekly figures are the nearest pound to a
twelfth and a fifty-second of it, which reproduces every 2026-27 figure
(£1,048 and £242; £4,189 and £967).
-/

namespace UkTax

/-- September CPI 12-month rates, ONS D7G7, in tenths of a per cent: the year of
the September and the rate. The tax year starting the following April uses it. -/
def cpiSeptember : List (Nat × Nat) :=
  [(2021, 31), (2022, 101), (2023, 67), (2024, 17), (2025, 38)]

/-- `x` pence increased by `r` tenths of a per cent, rounded up to a multiple of
`m` pence. -/
def upRoundUp (m x r : Nat) : Nat :=
  let d := 1000 * m
  (x * (1000 + r) + d - 1) / d * m

/-- `x` pence increased by `r` tenths of a per cent, rounded to the nearest
multiple of `m` pence (halves up). -/
def upRoundNearest (m x r : Nat) : Nat :=
  (2 * x * (1000 + r) + 1000 * m) / (2000 * m) * m

/-- The nearest multiple of `m` to `x / k` (halves up). -/
def divNearest (m x k : Nat) : Nat := (2 * x + k * m) / (2 * k * m) * m

/-- Each April's uprating of `x` from the tax year starting in `from`: the tax
year it applies to (its first year), the September used, the rate, and the new
figure. -/
def uprateSteps (round : Nat → Nat → Nat) (fromYear x : Nat) : List (Nat × Nat × Nat × Nat) :=
  (cpiSeptember.filter (fun (y, _) => fromYear ≤ y)).foldl
    (fun acc (y, r) =>
      let prev := match acc.getLast? with
        | some (_, _, _, v) => v
        | none => x
      acc ++ [(y + 1, y, r, round prev r)])
    []

/-- The last figure of a chain of upratings, or the start if there are none. -/
def uprated (round : Nat → Nat → Nat) (fromYear x : Nat) : Nat :=
  match (uprateSteps round fromYear x).getLast? with
  | some (_, _, _, v) => v
  | none => x

/-- One frozen threshold: its `params` field, the rounding in words, the first
tax year at the frozen figure, the figure, and how it is rounded. -/
structure Frozen where
  field : String
  rounding : String
  fromYear : Nat
  amount : Nat
  round : Nat → Nat → Nat

/-- The thresholds uprated, in the order shown. -/
def frozenThresholds : List Frozen :=
  [ ⟨"personal_allowance_pence", "up to a multiple of £10 (ITA 2007 s57(3))", 2021,
      personalAllowance, upRoundUp 1000⟩,
    ⟨"basic_rate_limit_pence", "up to a multiple of £100 (ITA 2007 s21(3))", 2021,
      basicRateLimit, upRoundUp 10000⟩,
    ⟨"nic_upper_earnings_limit_annual_pence", "to the nearest £1 (no statutory rule)", 2021,
      upperEarningsLimitAnnual, upRoundNearest 100⟩,
    ⟨"nic_primary_threshold_annual_pence", "to the nearest £1 (no statutory rule)", 2022,
      primaryThresholdAnnual, upRoundNearest 100⟩ ]

/-- **The 2026-27 set had the frozen thresholds risen with CPI.** -/
def TaxParams.cpiUprated : TaxParams :=
  let pa := uprated (upRoundUp 1000) 2021 personalAllowance
  let brl := uprated (upRoundUp 10000) 2021 basicRateLimit
  let uel := uprated (upRoundNearest 100) 2021 upperEarningsLimitAnnual
  let pt := uprated (upRoundNearest 100) 2022 primaryThresholdAnnual
  { pa, brl,
    uelAnnual := uel, uelMonthly := divNearest 100 uel 12, uelWeekly := divNearest 100 uel 52,
    ptAnnual := pt, ptMonthly := divNearest 100 pt 12, ptWeekly := divNearest 100 pt 52 }

-- The period figures rule reproduces 2026-27's from the annual ones.
#guard divNearest 100 primaryThresholdAnnual 12 == primaryThresholdMonthly
#guard divNearest 100 primaryThresholdAnnual 52 == primaryThresholdWeekly
#guard divNearest 100 upperEarningsLimitAnnual 12 == upperEarningsLimitMonthly
#guard divNearest 100 upperEarningsLimitAnnual 52 == upperEarningsLimitWeekly

-- Worked by hand (pounds): 12,570 × 1.031 = 12,959.67, up to 12,960; × 1.101 =
-- 14,268.96, up to 14,270; × 1.067 = 15,226.09, up to 15,230; × 1.017 = 15,488.91,
-- up to 15,490; × 1.038 = 16,078.62, up to 16,080.
#guard (uprateSteps (upRoundUp 1000) 2021 personalAllowance).map (·.2.2.2) ==
  [1_296_000, 1_427_000, 1_523_000, 1_549_000, 1_608_000]
-- 37,700 × 1.031 = 38,868.7, up to 38,900; × 1.101 = 42,828.9, up to 42,900;
-- × 1.067 = 45,774.3, up to 45,800; × 1.017 = 46,578.6, up to 46,600;
-- × 1.038 = 48,370.8, up to 48,400.
#guard (uprateSteps (upRoundUp 10000) 2021 basicRateLimit).map (·.2.2.2) ==
  [3_890_000, 4_290_000, 4_580_000, 4_660_000, 4_840_000]

/-- The uprated set still meets every condition the guarantees need. -/
theorem valid_cpiUprated : TaxParams.cpiUprated.Valid := by
  refine ⟨?_, ?_, ?_, ?_, ?_, ?_, ?_, ?_, ?_, ?_, ?_, ?_, ?_, ?_⟩ <;> decide

end UkTax
