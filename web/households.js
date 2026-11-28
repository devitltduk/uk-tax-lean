// Example households for the before-and-after view. Illustrative households, not
// population estimates: no counts or costs are attached to them, and nothing here
// says how many people are in each situation.
//
// Each is a state for web/state.js (anything not given is the page's default).
// Figures with a source are cited; every other figure is a round number chosen for
// the example, listed under `illustrative`.

const ASHE = {
  text: "ONS, Employee earnings in the UK: 2026 (ASHE, provisional), 22 October 2026: median gross annual earnings of full-time employees, £40,911",
  url: "https://www.ons.gov.uk/employmentandlabourmarket/peopleinwork/earningsandworkinghours/bulletins/annualsurveyofhoursandearnings/2026",
};
const ASHE_SCOTLAND = {
  text: "Scottish Government, Annual Survey of Hours and Earnings: 2026, 26 October 2026: median gross weekly earnings of full-time employees in Scotland, £824.80 (× 52 = £42,889.60, rounded here to £42,890)",
  url: "https://www.gov.scot/publications/annual-survey-of-hours-and-earnings-2026/pages/employee-earnings/",
};
const PIPR = {
  text: "ONS, Private rent and house prices, UK: November 2026, 18 November 2026: average UK private rent £1,411 a month (October 2026, provisional)",
  url: "https://www.ons.gov.uk/economy/inflationandpriceindices/bulletins/privaterentandhousepricesuk/latest",
};
const BASIC_SP = {
  text: "Basic State Pension (Category A), £184.90 a week in 2026-27: SSCBA 1992 s44(4) and Sch 4, as in the model (UkTax/Params.lean)",
  url: "https://www.legislation.gov.uk/ukpga/1992/4/section/44",
};
const NEW_SP = {
  text: "New State Pension, full rate £241.30 a week in 2026-27: Pensions Act 2014 s3, as in the model (UkTax/Params.lean)",
  url: "https://www.legislation.gov.uk/ukpga/2014/19/section/3",
};

export const HOUSEHOLDS = [
  {
    id: "median",
    label: "Single earner on median pay",
    description: "One adult in England, no children, paid monthly the median full-time salary.",
    sources: [ASHE],
    illustrative: [],
    state: { pay: "40,911" },
  },
  {
    id: "couple-childcare",
    label: "Couple, two children, childcare",
    description: "Both work in England: one on median pay, the other on £30,000. A 2-year-old in nursery (£8,000 a year) and a child at primary school. Take-home is the first earner’s, with the family’s Child Benefit and childcare help.",
    sources: [ASHE],
    illustrative: ["the partner’s £30,000", "£8,000 of childcare"],
    state: { pay: "40,911", partner: true, partnerPay: "30,000", kids: [{ age: "2", cost: "8,000" }, { age: "school" }] },
  },
  {
    id: "lone-parent-uc",
    label: "Lone parent on Universal Credit",
    description: "Works part-time on £15,000 in England, two children at primary school (one in year 1), social rent of £600 a month, free school lunches.",
    sources: [],
    illustrative: ["£15,000 of pay", "£600 rent", "lunches at DfE’s £2.66 a meal"],
    state: { pay: "15,000", uc: true, rent: "600", kids: [{ age: "infant" }, { age: "school" }], meals: true },
  },
  {
    id: "pensioner-pc",
    label: "Pensioner on State Pension and Pension Credit",
    description: "Single, reached State Pension age before April 2016, on the full basic State Pension and no other income; claims Pension Credit.",
    sources: [BASIC_SP],
    illustrative: ["no other pension or savings"],
    state: { pay: "0", pensionAge: true, statePension: "184.90", pc: true, pcBefore2016: true },
  },
  {
    id: "carer",
    label: "Carer on Carer’s Allowance",
    description: "Cares for someone at least 35 hours a week and works part-time on £8,000 a year in England.",
    sources: [],
    illustrative: ["£8,000 of pay"],
    state: { pay: "8,000", carer: true },
  },
  {
    id: "self-employed-uc",
    label: "Self-employed on Universal Credit",
    description: "Single, no children, in England: a trade taking £24,000 with £6,000 of expenses, past the first year so the minimum income floor applies; rent £700 a month.",
    sources: [],
    illustrative: ["£24,000 receipts", "£6,000 expenses", "£700 rent"],
    state: { pay: "0", selfEmployed: true, tradeReceipts: "24,000", tradeExpenses: "6,000", mif: true, uc: true, rent: "700" },
  },
  {
    id: "near-100k",
    label: "Higher earner near £100,000 with a toddler",
    description: "Lone parent in England on £99,000, a 2-year-old with £10,000 a year of childcare: just under the £100,000 childcare limit.",
    sources: [],
    illustrative: ["£99,000 of pay", "£10,000 of childcare"],
    state: { pay: "99,000", kids: [{ age: "2", cost: "10,000" }] },
  },
  {
    id: "scottish",
    label: "Scottish taxpayer on median pay",
    description: "One adult in Scotland, no children, on the median full-time salary there.",
    sources: [ASHE_SCOTLAND],
    illustrative: [],
    state: { pay: "42,890", country: "scotland" },
  },
  {
    id: "student-parent",
    label: "Student parent",
    description: "Full-time student in England living away from their parents, with a 3-year-old in childcare (£150 a week, covered by the Childcare Grant) and £6,000 a year from a part-time job.",
    sources: [],
    illustrative: ["£6,000 of pay", "£150 a week of childcare"],
    state: { pay: "6,000", student: true, studentLiving: "D", studentIncome: "6,000", cgWeekly: "150", kids: [{ age: "3_4" }] },
  },
  {
    id: "renter-hb",
    label: "Pensioner renting privately, on Housing Benefit",
    description: "Single, on the full new State Pension and a £3,000 workplace pension, renting at the UK average private rent with a Local Housing Allowance of £950 a month; council tax £1,800 a year with Council Tax Reduction.",
    sources: [NEW_SP, PIPR],
    illustrative: ["£3,000 pension", "the £950 Local Housing Allowance", "£1,800 of council tax"],
    state: { pay: "0", pensionAge: true, statePension: "241.30", otherPension: "3,000", rent: "1,411", tenure: "private", lha: "950",
      hb: true, councilTax: "1,800", ctr: true },
  },
  {
    id: "pip-worker",
    label: "Disabled worker on PIP",
    description: "Works full-time in England on £25,000 and gets the standard rate of both parts of Personal Independence Payment.",
    sources: [],
    illustrative: ["£25,000 of pay"],
    state: { pay: "25,000", pipDaily: "standard", pipMobility: "standard" },
  },
];
