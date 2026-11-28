"""Print the synthetic population's summary for 2026-27, or the effect of other
figures (a parameter set) on it.

    uv run --project population population/run.py                      # baseline summary
    uv run --project population population/run.py --set personal_allowance_pence=1357000
    uv run --project population population/run.py --params reform.json --json
    uv run --project population population/run.py docs                 # rewrite docs/population.md

`--set` and `--params` take the fields of the engine's parameter set (see the
top of Main.lean, `paramFields`: money in pence, rates in basis points,
`uc_taper_percent` in per cent). Every figure printed is a synthetic estimate:
invented households weighted to published totals, not real households, and
only the per-household calculation is proved. See docs/population.md.
"""

from __future__ import annotations

import os

# One BLAS thread, so the calibration's sums run in the same order everywhere
# and docs/population.md can be regenerated exactly (CI checks it).
os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")
os.environ.setdefault("OMP_NUM_THREADS", "1")

import argparse  # noqa: E402
import math  # noqa: E402
import json  # noqa: E402
import pathlib  # noqa: E402
import sys  # noqa: E402
import time  # noqa: E402

import numpy as np  # noqa: E402

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import model  # noqa: E402

DOCS = model.ROOT / "docs" / "population.md"
N_DEFAULT = 30_000
SEEDS = tuple(range(1, 21))
SENSITIVITY_SEEDS = (1, 2, 3)

PA_10PC = 1_382_700  # £12,570 + 10 %, in pence
REFORMS = [
    ("pa_plus_10pc", "Personal allowance +10 %, £12,570 → £13,827 (basic rate limit unchanged; the additional "
     "rate threshold moves up £2,514 with it)",
     {"personal_allowance_pence": PA_10PC}),
    ("basic_rate_21", "Basic rate 20 % → 21 % on non-savings income (UK rates; Scottish rates unchanged)",
     {"basic_rate_bp": 2_100}),
    ("taper_125k", "Personal allowance taper starts at £125,000 instead of £100,000 (and so the additional "
     "rate threshold moves to £150,140)",
     {"personal_allowance_income_limit_pence": 12_500_000}),
    ("uc_taper_50", "Universal Credit taper 55 % → 50 %",
     {"uc_taper_percent": 50}),
]
# The two reforms with an HMRC ready reckoner row to set beside them.
RECKONER_REFORMS = ("pa_plus_10pc", "basic_rate_21")

# The sensitivity table: each row changes one assumption from the central case.
VARIANTS = [
    ("Couples' incomes correlated (ρ = 0.4, central 0)", model.Assumptions(couple_rho=0.4)),
    ("Child Benefit opt-out less common (15 % / 70 %, central 30 % / 85 %)",
     model.Assumptions(cb_opt_out_band=0.15, cb_opt_out_above=0.70)),
    ("Child Benefit opt-out more common (45 % / 95 %)",
     model.Assumptions(cb_opt_out_band=0.45, cb_opt_out_above=0.95)),
    ("Universal Credit take-up 80 % (central 87 %)", model.Assumptions(uc_takeup=0.80)),
    ("Universal Credit take-up 95 %", model.Assumptions(uc_takeup=0.95)),
    ("Tenure: the rule before the review (no adult lives with parents)", model.Assumptions(with_parents=False)),
    ("Tenure: private renting scaled down to the Census's 20 %", model.Assumptions(private_scale=0.75)),
    ("Pension bunching: half of employee parents up to £10,000 over £100,000 pay down to it",
     model.Assumptions(pension_bunching=0.5)),
]


def bn(x: float) -> str:
    return ("−" if x < 0 and round(x / 1e9, 1) != 0 else "") + f"£{abs(x) / 1e9:,.1f}bn"


def th(x: float) -> str:
    """A count in thousands, rounded to the nearest thousand."""
    return ("−" if x < 0 and round(x / 1e3) != 0 else "") + f"{abs(x) / 1e3:,.0f}k"


def summary(pop: model.Population) -> dict:
    return {"aggregates": model.aggregates(pop), "cliffs": model.cliff_exposure(pop)}


def print_summary(pop, s, out=sys.stdout):
    a, c = s["aggregates"], s["cliffs"]
    p = lambda *x: print(*x, file=out)  # noqa: E731
    p(f"Synthetic estimate, 2026-27 ({len(pop.units):,} synthetic benefit units, seed {pop.seed})")
    p(f"  benefit units {th(a['units'])}, adults {th(a['adults'])}, people aged 16+ {th(a['people_16_plus'])}, "
      f"taxpayers {th(a['taxpayers'])}")
    p(f"  income tax {bn(a['income_tax'])}; employee NICs {bn(a['nic_employee_class1_and_4'])}; "
      f"employer NICs {bn(a['nic_employer'])}")
    p(f"  Universal Credit {bn(a['universal_credit'])}; Child Benefit {bn(a['child_benefit'])}; "
      f"HICBC {bn(a['hicbc'])}; Carer's Allowance {bn(a['carers_allowance'])}")
    p("  cliffs (synthetic units behind each count in brackets; small numbers mean a rough count):")
    p(f"    working families with a child under 12, ANI £95,000-£100,000: {th(c['childcare_below_cliff'])} "
      f"({c['n_childcare_below_cliff']}); just over (£100,000-£105,000): {th(c['childcare_above_cliff'])} "
      f"({c['n_childcare_above_cliff']})")
    p(f"    Child Benefit families whose higher earner is in the HICBC band (£60,000-£80,000): "
      f"{th(c['hicbc_band'])} ({c['n_hicbc_band']})")
    p(f"    carers within £20 a week below the Carer's Allowance limit: {th(c['carers_within_20_below_limit'])} "
      f"({c['n_carers_within_20_below_limit']})")
    p(f"    people in the personal allowance taper (£100,000-£125,140): {th(c['pa_taper_people'])} "
      f"({c['n_pa_taper_people']})")


def print_reform(r, out=sys.stdout):
    p = lambda *x: print(*x, file=out)  # noqa: E731
    p(f"Synthetic estimate of the change from 2026-27 figures (static: no change in behaviour): "
      f"{json.dumps(r['params'])}")
    sb = lambda x: ("+" if x >= 0 else "-") + bn(abs(x))  # noqa: E731
    p(f"  cost to the Exchequer {bn(r['cost'])}: income tax {sb(r['income_tax_change'])}, "
      f"employee NICs {sb(r['nic_change'])}, HICBC {sb(r['hicbc_change'])}, "
      f"Universal Credit paid {sb(r['uc_change'])}")
    p(f"  benefit units better off {th(r['winners'])} (mean £{r['mean_gain_winners']:,.0f} a year), "
      f"worse off {th(r['losers'])} (mean £{-r['mean_loss_losers']:,.0f} a year), unchanged {th(r['unchanged'])}")


def parse_sets(items) -> dict:
    out = {}
    for item in items or []:
        k, _, v = item.partition("=")
        out[k] = int(v)
    return out


def main() -> None:
    ap = argparse.ArgumentParser(description="Synthetic population summary (2026-27)")
    ap.add_argument("command", nargs="?", default="summary", choices=["summary", "docs"])
    ap.add_argument("--n", type=int, default=N_DEFAULT, help="synthetic benefit units (default 30000)")
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--binary", default=str(model.DEFAULT_BINARY))
    ap.add_argument("--params", help="JSON file with a parameter set")
    ap.add_argument("--set", action="append", metavar="FIELD=VALUE", help="one parameter (repeatable)")
    ap.add_argument("--json", action="store_true")
    args = ap.parse_args()
    if args.command == "docs":
        write_docs(args.n, args.binary)
        return
    params = {}
    if args.params:
        params.update(json.loads(pathlib.Path(args.params).read_text()))
    params.update(parse_sets(args.set))
    pop = model.build(args.n, args.seed, args.binary)
    if params:
        r = model.reform(pop, params, args.binary)
        if args.json:
            print(json.dumps({k: v for k, v in r.items() if k != "delta"}, indent=1))
        else:
            print_reform(r)
    else:
        s = summary(pop)
        if args.json:
            print(json.dumps(s, indent=1))
        else:
            print_summary(pop, s)


# ----------------------------------------------------------------- the docs


def headlines(s: dict, reforms: dict) -> dict:
    """The figures the sensitivity table follows."""
    a, c = s["aggregates"], s["cliffs"]
    return {
        "income_tax": a["income_tax"],
        "nic_employee": a["nic_employee_class1_and_4"],
        "universal_credit": a["universal_credit"],
        "child_benefit": a["child_benefit"],
        "hicbc": a["hicbc"],
        "hicbc_band": c["hicbc_band"],
        "pa_taper_people": c["pa_taper_people"],
        "childcare_below_cliff": c["childcare_below_cliff"],
        "funded_hours_below_cliff": c["funded_hours_below_cliff"],
        "pa_plus_10pc_tax": -reforms["pa_plus_10pc"]["income_tax_change"],
        "basic_rate_21_tax": reforms["basic_rate_21"]["income_tax_change"],
    }


HEADLINE_LABELS = [
    ("income_tax", "Income tax", bn),
    ("nic_employee", "Employee NICs", bn),
    ("universal_credit", "Universal Credit", bn),
    ("child_benefit", "Child Benefit", bn),
    ("hicbc", "HICBC", bn),
    ("hicbc_band", "HICBC band families", th),
    ("pa_taper_people", "People in the taper", th),
    ("childcare_below_cliff", "Childcare, just below £100k", th),
    ("funded_hours_below_cliff", "Funded hours, just below (England)", th),
    ("pa_plus_10pc_tax", "PA +10 %: income tax", bn),
    ("basic_rate_21_tax", "Basic rate +1p: income tax", bn),
]


def write_docs(n: int, binary) -> None:
    t0 = time.time()
    runs = []
    for seed in SEEDS:
        pop = model.build(n, seed, binary)
        s = summary(pop)
        reforms = {key: model.reform(pop, params, binary) for key, _, params in REFORMS}
        for r in reforms.values():
            del r["delta"]
        extra = untargeted(pop)
        runs.append((pop if seed == SEEDS[0] else None, s, reforms, extra))
        print(f"seed {seed} done ({time.time() - t0:.0f}s)", file=sys.stderr)
    sens = []
    for label, a in VARIANTS:
        rows = []
        for seed in SENSITIVITY_SEEDS:
            pop = model.build(n, seed, binary, assumptions=a)
            reforms = {key: model.reform(pop, params, binary) for key, _, params in REFORMS
                       if key in RECKONER_REFORMS}
            rows.append(headlines(summary(pop), reforms))
        sens.append((label, rows))
        print(f"{label} done ({time.time() - t0:.0f}s)", file=sys.stderr)
    DOCS.write_text(render(runs, sens, n))
    print(f"wrote {DOCS}", file=sys.stderr)


def untargeted(pop: model.Population) -> dict:
    """Figures the weights were not fitted to, to compare with published ones."""
    w = pop.weights
    out = {"higher": 0.0, "additional": 0.0, "basic": 0.0}
    for wi, u in zip(w, pop.units):
        for a, p in zip(u.adults, u.out["people"]):
            if p["tax"] <= 0:
                continue
            if p["step3"] > 125_140:
                out["additional"] += wi
            elif p["step3"] > 37_700:
                out["higher"] += wi
            else:
                out["basic"] += wi
    # Tenure of the units that head a home of their own (a grown-up child in
    # their parents' home is in the parents' household, as in the Census).
    heads = float(sum(wi for wi, u in zip(w, pop.units) if u.tenure != "with_parents"))
    for ten in ("owned", "social", "private"):
        out[f"tenure_{ten}"] = float(sum(wi for wi, u in zip(w, pop.units) if u.tenure == ten)) / heads
    out["with_parents"] = float(sum(wi for wi, u in zip(w, pop.units) if u.tenure == "with_parents"))
    out["heads"] = heads
    # Universal Credit's housing element: claimants by tenure and the money.
    uc = [(wi, u) for wi, u in zip(w, pop.units) if u.out["uc"] > 0]
    out["uc_private"] = float(sum(wi for wi, u in uc if u.tenure == "private"))
    out["uc_social"] = float(sum(wi for wi, u in uc if u.tenure == "social"))
    out["design_effect"] = float(len(w) * (w @ w) / w.sum() ** 2)
    ratio = w / np.array([u.design_weight for u in pop.units])
    out["ratio_p1"], out["ratio_p99"] = (float(x) for x in np.percentile(ratio, [1, 99]))
    return out


def _mean(values):
    return sum(values) / len(values)


def _est(values, fmt):
    """The mean over seeds, with the lowest and highest seed in brackets."""
    lo, hi = min(values), max(values)
    m = fmt(_mean(values))
    return m if fmt(lo) == fmt(hi) else f"{m} ({fmt(lo)} to {fmt(hi)})"


def _signed(fmt):
    """+/− and the size; 0 when it rounds to nothing."""
    def f(x):
        body = fmt(abs(x))
        if body in ("£0.0bn", "0k"):
            return "0"
        return ("+" if x >= 0 else "−") + body
    return f


def render(runs, sens, n: int) -> str:
    pop0, s0, r0, e0 = runs[0]
    m = pop0.margins
    hm, dwp, ons = m["hmrc"], m["dwp"], m["ons"]
    agg = [r[1]["aggregates"] for r in runs]
    cl = [r[1]["cliffs"] for r in runs]
    ex = [r[3] for r in runs]
    ns = len(runs)
    L = []
    w = L.append
    w("# A synthetic population for 2026-27")
    w("")
    w("> **Every figure on this page is a synthetic estimate.** The households are invented, not")
    w("> real ones; they are weighted to published totals from open statistics. Only the")
    w("> calculation for each household (`uktax`, the proved Lean model) is proved; the")
    w("> population itself (which households exist, their incomes, their weights) is ordinary")
    w("> statistical code in `population/`, and is not. The figures are rough. Each is given only at")
    w("> the level the evidence below supports: see [What can be quoted](#what-can-be-quoted).")
    w("")
    w("Generated by `uv run --project population population/run.py docs` "
      f"({n:,} synthetic benefit units, seeds 1 to {ns}). A figure is the mean over the {ns} seeds; in")
    w("brackets, the lowest and highest seed. That spread is **sampling noise only**: the uncertainty")
    w("from the assumptions is larger, and is in [Sensitivity](#sensitivity-the-stated-uncertainty).")
    w("CI regenerates this page and fails if it differs. Do not edit by hand.")
    w("")
    w("## What this is and isn't")
    w("")
    w("- **Synthetic, not real households.** No survey or administrative record is used: no Family")
    w("  Resources Survey, no Survey of Personal Incomes microdata, nothing from the UK Data Service.")
    w("  The households are drawn by rules (`population/model.py`) from published tables, and then")
    w("  weighted so that their totals match those tables.")
    w("- **Open data only.** Every source is published under the Open Government Licence v3.0 and")
    w("  downloaded without an account or key (list below). `population/fetch.py` downloads them and")
    w("  extracts the figures into `population/margins.json`, with each file's SHA-256.")
    w("- **Rough.** The published totals fix how many households of each kind there are and how")
    w("  many taxpayers in each income range, but not how incomes combine within a household. That")
    w("  comes from assumptions (below), and it matters most for the cliffs.")
    w("- **Proved per household, not as a population.** Each household's income tax, NICs, HICBC,")
    w("  Child Benefit, Universal Credit and Carer's Allowance come from `uktax`. The weights,")
    w("  totals and counts are statistics, with no proof.")
    w("- **The unit is the benefit unit**: a single adult or a couple, with their dependent")
    w("  children. A household of several adults (grown-up children, sharers) is several units here.")
    w(f"  There are about {th(_mean([a['units'] for a in agg]))} units against "
      f"{th(ons['families_2025']['households'])} households (ONS, 2025).")
    w("")
    w("## What can be quoted")
    w("")
    w("Each figure below at the level the evidence supports, and no further. The reasons are in")
    w("the sections that follow.")
    w("")
    def about(x):
        """Rounded to half a step of its first digit (748k: 750,000)."""
        step = 10 ** math.floor(math.log10(x)) / 2
        return f"about {round(x / step) * step:,.0f}"
    sens_d = {label: {k: _mean([r[k] for r in rows_]) for k in rows_[0]} for label, rows_ in sens}
    by_seed0 = {seed: headlines(r[1], r[2]) for seed, r in zip(SEEDS, runs)}
    sens_c = {k: _mean([by_seed0[sd][k] for sd in SENSITIVITY_SEEDS]) for k in by_seed0[SEEDS[0]]}
    bunch = next(d for label, d in sens_d.items() if label.startswith("Pension bunching"))
    bunch_up = bunch["childcare_below_cliff"] / sens_c["childcare_below_cliff"] - 1
    it_gap = _mean([a['income_tax'] for a in agg]) / hm["taxpayers_all_ranges_2026_27"]["liability"] - 1
    w("| Figure | Synthetic estimate | Level | Why |")
    w("|---|--:|---|---|")
    liab = hm["taxpayers_all_ranges_2026_27"]["liability"]
    w(f"| Income tax, 2026-27 | {bn(_mean([a['income_tax'] for a in agg]))} | model check, with caveats | "
      f"{100 * it_gap:+.0f} % against HMRC's projected {bn(liab)}; deductions beyond the pension minimum are missing |")
    w(f"| Child Benefit, 2026-27 | {bn(_mean([a['child_benefit'] for a in agg]))} | model check, with caveats | "
      f"families are fitted to HMRC's counts; 53 weekly payments in the year against a spending forecast |")
    w(f"| Employee and employer NICs | {bn(_mean([a['nic_employee_class1_and_4'] for a in agg]))}, "
      f"{bn(_mean([a['nic_employer'] for a in agg]))} | known overshoot: do not quote as estimates | "
      "well above receipts; salary sacrifice and the Employment Allowance are missing |")
    w(f"| Universal Credit spending | {bn(_mean([a['universal_credit'] for a in agg]))} | known overshoot: do not quote "
      "as an estimate | above DWP's forecast for reasons listed below |")
    w(f"| Child Benefit families whose higher earner is in the HICBC band | "
      f"{th(_mean([c['hicbc_band'] for c in cl]))} | order of magnitude (\"{about(_mean([c['hicbc_band'] for c in cl]))}\") | "
      "who opts out, and how couples' incomes pair, are assumptions; see the sensitivity table |")
    w(f"| People in the personal allowance taper | {th(_mean([c['pa_taper_people'] for c in cl]))} | "
      f"order of magnitude (\"{about(_mean([c['pa_taper_people'] for c in cl]))}\") | taxpayers by range are fitted, "
      "the spread within £100,000 to £150,000 is drawn |")
    w(f"| Working families just below the £100,000 childcare limit | {th(_mean([c['childcare_below_cliff'] for c in cl]))} | "
      "order of magnitude only (\"tens of thousands\"), and biased low | a few dozen sampled families a seed; "
      f"no bunching (the illustrative bunching case raises it {bunch_up:.0%}), couples independent |")
    w(f"| The same in England with a child aged 0 to 4 (funded hours) | {th(_mean([c['funded_hours_below_cliff'] for c in cl]))} | "
      "order of magnitude only (\"about ten thousand\"), biased low | about two dozen sampled families a seed; the same biases |")
    w(f"| Reform costs | see [Changing the figures](#changing-the-figures) | static estimates, \"in line with\" "
      "HMRC's ready reckoner | no behaviour, UK-wide, full year; HMRC's figures are none of these |")
    w("")
    w("Everything on this page, quoted or not, is a synthetic estimate from open data, rough, and")
    w("not proved at the population level.")
    w("")
    w("## Sources")
    w("")
    w("| Source | Publisher | Licence | Retrieved | Used for |")
    w("|---|---|---|---|---|")
    used = {
        "hmrc_t2_5": "taxpayers by income range (target); tax and income by range (check)",
        "hmrc_t2_2": "taxpayers by country (target)",
        "hmrc_t2_1": "taxpayers over State Pension age (target); by marginal rate (check)",
        "hmrc_t3_6": "income from work and pensions by range, 2023-24: how each person's income is split (shares)",
        "hmrc_t3_7": "income from property, interest and dividends by range, 2023-24: the same (shares)",
        "hmrc_cb": "Child Benefit families by size, opted out, children by age (targets)",
        "hmrc_receipts": "income tax and NICs receipts 2025-26 (check)",
        "hmrc_trr": "costs of illustrative changes (comparison for the reforms)",
        "dwp_bect": "Universal Credit, Carer's Allowance caseloads (targets); spending forecasts (check)",
        "ons_families": "families by type and number of children, grown-up children living with "
                        "parents (targets); households (check)",
        "ons_mye": "people aged 16+ by country and age (targets), ages (draws)",
        "census_tenure": "tenure (check)",
        "uc_share_with_children_aug_2026": "share of UC households with children (target)",
        "private_rent_uk_monthly_oct_2026": "private rents (draws)",
        "private_rent_london_monthly_oct_2026": "private rents in London (draws)",
        "social_rent_weekly_england_2025_26": "social rents (draws)",
    }
    for sid, src in m["sources"].items():
        w(f"| [{src['title']}]({src['url']}) | {src['publisher']} | [OGL v3.0]({src['licence_url']}) | "
          f"{src['retrieved']} | {used.get(sid, '')} |")
    w("")
    w("Files are checked by their SHA-256 in `population/margins.json`. The four figures published")
    w("only as text (the rows whose title is a quotation) have no file to checksum: each links to the")
    w("dated edition it was read from, and the date is when the sentence was last checked there.")
    w("Nothing needed an account or key: the DWP's Stat-Xplore was not used (its tables need")
    w("registration for the API); its published release text gives the one Universal Credit split")
    w("used.")
    w("")
    w("**2023-24 tables.** HMRC Tables 3.6 and 3.7 (income by source, 2023-24) are used only as")
    w("shares: within each income range, the share of income from each source and the share of people")
    w("with it. They are not uprated. The shares are applied to 2026-27 incomes in ranges with the")
    w("same cash limits, so someone at £50,000 in 2026-27 gets the mix of someone at £50,000 in")
    w("2023-24, who was a little higher up the distribution then (incomes have grown since); that")
    w("tilts the mix slightly towards that of higher incomes.")
    w("")
    w("## How the population is built")
    w("")
    w(f"1. **Draw** {n:,} benefit units: single adults, couples, lone parents and couples with 1, 2 or")
    w("   3+ children, people over 66 (pensioners), in the proportions of the ONS family counts.")
    w("   Country and London by population. Children's ages from Child Benefit's single-year counts.")
    w("2. **Incomes.** A working adult draws an income range from HMRC's 2026-27 projection (Table 2.5),")
    w("   or an income below the personal allowance; within the range, from a curve with the range's")
    w("   published mean income. The income is split into pay or self-employment, property, interest")
    w("   and dividends by that range's shares (HMRC Tables 3.6 and 3.7, 2023-24); workers aged 55 to 65")
    w("   may also draw a private pension. People over 66 get a")
    w("   State Pension near the full new rate and the rest from their own range draw. Employees paid")
    w("   £10,000 or more pay the automatic-enrolment minimum (5 % of qualifying earnings) by net pay.")
    w("   The ranges above £100,000 are drawn more often and weighted down, so each has enough units;")
    w(f"   so are parents' draws in £50,000 to £150,000 ({model.PARENT_OVERSAMPLE:.0f} times as often),")
    w("   for the childcare and HICBC cliffs. Partners' range draws are independent (an assumption).")
    w("3. **Housing, caring, health.** Some single adults of working age, most of them young, live in")
    w("   their parents' home (no rent of their own; ONS counts at least "
      f"{th(ons['families_2025']['non_dependent_children_only'])} grown-up children living with")
    w("   their parents). The rest get a tenure by income and age; private rents around ONS's average")
    w("   (London's in London), with a Local Housing Allowance below it; social rents around the")
    w("   Regulator's average. Some low earners are carers; some adults not in work have limited")
    w("   capability for work. Families register for Child Benefit, and high earners opt out, by")
    w("   assumption; Universal Credit is claimed by 87 % of those entitled.")
    w("4. **Compute** every adult with `uktax` (`.lake/build/bin/uktax`): partners first, then the")
    w("   head, whose Universal Credit claim counts the partner's earnings net of tax, NICs and pension")
    w("   contributions, and any Carer's Allowance. Child Benefit and the HICBC go to the partner with")
    w("   the higher adjusted net income, on whom the charge falls.")
    w("5. **Weight** the units by minimum-entropy calibration: weights as close as possible to the")
    w("   design weights such that the weighted totals equal the published targets (next section).")
    w("   Taxpayer counts, Universal Credit, Child Benefit and Carer's Allowance counts use the")
    w("   engine's results, so the weights are fitted after the calculation. Each target counts the")
    w("   same thing as the units' contribution to it: ONS's people aged 16 and over include")
    w("   dependent children aged 16 to 19, so those children count towards them as well as adults.")
    w("")
    w("Money totals (tax, NICs, benefit spending) are **not** targets. They are the check.")
    w("")
    w("## Calibration fit")
    w("")
    w(f"All {len(pop0.targets)} targets are met to within 1e-6 (relative) in every seed. The weights")
    w("stay within 1/25 and 25 times the design weights by construction; the 1st to 99th percentiles")
    w(f"of the ratio are {e0['ratio_p1']:.2f} to {e0['ratio_p99']:.2f} (seed 1), and the design effect of the")
    w(f"weights (including the oversampling) is {_est([e['design_effect'] for e in ex], lambda x: f'{x:.2f}')}.")
    w("")
    w("| Target | Published | Synthetic (seed 1) | Source |")
    w("|---|--:|--:|---|")
    for (name, val, src), fit in zip(pop0.targets, pop0.fitted):
        w(f"| {name} | {val / 1e3:,.0f}k | {fit / 1e3:,.0f}k | {src} |")
    w("")
    w(f"Of the {th(ons['population_mid_2025']['uk']['16_plus'])} people aged 16 and over, "
      f"{th(_mean([a['adults'] for a in agg]))} are adults of a benefit unit and "
      f"{th(_mean([a['people_16_plus'] - a['adults'] for a in agg]))} dependent children aged 16 to 19.")
    w("")
    w("Figures the weights were not fitted to:")
    w("")
    rate = hm["taxpayers_by_rate_2026_27"]
    ten = ons["tenure_census_2021_england_wales"]
    w("| Figure | Published | Synthetic estimate |")
    w("|---|--:|--:|")
    w(f"| basic rate taxpayers (incl. savers) | {th(rate['basic'] + rate['savers'])} | {_est([e['basic'] for e in ex], th)} |")
    w(f"| higher rate taxpayers | {th(rate['higher'])} | {_est([e['higher'] for e in ex], th)} |")
    w(f"| additional rate taxpayers | {th(rate['additional'])} | {_est([e['additional'] for e in ex], th)} |")
    for k, label in (("owned", "owner-occupied"), ("social", "social rented"), ("private", "private rented")):
        pub = ten["owned" if k == "owned" else "social_rented" if k == "social" else "private_rented"] / ten["all"]
        w(f"| {label} (share; Census 2021 households, England and Wales; units with a home of their own) | {pub:.0%} | "
          f"{_est([e['tenure_' + k] for e in ex], lambda x: f'{x:.0%}')} |")
    w("")
    w("The marginal rate here is from the engine's Step 3 income against the UK limits, so Scottish")
    w("taxpayers are classed by the UK bands; HMRC classes them by their own.")
    w("")
    w("**Tenure.** Before the review, every single adult had a home of their own, and a young single")
    w("adult on a low income rented privately with a 60 % chance, including the many who in fact live")
    w("in their parents' home; private renting came out at 26 % to 27 % of units against the")
    w(f"Census's 20 %. Now about {th(_mean([e['with_parents'] for e in ex]))} single adults live with their")
    w("parents (fitted to ONS's count), with no rent and no housing element, and the shares above")
    priv_gap = 100 * (_mean([e['tenure_private'] for e in ex]) - ten["private_rented"] / ten["all"])
    w(f"are of the units with a home of their own. Private renting is still about {priv_gap:.0f} points high. Part")
    w("of that is the unit: the Census counts a shared house once, and here each sharer (each benefit")
    w("unit) counts, and sharers mostly rent privately; part is the tenure rule, which has no open")
    w("table by income behind it. Universal Credit's housing element goes to "
      f"{th(_mean([e['uc_private'] for e in ex]))} private and {th(_mean([e['uc_social'] for e in ex]))} social")
    w("renters here (the total is a target); the sensitivity table shows what the rule does to")
    w("Universal Credit spending: scaling private renting down to the Census's share moves it by")
    w(f"{_signed(bn)(sens_d[VARIANTS[6][0]]['universal_credit'] - sens_c['universal_credit'])}.")
    w("")
    w("## Totals against outturn and forecasts")
    w("")
    rec = hm["receipts_2025_26"]
    w("| | Synthetic estimate 2026-27 | Published | Gap |")
    w("|---|--:|--:|--:|")

    def gap(x, ref):
        return f"{100 * (x / ref - 1):+.0f} %"
    rows = [
        ("Income tax", "income_tax", liab, "HMRC projected liabilities 2026-27 (Table 2.5)"),
        ("Employee NICs (Class 1 and Class 4)", "nic_employee_class1_and_4", rec["class1_employee"] + rec["sa_class2_4"],
         "HMRC receipts 2025-26: Class 1 employee + SA Class 2 and 4"),
        ("Employer Class 1 NICs", "nic_employer", rec["class1_employer"], "HMRC receipts 2025-26"),
        ("Universal Credit", "universal_credit", dwp["uc_spend"], "DWP forecast 2026-27"),
        ("Child Benefit", "child_benefit", dwp["child_benefit_spend"], "DWP/HMRC forecast 2026-27"),
        ("Carer's Allowance", "carers_allowance", dwp["carers_allowance_spend"], "DWP forecast 2026-27"),
    ]
    for label, key, ref, src in rows:
        vals = [a[key] for a in agg]
        w(f"| {label} | {_est(vals, bn)} | {bn(ref)} ({src}) | {gap(_mean(vals), ref)} |")
    w(f"| HICBC | {_est([a['hicbc'] for a in agg], bn)} | no open table fetched | |")
    w("")
    w("What the gaps mean:")
    w("")
    w("- **Income tax** is a few per cent high. The income in each HMRC range matches HMRC's within")
    w("  a per cent or two (it is drawn to), so the excess is in the deductions: only the")
    w("  automatic-enrolment minimum pension contribution is modelled, not larger contributions, salary")
    w("  sacrifice, relief at source, Gift Aid, losses, the Marriage Allowance or the married")
    w("  couple's allowance. Receipts also differ from liabilities by timing.")
    w("- **NICs** are well above 2025-26 receipts: a known overshoot, not an estimate. Pay is")
    w("  somewhat high (pay is the residual of each range's income after other sources), salary")
    w("  sacrifice is not modelled, and the employer figure ignores the Employment Allowance (up to")
    w("  £10,500 per employer) and the lag of receipts after the April 2025 rise. Employer NICs are on")
    w("  this population's pay only.")
    w("- **Universal Credit** is high. Before the review the figure was also inflated by about 2m")
    w("  extra adults: the adult targets were ONS's whole population aged 16 and over, which includes")
    w("  about 2m dependent children aged 16 to 19 whom the units counted as children, so the weights")
    w("  made up the difference with extra adults, many of them low-income singles on Universal")
    w("  Credit. Counting those children as people aged 16+ took about £3.4bn off the figure")
    w("  (seeds 1 to 3, measured with that change alone when it was made).")
    w("  Letting grown-up children live with their parents (no housing element) puts a little back:")
    w("  the number of households with the housing element is a target, so the weights move it to")
    w("  other renters, who pay more rent (the tenure rows of the sensitivity table). What remains:")
    w("  every claimant with the health element is given the protected (higher) rate; private")
    w("  renting is high (above); rents and the")
    w("  87 % take-up are assumptions; capital, the minimum income floor, the disabled child elements")
    w("  and childcare costs are not modelled; and UC households are only those whose adults have pay")
    w("  or a trade alone.")
    w("- **Child Benefit**: the engine pays 53 weeks in 2026-27 (53 Mondays); the forecast is a")
    w("  spending figure. Families are fitted to August 2025 counts.")
    w("")
    w("## Cliffs: how many households sit near each")
    w("")
    w("Counts of benefit units (people where stated), synthetic estimates. The last two columns give")
    w(f"the number of synthetic units each count rests on: the mean in one seed, and the total over all")
    w(f"{ns} seeds (the mean count draws on all of them).")
    w("")
    w("| Cliff | Synthetic estimate | Units per seed | Units, all seeds |")
    w("|---|--:|--:|--:|")

    def crow(label, key):
        nn = [c["n_" + key] for c in cl]
        w(f"| {label} | {_est([c[key] for c in cl], th)} | {_mean(nn):,.0f} | {sum(nn):,} |")
    crow("Working families with a child under 12 and a parent's adjusted net income £95,000 to £100,000, "
         "neither over (just below the £100,000 limit for Tax-Free Childcare, UK-wide)", "childcare_below_cliff")
    crow("the same, a parent £100,000 to £105,000 (just above it)", "childcare_above_cliff")
    crow("working families with a child under 12 over the limit (all)", "childcare_families_over_limit")
    crow("England only, with a child aged 0 to 4 (the working-parent funded hours), just below", "funded_hours_below_cliff")
    crow("England only, with a child aged 0 to 4, just above", "funded_hours_above_cliff")
    crow("Child Benefit families whose higher earner's adjusted net income is in the HICBC band "
         "(£60,000 to £80,000)", "hicbc_band")
    crow("Child Benefit families paying the HICBC", "hicbc_paying")
    crow("Carers on Carer's Allowance with net earnings within £20 a week below the £204 limit (people)",
         "carers_within_20_below_limit")
    crow("Carers just over the limit, within £20 a week, who lose it (people)", "carers_within_20_above_limit")
    crow("People in the personal allowance taper (£100,000 to £125,140, a 60 % marginal rate)", "pa_taper_people")
    crow("People £0 to £5,000 below the taper (£95,000 to £100,000)", "pa_taper_within_5k_below")
    crow("Universal Credit households in work (on the 55 % taper)", "uc_in_work")
    w("")
    w("The childcare counts need both parents (or the lone parent) to earn at least the minimum")
    w("(£10,574.72 a year), and do not ask whether the family uses paid childcare: they count who is")
    w("exposed, not who loses. How much each loses is in [`cliffs.md`](cliffs.md) for typical")
    w("households. Three things bias them, in directions that can be stated but not sized from open")
    w("data:")
    w("")
    w("- **No bunching.** People just over £100,000 can pay into a pension or sacrifice salary to")
    w("  come back under it, and with a cliff of thousands of pounds many will. Here nobody does, so")
    w("  the count just above is too high and the count just below too low. The sensitivity table")
    w("  shows one assumed amount of it; HMRC publishes no open table of it.")
    w("- **Partners' incomes are drawn independently.** High earners tend to partner high earners;")
    w("  here they do not, which puts too few couples with both partners high up. The sensitivity")
    w("  table shows a correlation of 0.4.")
    w("- **Few sampled families.** Even with parents oversampled, each seed has only a few dozen")
    w("  families near the childcare limit (the columns above). The counts are an order of magnitude.")
    w("")
    w("The HICBC band count uses the higher earner's adjusted net income, as the charge does.")
    w("")
    w("## Sensitivity: the stated uncertainty")
    w("")
    w("The seed ranges above are sampling noise only. The larger uncertainty is in the assumptions no")
    w("open table fixes. Each row below changes one of them and reruns the population (seeds "
      f"{', '.join(map(str, SENSITIVITY_SEEDS))},")
    w("the same random draws, so the change is the assumption's, not noise), and gives the change in")
    w("each headline from the central case on those seeds. Treat the spread across rows as the")
    w("stated uncertainty of each figure.")
    w("")
    by_seed = {seed: headlines(r[1], r[2]) for seed, r in zip(SEEDS, runs)}
    central_rows = [by_seed[s] for s in SENSITIVITY_SEEDS]
    keys = [k for k, _, _ in HEADLINE_LABELS]
    w("| Assumption | " + " | ".join(lab for _, lab, _ in HEADLINE_LABELS) + " |")
    w("|---|" + "--:|" * len(keys))
    w("| **Central case** (mean of seeds " + ", ".join(map(str, SENSITIVITY_SEEDS)) + ") | "
      + " | ".join(fmt(_mean([c[k] for c in central_rows])) for k, _, fmt in HEADLINE_LABELS) + " |")
    for label, rows_ in sens:
        cells = []
        for k, _, fmt in HEADLINE_LABELS:
            d = _mean([r[k] for r in rows_]) - _mean([c[k] for c in central_rows])
            cells.append(_signed(fmt)(d))
        w(f"| {label} | " + " | ".join(cells) + " |")
    w("")
    w("Every assumption here is a choice, not a published figure: the correlation of 0.4, the")
    w("opt-out rates, the take-up range and the amount of bunching are illustrative. The weights keep")
    w("every target fixed in every row, so Universal Credit households, Child Benefit families and")
    w("opt-outs stay at the published counts; what moves is who they are. The NICs overshoot and the")
    w("other gaps above are not in the table: they come from what is not modelled at all.")
    w("")
    w("## Changing the figures")
    w("")
    w("The same population, run again with other figures (the parameter set of PR #33 and #34, passed")
    w("to `uktax` as `params`). Cost is to the Exchequer: the rise in households' net income (income")
    w("less income tax, employee NICs and the HICBC, plus Child Benefit, Universal Credit and Carer's")
    w("Allowance). **Static**: nobody changes what they earn or how; UK-wide; for the full year")
    w("2026-27.")
    w("")
    w("| Change | Cost (synthetic estimate; negative raises money) | Change in income tax | Better off | Worse off | Mean gain of those better off |")
    w("|---|--:|--:|--:|--:|--:|")
    for key, label, params in REFORMS:
        rs = [r[2][key] for r in runs]
        w(f"| {label} | {_est([r['cost'] for r in rs], bn)} | {_est([r['income_tax_change'] for r in rs], _signed(bn))} | "
          f"{_est([r['winners'] for r in rs], th)} | {_est([r['losers'] for r in rs], th)} | "
          f"{_est([r['mean_gain_winners'] for r in rs], lambda x: f'£{x:,.0f}')} |")
    w("")
    rr = hm["ready_reckoner"]
    pa = [-r[2]["pa_plus_10pc"]["income_tax_change"] for r in runs]
    pa_rest = [-r[2]["pa_plus_10pc"]["income_tax_change_outside_scotland"] for r in runs]
    br = [r[2]["basic_rate_21"]["income_tax_change"] for r in runs]
    w("**Against HMRC's ready reckoner** (June 2025). The comparison is of the change in income tax")
    w("alone, not the net cost above (which also counts Universal Credit taking back part of a gain).")
    w("HMRC's figures are not like these, in four ways: they include people's responses to the change;")
    w("they leave out the Scottish income tax and the Welsh rates, which go to the devolved")
    w("governments; the 2026-27 column is part of a year (receipts lag); and they are for later years,")
    w("with higher incomes. So the yardstick is HMRC's 2027-28 column, the first full year, and the")
    w("estimates here are **in line with** HMRC's, not a match:")
    w("")
    w(f"- **Personal allowance +10 %**: HMRC {bn(rr['personal_allowance_10pc']['2027_28'])} (2027-28). Here, "
      f"static: {_est(pa, bn)} UK-wide, {_est(pa_rest, bn)} leaving out")
    w("  Scottish taxpayers (a rough stand-in for leaving out the devolved income tax: their savings")
    w("  and dividend tax is not devolved, and the Welsh rates are still in).")
    w(f"- **Basic rate +1p**: HMRC {bn(rr['basic_rate_1p']['2027_28'])} (2027-28). Here, static: {_est(br, bn)}.")
    w("  The Scottish rates do not change (as in HMRC's); the savings basic rate does not change either.")
    w("")
    w(f"The static UK-wide figures here are {_mean(pa) / rr['personal_allowance_10pc']['2027_28']:.0%} and "
      f"{_mean(br) / rr['basic_rate_1p']['2027_28']:.0%} of HMRC's 2027-28 figures.")
    w("The differences pull both ways: 2027-28's higher incomes make HMRC's larger, leaving out the")
    w("devolved tax makes it smaller, and behaviour shrinks the yield of a rise. So agreement within")
    w("about a tenth is all the comparison can show. It is a check of scale, not a validation: it")
    w("could not tell a good population from one a few per cent out.")
    w("")
    w("By hand: a basic rate taxpayer with income over £13,827 gains £251.40 from a 10 % higher")
    w("allowance, a higher rate taxpayer £502.80 (the income where the 40 % rate starts moves up with")
    w("it), and")
    w(f"someone in the taper up to £502.80; with about {th(rate['all'])} taxpayers that is roughly")
    w("£10bn to £13bn. The higher rate limit, where the additional rate starts, is twice the allowance")
    w("plus the income at which the taper starts (ITA 2007 s10(5A)), so it moves with both: up £2,514")
    w("with a 10 % higher allowance (£125.70 more for each additional rate taxpayer, 5 % of it), and")
    w("up £25,000, to £150,140, when the taper starts at £125,000. That change gives everyone with")
    w("taxable income over £150,140 £1,250 (5 % of £25,000), and adjusted net incomes between")
    w("£100,000 and £150,140 up to £5,000 (£12,500 more allowance at 40 % at £125,000); HMRC has "
      f"{th(next(r['taxpayers'] for r in hm['taxpayers_by_range_2026_27'] if r['lower'] == 100_000))}")
    w("taxpayers between £100,000 and £150,000 and "
      f"{th(sum(r['taxpayers'] for r in hm['taxpayers_by_range_2026_27'] if r['lower'] >= 150_000))} above.")
    w("")
    w("To run another set:")
    w("")
    w("```sh")
    w("uv run --project population population/run.py --set personal_allowance_pence=1357000")
    w("uv run --project population population/run.py --params my-figures.json --json")
    w("```")
    w("")
    w("## How rough")
    w("")
    w("Three kinds of uncertainty, largest first:")
    w("")
    w("1. **Assumptions where no open table exists.** How incomes pair within couples (independent")
    w("   here), who opts out of Child Benefit, who claims Universal Credit, who is a carer or has")
    w("   limited capability for work, tenure and rents, who bunches below £100,000, and how")
    w("   investment income splits between working-age people and pensioners. The weights fix the")
    w("   totals, not these joint patterns. The [sensitivity table](#sensitivity-the-stated-uncertainty)")
    w("   sizes four of them. Counts of small groups near a cliff can be out by a factor of two;")
    w("   national money totals by a few per cent to a few tens of per cent (see the gaps above).")
    w("2. **The published figures themselves.** HMRC's 2026-27 income figures are projections from")
    w("   the 2023-24 Survey of Personal Incomes; ONS family counts are Labour Force Survey estimates")
    w("   with 95 % intervals of about ±1 % to ±10 %; the income splits by source are 2023-24's; the")
    w("   Child Benefit counts are August 2025's.")
    w(f"3. **Sampling of the synthetic units.** The ranges over {ns} seeds above show it: small for")
    w("   totals, larger for the cliff counts.")
    w("")
    w("## Known weaknesses, and what would improve them most")
    w("")
    w("- **Couples' incomes are drawn independently**, and **nobody bunches below £100,000.** These")
    w("  matter most for the £100,000 and HICBC cliffs. An open table of couples' joint incomes (for")
    w("  example ONS's household income distributions by family type), and of pension contributions")
    w("  by income, would give targets for them.")
    w("- **Pension Credit, Housing Benefit, council tax and its reductions, disability benefits,")
    w("  Tax-Free Childcare and the funded hours are not in the totals**, though the engine computes")
    w("  them. Adding Pension Credit and PIP flags would cover most of the remaining spending.")
    w("- **Deductions**: only the automatic-enrolment minimum. HMRC's private pension statistics")
    w("  (open) would let contributions above the minimum and relief at source be fitted.")
    w("- **Universal Credit**: no capital, no minimum income floor, no disabled child elements, no")
    w("  childcare costs; every health element at the protected rate. DWP's published element counts")
    w("  could be added as targets one by one.")
    w("- **Regions**: only the four countries and London, which is all the engine needs except for")
    w("  rents.")
    w("")
    w("## Running it")
    w("")
    w("```sh")
    w("lake build uktax                                   # the engine")
    w("python3 population/fetch.py                        # optional: download the sources again")
    w("uv run --project population population/run.py      # baseline summary")
    w("uv run --project population python -m unittest discover -s population/tests")
    w("uv run --project population population/run.py docs # this page")
    w("```")
    w("")
    return "\n".join(L)


if __name__ == "__main__":
    main()
