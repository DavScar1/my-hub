// Personal money calculations for My Hub, kept free of any page code so tests.html can check them.
// Every function works only on the data passed in. Money is whole cents, dates are 'YYYY-MM-DD', months 'YYYY-MM'.
// This file holds no personal data: balances and plans live in your logged-in Firestore document.
(function (root) {
'use strict';

function toCents(v) {
  if (typeof v === 'string') v = v.replace(/[€\s,]/g, '');
  const n = Number(v);
  return isFinite(n) ? Math.round(Number((n * 100).toFixed(6))) : 0;
}

// ---------- dates ----------
const pad = n => String(n).padStart(2, '0');
function daysIn(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }
function addMonths(month, n) {
  const [y, m] = month.split('-').map(Number), t = y * 12 + (m - 1) + n;
  return Math.floor(t / 12) + '-' + pad(((t % 12) + 12) % 12 + 1);
}
function monthEnd(month) { const [y, m] = month.split('-').map(Number); return month + '-' + pad(daysIn(y, m)); }
function addYears(date, n) {
  const [y, m, d] = date.split('-').map(Number);
  return (y + n) + '-' + pad(m) + '-' + pad(Math.min(d, daysIn(y + n, m)));
}

// ---------- balances ----------
// The newest balance on or before a date, or null when none had been entered yet.
function balanceAt(snaps, accId, date) {
  let best = null;
  (snaps || []).forEach(s => { if (s.accId === accId && s.date <= date && (!best || s.date >= best.date)) best = s; });
  return best;
}
// Month-end totals for a set of accounts, from the first month with a balance up to today.
// `complete` is false while some account has no balance yet, so a new account isn't mistaken for growth.
function history(snaps, accIds, today, maxMonths) {
  const mine = (snaps || []).filter(s => accIds.includes(s.accId) && s.date <= today);
  if (!mine.length) return [];
  const now = today.slice(0, 7), first = mine.map(s => s.date.slice(0, 7)).sort()[0], out = [];
  let m = addMonths(now, -((maxMonths || 24) - 1));
  if (first > m) m = first;
  for (; m <= now; m = addMonths(m, 1)) {
    const at = m === now ? today : monthEnd(m), b = accIds.map(id => balanceAt(mine, id, at));
    out.push({ month: m, date: at, totalC: b.reduce((a, s) => a + (s ? s.amountC : 0), 0), complete: b.every(Boolean) });
  }
  return out;
}

// ---------- savings interest ----------
// A year of interest at today's balance, less DIRT (33%, taken by the bank). Some banks pay less above a set amount.
const DIRT = 33;
function savingsInterest(amountC, t) {
  const a = Math.max(0, amountC || 0), first = t.limitC ? Math.min(a, t.limitC) : a;
  const firstC = Math.round(first * (t.ratePct || 0) / 100), restC = Math.round((a - first) * (t.aboveRatePct || 0) / 100);
  const grossC = firstC + restC, dirtC = Math.round(grossC * DIRT / 100);
  return { grossC, dirtC, netC: grossC - dirtC };
}

// The single rate a bank shows when two rates apply to one balance.
function blendedRate(amountC, t) {
  return amountC > 0 ? Math.round(savingsInterest(amountC, t).grossC / amountC * 10000) / 100 : (t.ratePct || 0);
}
// Adds the spending account to pages that only had savings, and the published Revolut rate where none was entered.
function splitPockets(accounts, rate) {
  const i = accounts.findIndex(a => a.kind === 'bank' && a.savings), list = accounts.map(a => Object.assign({}, a));
  if (i < 0) return list;
  if (!list[i].rate && /revolut/i.test(list[i].name)) list[i].rate = Object.assign({}, rate);
  if (!list.some(a => a.kind === 'bank' && !a.savings)) list.splice(i + 1, 0, { id: 'spend', name: /revolut/i.test(list[i].name) ? 'Revolut spending' : 'Spending', kind: 'bank' });
  return list;
}

// ---------- savings that also fund the business ----------
// What the savings balance is spoken for, and what a supplier order would leave behind.
function savingsPlan(o) {
  const bal = o.savingsC || 0, freeC = bal - (o.taxC || 0) - (o.potsC || 0), order = o.orderMaxC || o.orderMinC || 0;
  return { diffC: bal - (o.targetC || 0), freeC, afterOrderC: bal - order, covers: freeC >= order,
    near: !!o.targetC && bal >= o.targetC * 0.95 };
}
// ---------- balances that follow your moves ----------
// A balance you enter (or import) is the truth. Moves logged after it are added on top, each one once.
// snaps: { accId, date, amountC, t } where t is when it was typed in. Ones marked `auto` are worked out here and can be thrown away.
// moves: { date, t, fx: { accountId: cents } }, positive for money in.
function entered(snaps) {
  return (snaps || []).filter(s => !s.auto).map(s => {
    if (s.baseC === undefined && s.baseCashC === undefined) return s;
    const r = Object.assign({}, s); if (s.baseC !== undefined) r.amountC = s.baseC; if (s.baseCashC !== undefined) { if (s.baseCashC) r.cashC = s.baseCashC; else delete r.cashC; }
    delete r.baseC; delete r.baseCashC; return r;
  });
}
const after = (x, h) => x.date > h.date || (x.date === h.date && (x.t || 0) > (h.t || 0));
// cx works like fx for the cash part of an investment account, so buying shares with cash already there moves cash, not the total.
function settle(snaps, moves) {
  const hand = entered(snaps), out = [], by = (x, k, acc) => (x[k] && x[k][acc]) || 0;
  [...new Set(hand.map(s => s.accId))].forEach(acc => {
    const H = hand.filter(s => s.accId === acc).sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
    const mine = (moves || []).filter(x => by(x, 'fx', acc) || by(x, 'cx', acc)).sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : (a.t || 0) - (b.t || 0));
    H.forEach((h, i) => {
      const next = H[i + 1], list = mine.filter(x => after(x, h) && (!next || x.date < next.date)), byMonth = {}, cash0 = h.cashC || 0;
      let run = h.amountC, cash = cash0, same = run, sameCash = cash;
      list.forEach(x => {
        run += by(x, 'fx', acc); cash += by(x, 'cx', acc);
        if (x.date === h.date) { same = run; sameCash = cash; }
        else byMonth[x.date.slice(0, 7)] = Object.assign({ id: 'auto' + acc + x.date, accId: acc, date: x.date, amountC: run, auto: 1 }, cash ? { cashC: cash } : {});
      });
      const r = Object.assign({}, h);
      if (same !== h.amountC) { r.amountC = same; r.baseC = h.amountC; }
      if (sameCash !== cash0) { if (sameCash) r.cashC = sameCash; else delete r.cashC; r.baseCashC = cash0; }
      out.push(same === h.amountC && sameCash === cash0 ? h : r);
      Object.keys(byMonth).forEach(k => out.push(byMonth[k])); // one worked-out balance a month keeps the saved data small
    });
  });
  return out;
}
// What a move does to each account. from/to are account ids, or '' for money leaving or arriving from outside.
// Money arriving in an investment account lands as cash; money leaving one comes out of its cash.
function transfer(from, to, c, invest) {
  const fx = {}, cx = {}, add = (o, k, v) => { if (k && v) o[k] = (o[k] || 0) + v; };
  add(fx, from, -c); add(fx, to, c);
  if (invest(from)) add(cx, from, -c); if (invest(to)) add(cx, to, c);
  return { fx, cx };
}
// A purchase or sale of a fund. mv.from paid for it (or took the money from a sale); mv.to is the investment account.
// Paying from the account's own cash only swaps cash for shares, so its total stays the same.
function tradeMoves(trades) {
  const out = [];
  (trades || []).forEach(t => {
    const mv = t.mv, c = t.amountC; if (!mv || !mv.to || !c || !t.date) return;
    const buy = t.type !== 'sell', ext = mv.from && mv.from !== mv.to, r = { ref: 'trade' + t.id, kind: buy ? 'buy' : 'sell', date: t.date, t: mv.t || 0, amountC: buy ? -c : c, label: t.name, trade: t.id, fx: {}, cx: {} };
    if (ext) { r.fx[mv.from] = buy ? -c : c; r.fx[mv.to] = buy ? c : -c; } else r.cx[mv.to] = buy ? -c : c;
    out.push(r);
  });
  return out;
}

// Would a move on this date change the balance? 'later': a newer balance already includes it. 'same': one was entered that very day, so only you know.
function covers(snaps, accId, date) {
  const H = entered(snaps).filter(s => s.accId === accId); if (!H.length) return 'none';
  return H.some(h => h.date > date) ? 'later' : H.some(h => h.date === date) ? 'same' : H.some(h => h.date < date) ? 'yes' : 'none';
}
// False when every account a move touches has a balance entered after it, so the move is already in those figures.
function counted(snaps, x) {
  const hand = entered(snaps), keys = Object.keys(Object.assign({}, x.fx, x.cx)).filter(k => (x.fx && x.fx[k]) || (x.cx && x.cx[k]));
  return keys.some(a => hand.some(h => h.accId === a) && !hand.some(h => h.accId === a && !after(x, h)));
}
// Keeps the list short without changing any balance: only moves older than every balance they touched can go.
function trimMoves(moves, snaps, max) {
  const list = moves.slice(), hand = entered(snaps);
  while (list.length > max) {
    const i = list.findIndex(x => Object.keys(Object.assign({}, x.fx, x.cx)).every(a => hand.some(h => h.accId === a && h.date > x.date)));
    if (i < 0) break; list.splice(i, 1);
  }
  return list;
}

// ---------- monthly plan ----------
function perMonthC(line) {
  const a = line.amountC || 0;
  return line.every === 'week' ? Math.round(a * 52 / 12) : line.every === 'year' ? Math.round(a / 12) : a;
}
function planSummary(money) {
  const sum = kind => (money.lines || []).filter(l => l.kind === kind).reduce((a, l) => a + perMonthC(l), 0);
  const r = { inC: sum('in'), needC: sum('need'), funC: sum('fun'), investC: (money.invest && money.invest.monthlyC) || 0,
    potsC: (money.pots || []).reduce((a, p) => a + (p.monthlyC || 0), 0) };
  r.leftC = r.inC - r.needC - r.funC - r.investC - r.potsC;
  return r;
}
// Months needed to fill a pot at its monthly amount: 0 when full, null when nothing goes in.
function monthsToFill(savedC, targetC, monthlyC) {
  const gap = targetC - savedC;
  return gap <= 0 ? 0 : monthlyC > 0 ? Math.ceil(gap / monthlyC) : null;
}

// ---------- investments ----------
// Tax rate on ETF gains by the date the tax event falls on. 2027 rate: Finance (No. 2) Bill 2026.
function exitRate(date) { return date < '2026-01-01' ? 41 : date < '2027-01-01' ? 38 : 35; }
// Irish and other EU funds (ISIN prefix) fall under exit tax. Unknown ISINs are assumed to.
const EU = ['IE','LU','DE','FR','NL','AT','BE','FI','SE','DK','ES','IT','PT','MT','CY','EE','LV','LT','PL','CZ','SK','SI','HU','HR','RO','BG','GR'];
function exitTaxFund(b) { return !b.isin || EU.includes(String(b.isin).slice(0, 2).toUpperCase()); }
function fundKey(b) { return b.isin || String(b.name || '').trim().toLowerCase(); }

// Works out which purchases are still held after sales, oldest sold first (FIFO) per fund.
function holdings(trades) {
  const lots = [], sales = [], problems = [];
  (trades || []).slice().sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : (a.type === 'sell') - (b.type === 'sell')).forEach(t => {
    if (t.type !== 'sell') { lots.push({ id: t.id, date: t.date, name: t.name, isin: t.isin, key: fundKey(t), shares: t.shares || 0, leftShares: t.shares || 0, leftC: t.amountC, trade: t }); return; }
    const mine = lots.filter(l => l.key === fundKey(t) && l.leftC > 0);
    if (!t.shares || mine.some(l => !l.shares)) { problems.push(t.id); return; }
    let need = t.shares, costC = 0;
    for (const l of mine) {
      if (need <= 1e-9) break;
      const take = Math.min(need, l.leftShares), c = take >= l.leftShares - 1e-9 ? l.leftC : Math.round(l.leftC * take / l.leftShares);
      costC += c; l.leftC -= c; l.leftShares -= take; need -= take;
    }
    if (need > 1e-6) problems.push(t.id);
    sales.push({ id: t.id, date: t.date, gainC: t.amountC - costC, costC });
  });
  const held = lots.filter(l => l.leftC > 0);
  return { lots: held, costC: held.reduce((a, l) => a + l.leftC, 0), sales, problems };
}
// The next 8-year date for each purchase still held, grouped by year.
function eightYearDates(lots, today) {
  const by = {};
  lots.filter(l => exitTaxFund(l)).forEach(l => {
    let n = 8; while (addYears(l.date, n) < today) n += 8;
    const d = addYears(l.date, n), y = d.slice(0, 4);
    const g = by[y] = by[y] || { year: y, first: d, count: 0, costC: 0 };
    g.count++; g.costC += l.leftC; if (d < g.first) g.first = d;
  });
  return Object.values(by).sort((a, b) => a.year < b.year ? -1 : 1);
}
function investedIn(trades, month) {
  return (trades || []).filter(t => t.type !== 'sell' && t.date.slice(0, 7) === month).reduce((a, t) => a + t.amountC, 0);
}
// Months in a row that reached the target. The current month only counts once it has been reached.
function streak(trades, targetC, today) {
  if (!(targetC > 0)) return 0;
  let m = today.slice(0, 7), n = 0;
  if (investedIn(trades, m) < targetC) m = addMonths(m, -1);
  while (investedIn(trades, m) >= targetC) { n++; m = addMonths(m, -1); }
  return n;
}

// ---------- looking ahead ----------
// Month-by-month growth at one steady rate. Contributions go in at the start of each month.
//   ordinaryC: an ordinary account, exit tax every 8 years and on everything left if sold that year.
//   accountC:  the same new money in the Investment Account (1% a year on the average value over EUR 50,000).
//              Money already invested stays in the ordinary account, because it can't be moved in.
function project(o) {
  const g = Math.pow(1 + (o.ratePct || 0) / 100, 1 / 12), tax = (o.exitPct == null ? 35 : o.exitPct) / 100;
  const mk = () => ({ v: o.startC || 0, b: o.startCostC == null ? (o.startC || 0) : o.startCostC, age: 0 });
  const start = mk(), lots = []; let acc = 0, put = start.b;
  const step = l => { l.v *= g; l.age++; if (l.age % 96 === 0 && l.v > l.b) { l.v -= (l.v - l.b) * tax; l.b = l.v; } };
  const net = l => l.v - Math.max(0, l.v - l.b) * tax;
  const rows = [{ year: 0, putC: put, ordinaryC: Math.round(net(start)), accountC: Math.round(net(start)) }];
  for (let y = 1; y <= o.years; y++) {
    let sum = 0;
    for (let m = 0; m < 12; m++) {
      if (o.monthlyC) { lots.push({ v: o.monthlyC, b: o.monthlyC, age: 0 }); acc += o.monthlyC; put += o.monthlyC; }
      lots.forEach(step); step(start);
      acc *= g; sum += acc;
    }
    acc -= Math.max(0, sum / 12 - 5000000) * 0.01;
    rows.push({ year: y, putC: put, ordinaryC: Math.round(lots.reduce((a, l) => a + net(l), net(start))), accountC: Math.round(acc + net(start)) });
  }
  return { rows, overLimit: (o.monthlyC || 0) * 12 > 1200000 };
}

// ---------- statement files ----------
function parseCSV(text) {
  text = String(text || '').replace(/^\uFEFF/, '');
  const head = text.split(/\r?\n/, 1)[0], sep = (head.match(/;/g) || []).length > (head.match(/,/g) || []).length ? ';' : ',';
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const h = (rows.shift() || []).map(x => x.trim());
  return { head: h, rows: rows.filter(r => r.some(x => x.trim())).map(r => { const o = {}; h.forEach((k, i) => { o[k] = (r[i] || '').trim(); }); return o; }) };
}
function isoDate(s) {
  let m = /^(\d{4})-(\d\d)-(\d\d)/.exec(s || ''); if (m) return m[1] + '-' + m[2] + '-' + m[3];
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s || ''); return m ? m[3] + '-' + pad(m[2]) + '-' + pad(m[1]) : '';
}
function fileKind(head) {
  if (head.includes('Completed Date') && head.includes('Amount') && head.includes('State')) return 'revolut';
  if (head.includes('Action') && head.includes('ISIN') && head.some(h => /^Total/.test(h))) return 't212';
  return '';
}
// Revolut personal statement: monthly totals plus the closing balance of the current and savings accounts. Nothing else is kept.
// `ownName` is how the user's business account shows on the statement. Moves to and from it are neither income nor spending.
function readRevolut(rows, ownName) {
  const own = String(ownName || '').trim().toLowerCase(), by = {}, skipped = { pending: 0, currency: 0, own: 0 }; let last = null, lastSaved = null, from = '', to = '';
  rows.forEach(r => {
    if (r.State && r.State !== 'COMPLETED') { skipped.pending++; return; }
    if (r.Product && !/^current$/i.test(r.Product)) {
      const when = r['Completed Date'], d = isoDate(when);
      if (/saving|deposit/i.test(r.Product) && d && (r.Currency || 'EUR') === 'EUR' && r.Balance && (!lastSaved || when >= lastSaved.when)) lastSaved = { when, date: d, amountC: toCents(r.Balance) };
      skipped.own++; return;
    }
    if (r.Currency && r.Currency !== 'EUR') { skipped.currency++; return; }
    const date = isoDate(r['Completed Date']); if (!date) { skipped.pending++; return; }
    const netC = toCents(r.Amount) - toCents(r.Fee), d = r.Description || '', m = date.slice(0, 7);
    if (!from || date < from) from = date; if (date > to) to = date;
    const when = r['Completed Date'];
    if (r.Balance !== '' && r.Balance != null && (!last || when >= last.when)) last = { when, date, amountC: toCents(r.Balance) };
    if (/^exchange/i.test(r.Type || '') || /^(to|from) .*(pocket|savings|vault|instant access)/i.test(d)) { skipped.own++; return; }
    const x = by[m] = by[m] || { m, inC: 0, outC: 0, invC: 0, n: 0 };
    x.n++;
    if (own && d.toLowerCase().includes(own)) { skipped.business = (skipped.business || 0) + 1; return; }
    if (/trading\s*212/i.test(d)) x.invC -= netC;
    else if (netC > 0 && !/refund/i.test(r.Type || '')) x.inC += netC;
    else x.outC -= netC;
  });
  return { months: Object.values(by).sort((a, b) => a.m < b.m ? -1 : 1), from, to, closing: last && { date: last.date, amountC: last.amountC }, savings: lastSaved && { date: lastSaved.date, amountC: lastSaved.amountC }, skipped };
}
// Keeps the fuller version of a month when statements overlap.
function mergeMonths(old, add) {
  const by = {}; (old || []).forEach(x => { by[x.m] = x; });
  (add || []).forEach(x => { if (!by[x.m] || x.n >= by[x.m].n) by[x.m] = x; });
  return Object.values(by).sort((a, b) => a.m < b.m ? -1 : 1);
}
// Average of the last three finished months. The very first month is left out when others exist, as it is often partial.
function averageMonth(months, today) {
  let full = (months || []).filter(x => x.m < today.slice(0, 7));
  if (full.length > 1) full = full.slice(1);
  full = full.slice(-3);
  if (!full.length) return null;
  const avg = k => Math.round(full.reduce((a, x) => a + x[k], 0) / full.length);
  return { months: full.length, inC: avg('inC'), outC: avg('outC'), invC: avg('invC') };
}
// Trading 212 history: buys and sells, joined into one entry per fund per day.
function readT212(rows) {
  const by = {}, skipped = { currency: 0, other: 0 };
  rows.forEach(r => {
    const a = r.Action || '', type = /buy/i.test(a) ? 'buy' : /sell/i.test(a) ? 'sell' : '', date = isoDate(r.Time);
    if (!type || !date) { skipped.other++; return; }
    const eurCol = r['Total (EUR)'] != null && r['Total (EUR)'] !== '', cur = eurCol ? 'EUR' : (r['Currency (Total)'] || 'EUR');
    if (cur !== 'EUR') { skipped.currency++; return; }
    const isin = r.ISIN || '', k = date + '|' + (isin || r.Ticker || r.Name) + '|' + type;
    const x = by[k] = by[k] || { type, date, isin, name: r.Name || r.Ticker || 'Fund', shares: 0, amountC: 0, src: 't212' };
    x.shares = Number((x.shares + (Number(r['No. of shares']) || 0)).toFixed(8));
    x.amountC += Math.abs(toCents(eurCol ? r['Total (EUR)'] : r.Total));
  });
  return { trades: Object.values(by).sort((a, b) => a.date < b.date ? -1 : 1), skipped };
}
// Importing the same file twice changes nothing: entries match on day, fund and type.
function mergeTrades(old, add, newId) {
  const list = (old || []).slice(), key = t => t.date + '|' + (t.isin || fundKey(t)) + '|' + (t.type || 'buy'); let added = 0, updated = 0;
  (add || []).forEach(t => {
    const i = list.findIndex(x => key(x) === key(t));
    if (i < 0) { list.push(Object.assign({ id: newId() }, t)); added++; }
    else if (list[i].amountC !== t.amountC || (list[i].shares || 0) !== t.shares) { if (t.amountC >= list[i].amountC) { list[i] = Object.assign({}, list[i], t); updated++; } }
  });
  list.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
  return { list, added, updated };
}

root.MoneyCalc = { toCents, addMonths, monthEnd, addYears, balanceAt, history, savingsInterest, blendedRate, splitPockets, savingsPlan, settle, covers, counted, trimMoves, entered, transfer, tradeMoves, perMonthC, planSummary, monthsToFill, exitRate, exitTaxFund, holdings,
  eightYearDates, investedIn, streak, project, parseCSV, isoDate, fileKind, readRevolut, mergeMonths, averageMonth, readT212, mergeTrades };
})(typeof window !== 'undefined' ? window : globalThis);
