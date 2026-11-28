// The address: a shared link must reproduce the core inputs and the reform exactly.
// Run: node --test web/
import { test } from "node:test";
import assert from "node:assert/strict";
import { withDefaults, encodeQuery, decodeQuery, reformParams } from "./state.js";

const DEFAULTS_2026 = { personal_allowance_pence: 1257000, higher_rate_bp: 4000, uc_taper_percent: 55, nic_main_rate_bp: 800 };

test("core inputs and a reform survive the address unchanged", () => {
  const st = withDefaults({ pay: "3,458.37", per: "month", country: "scotland", period: "weekly",
    kids: [{ age: "2" }, { age: "school" }, { age: "infant" }] });
  const reform = { personal_allowance_pence: 1357000, higher_rate_bp: 4500, uc_taper_percent: 50 };
  const q = encodeQuery(st, reform);
  assert.equal(q, "pay=3458.37&per=month&country=scotland&children=3&period=weekly" +
    "&p.personal_allowance_pence=1357000&p.higher_rate_bp=4500&p.uc_taper_percent=50");
  assert.deepEqual(decodeQuery(`?${q}`, DEFAULTS_2026), {
    core: { pay: "3458.37", per: "month", country: "scotland", period: "weekly", children: 3 },
    reform: { personal_allowance_pence: 1357000, higher_rate_bp: 4500, uc_taper_percent: 50 },
  });
});

test("defaults stay out of the address, and a 2026-27 figure in it is not a change", () => {
  assert.equal(encodeQuery(withDefaults({ pay: "30,000" }), {}), "pay=30000");
  assert.deepEqual(decodeQuery("?pay=30000&p.personal_allowance_pence=1257000&p.nic_main_rate_bp=0", DEFAULTS_2026).reform,
    { nic_main_rate_bp: 0 });
});

test("figures that aren't whole numbers, unknown or derived fields, and bad choices are ignored", () => {
  const { core, reform } = decodeQuery(
    "?pay=abc&per=fortnight&country=france&children=99&p.personal_allowance_pence=12.5" +
    "&p.higher_rate_bp=-1&p.higher_rate_limit_pence=1&p.savings_basic_rate_bp=1000&p.basic_rate_bp=2100", DEFAULTS_2026);
  assert.deepEqual(core, { children: 6 });
  assert.deepEqual(reform, { basic_rate_bp: 2100 });
});

test("a main rate carries the savings rate with it, as the editor does", () => {
  assert.deepEqual(reformParams({ basic_rate_bp: 2100, uc_taper_percent: 50 }),
    { basic_rate_bp: 2100, savings_basic_rate_bp: 2100, uc_taper_percent: 50 });
  assert.equal(reformParams({}), null);
});
