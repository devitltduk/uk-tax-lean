// The household and the reform as plain data, with no page in sight, so the
// same code builds the model's input in the browser and in the Node tests.
//
// A state is what the visitor typed: amounts as typed text (pounds), choices as
// strings, ticks as booleans, and the children as a list. `buildInput(state, pay)`
// turns it into one case of the model's JSON input (Main.lean) with that pay in
// pence a year. `summarise(input, result, state)` reads the model's output back
// as lines of take-home. `encodeQuery` / `decodeQuery` put the core inputs and a
// reform (the figures changed from 2026-27) in the address.
//
// Unit conversions done here rather than by the model, and labelled on the page:
// a weekly State Pension or rent times 52, a monthly rent times 12 (or the
// reverse, to the nearest penny), and childcare a year divided by 12 for
// Universal Credit's monthly childcare element.

// --- amounts ----------------------------------------------------------------------

// Pounds typed with or without commas, a £ sign or spaces, as pence; null if not a
// non-negative amount.
export const money = (s) => {
  const v = Number(String(s ?? "").replace(/[£,\s]/g, ""));
  return String(s ?? "").trim() !== "" && Number.isFinite(v) && v >= 0 ? Math.round(v * 100) : null;
};
const pence = (s) => money(s) ?? 0;
const weeklyToYear = (p) => p * 52;
const weeklyToMonthly = (p) => Math.round((p * 52) / 12);
const monthlyToWeekly = (p) => Math.round((p * 12) / 52);

// DfE's 2026-27 rate for a free school lunch, £2.66, for the 65 school days of
// 6 April to 16 August 2026 and the 125 after (the README's example): illustrative,
// since a meal has no statutory value.
export const MEAL_VALUE_BEFORE_PENCE = 65 * 266;
export const MEAL_VALUE_AFTER_PENCE = 125 * 266;

export const AGES = [
  ["under_2", "under 2"], ["2", "2"], ["3_4", "3 or 4, not yet at school"],
  ["infant", "at school, reception to year 2"], ["school", "at school, year 3 or above"],
];
const atSchool = (age) => age === "infant" || age === "school";

export const ENGLISH_CTR_COUNCILS = [
  ["kingston_upon_thames", "Kingston upon Thames"], ["merton", "Merton"], ["newham", "Newham"],
  ["oxford", "Oxford"], ["westminster", "Westminster"],
];

// Every field a state can have, with its default. Text fields are as typed.
export const DEFAULTS = Object.freeze({
  pay: "30,000", per: "year", country: "england", period: "monthly",
  kids: [],
  savings: "0", dividends: "0", pension: "0",
  partner: false, partnerPay: "30,000",
  uc: false, ucCouple: false, ucHealth: "none",
  ma: "",
  // work
  selfEmployed: false, tradeReceipts: "0", tradeExpenses: "0", mif: false,
  // caring and disability
  carer: false, carerOverlap: "0",
  pipDaily: "none", pipMobility: "none", dlaCare: "none", dlaMobility: "none", aa: "none",
  // pension age
  pensionAge: false, statePension: "241.30", otherPension: "0", pc: false, pcBefore2016: false, capital: "0",
  // housing
  rent: "0", rentPer: "month", tenure: "social", lha: "",
  hb: false, hbAccommodation: "specified",
  councilTax: "0", ctr: false, ctrCouncil: "",
  // school and study
  meals: false,
  student: false, studentLiving: "D", studentIncome: "0", cgWeekly: "0",
});

export const withDefaults = (partial) => ({ ...DEFAULTS, ...partial, kids: (partial?.kids ?? []).map((k) => ({ age: "school", cost: "0", ...k })) });

// Pay in pence a year.
export const yearlyPay = (st) => {
  const p = money(st.pay) ?? 0;
  return st.per === "month" ? p * 12 : p;
};

// --- which parts of the model a state asks for ------------------------------------

// What the model is asked for, and why something the visitor ticked is left out.
// Each rule here follows a restriction of the model's input (Main.lean), so the page
// doesn't send a combination the model refuses, and says so instead.
export function plan(st) {
  const kids = st.kids;
  const notes = [];
  const pension = !!st.pensionAge;
  const trade = !!st.selfEmployed;
  // Income other than pay (savings, dividends, pensions, a trade) and pension relief
  // at source: Universal Credit, Carer's Allowance and the working-age Housing Benefit
  // and Council Tax Reduction are modelled with pay alone (UC also with a trade).
  const unearned = pence(st.savings) + pence(st.dividends) > 0;
  const relief = pence(st.pension) > 0;
  const ucBlock = pension ? "Universal Credit is for people under State Pension age"
    : unearned ? "Universal Credit is modelled with pay (or self-employment) as the only income, not with savings interest or dividends"
    : relief ? "Universal Credit is not modelled with pension contributions relieved at source" : null;
  const uc = !!st.uc && !ucBlock;
  if (st.uc && ucBlock) notes.push(`${ucBlock}, so it is left out.`);
  const carerBlock = pension || unearned ? "Carer’s Allowance is modelled with pay as the only income"
    : trade ? "Carer’s Allowance is not modelled with self-employment"
    : relief ? "Carer’s Allowance is not modelled with pension contributions relieved at source" : null;
  const carer = !!st.carer && !carerBlock;
  if (st.carer && carerBlock) notes.push(`${carerBlock}, so it is left out.`);
  const payOnly = !pension && !trade && !unearned;
  const grant = !!st.student && kids.length > 0 && pence(st.cgWeekly) > 0;
  // The childcare tests (Tax-Free Childcare, the funded hours, a working partner):
  // not modelled with a trade, nor with Carer's Allowance on UC; the Childcare Grant
  // can't be had with Tax-Free Childcare (Education (Student Support) Regs reg 45(3)).
  let childcareTests = true;
  const wantsTests = kids.some((k) => pence(k.cost) > 0 || ["under_2", "2", "3_4"].includes(k.age)) || st.partner;
  if (trade && wantsTests) { childcareTests = false; notes.push("Tax-Free Childcare, the funded hours and a working partner are not modelled with self-employment, so they are left out."); }
  else if (carer && uc && wantsTests) { childcareTests = false; notes.push("Tax-Free Childcare, the funded hours and a working partner are not modelled with Carer’s Allowance on Universal Credit, so they are left out."); }
  const partner = !!st.partner && childcareTests && !(uc && st.ucCouple);
  if (st.partner && childcareTests && uc && st.ucCouple) notes.push("A Universal Credit couple here is one where the partner has no pay, so your partner’s pay is left out.");
  const tfcCosts = childcareTests && !grant;
  if (grant && kids.some((k) => pence(k.cost) > 0)) notes.push("The Childcare Grant can’t be had with Tax-Free Childcare or Universal Credit’s childcare element, so those are left out.");
  const meals = !!st.meals && st.country === "england" && kids.some((k) => atSchool(k.age));
  if (st.meals && st.country !== "england") notes.push("Free school meals are modelled for England only.");
  const hbPension = pension && !!st.hb;
  const hbWorking = !pension && !!st.hb && payOnly;
  if (!pension && st.hb && !payOnly) notes.push("Working-age Housing Benefit is modelled with pay as the only income, so it is left out.");
  const ctrOn = !!st.ctr && pence(st.councilTax) > 0 && st.country !== "northern_ireland";
  if (st.ctr && st.country === "northern_ireland") notes.push("Northern Ireland has rates rather than council tax, so there is no Council Tax Reduction.");
  let ctr = null;
  if (ctrOn) {
    if (pension) ctr = "pension";
    else if (!payOnly) notes.push("Council Tax Reduction for working-age people is modelled with pay as the only income, so it is left out.");
    else if (st.country === "wales" || st.country === "scotland") ctr = "working_age";
    else if (st.ctrCouncil) ctr = "local";
    else notes.push("Council Tax Reduction for working-age people in England is set by each council; the model has five councils’ schemes. Pick one, or it is left out.");
  }
  if (pension && st.partner) notes.push("Pension Credit and pensioner Housing Benefit here are for a single person; your partner’s income isn’t counted in them.");
  return {
    notes, pension, trade, uc, carer, grant, childcareTests, partner, tfcCosts, meals, hbPension, hbWorking, ctr,
    pc: pension && (!!st.pc || hbPension || ctr === "pension"),
    student: !!st.student,
    scp: st.country === "scotland" && kids.length > 0,
  };
}

// --- the model's input -----------------------------------------------------------

export function buildInput(st, pay) {
  const P = plan(st);
  const kids = st.kids;
  const n = kids.length;
  const sp = P.pension ? weeklyToYear(pence(st.statePension)) : 0;
  const op = P.pension ? pence(st.otherPension) : 0;
  const c = {
    non_savings_pence: pay + sp + op,
    // Over State Pension age no employee Class 1 is due (SSCBA 1992 s6(1)(b) with
    // SI 2001/1004 reg 28), so pay goes in as non-savings income without it.
    employment_pence: P.pension ? 0 : pay,
    savings_pence: pence(st.savings),
    dividends_pence: pence(st.dividends),
    country: st.country,
    nic_earnings_period: st.period,
    child_benefit_children: n,
  };
  const pension = pence(st.pension);
  if (pension) c.pension_relief_at_source_gross_pence = pension;
  if (P.trade) {
    c.trading_receipts_pence = pence(st.tradeReceipts);
    c.trading_expenses_pence = pence(st.tradeExpenses);
  }
  const costs = kids.map((k) => pence(k.cost)).filter((v) => v > 0);
  if (P.tfcCosts && costs.length) c.childcare_costs_pence = costs;
  const young = kids.filter((k) => ["under_2", "2", "3_4"].includes(k.age)).map((k) => ({ age: k.age }));
  if (P.childcareTests && young.length) c.funded_children = young;
  if (P.partner) {
    const pp = pence(st.partnerPay);
    c.partner = { pay_pence: pp, adjusted_net_income_pence: pp };
  }
  const rent = pence(st.rent);
  if (P.uc) {
    c.uc = { couple: !!st.ucCouple, children: n };
    const monthly = st.rentPer === "week" ? weeklyToMonthly(rent) : rent;
    if (monthly && !P.hbWorking) {
      c.uc.rent_monthly_pence = monthly;
      const lha = money(st.lha);
      if (st.tenure === "private" && lha != null) c.uc.lha_monthly_pence = st.rentPer === "week" ? weeklyToMonthly(lha) : lha;
    }
    if (st.ucHealth !== "none") c.uc.health = st.ucHealth;
    if (P.carer) c.uc.carers = 1;
    const ucCosts = kids.filter((k) => pence(k.cost) > 0);
    if (!P.grant && !P.carer && ucCosts.length) {
      c.uc.childcare_monthly_pence = Math.round(ucCosts.reduce((a, k) => a + pence(k.cost), 0) / 12);
      c.uc.childcare_children = ucCosts.length;
    }
    if (P.trade && st.mif) c.uc.minimum_income_floor = { expected_hours: 35 };
  }
  if (st.ma) c.marriage_allowance = st.ma;
  const dis = {};
  if (st.pipDaily !== "none") dis.pip_daily_living = st.pipDaily;
  if (st.pipMobility !== "none") dis.pip_mobility = st.pipMobility;
  if (st.dlaCare !== "none") dis.dla_care = st.dlaCare;
  if (st.dlaMobility !== "none") dis.dla_mobility = st.dlaMobility;
  if (st.aa !== "none") dis.attendance_allowance = st.aa;
  if (Object.keys(dis).length) c.disability = dis;
  if (P.carer) c.carers_allowance = { overlapping_weekly_pence: pence(st.carerOverlap) };
  if (P.pc) {
    c.pension_credit = {
      savings_credit: !!st.pcBefore2016,
      state_pension_pence: sp, other_pension_pence: op, net_earnings_pence: pay,
      capital_pence: pence(st.capital),
    };
  }
  const weekly = st.rentPer === "week" ? rent : monthlyToWeekly(rent);
  const lhaW = money(st.lha) != null && st.tenure === "private"
    ? (st.rentPer === "week" ? money(st.lha) : monthlyToWeekly(money(st.lha))) : null;
  const lone = n > 0 && !st.partner && !st.ucCouple;
  if (P.hbPension) {
    c.housing_benefit = { rent_weekly_pence: weekly, pensionable_age_before_april_2021: !!st.pcBefore2016 };
    if (lhaW != null) c.housing_benefit.lha_weekly_pence = lhaW;
  }
  if (P.hbWorking) {
    c.housing_benefit_working_age = {
      rent_weekly_pence: weekly, couple: !!(st.partner || st.ucCouple), lone_parent: lone, children: n,
      accommodation: st.hbAccommodation, passported: P.uc,
    };
    if (lhaW != null) c.housing_benefit_working_age.lha_weekly_pence = lhaW;
  }
  const ct = pence(st.councilTax);
  if (P.ctr === "pension") c.council_tax_reduction = { council_tax_pence: ct };
  if (P.ctr === "working_age") {
    c.council_tax_reduction_working_age = { council_tax_pence: ct, couple: !!(st.partner || st.ucCouple), lone_parent: lone, children: n };
  }
  if (P.ctr === "local") {
    c.council_tax_reduction_local = { authority: st.ctrCouncil, council_tax_pence: ct, couple: !!(st.partner || st.ucCouple),
      lone_parent: lone, children: n, child_benefit_children: n };
  }
  if (P.meals) {
    c.school_meals = { pupils: kids.filter((k) => atSchool(k.age)).map((k) => ({
      value_before_pence: MEAL_VALUE_BEFORE_PENCE, value_after_pence: MEAL_VALUE_AFTER_PENCE, infant: k.age === "infant" })) };
  }
  if (P.scp) c.scottish_child_payment = { children_under_16: n };
  if (P.student) {
    const inc = pence(st.studentIncome);
    c.student_support = { category: st.studentLiving, household_income_pence: inc, dependants_income_pence: inc };
    if (P.grant) {
      c.student_support.childcare_grant = { children: Math.min(2, Math.max(1, costs.length || n)), weekly_charges_pence: pence(st.cgWeekly) };
    }
  }
  return c;
}

// --- the model's output as take-home ------------------------------------------------

// Each line: key, label, amount in pounds (negative for what comes off), whether it
// is counted in take-home, and a note. `derived` marks a line worked out on the page
// from model outputs rather than read from one.
export function summarise(input, r, st) {
  const P = plan(st);
  const lines = [];
  const add = (key, label, amount, extra = {}) => lines.push({ key, label, amount, counted: true, ...extra });
  const pay = P.pension ? input.non_savings_pence - weeklyToYear(pence(st.statePension)) - pence(st.otherPension) : input.employment_pence;
  add("pay", "Pay", pay / 100);
  if (P.trade) add("trade", "Self-employed profit", r.trading_profit_pence / 100);
  if (P.pension) {
    add("state_pension", "State Pension (52 weeks)", weeklyToYear(pence(st.statePension)) / 100);
    add("other_pension", "Other pensions", pence(st.otherPension) / 100);
  }
  add("savings", "Savings interest", input.savings_pence / 100);
  add("dividends", "Dividends", input.dividends_pence / 100);
  const ca = P.carer ? r.carers_allowance_pence : 0;
  if (P.carer) add("carers_allowance", "Carer’s Allowance", ca / 100);
  let taxTT = r.tax_exact_ten_thousandths_pence;
  let taxDerived = false;
  if (P.carer) {
    // The model's net income with the allowance taxed (netCa, Disability.lean) less
    // the other lines gives the income tax on pay and the allowance together.
    const netCa = P.uc ? (r.net_income_carer_uc_millionths_pence - r.uc_millionths_pence) / 100 : r.net_income_carer_ten_thousandths_pence;
    taxTT = 10_000 * (input.employment_pence + ca + input.savings_pence + input.dividends_pence + r.child_benefit_pence)
      - r.nic_exact_ten_thousandths_pence - 10_000 * r.hicbc_pence - netCa;
    taxDerived = true;
  }
  add("tax", P.carer ? "Income tax (with Carer’s Allowance counted)" : "Income tax", -taxTT / 1e6, taxDerived ? { derived: true } : {});
  add("nic", "National Insurance", -r.nic_exact_ten_thousandths_pence / 1e6);
  if (P.trade) add("class4", "Class 4 National Insurance", -r.class_4_exact_ten_thousandths_pence / 1e6);
  add("hicbc", "High Income Child Benefit Charge", -r.hicbc_pence / 100);
  add("child_benefit", "Child Benefit", r.child_benefit_pence / 100);
  const ucCounted = r.uc_millionths_pence >= r.tfc_millionths_pence;
  add("uc", "Universal Credit", r.uc_millionths_pence / 1e8, { counted: ucCounted, note: ucCounted ? "" : "not counted: you get the larger of this and Tax-Free Childcare" });
  add("tfc", "Tax-Free Childcare top-up", r.tfc_millionths_pence / 1e8, { counted: !ucCounted, note: ucCounted && r.tfc_millionths_pence > 0 ? "not counted: you get the larger of this and Universal Credit" : "" });
  add("funded_hours", "Funded childcare hours (their value)", r.funded_hours_millionths_pence / 1e8);
  if (P.meals) add("school_meals", "Free school lunches (their value)", r.free_school_meals_pence / 100);
  add("disability", "PIP, DLA and Attendance Allowance (52 weeks)", r.disability_benefits_pence / 100);
  if (P.pc) add("pension_credit", "Pension Credit", r.pension_credit_tenths_pence / 1000, { counted: !!st.pc, note: st.pc ? "" : "not counted: you said you don’t claim it" });
  if (P.hbPension) add("housing_benefit", "Housing Benefit", r.housing_benefit_twentieths_pence / 2000);
  if (P.hbWorking) add("housing_benefit", "Housing Benefit (payable in 2026-27)", r.housing_benefit_wa_payable_728_millionths_pence / 728e8);
  if (P.ctr === "pension") add("ctr", "Council Tax Reduction", r.council_tax_reduction_7280ths_pence / 728_000);
  if (P.ctr === "working_age") {
    add("ctr", "Council Tax Reduction", st.country === "scotland"
      ? r.council_tax_reduction_wa_total_su_pence / (364e6 * 891_261) / 100
      : r.council_tax_reduction_wa_364m_pence / 364e8);
  }
  if (P.ctr === "local") add("ctr", "Council Tax Reduction", r.council_tax_reduction_local_lcu_pence / 3.64e12);
  if (P.scp) add("scp", "Scottish Child Payment", r.scottish_child_payment_pence / 100);
  if (P.grant) add("childcare_grant", "Childcare Grant (academic year)", r.childcare_grant_73000ths_pence / 7.3e6);
  if (P.student && st.kids.length && r.parents_learning_allowance_half_pence != null) {
    add("pla", "Parents’ Learning Allowance (academic year)", r.parents_learning_allowance_half_pence / 200);
  }
  if (P.student && r.maintenance_loan_pounds != null) {
    add("maintenance_loan", "Maintenance Loan (academic year)", r.maintenance_loan_pounds, { counted: false, note: "not counted: a loan, repaid later" });
  }

  // Which of the model's own net-income figures fits, and which lines it covers.
  let modelNet = null, covers;
  const base = ["pay", "savings", "dividends", "tax", "nic", "hicbc", "child_benefit"];
  if (P.carer && P.uc && r.net_income_carer_uc_millionths_pence != null) {
    modelNet = r.net_income_carer_uc_millionths_pence / 1e8; covers = [...base, "carers_allowance", "uc"];
  } else if (P.carer && r.net_income_carer_ten_thousandths_pence != null) {
    modelNet = r.net_income_carer_ten_thousandths_pence / 1e6; covers = [...base, "carers_allowance"];
  } else if (P.meals && r.net_income_with_meals_millionths_pence != null) {
    modelNet = r.net_income_with_meals_millionths_pence / 1e8; covers = [...base, "uc", "tfc", "funded_hours", "school_meals"];
  } else if (r.net_income_millionths_pence != null) {
    modelNet = r.net_income_millionths_pence / 1e8; covers = [...base, "uc", "tfc", "funded_hours"];
  } else covers = [];
  const total = lines.reduce((a, l) => a + (l.counted ? l.amount : 0), 0);
  const extras = lines.filter((l) => l.counted && Math.abs(l.amount) >= 0.005 && !covers.includes(l.key));
  const fromModel = modelNet != null && extras.length === 0;
  return { lines, total, takeHome: fromModel ? modelNet : total, fromModel, modelNet, covers, extras, notes: P.notes };
}

// The lines a cliff map (of the model's net income) leaves out, by label, for the
// plain-words note under the cliffs.
export function cliffGaps(summary) {
  return summary.lines.filter((l) => l.counted && Math.abs(l.amount) >= 0.005
    && !["pay", "savings", "dividends", "tax", "nic", "hicbc", "child_benefit", "uc", "tfc", "funded_hours", "school_meals"].includes(l.key))
    .map((l) => l.label.replace(/ \(.*\)$/, ""));
}

// --- the figures you can change ------------------------------------------------------

// The main figures, as the model's `params` fields. "£" fields are pence shown as
// pounds, "%" fields basis points shown as per cent, "pc" whole per cent. `also`
// lists fields set to the same value (savings income is taxed at the main rates).
// A "derived" row is not editable: the model works it out from other figures.
export const FIELDS = [
  ["Income tax"],
  ["personal_allowance_pence", "Personal allowance", "£"],
  ["personal_allowance_income_limit_pence", "Allowance starts to taper at (income)", "£"],
  ["basic_rate_limit_pence", "Basic rate limit (above the allowance)", "£"],
  ["higher_rate_limit_pence", "Higher rate limit", "derived"],
  ["basic_rate_bp", "Basic rate", "%", ["savings_basic_rate_bp"]],
  ["higher_rate_bp", "Higher rate", "%", ["savings_higher_rate_bp"]],
  ["additional_rate_bp", "Additional rate", "%", ["savings_additional_rate_bp"]],
  ["Dividends"],
  ["dividend_allowance_pence", "Dividend allowance", "£"],
  ["dividend_ordinary_rate_bp", "Ordinary rate", "%"],
  ["dividend_upper_rate_bp", "Upper rate", "%"],
  ["dividend_additional_rate_bp", "Additional rate", "%"],
  ["National Insurance (employee)"],
  ["nic_primary_threshold_annual_pence", "Primary threshold, a year", "£"],
  ["nic_primary_threshold_monthly_pence", "Primary threshold, a month", "£"],
  ["nic_primary_threshold_weekly_pence", "Primary threshold, a week", "£"],
  ["nic_upper_earnings_limit_annual_pence", "Upper earnings limit, a year", "£"],
  ["nic_upper_earnings_limit_monthly_pence", "Upper earnings limit, a month", "£"],
  ["nic_upper_earnings_limit_weekly_pence", "Upper earnings limit, a week", "£"],
  ["nic_main_rate_bp", "Main rate", "%"],
  ["nic_additional_rate_bp", "Additional rate", "%"],
  ["Child Benefit charge, childcare and Universal Credit"],
  ["hicbc_threshold_pence", "Child Benefit charge starts at", "£"],
  ["hicbc_step_pence", "Income for each 1% of the charge", "£"],
  ["childcare_income_limit_pence", "Childcare help income limit", "£"],
  ["uc_taper_percent", "Universal Credit taper", "pc"],
];
export const EDITABLE = FIELDS.filter(([, label, unit]) => label && unit !== "derived");

// A reform as the model's `params`: each changed figure, with the fields that follow it.
export function reformParams(reform) {
  const out = {};
  for (const [key, , , also = []] of EDITABLE) {
    if (!(key in reform)) continue;
    out[key] = reform[key];
    for (const k of also) out[k] = reform[key];
  }
  return Object.keys(out).length ? out : null;
}

// --- the address ---------------------------------------------------------------------

// The core inputs, and each changed figure as `p.<model field>=<whole number in the
// model's unit>` (pence, basis points, per cent), so a link reproduces the reform
// exactly. Other details stay off the address: they are about the visitor.
export function encodeQuery(st, reform = {}) {
  const q = new URLSearchParams();
  q.set("pay", String((money(st.pay) ?? 0) / 100));
  if (st.per !== "year") q.set("per", st.per);
  if (st.country !== "england") q.set("country", st.country);
  if (st.kids.length) q.set("children", String(st.kids.length));
  if (st.period !== "monthly") q.set("period", st.period);
  for (const [key] of EDITABLE) if (key in reform) q.set(`p.${key}`, String(reform[key]));
  return q.toString();
}

const COUNTRIES = ["england", "wales", "northern_ireland", "scotland"];
const PERIODS = ["monthly", "weekly", "annual"];

// The inverse: what the address sets (anything missing or invalid is left out), and
// the reform. A figure equal to its 2026-27 value (`defaults`) is not a change.
export function decodeQuery(search, defaults = {}) {
  const q = new URLSearchParams(search);
  const core = {};
  if (q.has("pay") && money(q.get("pay")) != null) core.pay = q.get("pay");
  if (["month", "year"].includes(q.get("per"))) core.per = q.get("per");
  if (COUNTRIES.includes(q.get("country"))) core.country = q.get("country");
  if (PERIODS.includes(q.get("period"))) core.period = q.get("period");
  if (q.has("children")) core.children = Math.min(6, Math.max(0, parseInt(q.get("children"), 10) || 0));
  const reform = {};
  for (const [key] of EDITABLE) {
    const v = q.get(`p.${key}`);
    if (v == null || !/^\d{1,12}$/.test(v)) continue;
    const n = Number(v);
    if (defaults[key] !== n) reform[key] = n;
  }
  return { core, reform };
}
