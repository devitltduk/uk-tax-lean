// The example households: the page's WebAssembly model gives byte for byte the
// native uktax's answer for each, and the take-home the page reads from it matches
// figures worked out by hand.
//
// Run: node --test web/  (needs web/dist/uktax.mjs from wasm/build.sh and the native
// binary from lake build, or UKTAX_BINARY=path/to/uktax).
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { HOUSEHOLDS } from "./households.js";
import { withDefaults, yearlyPay, buildInput, summarise } from "./state.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BINARY = process.env.UKTAX_BINARY ?? path.join(ROOT, ".lake/build/bin/uktax");
const { default: createUkTax } = await import(path.join(ROOT, "web/dist/uktax.mjs"));
const mod = await createUkTax();
assert.equal(mod._uktax_init(), 0);
const wasm = mod.cwrap("uktax_run", "string", ["string"]);
const native = (text) => {
  const p = spawnSync(BINARY, { input: text, encoding: "utf8" });
  assert.equal(p.status, 0, p.stderr);
  return p.stdout.replace(/\n$/, "");
};

const states = HOUSEHOLDS.map((h) => withDefaults(h.state));
const inputs = states.map((st) => buildInput(st, yearlyPay(st)));
const wasmOut = wasm(JSON.stringify(inputs));
const results = JSON.parse(wasmOut);
const byId = Object.fromEntries(HOUSEHOLDS.map((h, i) => [h.id, summarise(inputs[i], results[i], states[i])]));

test("every example household: WebAssembly and native uktax give identical JSON, as it is and with a reform", () => {
  assert.equal(wasmOut, native(JSON.stringify(inputs)));
  const reformed = JSON.stringify(inputs.map((c) => ({ ...c, params: { personal_allowance_pence: 1357000, uc_taper_percent: 50 } })));
  assert.equal(wasm(reformed), native(reformed));
});

// Worked by hand from the 2026-27 figures.
test("single earner on £40,911, paid monthly: take-home £32,976.00", () => {
  // tax (40,911 − 12,570) × 20% = 5,668.20; NI 12 × (3,409.25 − 1,048) × 8% = 2,266.80
  assert.equal(byId.median.takeHome.toFixed(2), "32976.00");
  assert.equal(byId.median.fromModel, true);
});

test("pensioner on the basic State Pension with Pension Credit: £12,376.00", () => {
  // guarantee credit (238.00 − 184.90) × 52 = 2,761.20; pension 184.90 × 52 = 9,614.80; no tax under the allowance
  assert.equal(byId["pensioner-pc"].takeHome.toFixed(2), "12376.00");
  assert.equal(byId["pensioner-pc"].lines.find((l) => l.key === "pension_credit").amount.toFixed(2), "2761.20");
});

test("carer on £8,000: pay plus Carer’s Allowance (86.45 × 52), no tax or NI: £12,495.40", () => {
  assert.equal(byId.carer.takeHome.toFixed(2), "12495.40");
  assert.equal(byId.carer.lines.find((l) => l.key === "tax").amount.toFixed(2), "0.00");
});

test("where the model's own net income covers every line, the lines add up to it", () => {
  const covered = Object.entries(byId).filter(([, s]) => s.fromModel).map(([id]) => id);
  assert.deepEqual(covered, ["median", "couple-childcare", "lone-parent-uc", "carer", "near-100k", "scottish"]);
  for (const id of covered) assert.equal(byId[id].total.toFixed(6), byId[id].modelNet.toFixed(6), id);
});
