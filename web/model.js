// The uktax model compiled to WebAssembly (wasm/build.sh), behind a small API.
//
// calculate(input, params) takes one case (an object, as the CLI's JSON input) or
// an array of cases and returns what the CLI prints, parsed. calculateText takes
// and returns JSON text, byte for byte the CLI's output.
//
// Parameter sets: `params` is null for the 2026-27 figures built into the model,
// an object of figures (the CLI's `params` field: pence, basis points, the UC
// taper in per cent) replacing some of them, or the string "cpi_uprated": the
// 2026-27 figures with the frozen thresholds risen with CPI since they were
// frozen (UkTax/Freeze.lean). The model checks the set against the conditions its
// theorems need and returns the result as `params_check`, and the figures worked
// out from the set (the higher rate limit) as `params_derived`.

import createUkTax from "./dist/uktax.mjs";

export const BUILTIN_PARAMS = null;
export const CPI_UPRATED = "cpi_uprated";

export class ModelError extends Error {}

export async function loadModel() {
  const t0 = performance.now();
  const mod = await createUkTax();
  if (mod._uktax_init() !== 0) throw new Error("the model failed to initialise");
  const run = mod.cwrap("uktax_run", "string", ["string"]);
  const loadMs = performance.now() - t0;

  function calculateText(text) {
    const out = run(text);
    if (out.startsWith("error:")) throw new ModelError(out.slice(6));
    return out;
  }

  const withParams = (c, params) => (params ? { ...c, params } : c);

  function calculate(input, params = BUILTIN_PARAMS) {
    const cases = Array.isArray(input) ? input.map((c) => withParams(c, params)) : withParams(input, params);
    return JSON.parse(calculateText(JSON.stringify(cases)));
  }

  // The built-in figures, those worked out from them (the higher rate limit), and
  // the CPI-risen set with how it was worked out, all read from the model itself.
  const zero = { non_savings_pence: 0, savings_pence: 0, dividends_pence: 0 };
  const builtin = calculate(zero, {});
  const up = calculate(zero, CPI_UPRATED);

  return {
    loadMs, calculateText, calculate,
    defaults: builtin.params, derived: builtin.params_derived,
    uprated: { params: up.params, derived: up.params_derived, uprating: up.params_uprating },
  };
}
