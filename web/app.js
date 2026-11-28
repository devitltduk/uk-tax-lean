import { loadModel, BUILTIN_PARAMS, CPI_UPRATED, ModelError } from "./model.js";

const $ = (id) => document.getElementById(id);
const form = $("form");
const gbp = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" });
const gbp0 = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 0 });
const int0 = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 0 });
// Pounds typed with or without commas, a £ sign or spaces, as pence.
const money = (s) => {
  const v = Number(String(s ?? "").replace(/[£,\s]/g, ""));
  return Number.isFinite(v) && v >= 0 ? Math.round(v * 100) : null;
};
const pence = (s) => money(s) ?? 0;
// Exact model amounts as pounds: 1/10 000 pence and millionths of a penny.
const fromTenThousandths = (x) => x / 1e6;
const fromMillionths = (x) => x / 1e8;
const AGES = [["under_2", "under 2"], ["2", "2"], ["3_4", "3 or 4"], ["school", "5 or over"]];

let model;

// --- the figures editor (advanced) ----------------------------------------------

// The main figures, as the model's `params` fields. "£" fields are pence shown as
// pounds, "%" fields basis points shown as per cent, "pc" whole per cent. `also`
// lists fields set to the same value (savings income is taxed at the main rates).
// A "derived" row is not editable: the model works it out from other figures.
const FIELDS = [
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
const shown = (unit, v) => (unit === "pc" ? v : v / 100);
const stored = (unit, x) => Math.max(0, Math.round(Number(String(x || 0).replace(/[£,%\s]/g, "")) * (unit === "pc" ? 1 : 100)) || 0);

function buildEditor() {
  const box = $("paramFields");
  for (const [key, label, unit] of FIELDS) {
    if (!label) {
      const h = document.createElement("h3");
      h.textContent = key;
      box.append(h);
      continue;
    }
    if (unit === "derived") {
      const p = document.createElement("p");
      p.className = "derived";
      p.id = `d_${key}`;
      box.append(p);
      continue;
    }
    const l = document.createElement("label");
    l.dataset.key = key;
    l.textContent = `${label} (${unit === "£" ? "£" : "%"})`;
    const input = document.createElement("input");
    Object.assign(input, { type: "text", inputMode: "decimal", name: `p_${key}` });
    input.value = shown(unit, model.defaults[key]);
    l.append(input);
    box.append(l);
  }
  const setAll = (src) => {
    for (const [key, label, unit] of FIELDS) if (label && unit !== "derived") form[`p_${key}`].value = shown(unit, src[key]);
    update();
  };
  $("resetParams").addEventListener("click", () => setAll(model.defaults));
  $("loadUprated").addEventListener("click", () => setAll(model.uprated.params));
}

// The figures that differ from the built-in ones, or null if none do.
function editedParams() {
  const out = {};
  for (const [key, label, unit, also = []] of FIELDS) {
    if (!label || unit === "derived") continue;
    const v = stored(unit, form[`p_${key}`].value);
    form[`p_${key}`].parentElement.classList.toggle("changed", v !== model.defaults[key]);
    if (v === model.defaults[key]) continue;
    out[key] = v;
    for (const k of also) out[k] = v;
  }
  return Object.keys(out).length ? out : BUILTIN_PARAMS;
}

// The higher rate limit is not a figure of its own: ITA 2007 s10(5A) makes it twice
// the personal allowance plus the income limit, and the model returns it.
function showDerived(r) {
  const d = r.params_derived ?? model.derived;
  const p = r.params ?? model.defaults;
  $("d_higher_rate_limit_pence").textContent =
    `Higher rate limit: ${gbp0.format(d.higher_rate_limit_pence / 100)}, worked out by the model as twice the allowance ` +
    `plus the taper threshold (2 × ${gbp0.format(p.personal_allowance_pence / 100)} + ` +
    `${gbp0.format(p.personal_allowance_income_limit_pence / 100)}, Income Tax Act 2007 s10(5A)).`;
}

function showCheck(r, params) {
  showDerived(r);
  $("ownNote").hidden = !params;
  const el = $("paramsStatus");
  el.replaceChildren();
  if (!params) {
    el.textContent = "These are the 2026-27 figures. The guarantees hold.";
    el.className = "check-status ok";
    return;
  }
  const chk = r.params_check;
  if (chk.ok) {
    el.textContent = "The guarantees hold for your figures: income tax never falls as income rises, and every pay-rise trap is listed.";
    el.className = "check-status ok";
    return;
  }
  el.className = "check-status error";
  el.append("The guarantees don’t hold for these figures:");
  const ul = document.createElement("ul");
  for (const v of chk.violations) {
    const li = document.createElement("li");
    li.textContent = v.message;
    ul.append(li);
  }
  el.append(ul);
}

// --- form -> model input ------------------------------------------------------

function childCount() {
  return Math.min(6, Math.max(0, Math.floor(Number(form.children.value) || 0)));
}

function kidRows() {
  const n = childCount();
  const box = $("kids");
  while (box.children.length < n) {
    const i = box.children.length + 1;
    const row = document.createElement("div");
    row.className = "kid";
    row.innerHTML = `<p class="kid-name">Child ${i}</p>
      <label>Age <select data-k="age">${AGES.map(([v, l]) => `<option value="${v}"${v === "school" ? " selected" : ""}>${l}</option>`).join("")}</select></label>
      <label>Childcare, £ a year <input data-k="cost" type="text" inputmode="decimal" value="0"></label>`;
    box.append(row);
  }
  while (box.children.length > n) box.lastElementChild.remove();
  $("kids-help").hidden = n === 0;
  return [...box.children].map((row) => ({
    age: row.querySelector('[data-k="age"]').value,
    cost: pence(row.querySelector('[data-k="cost"]').value),
  }));
}

function yearlyPay() {
  const p = money(form.pay.value);
  form.pay.setAttribute("aria-invalid", p == null ? "true" : "false");
  const v = p ?? 0;
  return form.per.value === "month" ? v * 12 : v;
}

function situation() {
  for (const el of form.querySelectorAll(".dep")) el.hidden = !form[el.dataset.dep].checked;
  const kids = kidRows();
  const pay = yearlyPay();
  const help = $("pay-help");
  if (money(form.pay.value) == null) help.textContent = "Type an amount in pounds, like 30,000.";
  else if (form.per.value === "month") help.textContent = `${gbp0.format(money(form.pay.value) / 100)} a month × 12 = ${gbp0.format(pay / 100)} a year.`;
  else help.textContent = "";
  help.hidden = !help.textContent;
  return {
    pay,
    params: editedParams(),
    input(p) {
      const c = {
        non_savings_pence: p,
        employment_pence: p,
        savings_pence: pence(form.savings.value),
        dividends_pence: pence(form.dividends.value),
        country: form.country.value,
        nic_earnings_period: form.period.value,
        child_benefit_children: kids.length,
      };
      const pension = pence(form.pension.value);
      if (pension) c.pension_relief_at_source_gross_pence = pension;
      const costs = kids.filter((k) => k.cost > 0).map((k) => k.cost);
      if (costs.length) c.childcare_costs_pence = costs;
      const young = kids.filter((k) => k.age !== "school").map((k) => ({ age: k.age }));
      if (young.length) c.funded_children = young;
      if (form.partner.checked) {
        const pp = pence(form.partnerPay.value);
        c.partner = { pay_pence: pp, adjusted_net_income_pence: pp };
      }
      if (form.uc.checked) {
        c.uc = { couple: form.ucCouple.checked, children: kids.length };
        const rent = pence(form.rent.value);
        if (rent) c.uc.rent_monthly_pence = rent;
      }
      if (form.ma.value) c.marriage_allowance = form.ma.value;
      return c;
    },
  };
}

// The visitor's core inputs live in the address, so a shared link gives the same figure.
const URL_KEYS = ["pay", "per", "country", "children", "period"];
function readUrl() {
  const q = new URLSearchParams(location.search);
  if (q.has("pay") && money(q.get("pay")) != null) form.pay.value = int0.format(money(q.get("pay")) / 100);
  if (q.get("per") === "month" || q.get("per") === "year") form.per.value = q.get("per");
  for (const k of ["country", "period"]) {
    if (q.has(k) && [...form[k].options].some((o) => o.value === q.get(k))) form[k].value = q.get(k);
  }
  if (q.has("children")) form.children.value = Math.min(6, Math.max(0, parseInt(q.get("children"), 10) || 0));
}
function shareUrl() {
  const q = new URLSearchParams();
  q.set("pay", String((money(form.pay.value) ?? 0) / 100));
  if (form.per.value !== "year") q.set("per", form.per.value);
  if (form.country.value !== "england") q.set("country", form.country.value);
  if (childCount()) q.set("children", String(childCount()));
  if (form.period.value !== "monthly") q.set("period", form.period.value);
  return `${location.origin}${location.pathname}?${q}`;
}

// --- the freeze ------------------------------------------------------------------

// Income tax and employee NICs, exact, in pounds.
const taxNic = (r) => ({ tax: fromTenThousandths(r.tax_exact_ten_thousandths_pence), nic: fromTenThousandths(r.nic_exact_ten_thousandths_pence) });

// Both sides worked out by the model: the 2026-27 figures, and the same with the
// frozen thresholds risen with CPI. The difference is the cost of the freeze.
function freezeAt(inputs) {
  const now = model.calculate(inputs, BUILTIN_PARAMS);
  const risen = model.calculate(inputs, CPI_UPRATED);
  return now.map((r, i) => {
    const a = taxNic(r), b = taxNic(risen[i]);
    return { tax: a.tax - b.tax, nic: a.nic - b.nic, total: a.tax + a.nic - (b.tax + b.nic), now: a, risen: b };
  });
}

let lastFreeze = null;
const signed = (v, more, less) => (Math.abs(v) < 0.005 ? `no change in ${more.split(" ").slice(1).join(" ")}` : `${gbp.format(Math.abs(v))} ${v > 0 ? more : less}`);

function showFreeze(s) {
  const [f] = freezeAt([s.input(s.pay)]);
  lastFreeze = { ...f, pay: s.pay / 100 };
  const total = Math.round(f.total);
  const fig = $("fFigure");
  const text = gbp0.format(Math.abs(total));
  if (fig.textContent !== text) {
    fig.textContent = text;
    fig.classList.remove("tick");
    void fig.offsetWidth; // restart the animation
    fig.classList.add("tick");
  }
  const payText = `${gbp0.format(s.pay / 100)} pay`;
  const sentence = $("fSentence");
  if (total > 0) {
    sentence.innerHTML = "";
    sentence.append(
      "more income tax and National Insurance on ", strong(payText),
      " in 2026-27 than if the thresholds frozen since 2021 had risen with inflation. ",
      `That’s about ${gbp0.format(f.total / 12)} a month.`);
  } else if (total < 0) {
    sentence.textContent = `less income tax and National Insurance on ${payText} in 2026-27 than if the frozen thresholds had risen with inflation.`;
  } else if (f.now.tax + f.now.nic === 0) {
    sentence.textContent = `At ${payText} you pay no income tax or National Insurance, frozen thresholds or not.`;
  } else {
    sentence.textContent = `At ${payText} the freeze makes no difference to your income tax or National Insurance.`;
  }
  const show = (v) => (Math.abs(v) < 0.005 ? "£0" : (v < 0 ? "−" : "+") + gbp.format(Math.abs(v)));
  $("fTax").textContent = show(f.tax);
  $("fNic").textContent = show(f.nic);
  $("freezeResult").hidden = false;
  $("status").hidden = true;
  $("copied").textContent = "";
}

function strong(text) {
  const el = document.createElement("strong");
  el.textContent = text;
  return el;
}

function shareText() {
  const f = lastFreeze;
  const total = Math.round(f.total);
  const head = total > 0 ? `The frozen tax thresholds cost me ${gbp0.format(total)} in 2026-27`
    : total < 0 ? `The frozen tax thresholds save me ${gbp0.format(-total)} in 2026-27`
    : "The frozen tax thresholds make no difference to my tax in 2026-27";
  const parts = `${signed(f.tax, "more income tax", "less income tax")} and ${signed(f.nic, "more National Insurance", "less National Insurance")}`;
  const month = total > 0 ? ` That’s about ${gbp0.format(f.total / 12)} a month.` : "";
  return `${head}: ${parts} on ${gbp0.format(f.pay)} pay, compared with the thresholds having risen with inflation since they were frozen.${month} ` +
    `Source: 2026-27 income tax and National Insurance worked out by the uk-tax-lean model, with the thresholds frozen since 2021-22 ` +
    `and with them risen each year by September CPI (ONS series D7G7). ${shareUrl()}`;
}

async function copyShare() {
  const text = shareText();
  let ok = false;
  try {
    await navigator.clipboard.writeText(text);
    ok = true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.append(ta);
    ta.select();
    try { ok = document.execCommand("copy"); } catch { ok = false; }
    ta.remove();
  }
  $("copied").textContent = ok ? "Copied, with a link to your figure. Paste it anywhere." : `Couldn’t copy. Here it is to copy yourself: ${text}`;
}

// --- charts ----------------------------------------------------------------------

function svg(tag, attrs, parent) {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  if (parent) parent.append(el);
  return el;
}

function niceStep(max, n) {
  const raw = max / n, p = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((x) => x >= raw);
}

const kfmt = (v) => (Math.abs(v) >= 1000 ? `£${int0.format(v / 1000)}k` : gbp0.format(v));

function frame(box, { yMin, yMax, xMax, yFmt = gbp0.format, label, endLabels = false }) {
  box.replaceChildren();
  const W = Math.max(300, box.clientWidth || 600);
  const H = Math.round(Math.min(380, Math.max(240, W * 0.52)));
  const M = { l: W < 480 ? 46 : 64, r: endLabels ? (W < 480 ? 64 : 132) : (W < 480 ? 12 : 24), t: 18, b: 40 };
  const x = (v) => M.l + (v / xMax) * (W - M.l - M.r);
  const y = (v) => H - M.b - ((v - yMin) / (yMax - yMin)) * (H - M.t - M.b);
  const root = svg("svg", { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: "img", "aria-label": label }, box);
  const g = svg("g", { class: "grid" }, root);
  const ys = niceStep(yMax - yMin, 5);
  for (let v = Math.ceil(yMin / ys) * ys; v <= yMax + 1e-9; v += ys) {
    svg("line", { x1: M.l, x2: W - M.r, y1: y(v), y2: y(v) }, g);
    svg("text", { x: M.l - 8, y: y(v) + 4, "text-anchor": "end" }, g).textContent = yFmt(Math.abs(v) < 1e-9 ? 0 : v);
  }
  const xs = niceStep(xMax, W < 480 ? 4 : 6);
  for (let v = 0; v <= xMax + 1e-9; v += xs) {
    svg("text", { x: x(v), y: H - M.b + 18, "text-anchor": "middle" }, g).textContent = kfmt(v);
  }
  svg("text", { x: W - M.r, y: H - 4, "text-anchor": "end" }, g).textContent = "pay a year";
  return { root, x, y, W, H, M };
}

const pathOf = (pts, x, y) => pts.map(([a, b], i) => `${i ? "L" : "M"}${x(a).toFixed(1)},${y(b).toFixed(1)}`).join("");

// A crosshair snapped to the nearest point, with a tooltip; arrow keys move it.
function hover(box, f, pts, describe) {
  const { root, x, y, M, H, W } = f;
  const hair = svg("line", { class: "hair", y1: M.t, y2: H - M.b, visibility: "hidden" }, root);
  const dot = svg("circle", { class: "hover-dot", r: 4, visibility: "hidden" }, root);
  const tip = document.createElement("div");
  tip.className = "tip";
  tip.hidden = true;
  tip.setAttribute("aria-live", "polite");
  box.append(tip);
  const hit = svg("rect", { x: M.l, y: M.t, width: W - M.l - M.r, height: H - M.t - M.b, fill: "transparent", tabindex: 0,
    "aria-label": "Chart: use the left and right arrow keys to read values" }, root);
  let cur = Math.floor(pts.length / 3);
  const show = (i) => {
    const [px, py] = pts[i];
    hair.setAttribute("x1", x(px)); hair.setAttribute("x2", x(px)); hair.setAttribute("visibility", "visible");
    dot.setAttribute("cx", x(px)); dot.setAttribute("cy", y(py)); dot.setAttribute("visibility", "visible");
    tip.replaceChildren(...describe(i));
    tip.hidden = false;
    const left = x(px);
    tip.style.left = `${Math.max(0, Math.min(left + 12, W - 250))}px`;
    tip.style.top = `${Math.max(0, y(py) - 64)}px`;
  };
  const hide = () => { tip.hidden = true; hair.setAttribute("visibility", "hidden"); dot.setAttribute("visibility", "hidden"); };
  const nearest = (clientX) => {
    const r = root.getBoundingClientRect();
    const v = ((((clientX - r.left) / r.width) * W - M.l) / (W - M.l - M.r)) * pts.at(-1)[0];
    let best = 0;
    for (let i = 1; i < pts.length; i++) if (Math.abs(pts[i][0] - v) < Math.abs(pts[best][0] - v)) best = i;
    return best;
  };
  hit.addEventListener("pointermove", (e) => show((cur = nearest(e.clientX))));
  hit.addEventListener("pointerdown", (e) => show((cur = nearest(e.clientX))));
  hit.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") hide(); });
  hit.addEventListener("focus", () => show(cur));
  hit.addEventListener("blur", hide);
  hit.addEventListener("keydown", (e) => {
    const step = e.shiftKey ? 10 : 1;
    if (e.key === "ArrowRight") { show((cur = Math.min(pts.length - 1, cur + step))); e.preventDefault(); }
    if (e.key === "ArrowLeft") { show((cur = Math.max(0, cur - step))); e.preventDefault(); }
  });
}

function youMarker(f, xv, yv, yTop) {
  const { root, x, y, M, H } = f;
  svg("line", { class: "you-line", x1: x(xv), x2: x(xv), y1: M.t, y2: H - M.b }, root);
  svg("circle", { class: "you-dot", cx: x(xv), cy: y(yv), r: 6 }, root);
  const tag = svg("g", { class: "you-tag" }, root);
  const right = x(xv) + 46 < f.W - M.r;
  svg("rect", { x: right ? x(xv) + 4 : x(xv) - 40, y: yTop - 2, width: 36, height: 20, rx: 3 }, tag);
  svg("text", { x: right ? x(xv) + 22 : x(xv) - 22, y: yTop + 12, "text-anchor": "middle" }, tag).textContent = "you";
}

// The cost of the freeze across pay: total, income tax and NICs, each a line.
let freezeSweepCache = null;
function freezeSweep(s) {
  const xMax = Math.max(150_000, Math.ceil((s.pay / 100) * 1.25 / 10_000) * 10_000);
  const N = 300;
  const pays = Array.from({ length: N + 1 }, (_, i) => Math.round((i * xMax * 100) / N));
  const rows = freezeAt(pays.map((p) => s.input(p)));
  return { xMax, pays: pays.map((p) => p / 100), rows };
}

function drawFreeze(sw, you) {
  const box = $("freezeChart");
  const tot = sw.rows.map((r) => r.total), tax = sw.rows.map((r) => r.tax), nic = sw.rows.map((r) => r.nic);
  const yMax = Math.max(...tot, ...tax, 100) * 1.08;
  const yMin = Math.min(0, ...nic) * 1.15;
  const f = frame(box, { yMin, yMax, xMax: sw.xMax,
    label: `What the freeze costs at each pay from £0 to ${gbp0.format(sw.xMax)}: up to ${gbp0.format(Math.max(...tot))} a year.`, endLabels: true });
  const { root, x, y } = f;
  svg("line", { class: "zero", x1: f.M.l, x2: f.W - f.M.r, y1: y(0), y2: y(0) }, root);
  const P = (vals) => sw.pays.map((p, i) => [p, vals[i]]);
  svg("path", { class: "tax", d: pathOf(P(tax), x, y) }, root);
  svg("path", { class: "nic", d: pathOf(P(nic), x, y) }, root);
  svg("path", { class: "total", d: pathOf(P(tot), x, y) }, root);
  // Direct labels where each line ends.
  const end = sw.pays.length - 1;
  const narrow = f.W < 480;
  const lab = [[tot[end], "total", "lbl-strong"], [tax[end], narrow ? "tax" : "income tax", "lbl"], [nic[end], narrow ? "NI" : "National Insurance", "lbl"]]
    .sort((a, b) => b[0] - a[0]);
  let lastY = -Infinity;
  for (const [v, t, cls] of lab) {
    let ly = y(v) - 6;
    if (ly - lastY < 15) ly = lastY + 15;
    lastY = ly;
    svg("text", { class: cls, x: f.W - f.M.r + 8, y: ly + 10, "text-anchor": "start" }, root).textContent = t;
  }
  if (you != null && you <= sw.xMax) {
    const i = Math.round((you / sw.xMax) * (sw.pays.length - 1));
    youMarker(f, you, lastFreeze ? lastFreeze.total : tot[i], f.M.t);
  }
  hover(box, f, P(tot), (i) => {
    const r = sw.rows[i];
    const head = document.createElement("strong");
    head.textContent = gbp0.format(r.total);
    const d = document.createElement("div");
    d.textContent = `a year at ${gbp0.format(sw.pays[i])} pay: income tax ${r.tax < 0 ? "−" : ""}${gbp0.format(Math.abs(r.tax))}, National Insurance ${r.nic < 0 ? "−" : ""}${gbp0.format(Math.abs(r.nic))}`;
    return [head, d];
  });
}

// --- the method table, from the model's own account of the uprating -------------------

function buildMethod() {
  const u = model.uprated.uprating;
  const by = Object.fromEntries(u.thresholds.map((t) => [t.field, t]));
  const PA = by.personal_allowance_pence, BRL = by.basic_rate_limit_pence;
  const PT = by.nic_primary_threshold_annual_pence, UEL = by.nic_upper_earnings_limit_annual_pence;
  const years = PA.steps.map((s) => s.tax_year);
  const at = (t, year) => (year === t.frozen_from_tax_year ? t.frozen_pence : t.steps.find((s) => s.tax_year === year)?.value_pence);
  const pf = (p) => (p == null ? "–" : gbp0.format(p / 100));
  const table = $("uprate");
  const head = table.tHead.insertRow();
  for (const [t, num] of [["Tax year", false], ["September CPI applied", true], ["Personal allowance", true], ["Basic rate limit", true],
    ["Higher rate starts (the two added)", true], ["NI primary threshold", true], ["NI upper earnings limit", true]]) {
    const th = document.createElement("th");
    th.scope = "col";
    th.textContent = t;
    if (num) th.className = "num";
    head.append(th);
  }
  const body = table.tBodies[0];
  const row = (cells, cls) => {
    const tr = body.insertRow();
    if (cls) tr.className = cls;
    cells.forEach((c, i) => {
      const td = i ? tr.insertCell() : document.createElement("th");
      if (!i) { td.scope = "row"; tr.append(td); }
      td.textContent = c;
      if (i) td.className = "num";
    });
  };
  const first = PA.frozen_from_tax_year;
  row([`${first}, frozen`, "", pf(PA.frozen_pence), pf(BRL.frozen_pence), pf(PA.frozen_pence + BRL.frozen_pence),
    "–", pf(UEL.frozen_pence)], "frozen");
  for (const y of years) {
    const s = PA.steps.find((x) => x.tax_year === y);
    const pt = y === PT.frozen_from_tax_year ? `${pf(PT.frozen_pence)} from July` : pf(at(PT, y));
    row([y, `${(s.cpi_rate_tenths_percent / 10).toFixed(1)}% (Sep ${s.cpi_september})`, pf(at(PA, y)), pf(at(BRL, y)),
      pf(at(PA, y) + at(BRL, y)), pt, pf(at(UEL, y))]);
  }
  const d = model.defaults, r = model.uprated.params;
  row(["2026-27 as it is", "", pf(d.personal_allowance_pence), pf(d.basic_rate_limit_pence),
    pf(d.personal_allowance_pence + d.basic_rate_limit_pence), pf(d.nic_primary_threshold_annual_pence), pf(d.nic_upper_earnings_limit_annual_pence)], "total asis");
  row(["2026-27 had they risen", "", pf(r.personal_allowance_pence), pf(r.basic_rate_limit_pence),
    pf(r.personal_allowance_pence + r.basic_rate_limit_pence), pf(r.nic_primary_threshold_annual_pence), pf(r.nic_upper_earnings_limit_annual_pence)], "total risen");
  const halves = $("halves");
  for (const [name, a, b] of [
    ["Personal allowance", d.personal_allowance_pence, r.personal_allowance_pence],
    ["Basic rate limit", d.basic_rate_limit_pence, r.basic_rate_limit_pence],
    ["Higher rate starts at (allowance + limit)", d.personal_allowance_pence + d.basic_rate_limit_pence, r.personal_allowance_pence + r.basic_rate_limit_pence],
    ["Additional rate starts at", model.derived.higher_rate_limit_pence, model.uprated.derived.higher_rate_limit_pence],
    ["NI primary threshold, a year", d.nic_primary_threshold_annual_pence, r.nic_primary_threshold_annual_pence],
    ["NI upper earnings limit, a year", d.nic_upper_earnings_limit_annual_pence, r.nic_upper_earnings_limit_annual_pence],
  ]) {
    const div = document.createElement("div");
    const dt = document.createElement("dt");
    dt.textContent = name;
    const dd1 = document.createElement("dd");
    dd1.className = "asis";
    dd1.innerHTML = `<span>as it is</span> ${pf(a)}`;
    const dd2 = document.createElement("dd");
    dd2.className = "risen";
    dd2.innerHTML = `<span>had it risen</span> ${pf(b)}`;
    div.append(dt, dd1, dd2);
    halves.append(div);
  }
  const note = document.createElement("p");
  note.className = "source";
  note.textContent =
    `Source: the model (UkTax/Freeze.lean), which also works out the rest: the additional rate would start at ` +
    `${pf(model.uprated.derived.higher_rate_limit_pence)} instead of ${pf(model.derived.higher_rate_limit_pence)}; ` +
    `monthly NI thresholds ${pf(r.nic_primary_threshold_monthly_pence)} and ${pf(r.nic_upper_earnings_limit_monthly_pence)} ` +
    `instead of ${pf(d.nic_primary_threshold_monthly_pence)} and ${pf(d.nic_upper_earnings_limit_monthly_pence)}; ` +
    `weekly ${pf(r.nic_primary_threshold_weekly_pence)} and ${pf(r.nic_upper_earnings_limit_weekly_pence)} instead of ` +
    `${pf(d.nic_primary_threshold_weekly_pence)} and ${pf(d.nic_upper_earnings_limit_weekly_pence)}. ` +
    `“Higher rate starts” is the allowance plus the basic rate limit, added on this page. ` +
    `The primary threshold was £9,568 in 2021-22 and rose to £12,570 in July 2022.`;
  table.closest(".table-wrap").after(note);
}

// --- take-home --------------------------------------------------------------------

const takeHome = (r) => (r.net_income_millionths_pence == null ? null : fromMillionths(r.net_income_millionths_pence));

function showResult(s) {
  const input = s.input(s.pay);
  const t0 = performance.now();
  const r = model.calculate(input, s.params);
  const ms = performance.now() - t0;
  showCheck(r, s.params);
  const net = takeHome(r);
  $("net").textContent = net == null ? "n/a" : gbp0.format(net);
  // Not a model output: the year divided by 12 here, and labelled so.
  $("netMonthly").textContent = net == null ? "" : `About ${gbp0.format(net / 12)} a month (the year divided by 12).`;

  const ucCounted = r.uc_millionths_pence >= r.tfc_millionths_pence;
  const rows = [
    ["Pay", input.employment_pence / 100],
    ["Savings interest", input.savings_pence / 100],
    ["Dividends", input.dividends_pence / 100],
    ["Income tax", -fromTenThousandths(r.tax_exact_ten_thousandths_pence)],
    ["National Insurance", -fromTenThousandths(r.nic_exact_ten_thousandths_pence)],
    ["High Income Child Benefit Charge", -r.hicbc_pence / 100],
    ["Child Benefit", r.child_benefit_pence / 100],
    ["Universal Credit", fromMillionths(r.uc_millionths_pence), !ucCounted && r.uc_millionths_pence > 0],
    ["Tax-Free Childcare top-up", fromMillionths(r.tfc_millionths_pence), ucCounted && r.tfc_millionths_pence > 0],
    ["Funded childcare hours (their value)", fromMillionths(r.funded_hours_millionths_pence)],
  ];
  const body = $("breakdown").tBodies[0];
  body.replaceChildren();
  for (const [label, v, notCounted] of rows) {
    if (v === 0 && !["Pay", "Income tax", "National Insurance"].includes(label)) continue;
    const tr = body.insertRow();
    tr.insertCell().textContent = label + (notCounted ? " (not counted: you get the larger of this and the other)" : "");
    tr.insertCell().textContent = (v < 0 ? "− " : "") + gbp.format(Math.abs(v));
    if (notCounted) tr.className = "muted";
  }
  const tr = body.insertRow();
  tr.className = "total";
  tr.insertCell().textContent = "Take-home";
  tr.insertCell().textContent = net == null ? "n/a" : gbp.format(net);
  return { r, ms };
}

// --- the cliff map ------------------------------------------------------------------

const POINTS = 400;

function sweep(s) {
  const maxPay = Math.max(15_000_000, Math.ceil((s.pay * 1.3) / 1_000_000) * 1_000_000);
  const step = Math.round(maxPay / POINTS);
  const pays = Array.from({ length: POINTS + 1 }, (_, i) => i * step);
  const t0 = performance.now();
  const out = model.calculate(pays.map((g) => s.input(g)), s.params);
  const ms = performance.now() - t0;
  const nets = out.map(takeHome);
  // Where take-home falls, from the model's cliff map: every penny the cliff
  // theorem allows is evaluated (the personal allowance band at its two ends), and
  // `cliffMap_complete` proves nothing is missed when the guarantees hold.
  const t1 = performance.now();
  const cm = model.calculate({ ...s.input(0), cliff_map: { max_pay_pence: maxPay } }, s.params).cliff_map;
  const cliffs = [];
  const bands = [];
  if (cm) {
    const one = cm.drops.filter((d) => d.kind !== "hicbc");
    const after = one.length ? model.calculate(one.map((d) => s.input(d.pay_pence + 1)), s.params).map(takeHome) : [];
    one.forEach((d, i) => cliffs.push({ pay: (d.pay_pence + 1) / 100, net: after[i], drop: fromMillionths(d.drop_millionths_pence), kind: d.kind }));
    const hicbc = cm.drops.filter((d) => d.kind === "hicbc");
    if (hicbc.length) {
      const sizes = hicbc.map((d) => fromMillionths(d.drop_millionths_pence));
      bands.push({ kind: "hicbc", from: (hicbc[0].pay_pence + 1) / 100, to: (hicbc.at(-1).pay_pence + 1) / 100,
        count: hicbc.length, min: Math.min(...sizes), max: Math.max(...sizes) });
    }
    const b = cm.personal_allowance_band;
    if (b) {
      const sizes = [b.first_drop_millionths_pence, b.last_drop_millionths_pence].map(fromMillionths);
      bands.push({ kind: "personal_allowance", from: (b.first_pay_pence + 1) / 100, to: (b.last_pay_pence + 1) / 100,
        count: b.count, min: Math.min(...sizes), max: Math.max(...sizes) });
    }
  }
  const cmMs = performance.now() - t1;
  return { pays: pays.map((g) => g / 100), nets, cliffs, bands, cm, ms, cmMs };
}

const KIND = {
  personal_allowance: "Your tax-free allowance shrinks: £1 for every £2 over £100,000",
  hicbc: "Child Benefit is clawed back, 1% at each step",
  savings_allowance: "Your tax-free savings allowance falls",
  marriage_allowance: "You lose the Marriage Allowance",
  childcare: "You lose Tax-Free Childcare and the funded hours",
};

function drawCliffs(sw, you) {
  const box = $("chart");
  const pts = sw.pays.map((p, i) => [p, sw.nets[i]]).filter(([, v]) => v != null);
  if (!pts.length) { box.textContent = "Take-home can’t be worked out for this situation."; return; }
  const xMax = sw.pays.at(-1);
  const yMax = Math.max(...pts.map(([, v]) => v), 1) * 1.05;
  const f = frame(box, { yMin: 0, yMax, xMax, yFmt: kfmt,
    label: `Take-home against pay from £0 to ${gbp0.format(xMax)}, with ${sw.cliffs.length} cliffs marked.` });
  const { root, x, y, M, H } = f;
  const lim = Math.min(xMax, yMax);
  svg("line", { class: "ref", x1: x(0), y1: y(0), x2: x(lim), y2: y(lim) }, root);
  // The reference line's label, at the first spot along it that is clear of the "you" marker.
  const ref = svg("text", { class: "lbl", "text-anchor": "end" }, root);
  ref.textContent = "if you kept it all";
  const len = ref.getComputedTextLength();
  const youX = you != null && you <= xMax ? x(you) : -1e9;
  const at = [0.45, 0.7, 0.9, 1, 0.25].find((fr) => { const r = x(lim * fr) - 8; return r - len > M.l + 4 && (youX < r - len - 44 || youX > r + 8); });
  if (at == null) ref.remove();
  else {
    ref.setAttribute("x", x(lim * at) - 8);
    ref.setAttribute("y", at === 1 ? y(lim) + 16 : y(lim * at));
  }
  for (const b of sw.bands) {
    if (b.from > xMax) continue;
    const x0 = x(b.from), x1 = x(Math.min(b.to, xMax));
    svg("rect", { class: "band", x: x0, y: M.t, width: Math.max(2, x1 - x0), height: H - M.t - M.b }, root);
    const t = svg("text", { class: "lbl", x: x0 + 6, y: H - M.b - 8 }, root);
    t.textContent = b.kind === "hicbc" ? "Child Benefit charge" : "allowance taper";
    if (t.getComputedTextLength() > x1 - x0 - 10) t.remove();
  }
  svg("path", { class: "line", d: pathOf(pts, x, y) }, root);
  for (const c of sw.cliffs) {
    if (c.pay > xMax || c.net == null) continue;
    svg("circle", { class: "cliff", cx: x(c.pay), cy: y(c.net), r: 5 }, root);
  }
  if (you != null && you <= xMax) {
    const i = pts.findIndex(([p]) => p >= you);
    youMarker(f, you, pts[Math.max(0, i)][1], M.t);
  }
  hover(box, f, pts, (i) => {
    const [px, py] = pts[i];
    const head = document.createElement("strong");
    head.textContent = gbp0.format(py);
    const d = document.createElement("div");
    d.textContent = `take-home at ${gbp0.format(px)} pay`;
    const prev = pts[Math.max(0, i - 1)], next = pts[Math.min(pts.length - 1, i + 1)];
    const out = [head, d];
    if (next[0] !== prev[0]) {
      // Not a model output: the slope between neighbouring chart points, labelled so.
      const keep = (next[1] - prev[1]) / (next[0] - prev[0]);
      const k = document.createElement("div");
      k.textContent = `You keep about ${Math.round(keep * 100)}p of each extra £1 here (from the neighbouring points).`;
      out.push(k);
    }
    return out;
  });

  const body = $("cliffsTable").tBodies[0];
  body.replaceChildren();
  const rows = [
    ...sw.cliffs.map((c) => ({ at: c.pay, cells: [gbp.format(c.pay - 0.01), KIND[c.kind], gbp.format(c.drop)] })),
    ...sw.bands.map((b) => ({ at: b.from, cells: [
      `${gbp.format(b.from - 0.01)} to ${gbp.format(b.to - 0.01)}, ${b.count.toLocaleString("en-GB")} small steps`,
      KIND[b.kind],
      b.min.toFixed(2) === b.max.toFixed(2) ? `${gbp.format(b.min)} each` : `${gbp.format(b.min)} to ${gbp.format(b.max)} each`] })),
  ].sort((a, b) => a.at - b.at);
  for (const row of rows) {
    const tr = body.insertRow();
    for (const c of row.cells) tr.insertCell().textContent = c;
  }
  if (!rows.length) {
    const td = body.insertRow().insertCell();
    td.colSpan = 3;
    // "No cliffs" only where the cliff map is proved complete for this situation.
    td.textContent = !sw.cm ? "No cliff map for this situation."
      : sw.cm.guaranteed ? "None: a pay rise never lowers your take-home in this range."
      : "None found, but the list isn’t proved complete here (see above).";
  }
  const note = $("cliffNote");
  if (!sw.cm) note.textContent = "The cliff list isn’t available for this situation (income other than pay, or Carer’s Allowance with Universal Credit).";
  else if (sw.cm.guaranteed) note.textContent = `Every cliff up to ${gbp0.format(sw.cm.max_pay_pence / 100)} of pay is listed below, and that is proved for these figures.`;
  else if (!sw.cm.in_scope) note.textContent = "The list below isn’t proved complete for this situation (a Marriage Allowance transfer, or one received with savings or dividends).";
  else note.textContent = "Your own figures break a condition the proofs need, so the list below isn’t proved complete.";
}

// --- wiring ------------------------------------------------------------------------

let pending;
let lastSweeps = null;
function update() {
  clearTimeout(pending);
  pending = setTimeout(run, 90);
}

function run() {
  const s = situation();
  history.replaceState(null, "", shareUrl().replace(location.origin, ""));
  $("error").hidden = true;
  $("fError").hidden = true;
  try {
    showFreeze(s);
    const fsw = freezeSweep(s);
    drawFreeze(fsw, s.pay / 100);
    const { ms } = showResult(s);
    const sw = sweep(s);
    drawCliffs(sw, s.pay / 100);
    lastSweeps = { fsw, sw, you: s.pay / 100 };
    $("timing").textContent =
      `Loaded in ${model.loadMs.toFixed(0)} ms. Your take-home: ${ms.toFixed(2)} ms. ` +
      `The pay-rise chart: ${POINTS + 1} households in ${sw.ms.toFixed(0)} ms, and the cliff map in ${sw.cmMs.toFixed(0)} ms.`;
  } catch (e) {
    if (!(e instanceof ModelError)) throw e;
    const msg = `The model can’t work this out: ${e.message}`;
    $("error").textContent = msg;
    $("error").hidden = false;
    $("fError").textContent = msg;
    $("fError").hidden = false;
    $("freezeResult").hidden = true;
  }
}

async function runGolden() {
  const out = $("goldenResult");
  out.textContent = "Running…";
  let cases;
  try {
    const res = await fetch("../tests/golden.json");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    cases = await res.json();
  } catch (e) {
    out.textContent = `Couldn’t load the cases (${e.message}). They are served from the repository root.`;
    out.className = "error";
    return;
  }
  const t0 = performance.now();
  const results = model.calculate(cases.map((c) => c.input));
  const ms = performance.now() - t0;
  const META = new Set(["name", "source", "working", "input"]);
  const failed = cases.filter((c, i) =>
    Object.keys(c).some((k) => !META.has(k) && JSON.stringify(results[i][k]) !== JSON.stringify(c[k])));
  out.textContent = `${cases.length - failed.length} of ${cases.length} hand-worked cases match the model in this page ` +
    `(${ms.toFixed(0)} ms for all).` + (failed.length ? ` Different: ${failed.map((c) => c.name).join("; ")}` : "");
  out.className = failed.length ? "error" : "ok";
}

function wireStepper() {
  for (const b of form.querySelectorAll(".step")) {
    b.addEventListener("click", () => {
      form.children.value = Math.min(6, Math.max(0, childCount() + Number(b.dataset.step)));
      if (childCount() > 0 && Number(b.dataset.step) > 0) $("more").open = true;
      update();
    });
  }
}

// Reformat the pay with thousands separators when the field is left.
function wireMoney() {
  form.addEventListener("focusout", (e) => {
    const el = e.target;
    if (!(el instanceof HTMLInputElement) || el.inputMode !== "decimal" || el.name.startsWith("p_")) return;
    const p = money(el.value);
    if (p != null) el.value = p % 100 ? gbp.format(p / 100).slice(1) : int0.format(p / 100);
  });
}

function wireNav() {
  const links = new Map([...document.querySelectorAll(".bar nav a")].map((a) => [a.hash.slice(1), a]));
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      for (const a of links.values()) a.removeAttribute("aria-current");
      links.get(e.target.id)?.setAttribute("aria-current", "true");
    }
  }, { rootMargin: "-40% 0px -55% 0px" });
  for (const id of links.keys()) { const el = $(id); if (el) io.observe(el); }
}

function wireResize() {
  let w = 0, t;
  new ResizeObserver(([e]) => {
    const nw = Math.round(e.contentRect.width);
    if (nw === w || !lastSweeps) { w = nw; return; }
    w = nw;
    clearTimeout(t);
    t = setTimeout(() => { drawFreeze(lastSweeps.fsw, lastSweeps.you); drawCliffs(lastSweeps.sw, lastSweeps.you); }, 120);
  }).observe($("freezeChart"));
}

form.addEventListener("submit", (e) => e.preventDefault());
readUrl();
try {
  model = await loadModel();
  buildEditor();
  buildMethod();
  form.addEventListener("input", update);
  form.addEventListener("change", update);
  $("share").addEventListener("click", copyShare);
  $("golden").addEventListener("click", runGolden);
  wireStepper();
  wireMoney();
  wireNav();
  wireResize();
  window.uktax = model; // for checking from the console
  run();
} catch (e) {
  if (e instanceof ModelError) throw e;
  $("status").textContent = `The calculator didn’t load: ${e.message}. Try reloading the page.`;
  $("status").className = "status error";
  console.error(e);
}

// Offline once loaded: a service worker keeps the page, the model and the font.
if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
