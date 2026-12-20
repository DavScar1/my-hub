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
  // Details printed on invoices. Filled in from Business Settings (never written into the code).
  business: { name: '', address: '', email: '', phone: '', vatText: 'Not registered for VAT', prefix: 'INV-', nextNumber: 1, payment: '', footer: 'Thank you for your business.' },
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
  out.business = Object.assign({}, d.business, s.business || {});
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
  orders: { line: ['cost'], plain: ['duty', 'importVat', 'courier'], items: { line: ['cost'] }, payments: { plain: ['amount'] } },
  orderPayments: { plain: ['amount'] }, // a removed payment, in Recently deleted
  inventory: { plain: ['cost'] },
  investments: { plain: ['amount'] },
  pocketEntries: { plain: ['amount'] },
  priceRefs: { plain: ['cost'] },
  payouts: { plain: ['amount'] },
  expenses: { plain: ['amount'] },
  listings: { plain: ['price'] },
  channels: { plain: ['feeFixed'] },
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
  ['items', 'payments'].forEach(k => { if (spec[k] && Array.isArray(r[k])) c[k] = r[k].map(it => encRecord(it, spec[k])); });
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
  ['items', 'payments'].forEach(k => { if (spec[k] && Array.isArray(c[k])) c[k] = c[k].map(it => decRecord(it, spec[k])); });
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
    ['items', 'payments'].forEach(n => { if (spec[n]) walk(k + '.' + n, spec[n], r[n], s[n] || []); });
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

// ---------- money sent to the supplier, and the proof for it ----------
// What was sent against what the order cost (cents). "Still to send" counts only the boxes, because customs and
// delivery are often paid to someone else. "Over" is anything past the whole cost of the order.
function orderMoney(order) {
  const L = landedCost(order), list = (order && order.payments) || [], sentC = list.reduce((a, p) => a + cents(p.amount), 0);
  return { count: list.length, sentC, goodsC: L.goods, totalC: L.total, toSendC: Math.max(0, L.goods - sentC), overC: list.length ? Math.max(0, sentC - L.total) : 0 };
}
// Papers worth having for an order: you paid, what was bought (a receipt, or your own record in order.rec), and a customs bill if there were import costs.
function orderProof(order) {
  if (!order || order.status === 'Cancelled' || order.status === 'Not Ordered') return { need: [], missing: [] };
  const need = ['payment', 'purchase'].concat(cents(order.duty) || cents(order.importVat) ? ['import'] : []), have = (order.receipts || []).map(r => r.kind).concat(order.rec ? ['purchase'] : []);
  return { need, missing: need.filter(k => have.indexOf(k) < 0) };
}
// Everything in the business that moved a bank balance, for the Money page. Worked out from the records themselves,
// so editing, deleting, restoring or undoing one moves the balance with it and nothing can be counted twice.
// mv says which account: { s } savings, { b } business account, { s, b } savings with the business account in between. No mv, no effect.
function moneyEvents(bz) {
  const out = [], sales = {}, r100 = v => Math.round(fix6(Number(v || 0) * 100));
  const add = (ref, kind, date, t, mv, c, label, go) => { const acc = mv && (mv.s || mv.b); if (acc && c && date) out.push({ ref, kind, date, t: t || 0, amountC: c, fx: { [acc]: c }, label, go }); };
  (bz.orders || []).forEach(o => (o.payments || []).forEach(p => add('pay' + p.id, 'order', p.date, p.mv && p.mv.t, p.mv, -r100(p.amount), o.name || o.supplier || 'Order', ['order', o.id])));
  // Lines of one sale are added up before rounding, so the total matches what the buyer paid.
  (bz.sales || []).forEach(s => {
    if (s.cashStatus !== 'received') return;
    const refund = s.refunded ? Number(s.refundAmount || 0) + Number(s.refundShippingCost || 0) : 0, name = s.item || 'Sale';
    if (s.mv) {
      const d = s.cashInDate || s.date, k = (s.groupId || s.id) + '|' + d + '|' + (s.mv.s || s.mv.b), g = sales[k] = sales[k] || { id: s.groupId || s.id, d, mv: s.mv, v: 0, names: [] };
      g.v += s.qty * s.price - Number(s.fee || 0) - Number(s.shipping || 0) - (s.rmv ? 0 : refund); g.names.push(name);
    }
    if (refund && s.rmv) add('ref' + s.id, 'refund', s.refundDate, s.rmv.t, s.rmv, -r100(refund), name, ['sale', s.id]);
  });
  Object.keys(sales).forEach(k => { const g = sales[k]; add('sale' + k, 'sale', g.d, g.mv.t, g.mv, r100(g.v), g.names.length > 1 ? g.names.length + ' items' : g.names[0], ['sale', g.id]); });
  (bz.expenses || []).forEach(e => add('exp' + e.id, 'cost', e.date, e.mv && e.mv.t, e.mv, -r100(e.amount), e.description || 'Cost', ['expense', e.id]));
  (bz.investments || []).forEach(v => {
    add('in' + v.id, 'investIn', v.date, v.mvIn && v.mvIn.t, v.mvIn, r100(v.amount), v.name || 'Investor', ['investor', v.id]);
    if (v.status === 'Paid') add('out' + v.id, 'investOut', v.paidDate, v.mv && v.mv.t, v.mv, -((v.mv && v.mv.c) || 0), v.name || 'Investor', ['investor', v.id]); // the amount is fixed on the day it was paid
  });
  return out;
}
// What reached you from one sale line: price less fee and postage, and less anything already refunded.
function saleNetC(s) { return Math.round(fix6((s.qty * s.price - Number(s.fee || 0) - Number(s.shipping || 0) - (s.refunded ? Number(s.refundAmount || 0) + Number(s.refundShippingCost || 0) : 0)) * 100)); }
// How long orders usually take: the middle of past waits, in days (0 if there's nothing to go on).
function usualWait(orders) {
  const d = (orders || []).filter(o => o && o.status === 'Arrived' && o.date && o.arrival > o.date).map(o => daysBetween(o.date, o.arrival)).sort((a, b) => a - b);
  return d.length ? d[Math.floor((d.length - 1) / 2)] : 0;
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

// ---------- invoices ----------
function invoiceNumber(prefix, seq) { return String(prefix || '') + String(seq).padStart(4, '0'); }
// Next number in the sequence: never reuses a number, even of a cancelled invoice.
function nextInvoiceSeq(invoices, settings) {
  const b = withDefaults(settings).business, used = (invoices || []).map(i => Number(i.seq) || 0);
  return Math.max(Number(b.nextNumber) || 1, used.length ? Math.max.apply(null, used) + 1 : 1);
}
function invoiceTotals(items) {
  const lines = (items || []).map(it => ({ qty: Number(it.qty) || 0, unitC: Math.round(Number(it.unitC) || 0) })).map(l => Object.assign(l, { totalC: Math.round(l.qty * l.unitC) }));
  return { lines, totalC: lines.reduce((a, l) => a + l.totalC, 0) };
}
function duplicateInvoiceNumbers(invoices) {
  const seen = {}, dup = [];
  (invoices || []).forEach(i => { if (seen[i.number]) dup.push(i.number); seen[i.number] = 1; });
  return dup;
}

// ---------- a small PDF writer (A4, Helvetica, WinAnsi so € works) ----------
const HELV = { n: '278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584',
  b: '278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584' };
const HW = { n: HELV.n.split(',').map(Number), b: HELV.b.split(',').map(Number) };
const WIN = { '€': 128, '‚': 130, '„': 132, '…': 133, '‘': 145, '’': 146, '“': 147, '”': 148, '•': 149, '–': 150, '—': 151, '™': 153 };
function winCode(ch) { if (WIN[ch]) return WIN[ch]; const c = ch.charCodeAt(0); return (c >= 32 && c < 127) || (c >= 160 && c < 256) ? c : 63; }
function textWidth(str, size, bold) { let w = 0; for (const ch of String(str)) { const c = winCode(ch); w += c >= 32 && c < 127 ? HW[bold ? 'b' : 'n'][c - 32] : 556; } return w * size / 1000; }
function pdfStr(str) { let o = ''; for (const ch of String(str)) { const c = winCode(ch); o += c === 40 || c === 41 || c === 92 ? '\\' + String.fromCharCode(c) : String.fromCharCode(c); } return '(' + o + ')'; }
function wrapText(str, size, maxW, bold) {
  const out = [];
  String(str || '').split('\n').forEach(par => {
    let line = '';
    par.split(/\s+/).filter(Boolean).forEach(word => {
      const t = line ? line + ' ' + word : word;
      if (textWidth(t, size, bold) <= maxW || !line) line = t; else { out.push(line); line = word; }
    });
    out.push(line);
  });
  return out;
}
// pages: [[{t:'text', x, y, size, bold, align:'right'|'left'} | {line:[x1,y1,x2,y2], w} | {rect:[x,y,w,h], gray}]]
function buildPDF(pages, title) {
  const objs = [], add = s => { objs.push(s); return objs.length; };
  add('<< /Type /Catalog /Pages 2 0 R >>');
  add('PAGES');
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const kids = [];
  pages.forEach(ops => {
    const body = ops.map(o => {
      if (o.rect) return `${o.gray != null ? o.gray : 0.95} g ${o.rect.map(n => n.toFixed(2)).join(' ')} re f 0 g`;
      if (o.line) return `${o.w || 0.5} w ${o.gray != null ? o.gray : 0.75} G ${o.line[0].toFixed(2)} ${o.line[1].toFixed(2)} m ${o.line[2].toFixed(2)} ${o.line[3].toFixed(2)} l S`;
      const x = o.align === 'right' ? o.x - textWidth(o.t, o.size, o.bold) : o.x;
      return `BT /${o.bold ? 'F2' : 'F1'} ${o.size} Tf ${o.gray != null ? o.gray + ' g ' : ''}${x.toFixed(2)} ${o.y.toFixed(2)} Td ${pdfStr(o.t)} Tj ET${o.gray != null ? ' 0 g' : ''}`;
    }).join('\n');
    const c = add(`<< /Length ${body.length} >>\nstream\n${body}\nendstream`);
    kids.push(add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${c} 0 R >>`));
  });
  objs[1] = `<< /Type /Pages /Kids [${kids.map(k => k + ' 0 R').join(' ')}] /Count ${kids.length} >>`;
  const info = add(`<< /Title ${pdfStr(title || 'Invoice')} /Producer (My Hub) >>`);
  let out = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n'; const offs = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map(n => String(n).padStart(10, '0') + ' 00000 n \n').join('');
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  const bytes = new Uint8Array(out.length); for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 255;
  return bytes;
}
function eur(c) { const n = Math.abs(c) / 100, s = n.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ','); return (c < 0 ? '-' : '') + '€' + s; }
function fmtD(d) { return d ? d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4) : ''; }
// Lays out one invoice (A4) and returns the PDF bytes.
function invoicePDF(inv, settings) {
  const b = withDefaults(settings).business, T = invoiceTotals(inv.items);
  const L = 50, R = 545, pages = []; let ops = [], y = 790;
  const text = (t, x, yy, size, bold, align, gray) => ops.push({ t, x, y: yy, size, bold, align, gray });
  const newPage = () => { pages.push(ops); ops = []; y = 790; text(`${inv.number} (continued)`, L, y, 9, false, null, 0.4); y -= 30; header(); };
  text(b.name || 'Your business name', L, y, 18, true);
  text('INVOICE', R, y, 18, true, 'right');
  y -= 18;
  let ly = y; wrapText(b.address, 9.5, 260).forEach(l => { text(l, L, ly, 9.5); ly -= 12.5; });
  [b.email, b.phone].filter(Boolean).forEach(l => { text(l, L, ly, 9.5); ly -= 12.5; });
  if (b.vatText) { text(b.vatText, L, ly, 9.5, false, null, 0.35); ly -= 12.5; }
  let ry = y;
  [['Invoice no.', inv.number], ['Date', fmtD(inv.date)]].concat(inv.dueDate ? [['Due', fmtD(inv.dueDate)]] : []).forEach(([k, v]) => {
    text(k, 430, ry, 9.5, false, null, 0.4); text(v, R, ry, 9.5, true, 'right'); ry -= 13;
  });
  y = Math.min(ly, ry) - 18;
  text('BILL TO', L, y, 8.5, true, null, 0.4); y -= 14;
  const buyer = inv.buyer || {};
  text(buyer.name || '', L, y, 11, true); y -= 13.5;
  wrapText(buyer.address, 9.5, 300).forEach(l => { if (l) { text(l, L, y, 9.5); y -= 12.5; } });
  if (buyer.vatNo) { text('VAT no. ' + buyer.vatNo, L, y, 9.5); y -= 12.5; }
  if (buyer.email) { text(buyer.email, L, y, 9.5); y -= 12.5; }
  y -= 16;
  const header = () => {
    ops.push({ rect: [L, y - 6, R - L, 20], gray: 0.93 });
    text('Description', L + 8, y, 9, true); text('Qty', 380, y, 9, true, 'right'); text('Unit price', 465, y, 9, true, 'right'); text('Amount', R - 8, y, 9, true, 'right');
    y -= 24;
  };
  header();
  (inv.items || []).forEach((it, i) => {
    const desc = wrapText(it.desc, 9.5, 300);
    if (y - desc.length * 12 < 120) newPage();
    desc.forEach((l, j) => text(l, L + 8, y - j * 12, 9.5));
    text(String(T.lines[i].qty), 380, y, 9.5, false, 'right'); text(eur(T.lines[i].unitC), 465, y, 9.5, false, 'right'); text(eur(T.lines[i].totalC), R - 8, y, 9.5, false, 'right');
    y -= desc.length * 12 + 6;
    ops.push({ line: [L, y + 2, R, y + 2], w: 0.4, gray: 0.85 });
    y -= 10;
  });
  if (y < 170) newPage();
  y -= 4;
  text('Total', 465, y, 11, true, 'right'); text(eur(T.totalC), R - 8, y, 12, true, 'right');
  y -= 16;
  if (b.vatText) { text(`No VAT charged: ${b.vatText.charAt(0).toLowerCase() + b.vatText.slice(1)}.`, R - 8, y, 8.5, false, 'right', 0.4); y -= 14; }
  y -= 14;
  [[inv.notes, 'Notes'], [b.payment, 'Payment']].forEach(([v, k]) => {
    if (!v) return;
    text(k.toUpperCase(), L, y, 8.5, true, null, 0.4); y -= 13;
    wrapText(v, 9.5, R - L).forEach(l => { text(l, L, y, 9.5); y -= 12.5; }); y -= 8;
  });
  if (b.footer) text(b.footer, L, 50, 9, false, null, 0.45);
  if (inv.status === 'cancelled') text('CANCELLED' + (inv.cancelReason ? ': ' + inv.cancelReason : ''), L, 66, 11, true, null, 0.3);
  pages.push(ops);
  return buildPDF(pages, `Invoice ${inv.number}`);
}

// Your own note of a purchase, for when the supplier gives no receipt. It says so at the top: it is not an invoice.
function purchaseRecordPDF(order, settings) {
  const b = withDefaults(settings).business, r = order.rec || {}, D = landedCost(order), L = 50, R = 545, pages = []; let ops = [], y = 790;
  const text = (t, x, size, bold, align, gray) => ops.push({ t, x, y, size, bold, align, gray });
  const room = h => { if (y - h < 60) { pages.push(ops); ops = []; y = 790; } };
  const para = (t, size, gray) => wrapText(t, size, R - L).forEach(l => { room(14); text(l, L, size, false, null, gray); y -= size + 3.5; });
  const head = t => { room(60); y -= 14; text(t, L, 11.5, true); y -= 17; };
  const row = (k, v) => { const ls = wrapText(v || 'Not recorded', 10, R - 190); room(ls.length * 13); ls.forEach((l, i) => { if (!i) text(k, L, 10, false, null, 0.4); text(l, 190, 10); y -= 13; }); y -= 3; };
  const sum = (k, c, bold) => { room(16); wrapText(k, 10, 380, bold).forEach((l, i) => { text(l, L, 10, bold); if (!i) text(eur(c), R, 10, bold, 'right'); y -= 13; }); y -= 3; };
  text('Purchase record', L, 18, true); y -= 20;
  para('Written by the buyer, because the supplier gave no receipt or invoice. This is not an invoice and was not issued by the supplier.', 10, 0.35); y -= 8;
  row('Buyer', b.name); if (b.address) row('Address', String(b.address).replace(/\s*\n\s*/g, ', '));
  row('Bought through', r.who || order.supplier); if (r.where) row('Bought from', r.where);
  row('Date bought', fmtD(r.date || order.date)); if (order.status === 'Arrived') row('Arrived', fmtD(order.arrival));
  head('Boxes'); D.lines.forEach(l => sum(`${l.item}, ${l.qty} at ${eur(Math.round(l.unit * 100))}`, l.goodsC));
  [['Customs duty', D.duty], ['Import VAT', D.importVat], ['Delivery and fees', D.courier]].filter(x => x[1]).forEach(x => sum(x[0], x[1]));
  ops.push({ line: [L, y + 8, R, y + 8] }); y -= 6; sum('Total cost', D.total, true);
  const pays = (order.payments || []).slice().sort((a, c) => a.date < c.date ? -1 : 1);
  head('Money sent'); if (pays.length) pays.forEach(p => sum(`${fmtD(p.date)}${cents(p.amount) < 0 ? ', money back' : ''}${p.from ? ', from ' + String(p.from).toLowerCase() : ''}`, cents(p.amount))); else para('No payments logged.', 10, 0.35);
  head('Backed up by'); if ((order.receipts || []).length) order.receipts.forEach(f => para(f.name, 10)); else para('No files uploaded yet.', 10, 0.35);
  if (r.note) { head('Notes'); para(r.note, 10); }
  y -= 12; room(14); text(`Record written on ${fmtD(r.at)}`, L, 9, false, null, 0.4);
  pages.push(ops); return buildPDF(pages, 'Purchase record');
}

// ---------- CSV + ZIP (for the accountant pack) ----------
// CSV for Excel: UTF-8 with BOM, every field quoted, CRLF line ends.
function toCSV(rows) { return '﻿' + rows.map(r => r.map(v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"').join(',')).join('\r\n') + '\r\n'; }
function utf8(str) { return new TextEncoder().encode(str); }
let CRC_T = null;
function crc32(bytes) {
  if (!CRC_T) { CRC_T = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; CRC_T[n] = c >>> 0; } }
  let c = 0xFFFFFFFF; for (let i = 0; i < bytes.length; i++) c = CRC_T[(c ^ bytes[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
// A plain (stored, uncompressed) ZIP. files: [{ name, data: Uint8Array | string }]. Names are UTF-8.
function makeZip(files, when) {
  const d = when || new Date(), dosTime = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), dosDate = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  const parts = [], central = []; let offset = 0;
  const u16 = n => [n & 255, (n >>> 8) & 255], u32 = n => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];
  files.forEach(f => {
    const name = utf8(f.name), data = typeof f.data === 'string' ? utf8(f.data) : f.data, crc = crc32(data);
    const common = [].concat(u16(20), u16(0x0800), u16(0), u16(dosTime), u16(dosDate), u32(crc), u32(data.length), u32(data.length), u16(name.length), u16(0));
    const local = new Uint8Array([].concat(u32(0x04034b50), common));
    parts.push(local, name, data);
    central.push(new Uint8Array([].concat(u32(0x02014b50), u16(20), common, u16(0), u16(0), u16(0), u32(0), u32(offset))), name);
    offset += local.length + name.length + data.length;
  });
  const cdSize = central.reduce((a, p) => a + p.length, 0);
  const end = new Uint8Array([].concat(u32(0x06054b50), u16(0), u16(0), u16(files.length), u16(files.length), u32(cdSize), u32(offset), u16(0)));
  const all = parts.concat(central, [end]), out = new Uint8Array(all.reduce((a, p) => a + p.length, 0));
  let at = 0; all.forEach(p => { out.set(p, at); at += p.length; });
  return out;
}
function safeFileName(s) { return String(s || '').replace(/[\\/:*?"<>|\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) || 'file'; }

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
  cents, saleFigures, periodPL, periodRanges, landedCost, orderLines, orderMoney, orderProof, moneyEvents, saleNetC, purchaseRecordPDF, usualWait,
  EU_COUNTRIES, isEuCrossBorderB2C, thresholdStatus, thresholdLevel, nextDeadlines, daysBetween,
  incomeTaxOn, uscOn, prsiOn, taxEstimate, marginalRate, stockAt, stockSnapshotTargets,
  invoiceNumber, nextInvoiceSeq, invoiceTotals, duplicateInvoiceNumbers, invoicePDF, buildPDF, textWidth, wrapText,
  toCSV, crc32, makeZip, safeFileName };
root.BzCalc = BzCalc;
if (typeof module !== 'undefined' && module.exports) module.exports = BzCalc;
})(typeof window !== 'undefined' ? window : globalThis);
