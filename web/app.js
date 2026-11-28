import { loadModel, BUILTIN_PARAMS, CPI_UPRATED, ModelError } from "./model.js";
import {
  money, AGES, ENGLISH_CTR_COUNCILS, DEFAULTS, withDefaults, yearlyPay as payOf, buildInput, summarise, cliffGaps,
  FIELDS, EDITABLE, reformParams, encodeQuery, decodeQuery,
} from "./state.js";
import { HOUSEHOLDS } from "./households.js";

const $ = (id) => document.getElementById(id);
const form = $("form");
const gbp = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" });
const gbp0 = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 0 });
const int0 = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 0 });
// Exact model amounts as pounds: 1/10 000 pence and millionths of a penny.
const fromTenThousandths = (x) => x / 1e6;
const fromMillionths = (x) => x / 1e8;
// A change in pounds, signed, to the nearest pound: "+£186", "−£40", "£0".
const signed0 = (v) => (Math.round(v) === 0 ? "£0" : (v < 0 ? "−" : "+") + gbp0.format(Math.abs(Math.round(v))));
const signed2 = (v) => (Math.abs(v) < 0.005 ? "£0.00" : (v < 0 ? "−" : "+") + gbp.format(Math.abs(v)));

let model;

// --- the figures editor -------------------------------------------------------------

const shown = (unit, v) => (unit === "pc" ? v : v / 100);
const stored = (unit, x) => Math.max(0, Math.round(Number(String(x || 0).replace(/[£,%\s]/g, "")) * (unit === "pc" ? 1 : 100)) || 0);
const unitOf = Object.fromEntries(EDITABLE.map(([k, , u]) => [k, u]));
const labelOf = Object.fromEntries(EDITABLE.map(([k, l]) => [k, l]));
// A figure as a person reads it: £ with pence only when there are any, or a rate.
const figureText = (key, v) => unitOf[key] === "£" ? (v % 100 ? gbp.format(v / 100) : gbp0.format(v / 100))
  : unitOf[key] === "pc" ? `${v}%` : `${int0.format(v / 100)}${v % 100 ? `.${String(v % 100).padStart(2, "0").replace(/0$/, "")}` : ""}%`;

function buildEditor() {
  const box = $("paramFields");
  const derived = document.createElement("p");
  derived.className = "derived";
  derived.id = "d_higher_rate_limit_pence";
  for (const [key, label, unit] of FIELDS) {
    if (!label) {
      const h = document.createElement("h3");
      h.textContent = key;
      box.append(h);
      continue;
    }
    if (unit === "derived") { box.append(derived); continue; }
    const l = document.createElement("label");
    l.dataset.key = key;
    l.textContent = `${label} (${unit === "£" ? "£" : "%"})`;
    const input = document.createElement("input");
    Object.assign(input, { type: "text", inputMode: "decimal", name: `p_${key}` });
    input.value = shown(unit, model.defaults[key]);
    l.append(input);
    box.append(l);
  }
  $("resetParams").addEventListener("click", () => setReform({}));
  $("loadUprated").addEventListener("click", () => {
    const r = {};
    for (const [key] of EDITABLE) if (model.uprated.params[key] !== model.defaults[key]) r[key] = model.uprated.params[key];
    setReform(r, true);
  });
  $("presetPa").addEventListener("click", () =>
    setReform({ personal_allowance_pence: model.defaults.personal_allowance_pence + 100_000 }, true));
}

// Put a reform in the editor (figures not in it back to 2026-27).
function setReform(reform, open = false) {
  for (const [key, , unit] of EDITABLE) form[`p_${key}`].value = shown(unit, reform[key] ?? model.defaults[key]);
  if (open) $("editor").open = true;
  update();
}

// The figures that differ from the built-in ones (the main field of each).
function editedReform() {
  const out = {};
  for (const [key, , unit] of EDITABLE) {
    const v = stored(unit, form[`p_${key}`].value);
    form[`p_${key}`].parentElement.classList.toggle("changed", v !== model.defaults[key]);
    if (v !== model.defaults[key]) out[key] = v;
  }
  return out;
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
    el.textContent = "The guarantees hold for your figures: income tax never falls as income rises, and every pay-rise cliff is listed.";
    el.className = "check-status ok";
    return;
  }
  el.className = "check-status error";
  el.append("The guarantees don’t hold for these figures, so the cliff lists with them aren’t proved complete:");
  const ul = document.createElement("ul");
  for (const v of chk.violations) {
    const li = document.createElement("li");
    li.textContent = v.message;
    ul.append(li);
  }
  el.append(ul);
}

// --- the form as a state, and back ------------------------------------------------------

function childCount() {
  return Math.min(6, Math.max(0, Math.floor(Number(form.children.value) || 0)));
}

function kidRows(kids) {
  const n = kids ? kids.length : childCount();
  if (kids) form.children.value = n;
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
  if (kids) [...box.children].forEach((row, i) => {
    row.querySelector('[data-k="age"]').value = kids[i].age;
    row.querySelector('[data-k="cost"]').value = kids[i].cost;
  });
  $("kids-help").hidden = n === 0;
  return [...box.children].map((row) => ({
    age: row.querySelector('[data-k="age"]').value,
    cost: row.querySelector('[data-k="cost"]').value,
  }));
}

const STATE_KEYS = Object.keys(DEFAULTS).filter((k) => k !== "kids");

function readState() {
  const st = { kids: kidRows() };
  for (const k of STATE_KEYS) {
    const el = form.elements[k];
    st[k] = el instanceof RadioNodeList ? el.value : el.type === "checkbox" ? el.checked : el.value;
  }
  return st;
}

function applyState(partial) {
  const st = withDefaults(partial);
  for (const k of STATE_KEYS) {
    const el = form.elements[k];
    if (el instanceof RadioNodeList) el.value = st[k];
    else if (el.type === "checkbox") el.checked = st[k];
    else el.value = st[k];
  }
  kidRows(st.kids);
  // Open each "more about you" section that now holds something other than its default.
  for (const d of form.querySelectorAll("details.more")) {
    d.open = [...d.querySelectorAll("[name]")].some((el) => el.name in partial && partial[el.name] !== DEFAULTS[el.name])
      || (d.id === "more" && st.kids.length > 0);
  }
}

function situation() {
  for (const el of form.querySelectorAll(".dep")) el.hidden = !form.elements[el.dataset.dep].checked;
  const st = readState();
  const pay = payOf(st);
  form.pay.setAttribute("aria-invalid", money(st.pay) == null ? "true" : "false");
  const help = $("pay-help");
  if (money(st.pay) == null) help.textContent = "Type an amount in pounds, like 30,000.";
  else if (st.per === "month") help.textContent = `${gbp0.format(money(st.pay) / 100)} a month × 12 = ${gbp0.format(pay / 100)} a year.`;
  else help.textContent = "";
  help.hidden = !help.textContent;
  const reform = editedReform();
  return { st, pay, reform, params: reformParams(reform), input: (p) => buildInput(st, p) };
}

// The core inputs and the reform live in the address, so a shared link gives the same figures.
const shareUrl = (s) => `${location.origin}${location.pathname}?${encodeQuery(s.st, s.reform)}`;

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
let lastSituation = null;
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
    `and with them risen each year by September CPI (ONS series D7G7). ${shareUrl(lastSituation)}`;
}

async function copyText(text, el, done) {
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
  el.textContent = ok ? done : `Couldn’t copy. Here it is to copy yourself: ${text}`;
}

const copyShare = () => copyText(shareText(), $("copied"), "Copied, with a link to your figure. Paste it anywhere.");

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

// Take-home for one model result: the model's own net-income figure where it covers
// everything, otherwise the lines added up on this page (summarise, state.js).
const summaryOf = (s, input, r) => summarise(input, r, s.st);

function showResult(s) {
  const input = s.input(s.pay);
  const t0 = performance.now();
  const r = model.calculate(input, s.params);
  const ms = performance.now() - t0;
  showCheck(r, s.params);
  const sm = summaryOf(s, input, r);
  $("net").textContent = gbp0.format(sm.takeHome);
  // Not a model output: the year divided by 12 here, and labelled so.
  $("netMonthly").textContent = `About ${gbp0.format(sm.takeHome / 12)} a month (the year divided by 12).`;
  const body = $("breakdown").tBodies[0];
  body.replaceChildren();
  for (const l of sm.lines) {
    if (Math.abs(l.amount) < 0.005 && !["pay", "tax", "nic"].includes(l.key)) continue;
    const tr = body.insertRow();
    tr.insertCell().textContent = l.label + (l.note ? ` (${l.note})` : "") + (l.derived ? " (worked out on this page from the model’s net income)" : "");
    tr.insertCell().textContent = (l.amount < 0 ? "− " : "") + gbp.format(Math.abs(l.amount));
    if (!l.counted) tr.className = "muted";
  }
  const tr = body.insertRow();
  tr.className = "total";
  tr.insertCell().textContent = sm.fromModel ? "Take-home" : "Take-home (added up on this page)";
  tr.insertCell().textContent = gbp.format(sm.takeHome);
  $("thHow").textContent = sm.fromModel
    ? "The take-home is the model’s own net-income figure; the lines add up to it."
    : sm.modelNet != null
      ? `The model’s own net-income figure, ${gbp.format(sm.modelNet)}, leaves out ${sm.extras.map((l) => l.label.replace(/ \(.*\)$/, "")).join(", ")}; the take-home adds ${sm.extras.length > 1 ? "them" : "it"} on this page.`
      : "With income other than pay, the model gives no single net-income figure, so the take-home is its lines added up on this page.";
  const notes = $("notes");
  notes.replaceChildren(...sm.notes.map((t) => { const li = document.createElement("li"); li.textContent = t; return li; }));
  notes.hidden = !sm.notes.length;
  return { r, ms, sm };
}

// --- the cliff map ------------------------------------------------------------------

const POINTS = 400;

// The cliffs and runs of small steps in a cliff map, with take-home just after each.
function cliffsOf(cm, s, params) {
  const cliffs = [], bands = [];
  if (!cm) return { cliffs, bands };
  const one = cm.drops.filter((d) => d.kind !== "hicbc");
  const inputs = one.map((d) => s.input(d.pay_pence + 1));
  const after = inputs.length ? model.calculate(inputs, params).map((r, i) => summaryOf(s, inputs[i], r).takeHome) : [];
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
  return { cliffs, bands };
}

const maxPayFor = (s) => Math.max(15_000_000, Math.ceil((s.pay * 1.3) / 1_000_000) * 1_000_000);
const cliffMapFor = (s, params) => model.calculate({ ...s.input(0), cliff_map: { max_pay_pence: maxPayFor(s) } }, params).cliff_map;

function sweep(s) {
  const maxPay = maxPayFor(s);
  const step = Math.round(maxPay / POINTS);
  const pays = Array.from({ length: POINTS + 1 }, (_, i) => i * step);
  const t0 = performance.now();
  const inputs = pays.map((g) => s.input(g));
  const out = model.calculate(inputs, s.params);
  const ms = performance.now() - t0;
  const sums = out.map((r, i) => summaryOf(s, inputs[i], r));
  const nets = sums.map((x) => x.takeHome);
  // Where take-home falls, from the model's cliff map: every penny the cliff
  // theorem allows is evaluated (the personal allowance band at its two ends), and
  // `cliffMap_complete` proves nothing is missed when the guarantees hold.
  const t1 = performance.now();
  const cm = cliffMapFor(s, s.params);
  const { cliffs, bands } = cliffsOf(cm, s, s.params);
  const cmMs = performance.now() - t1;
  return { pays: pays.map((g) => g / 100), nets, cliffs, bands, cm, ms, cmMs, gaps: cliffGaps(sums[Math.round((s.pay / maxPay) * POINTS)] ?? sums[0]) };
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
  const pts = sw.pays.map((p, i) => [p, sw.nets[i]]).filter(([, v]) => v != null && Number.isFinite(v));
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
  if (!sw.cm) note.textContent = "There is no cliff list for this situation: the cliff map is for pay as the only income (no self-employment, pensions or Carer’s Allowance with Universal Credit).";
  else if (sw.cm.guaranteed) note.textContent = `Every cliff up to ${gbp0.format(sw.cm.max_pay_pence / 100)} of pay is listed below, and that is proved for these figures.`;
  else if (!sw.cm.in_scope) note.textContent = "The list below isn’t proved complete for this situation (a Marriage Allowance transfer, or one received with savings or dividends).";
  else note.textContent = "Your own figures break a condition the proofs need, so the list below isn’t proved complete.";
  if (sw.cm && sw.gaps.length) note.textContent += ` ` + gapText(sw.gaps);
}

// The plain-words note for benefits a cliff map leaves out.
const gapText = (gaps) => `The cliff map leaves out ${gaps.join(", ")}: ${gaps.length > 1 ? "they are" : "it is"} in your take-home and the chart, ` +
  `but any cliff ${gaps.length > 1 ? "they add is" : "it adds is"} not listed${gaps.some((g) => g.startsWith("Carer")) ? " (Carer’s Allowance stops once weekly earnings after tax and National Insurance pass £204)" : ""}.`;

// --- before and after a change ----------------------------------------------------------

// Line by line, as it is and with the change, keyed by line; lines nil on both sides go.
function lineDiff(a, b) {
  const keys = [...new Set([...a.lines, ...b.lines].map((l) => l.key))];
  const get = (sm, k) => sm.lines.find((l) => l.key === k);
  return keys.map((k) => {
    const x = get(a, k), y = get(b, k);
    const before = x?.counted ? x.amount : 0, after = y?.counted ? y.amount : 0;
    return { key: k, label: (x ?? y).label, before, after, change: after - before };
  }).filter((d) => Math.abs(d.before) >= 0.005 || Math.abs(d.after) >= 0.005);
}

// Cliffs as it is and with the change, matched by kind in pay order: the same pay and
// size is unchanged, otherwise moved; one with no partner is new or gone. Worked out
// on this page from the model's two cliff maps.
function cliffDiff(a, b) {
  const rows = [];
  const kinds = [...new Set([...a.cliffs, ...b.cliffs, ...a.bands, ...b.bands].map((c) => c.kind))];
  const same = (x, y) => Math.abs(x - y) < 0.005;
  for (const kind of kinds) {
    for (const [A, B, band] of [[a.cliffs, b.cliffs, false], [a.bands, b.bands, true]]) {
      const xs = A.filter((c) => c.kind === kind).sort((p, q) => (p.pay ?? p.from) - (q.pay ?? q.from));
      const ys = B.filter((c) => c.kind === kind).sort((p, q) => (p.pay ?? p.from) - (q.pay ?? q.from));
      for (let i = 0; i < Math.max(xs.length, ys.length); i++) {
        const x = xs[i], y = ys[i];
        let status;
        if (!x) status = "new";
        else if (!y) status = "gone";
        else if (band ? same(x.from, y.from) && same(x.to, y.to) && x.count === y.count && same(x.min, y.min) && same(x.max, y.max)
          : same(x.pay, y.pay) && same(x.drop, y.drop)) status = "same";
        else status = "moved";
        rows.push({ kind, band, x, y, status, at: (x ?? y).pay ?? (x ?? y).from });
      }
    }
  }
  return rows.sort((p, q) => p.at - q.at);
}

const cliffCell = (c, band) => !c ? "–" : band
  ? `${gbp0.format(c.from - 0.01)} to ${gbp0.format(c.to - 0.01)}: ${c.count.toLocaleString("en-GB")} steps of ${c.min.toFixed(2) === c.max.toFixed(2) ? gbp.format(c.min) : `${gbp.format(c.min)} to ${gbp.format(c.max)}`}`
  : `${gbp.format(c.pay - 0.01)}: ${gbp.format(c.drop)}`;
const STATUS = { new: "New", gone: "Gone", moved: "Moved", same: "No change" };

let lastReform = null;

function showReform(s) {
  const has = !!s.params;
  $("rfEmpty").hidden = has;
  $("rfBody").hidden = !has;
  $("rfCliffs").hidden = !has;
  $("rfActions").hidden = !has;
  $("rfError").hidden = true;
  $("rfCopied").textContent = "";
  lastReform = null;
  if (!has) return;
  const input = s.input(s.pay);
  const [rb] = model.calculate([input], BUILTIN_PARAMS);
  const [ra] = model.calculate([input], s.params);
  const before = summaryOf(s, input, rb), after = summaryOf(s, input, ra);
  const change = after.takeHome - before.takeHome;
  $("rfBefore").textContent = gbp0.format(before.takeHome);
  $("rfAfter").textContent = gbp0.format(after.takeHome);
  const ch = $("rfChange");
  const text = signed0(change);
  if (ch.textContent !== text) { ch.textContent = text; ch.classList.remove("tick"); void ch.offsetWidth; ch.classList.add("tick"); }
  const r0 = Math.round(change);
  $("rfSentence").replaceChildren(
    r0 === 0 ? "No change to your take-home" : `${r0 > 0 ? "more" : "less"} take-home`, " on ", strong(`${gbp0.format(s.pay / 100)} pay`),
    ` with ${reformText(s.reform)}.`, r0 !== 0 ? ` About ${gbp0.format(Math.abs(change) / 12)} a month.` : "");
  const diff = lineDiff(before, after);
  const body = $("rfTable").tBodies[0];
  body.replaceChildren();
  for (const d of diff) {
    const tr = body.insertRow();
    tr.insertCell().textContent = d.label;
    for (const [v, sign] of [[d.before, false], [d.after, false], [d.change, true]]) {
      const td = tr.insertCell();
      td.className = "num";
      td.textContent = sign ? signed2(v) : (v < 0 ? "− " : "") + gbp.format(Math.abs(v));
    }
    if (Math.abs(d.change) < 0.005) tr.className = "muted";
  }
  const tr = body.insertRow();
  tr.className = "total";
  tr.insertCell().textContent = "Take-home";
  for (const [v, sign] of [[before.takeHome, false], [after.takeHome, false], [change, true]]) {
    const td = tr.insertCell();
    td.className = "num";
    td.textContent = sign ? signed2(v) : gbp.format(v);
  }

  // The cliffs, as it is and with the change.
  const cmB = cliffMapFor(s, BUILTIN_PARAMS), cmA = cliffMapFor(s, s.params);
  const cb = cliffsOf(cmB, s, BUILTIN_PARAMS), ca = cliffsOf(cmA, s, s.params);
  const rows = cmB && cmA ? cliffDiff(cb, ca) : [];
  const cbody = $("rfCliffTable").tBodies[0];
  cbody.replaceChildren();
  for (const row of rows) {
    const tr = cbody.insertRow();
    tr.className = `st-${row.status}`;
    tr.insertCell().textContent = KIND[row.kind];
    for (const [text, label] of [[cliffCell(row.x, row.band), "As it is"], [cliffCell(row.y, row.band), "With the change"]]) {
      const td = tr.insertCell();
      td.textContent = text;
      td.dataset.label = label;
    }
    tr.insertCell().textContent = STATUS[row.status];
  }
  const counts = { new: 0, gone: 0, moved: 0, same: 0 };
  for (const r of rows) counts[r.status]++;
  const note = $("rfCliffNote");
  const gaps = cliffGaps(after);
  if (!cmB || !cmA) note.textContent = "There is no cliff map for this situation (it is for pay as the only income), so the cliffs can’t be compared.";
  else {
    note.textContent = !rows.length ? "No cliffs either way, up to " + gbp0.format(cmB.max_pay_pence / 100) + " of pay."
      : `Up to ${gbp0.format(cmB.max_pay_pence / 100)} of pay: ${counts.new} new, ${counts.gone} gone, ${counts.moved} moved, ${counts.same} with no change.`;
    if (!cmA.guaranteed) note.textContent += cmA.in_scope ? " With the change the list isn’t proved complete: the figures break a condition the proofs need (see above)."
      : " The lists aren’t proved complete for this situation (a Marriage Allowance transfer, or one received with savings or dividends).";
    if (gaps.length) note.textContent += " " + gapText(gaps);
  }
  if (!rows.length) {
    const td = cbody.insertRow().insertCell();
    td.colSpan = 4;
    td.textContent = !cmB || !cmA ? "No cliff map for this situation." : "No cliffs as it is or with the change.";
  }
  lastReform = { s, before, after, change, diff, counts, mapped: !!(cmB && cmA), check: ra.params_check };
}

// A reform in words: "a personal allowance of £13,570 (2026-27: £12,570)".
function reformText(reform) {
  const parts = Object.entries(reform).map(([k, v]) =>
    `${labelOf[k].toLowerCase()} ${figureText(k, v)} (2026-27: ${figureText(k, model.defaults[k])})`);
  return parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts[0];
}

function reformShareText() {
  const L = lastReform;
  const r0 = Math.round(L.change);
  const head = `With ${reformText(L.s.reform)}, take-home on ${gbp0.format(L.s.pay / 100)} pay in 2026-27 would be ` +
    `${gbp0.format(L.after.takeHome)} instead of ${gbp0.format(L.before.takeHome)}` +
    (r0 === 0 ? ": no change." : `: ${gbp0.format(Math.abs(r0))} a year ${r0 > 0 ? "more" : "less"}.`);
  const moved = L.diff.filter((d) => Math.abs(d.change) >= 0.005);
  const lines = moved.length ? ` Line by line: ${moved.map((d) => `${d.label} ${signed2(d.change)}`).join("; ")}.` : "";
  const guard = L.check.ok ? " The model’s guarantees hold for these figures." : ` The model’s guarantees don’t hold for these figures (${L.check.violations.map((v) => v.message).join("; ")}).`;
  const cl = L.mapped ? ` Pay-rise cliffs: ${L.counts.new} new, ${L.counts.gone} gone, ${L.counts.moved} moved.` : "";
  return `${head}${lines}${guard}${cl} Source: the uk-tax-lean model, 2026-27, both sides. ${shareUrl(L.s)}`;
}

// --- example households ----------------------------------------------------------------

function showExamples(s) {
  const states = HOUSEHOLDS.map((h) => withDefaults(h.state));
  const inputs = states.map((st) => buildInput(st, payOf(st)));
  const base = model.calculate(inputs, BUILTIN_PARAMS);
  const after = s.params ? model.calculate(inputs, s.params) : base;
  const body = $("exTable").tBodies[0];
  body.replaceChildren();
  HOUSEHOLDS.forEach((h, i) => {
    const b = summarise(inputs[i], base[i], states[i]);
    const a = summarise(inputs[i], after[i], states[i]);
    const tr = body.insertRow();
    const th = document.createElement("th");
    th.scope = "row";
    const name = document.createElement("span");
    name.className = "ex-name";
    name.textContent = h.label;
    const desc = document.createElement("span");
    desc.className = "ex-desc";
    desc.textContent = h.description + (b.fromModel ? "" : " Take-home added up on this page from the model’s figures.");
    const src = document.createElement("span");
    src.className = "ex-src";
    src.append(...h.sources.flatMap((c, j) => {
      const link = document.createElement("a");
      link.href = c.url;
      link.textContent = c.text;
      return j ? ["; ", link] : ["Source: ", link];
    }));
    if (h.illustrative.length) src.append(`${h.sources.length ? ". " : ""}Illustrative: ${h.illustrative.join(", ")}.`);
    const use = document.createElement("button");
    use.type = "button";
    use.className = "ex-use";
    use.textContent = "Use as my household";
    use.addEventListener("click", () => {
      applyState(h.state);
      update();
      $("freeze").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      form.pay.focus({ preventScroll: true });
    });
    th.append(name, desc, src, use);
    tr.append(th);
    for (const [v, cls, label] of [[b.takeHome, "asis", "As it is"], [a.takeHome, "risen", "With the change"], [a.takeHome - b.takeHome, "chg", "Change"]]) {
      const td = tr.insertCell();
      td.className = `num ${cls}`;
      td.dataset.label = label;
      td.textContent = cls === "chg" ? signed0(v) : gbp0.format(v);
    }
  });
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
  lastSituation = s;
  history.replaceState(null, "", shareUrl(s).replace(location.origin, ""));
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
  try {
    showReform(s);
  } catch (e) {
    if (!(e instanceof ModelError)) throw e;
    $("rfBody").hidden = true;
    $("rfCliffs").hidden = true;
    $("rfActions").hidden = true;
    $("rfError").textContent = `The model can’t work this out: ${e.message}`;
    $("rfError").hidden = false;
  }
  showExamples(s);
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
// The address: the core inputs before the model loads, the reform once the
// 2026-27 figures are known.
const fromUrl = decodeQuery(location.search);
{
  const c = fromUrl.core;
  if (c.pay != null) form.pay.value = int0.format(money(c.pay) / 100);
  for (const k of ["per", "country", "period"]) if (c[k]) form.elements[k].value = c[k];
  if (c.children != null) form.children.value = c.children;
}
for (const [v, label] of ENGLISH_CTR_COUNCILS) form.ctrCouncil.append(new Option(label, v));
try {
  model = await loadModel();
  buildEditor();
  buildMethod();
  const { reform } = decodeQuery(location.search, model.defaults);
  if (Object.keys(reform).length) setReform(reform, true);
  form.addEventListener("input", update);
  form.addEventListener("change", update);
  $("share").addEventListener("click", copyShare);
  $("rfShare").addEventListener("click", () => lastReform && copyText(reformShareText(), $("rfCopied"),
    "Copied, with a link that reproduces the change. Paste it anywhere."));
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
