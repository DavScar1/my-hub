// Business calculations for My Hub, kept free of any page code so tests.html can check them.
// Everything here is a pure function of the data passed in. Dates are 'YYYY-MM-DD' strings.
// This file holds no business data: settings and records live in your logged-in Firestore document.
(function (root) {
'use strict';

// ---------- money ----------
// Euros (number or text) -> whole cents. toFixed first so 1.005 becomes 101, not 100 (1.005*100 = 100.49999…).
function toCents(v) {
  const n = Number(v);
  if (!isFinite(n)) return 0;
  return Math.round(Number((n * 100).toFixed(6)));
}
function fromCents(c) { return (Number(c) || 0) / 100; }

// ---------- business periods ----------
const DEFAULT_SETTINGS = () => ({
  partnership: { start: '2026-02-01', end: '2026-09-26', partner: '', mySharePct: 50 },
  soleTraderStart: '2026-09-27',
  // VAT registration threshold for goods and the EU-wide threshold for cross-border sales to consumers (cents).
  thresholds: { vatGoodsC: 8500000, euDistanceC: 1000000, warnPct: 75, alertPct: 90 },
  // Irish tax for a single self-employed person, 2026 (Revenue tax relief charts + USC rates, gov.ie Class S).
  // Money in cents, rates in %. An ESTIMATE only: no other reliefs, pension, capital allowances or losses.
  tax: { year: 2026, bandC: 4400000, lowRate: 20, highRate: 40, creditsC: 400000,
    uscExemptC: 1300000, uscBands: [{ w: 1201200, r: 0.5 }, { w: 1668800, r: 2 }, { w: 4134400, r: 3 }], uscTopRate: 8, uscSurchargeOverC: 10000000, uscSurchargeRate: 3,
    prsiRate: 4.2375, prsiMinIncomeC: 500000, prsiMinC: 65000, otherIncomeC: 0, includePartnership: false, setAsideC: 0 },
  // Yearly deadlines: month-day. {prev} = the year before the deadline, {year} = the deadline's year.
  deadlines: [
    { id: 'f11', label: 'Form 11 for {prev} + preliminary tax for {year}', md: '10-31', note: 'File and pay by 31 October (paper or ROS without the extension).' },
    { id: 'ros', label: 'ROS extended deadline: Form 11 for {prev}', md: '11-18', note: 'Only if you both file and pay on ROS. Revenue sets the date each year (18 Nov in 2026); check revenue.ie and edit it here.' },
  ],
});

// Fills in anything missing from saved settings, without touching what's there.
function withDefaults(saved) {
  const d = DEFAULT_SETTINGS(), s = saved || {};
  const out = Object.assign({}, d, s);
  out.partnership = Object.assign({}, d.partnership, s.partnership || {});
  out.thresholds = Object.assign({}, d.thresholds, s.thresholds || {});
  out.tax = Object.assign({}, d.tax, s.tax || {});
  if (!Array.isArray(s.deadlines)) out.deadlines = d.deadlines;
  return out;
}

// Which period a date falls in:
//  'partnership' (start..end inclusive), 'sole' (on/after the sole trader start),
//  'before' (before the partnership), 'gap' (after the partnership but before sole trading), 'none' (no date).
function periodOf(date, settings) {
  if (!date) return 'none';
  const st = withDefaults(settings), p = st.partnership;
  if (p.start && date < p.start) return 'before';
  if (p.start && p.end && date >= p.start && date <= p.end) return 'partnership';
  if (st.soleTraderStart && date >= st.soleTraderStart) return 'sole';
  return 'gap';
}

// Your share of profit (0..1) for a sale on this date.
function myShareFor(date, settings) {
  const st = withDefaults(settings);
  if (periodOf(date, st) === 'partnership') return clampPct(st.partnership.mySharePct) / 100;
  return 1;
}
function clampPct(v) { const n = Number(v); return isFinite(n) ? Math.min(100, Math.max(0, n)) : 50; }

function addDays(date, n) {
  const d = new Date(date + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// Problems with the periods themselves. Each: { level: 'error'|'warn', msg }.
function checkPeriods(settings) {
  const st = withDefaults(settings), p = st.partnership, out = [];
  if (!p.start || !p.end) out.push({ level: 'error', msg: 'Set both the partnership start and end dates.' });
  if (p.start && p.end && p.end < p.start) out.push({ level: 'error', msg: 'The partnership ends before it starts.' });
  if (!st.soleTraderStart) out.push({ level: 'error', msg: 'Set your sole trader start date.' });
  const pct = Number(p.mySharePct);
  if (!(pct >= 0 && pct <= 100)) out.push({ level: 'error', msg: 'Your profit share must be between 0% and 100%.' });
  if (p.end && st.soleTraderStart) {
    if (st.soleTraderStart <= p.end) out.push({ level: 'error', msg: 'The sole trader start overlaps the partnership. It should be the day after the partnership ends or later.' });
    else if (st.soleTraderStart > addDays(p.end, 1)) out.push({ level: 'warn', msg: `There's a gap between the partnership ending and sole trading starting (${addDays(p.end, 1)} to ${addDays(st.soleTraderStart, -1)}). Sales in that gap count as 100% yours.` });
  }
  return out;
}

// Sales whose stored profit share doesn't match the share their date's period gives.
// Sales you've marked "keep as is" (shareReviewed) are left out.
function shareMismatches(sales, settings) {
  const st = withDefaults(settings);
  return (sales || []).filter(s => {
    if (s.shareReviewed) return false;
    const stored = s.profitShare != null ? Number(s.profitShare) : 1;
    return Math.abs(stored - myShareFor(s.date, st)) > 1e-9;
  });
}

// ---------- storing money as whole cents ----------
// In the app, amounts stay in euros (unit prices can have fractions of a cent, e.g. €100 for 3 units).
// When saved (browser storage and cloud) every amount is whole cents:
//  - "line" fields are stored as the line total (qty × unit) in cents, e.g. price → priceTotalC,
//    because the line total is the money that actually changed hands;
//  - "plain" fields are stored as cents, e.g. fee → feeC;
//  - amounts split across one multi-item sale are rounded so the sale's total stays exact.
// If a record has both the euro field and the cents field (edited by an older copy of the app),
// the euro field wins because it's the newer one.
const MONEY_SPEC = {
  // cost is rounded across the sales that used the same supplier order line; everything else across one multi-item sale
  sales: { line: ['price', 'cost'], plain: ['fee', 'shipping', 'refundAmount', 'refundShippingCost'],
    group: r => r.groupId, groupBy: { cost: r => r.orderId ? 'order:' + r.orderId + '|' + (r.orderItemId || '') : '' } },
  orders: { line: ['cost'], plain: ['duty', 'importVat', 'courier'], items: { line: ['cost'] } },
  inventory: { plain: ['cost'] },
  investments: { plain: ['amount'] },
  pocketEntries: { plain: ['amount'] },
  priceRefs: { plain: ['cost'] },
  payouts: { plain: ['amount'] },
  expenses: { plain: ['amount'] },
};
const MONEY_SCALARS = ['balanceBaseline', 'taxAccountBalance'];

function hasMoney(v) { return v !== undefined && v !== null && v !== '' && typeof v !== 'boolean' && isFinite(Number(v)); }
function fix6(v) { return Number(Number(v).toFixed(6)); }
function lineQty(r) { const q = Number(r.qty); return q > 0 ? q : 0; }
// Exact value in cents (may have fractions) for one field of one record.
function exactCents(r, f, isLine) { const q = lineQty(r); return fix6((isLine && q ? q * Number(r[f]) : Number(r[f])) * 100); }

// Round a list of cent amounts to whole cents so their sum is the rounded sum (largest remainder).
function roundKeepingTotal(vals) {
  const v = vals.map(fix6);
  const target = Math.round(fix6(v.reduce((a, b) => a + b, 0)));
  const out = v.map(Math.floor);
  let left = target - out.reduce((a, b) => a + b, 0);
  const order = v.map((x, i) => [x - out[i], i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let k = 0; left > 0 && k < order.length; k++, left--) out[order[k][1]]++;
  return out;
}

function encRecord(r, spec, exact) {
  if (!r || typeof r !== 'object') return r;
  const c = Object.assign({}, r);
  (spec.line || []).forEach(f => {
    if (!hasMoney(r[f])) return;
    const cents = exact && exact[f] != null ? exact[f] : Math.round(exactCents(r, f, true));
    if (lineQty(r)) { c[f + 'TotalC'] = cents; delete c[f + 'C']; } else { c[f + 'C'] = cents; delete c[f + 'TotalC']; }
    delete c[f];
  });
  (spec.plain || []).forEach(f => {
    if (!hasMoney(r[f])) return;
    c[f + 'C'] = exact && exact[f] != null ? exact[f] : Math.round(exactCents(r, f, false));
    delete c[f];
  });
  if (spec.items && Array.isArray(r.items)) c.items = r.items.map(it => encRecord(it, spec.items));
  return c;
}
function decRecord(r, spec) {
  if (!r || typeof r !== 'object') return r;
  const c = Object.assign({}, r);
  (spec.line || []).forEach(f => {
    if (c[f] === undefined) {
      const q = lineQty(c);
      if (c[f + 'TotalC'] != null) c[f] = q ? c[f + 'TotalC'] / 100 / q : c[f + 'TotalC'] / 100;
      else if (c[f + 'C'] != null) c[f] = c[f + 'C'] / 100;
    }
    delete c[f + 'TotalC']; delete c[f + 'C'];
  });
  (spec.plain || []).forEach(f => {
    if (c[f] === undefined && c[f + 'C'] != null) c[f] = c[f + 'C'] / 100;
    delete c[f + 'C'];
  });
  if (spec.items && Array.isArray(c.items)) c.items = c.items.map(it => decRecord(it, spec.items));
  return c;
}
function encList(list, spec) {
  if (!Array.isArray(list)) return list;
  const exact = list.map(() => null);
  if (spec.group) {
    [['line', spec.line || []], ['plain', spec.plain || []]].forEach(([kind, fields]) => fields.forEach(f => {
      const keyOf = (spec.groupBy && spec.groupBy[f]) || spec.group, groups = {};
      list.forEach((r, i) => { const g = r && hasMoney(r[f]) && keyOf(r); if (g) (groups[g] = groups[g] || []).push(i); });
      Object.values(groups).forEach(rows => {
        if (rows.length < 2) return;
        const ints = roundKeepingTotal(rows.map(i => exactCents(list[i], f, kind === 'line')));
        rows.forEach((i, k) => { exact[i] = exact[i] || {}; exact[i][f] = ints[k]; });
      });
    }));
  }
  return list.map((r, i) => encRecord(r, spec, exact[i]));
}

// Business data (DB.bz) → the form that gets saved. Returns a copy; the original isn't changed.
function storeMoney(bz) {
  if (!bz || typeof bz !== 'object') return bz;
  const out = JSON.parse(JSON.stringify(bz));
  Object.keys(MONEY_SPEC).forEach(k => { if (Array.isArray(out[k])) out[k] = encList(out[k], MONEY_SPEC[k]); });
  if (Array.isArray(out.trash)) {
    const bySpec = {};
    out.trash.forEach((t, i) => { if (t && MONEY_SPEC[t.collection]) (bySpec[t.collection] = bySpec[t.collection] || []).push(i); });
    Object.keys(bySpec).forEach(k => {
      const enc = encList(bySpec[k].map(i => out.trash[i].item), MONEY_SPEC[k]);
      bySpec[k].forEach((i, n) => { out.trash[i] = Object.assign({}, out.trash[i], { item: enc[n] }); });
    });
  }
  MONEY_SCALARS.forEach(k => { if (hasMoney(out[k])) { out[k + 'C'] = Math.round(fix6(Number(out[k]) * 100)); delete out[k]; } });
  if (out.pocket && typeof out.pocket === 'object') Object.keys(out.pocket).forEach(k => {
    if (/^opening/.test(k) && typeof out.pocket[k] === 'number') { out.pocket[k + 'C'] = Math.round(fix6(out.pocket[k] * 100)); delete out.pocket[k]; }
  });
  out._money = 'cents';
  return out;
}
// Saved form → euros for the app. Returns a copy.
function loadMoney(bz) {
  if (!bz || typeof bz !== 'object') return bz;
  const out = JSON.parse(JSON.stringify(bz));
  Object.keys(MONEY_SPEC).forEach(k => { if (Array.isArray(out[k])) out[k] = out[k].map(r => decRecord(r, MONEY_SPEC[k])); });
  if (Array.isArray(out.trash)) out.trash = out.trash.map(t => (t && MONEY_SPEC[t.collection]) ? Object.assign({}, t, { item: decRecord(t.item, MONEY_SPEC[t.collection]) }) : t);
  MONEY_SCALARS.forEach(k => { if (out[k] === undefined && out[k + 'C'] != null) out[k] = out[k + 'C'] / 100; delete out[k + 'C']; });
  if (out.pocket && typeof out.pocket === 'object') Object.keys(out.pocket).forEach(k => {
    const m = /^(opening.*)C$/.exec(k);
    if (m) { if (out.pocket[m[1]] === undefined) out.pocket[m[1]] = out.pocket[k] / 100; delete out.pocket[k]; }
  });
  delete out._money;
  return out;
}

// How much storing in cents changes each total. Compares the euro data with the same data after
// saving and loading. Returns per-field totals in cents and the biggest change to any one line.
function moneyCheck(bz) {
  const after = loadMoney(storeMoney(bz));
  const fields = {};
  let lines = 0, changed = 0, maxLine = 0;
  const add = (key, a, b) => {
    const t = fields[key] = fields[key] || { before: 0, after: 0 };
    t.before += a; t.after += b; lines++;
    const d = Math.abs(a - b); if (d > 1e-6) changed++; if (d > maxLine) maxLine = d;
  };
  const walk = (k, spec, A, B) => (A || []).forEach((r, i) => {
    const s = B[i] || {};
    (spec.line || []).forEach(f => { if (hasMoney(r[f])) add(k + '.' + f, exactCents(r, f, true), exactCents(s, f, true)); });
    (spec.plain || []).forEach(f => { if (hasMoney(r[f])) add(k + '.' + f, exactCents(r, f, false), exactCents(s, f, false)); });
    if (spec.items) walk(k + '.items', spec.items, r.items, s.items || []);
  });
  Object.keys(MONEY_SPEC).forEach(k => walk(k, MONEY_SPEC[k], bz[k], after[k] || []));
  const totals = {};
  let worst = 0;
  Object.keys(fields).forEach(k => {
    const b = Math.round(fix6(fields[k].before)), a = Math.round(fix6(fields[k].after));
    totals[k] = { beforeC: b, afterC: a };
    worst = Math.max(worst, Math.abs(a - b));
  });
  return { lines, changed, maxLineDiffC: fix6(maxLine), worstTotalDiffC: worst, totals };
}

// ---------- profit by period (all in cents) ----------
const cents = v => Math.round(fix6((Number(v) || 0) * 100));
// One sale line's figures in cents. A refunded sale whose stock went back on the shelf has no cost of goods.
function saleFigures(s) {
  const q = Number(s.qty) || 0;
  const gross = cents(q * Number(s.price || 0));
  const refund = s.refunded ? cents(s.refundAmount) : 0;
  const restocked = !!(s.refunded && s.refundRestocked);
  const cogs = restocked ? 0 : cents(q * Number(s.cost || 0));
  const fee = cents(s.fee), ship = cents(s.shipping), retShip = s.refunded ? cents(s.refundShippingCost) : 0;
  return { gross, refund, turnover: gross - refund, cogs, fee, ship, retShip, net: gross - refund - cogs - fee - ship - retShip,
    restockedCost: restocked ? cents(q * Number(s.cost || 0)) : 0 };
}
const PL_KEYS = ['gross', 'refund', 'turnover', 'cogs', 'fee', 'ship', 'retShip', 'expenses', 'net', 'mine'];
function blankPL() { const b = { count: 0 }; PL_KEYS.forEach(k => { b[k] = 0; }); b.byCategory = {}; return b; }
function plBucket(date, st) { const p = periodOf(date, st); return p === 'partnership' || p === 'sole' ? p : 'other'; }
// Profit for a calendar year (or all time if year is empty), split by business period.
//  - Your share of a sale uses the share stored on that sale (what you chose in Business Settings).
//  - Your share of an expense in the partnership is the partnership split; outside it, 100%.
// Returns { partnership, sole, other, all } each with cents totals plus partner = net - mine.
function periodPL(sales, expenses, settings, year) {
  const st = withDefaults(settings);
  const P = { partnership: blankPL(), sole: blankPL(), other: blankPL(), all: blankPL() };
  const inYear = d => !year || String(d || '').slice(0, 4) === String(year);
  (sales || []).filter(s => s && inYear(s.date)).forEach(s => {
    const f = saleFigures(s), share = s.profitShare != null ? Number(s.profitShare) : 1, mine = Math.round(f.net * share);
    [P[plBucket(s.date, st)], P.all].forEach(b => { ['gross', 'refund', 'turnover', 'cogs', 'fee', 'ship', 'retShip', 'net'].forEach(k => { b[k] += f[k]; }); b.mine += mine; b.count++; });
  });
  (expenses || []).filter(e => e && inYear(e.date)).forEach(e => {
    const amt = cents(e.amount), k = plBucket(e.date, st);
    const mine = Math.round(amt * (k === 'partnership' ? clampPct(st.partnership.mySharePct) / 100 : 1));
    [P[k], P.all].forEach(b => { b.expenses += amt; b.net -= amt; b.mine -= mine; const c = e.category || 'other'; b.byCategory[c] = (b.byCategory[c] || 0) + amt; });
  });
  Object.keys(P).forEach(k => { P[k].partner = P[k].net - P[k].mine; });
  return P;
}
// The part of each period that falls inside a calendar year: { partnership: {from,to} | null, sole: {from,to} | null }.
function periodRanges(settings, year) {
  const st = withDefaults(settings), p = st.partnership, y0 = year + '-01-01', y1 = year + '-12-31';
  const clip = (a, b) => { const from = a > y0 ? a : y0, to = b < y1 ? b : y1; return a && b && from <= to ? { from, to } : null; };
  return { partnership: clip(p.start, p.end), sole: st.soleTraderStart ? clip(st.soleTraderStart, y1) : null };
}

// ---------- landed cost of a supplier order (cents) ----------
// Landed cost = goods + customs duty + import VAT + courier/handling. The extra costs are shared
// across the order's lines by goods value (by units if the goods cost nothing), rounded so they
// add up exactly. Import VAT is part of the cost while you're not VAT-registered (you can't reclaim it).
function orderLines(order) {
  return order.items && order.items.length ? order.items : [{ id: order.id, item: order.item, qty: order.qty, cost: order.cost }];
}
function landedCost(order) {
  const items = orderLines(order || {});
  const goodsLines = items.map(it => cents((Number(it.qty) || 0) * Number(it.cost || 0)));
  const goods = goodsLines.reduce((a, b) => a + b, 0);
  const duty = cents(order.duty), importVat = cents(order.importVat), courier = cents(order.courier), extras = duty + importVat + courier;
  let weights = goods > 0 ? goodsLines : items.map(it => Number(it.qty) || 0);
  if (!weights.some(w => w > 0)) weights = items.map((_, i) => (i === 0 ? 1 : 0));
  const wsum = weights.reduce((a, b) => a + b, 0);
  const shares = items.length ? roundKeepingTotal(weights.map(w => extras * w / wsum)) : [];
  const lines = items.map((it, i) => {
    const q = Number(it.qty) || 0, total = goodsLines[i] + (shares[i] || 0);
    return { id: it.id, item: it.item, qty: q, goodsC: goodsLines[i], extraC: shares[i] || 0, landedC: total,
      unit: Number(it.cost) || 0, landedUnit: q ? total / q / 100 : (Number(it.cost) || 0) };
  });
  return { goods, duty, importVat, courier, extras, total: goods + extras, lines };
}

// ---------- VAT thresholds ----------
const EU_COUNTRIES = ['AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE'];
// A sale without a country is counted as Ireland; without a buyer type, as a consumer.
function saleCountry(s) { return (s.buyerCountry || 'IE').toUpperCase(); }
function isEuCrossBorderB2C(s) { const c = saleCountry(s); return c !== 'IE' && EU_COUNTRIES.indexOf(c) >= 0 && (s.buyerType || 'consumer') === 'consumer'; }
function thresholdLevel(pct, t) { return pct >= 100 ? 'over' : pct >= t.alertPct ? 'alert' : pct >= t.warnPct ? 'warn' : 'ok'; }
// Turnover against the VAT goods threshold and EU cross-border consumer sales against the EU threshold,
// for a calendar year and the year before.
function thresholdStatus(sales, settings, year) {
  const t = withDefaults(settings).thresholds, y = String(year), py = String(Number(year) - 1);
  const sum = (yy, f) => (sales || []).filter(s => String(s.date || '').slice(0, 4) === yy && (!f || f(s))).reduce((a, s) => a + saleFigures(s).turnover, 0);
  const meter = (cur, prev, limit) => { const pct = limit ? cur / limit * 100 : 0, prevPct = limit ? prev / limit * 100 : 0;
    return { cur, prev, limit, pct, prevPct, level: thresholdLevel(Math.max(pct, prevPct), t) }; };
  return {
    year: y, prevYear: py,
    vat: meter(sum(y), sum(py), Number(t.vatGoodsC) || 0),
    eu: meter(sum(y, isEuCrossBorderB2C), sum(py, isEuCrossBorderB2C), Number(t.euDistanceC) || 0),
    noCountry: (sales || []).filter(s => [y, py].indexOf(String(s.date || '').slice(0, 4)) >= 0 && !s.buyerCountry).length,
  };
}

// ---------- deadlines ----------
function daysBetween(a, b) { return Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 86400000); }
// The next date of each yearly deadline on/after today, soonest first.
function nextDeadlines(deadlines, todayStr) {
  return (deadlines || []).filter(d => /^\d\d-\d\d$/.test(d.md || '')).map(d => {
    let y = Number(todayStr.slice(0, 4)), date = y + '-' + d.md;
    if (date < todayStr) { y++; date = y + '-' + d.md; }
    const fill = x => String(x || '').replace(/\{prev\}/g, y - 1).replace(/\{year\}/g, y);
    return { id: d.id, date, label: fill(d.label), note: fill(d.note), daysLeft: daysBetween(todayStr, date) };
  }).sort((a, b) => a.date.localeCompare(b.date));
}

// ---------- tax set-aside estimate (cents) ----------
function incomeTaxOn(incomeC, t) {
  const inc = Math.max(0, incomeC), low = Math.min(inc, t.bandC);
  return Math.max(0, Math.round(low * t.lowRate / 100 + (inc - low) * t.highRate / 100) - t.creditsC);
}
function uscOn(incomeC, t) {
  const inc = Math.max(0, incomeC);
  if (inc <= t.uscExemptC) return 0;                 // at or below the exemption limit: no USC at all
  let left = inc, due = 0;
  for (const b of t.uscBands) { const part = Math.min(left, b.w); due += part * b.r / 100; left -= part; }   // bands are {w, r}: Firestore can't store arrays inside arrays
  due += left * t.uscTopRate / 100;
  if (inc > t.uscSurchargeOverC) due += (inc - t.uscSurchargeOverC) * t.uscSurchargeRate / 100;
  return Math.round(due);
}
function prsiOn(profitC, t) {
  if (profitC < t.prsiMinIncomeC) return 0;
  return Math.max(t.prsiMinC, Math.round(profitC * t.prsiRate / 100));
}
// Extra tax caused by business profit on top of any other income (whose own tax is assumed to be paid already).
function taxEstimate(profitC, taxSettings) {
  const t = Object.assign({}, DEFAULT_SETTINGS().tax, taxSettings || {}), p = Math.max(0, Math.round(profitC || 0)), o = Math.max(0, Math.round(t.otherIncomeC || 0));
  const incomeTax = incomeTaxOn(o + p, t) - incomeTaxOn(o, t), usc = uscOn(o + p, t) - uscOn(o, t), prsi = prsiOn(p, t), total = incomeTax + usc + prsi;
  return { profit: p, incomeTax, usc, prsi, total, effective: p ? total / p * 100 : 0 };
}
// Tax on the next €100 of profit.
function marginalRate(profitC, taxSettings) { return (taxEstimate(profitC + 10000, taxSettings).total - taxEstimate(profitC, taxSettings).total) / 100; }

// ---------- stock on hand at a past date (cents, landed cost) ----------
// Rebuilt from records: arrived supplier-order lines minus linked sales dated on/before the date.
// A refunded sale whose item went back into stock counts as unsold from its refund date. Hand
// corrections made in Inventory (stockAdjust) have no date, so they're applied as they are now.
// Stock not bought through a supplier order isn't included. That's why it's an estimate.
function saleOnLine(s, order, it, lineCount) {
  if (s.orderId !== order.id) return false;
  return s.orderItemId ? s.orderItemId === it.id : lineCount === 1;
}
function stockAt(orders, sales, date) {
  const lines = [];
  (orders || []).filter(o => o && o.status === 'Arrived' && String(o.arrival || o.date || '') <= date).forEach(o => {
    const L = landedCost(o), items = orderLines(o);
    items.forEach((it, i) => {
      const sold = (sales || []).filter(s => saleOnLine(s, o, it, items.length) && String(s.date || '') <= date
        && !(s.refunded && s.refundRestocked && String(s.refundDate || s.date || '') <= date)).reduce((a, s) => a + (Number(s.qty) || 0), 0);
      const qty = Math.max(0, (Number(it.qty) || 0) + (Number(it.stockAdjust) || 0) - sold);
      if (!qty) return;
      const line = L.lines[i], unit = line && line.qty ? line.landedC / line.qty : cents(it.cost);
      lines.push({ orderId: o.id, itemId: it.id, item: it.item, qty, unitC: Math.round(unit), valueC: Math.round(unit * qty) });
    });
  });
  return { date, lines, units: lines.reduce((a, l) => a + l.qty, 0), totalC: lines.reduce((a, l) => a + l.valueC, 0) };
}
// The dates to keep a stock figure for: 31 Dec of every finished business year, and the day
// before the sole trader started (opening stock), once that date has passed.
function stockSnapshotTargets(settings, todayStr, firstYear) {
  const st = withDefaults(settings), out = [];
  const y0 = Number(firstYear || String(st.partnership.start || todayStr).slice(0, 4)), yNow = Number(todayStr.slice(0, 4));
  for (let y = y0; y < yNow; y++) out.push({ key: 'ye-' + y, kind: 'yearEnd', date: y + '-12-31', label: '31 Dec ' + y });
  if (st.soleTraderStart) { const d = addDays(st.soleTraderStart, -1); if (d < todayStr) out.push({ key: 'sole-start', kind: 'soleStart', date: d, label: 'Sole-trader opening stock' }); }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

// ---------- edit history ----------
// What changed between two saved copies of the business data (both in the saved, cents form).
// Lists of records with ids are compared record by record:
//   { c: collection, id, op: 'add', rec }      a new record (all of it)
//   { c: collection, id, op: 'del', rec }      a removed record (all of it, so nothing is ever lost)
//   { c: collection, id, op: 'edit', fields: { name: { from, to } } }
// Other values (settings, balances) are { c: '_', id: key, op: 'edit', fields: { key: { from, to } } }.
// Internal keys starting with "_" and the short activity summary are left out; so is a record
// being added to Recently Deleted (its removal from the original list is already recorded).
const AUDIT_SKIP = ['activityLog', 'stockSynced'];  // a summary and a one-off housekeeping flag
function auditDiff(before, after) {
  const a = before || {}, b = after || {}, out = [];
  const nul = v => v === undefined ? null : v;
  const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);
  const blank = v => v === undefined || v === null || v === '' || v === false;  // a form filling in an empty field isn't a change
  const isRecList = v => Array.isArray(v) && v.every(x => x && typeof x === 'object' && !Array.isArray(x) && x.id != null);
  new Set(Object.keys(a).concat(Object.keys(b))).forEach(k => {
    if (k.charAt(0) === '_' || AUDIT_SKIP.indexOf(k) >= 0) return;
    const A = a[k], B = b[k];
    if (same(A, B)) return;
    if ((Array.isArray(A) || Array.isArray(B)) && (A === undefined || isRecList(A)) && (B === undefined || isRecList(B))) {
      const ma = new Map((A || []).map(x => [String(x.id), x])), mb = new Map((B || []).map(x => [String(x.id), x]));
      mb.forEach((x, id) => {
        const y = ma.get(id);
        if (!y) { if (k !== 'trash') out.push({ c: k, id, op: 'add', rec: x }); return; }
        const fields = {};
        new Set(Object.keys(y).concat(Object.keys(x))).forEach(f => { if (!same(y[f], x[f]) && !(blank(y[f]) && blank(x[f]))) fields[f] = { from: nul(y[f]), to: nul(x[f]) }; });
        if (Object.keys(fields).length) out.push({ c: k, id, op: 'edit', fields });
      });
      ma.forEach((y, id) => { if (!mb.has(id)) out.push({ c: k, id, op: 'del', rec: y }); });
    } else {
      out.push({ c: '_', id: k, op: 'edit', fields: { [k]: { from: nul(A), to: nul(B) } } });
    }
  });
  return out;
}
// Splits a list of changes into history entries small enough to store (default ~300 KB each).
function auditEntries(changes, meta, maxBytes) {
  maxBytes = maxBytes || 300000;
  const entries = [];
  let cur = [], size = 0;
  const flush = () => { if (cur.length) entries.push(Object.assign({}, meta, { changes: cur })); cur = []; size = 0; };
  changes.forEach(ch => {
    const n = JSON.stringify(ch).length;
    if (cur.length && size + n > maxBytes) flush();
    cur.push(ch); size += n;
  });
  flush();
  if (entries.length > 1) entries.forEach((e, i) => { e.id = meta.id + '-' + (i + 1); e.part = (i + 1) + '/' + entries.length; });
  return entries;
}

// ---------- keeping records ----------
const KEEP_YEARS = 6;
// The first day something deleted on/for this date may be removed for good (6 years later).
function keepUntil(date) {
  if (!date) return '';
  const y = Number(date.slice(0, 4)) + KEEP_YEARS;
  return y + date.slice(4, 10);
}
// A Recently Deleted entry can only be removed for good once both the deletion and the record's own
// date are more than 6 years old.
function canPurge(trashEntry, todayStr) {
  if (!trashEntry) return false;
  const recDate = (trashEntry.item && (trashEntry.item.date || trashEntry.item.arrival)) || '';
  const latest = [trashEntry.deletedAt || '', recDate].sort().pop();
  return !!latest && keepUntil(latest) <= todayStr;
}

const BzCalc = { toCents, fromCents, DEFAULT_SETTINGS, withDefaults, periodOf, myShareFor, checkPeriods, shareMismatches, addDays,
  MONEY_SPEC, roundKeepingTotal, storeMoney, loadMoney, moneyCheck, auditDiff, auditEntries, KEEP_YEARS, keepUntil, canPurge,
  cents, saleFigures, periodPL, periodRanges, landedCost, orderLines,
  EU_COUNTRIES, isEuCrossBorderB2C, thresholdStatus, thresholdLevel, nextDeadlines, daysBetween,
  incomeTaxOn, uscOn, prsiOn, taxEstimate, marginalRate, stockAt, stockSnapshotTargets };
root.BzCalc = BzCalc;
if (typeof module !== 'undefined' && module.exports) module.exports = BzCalc;
})(typeof window !== 'undefined' ? window : globalThis);
