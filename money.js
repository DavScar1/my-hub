// The Money page: balances, the monthly plan, investing, pots and a look ahead.
// Sums live in money-calc.js. Everything entered here is saved in DB.money, behind your login. Nothing personal is in this file.
(function () {
'use strict';
const C = window.MoneyCalc, $ = id => document.getElementById(id);
const esc = s => escapeHtml(String(s == null ? '' : s));
const icon = n => `<svg class="ic" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const eur = c => (Math.round((c || 0) / 100) < 0 ? '−' : '') + '€' + Math.round(Math.abs(c || 0) / 100).toLocaleString('en-IE');
const eur2 = c => (c < 0 ? '−' : '') + '€' + (Math.abs(c || 0) / 100).toLocaleString('en-IE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const mon = m => MONTH[+m.slice(5, 7) - 1];
const dShort = d => +d.slice(8, 10) + ' ' + mon(d).slice(0, 3);
const dLong = d => dShort(d) + ' ' + d.slice(0, 4);
const mShort = m => mon(m).slice(0, 3) + ' ' + m.slice(2, 4);
const mLong = m => mon(m) + ' ' + m.slice(0, 4);
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many || one + 's');
const COL = { blue: '#2f6fd6', amber: '#d08a07', green: '#1f8a4c', plum: '#8b4fb3', grey: '#8a8a82', biz: '#b4441c' };
const thisMonth = () => today().slice(0, 7), thisYear = () => +today().slice(0, 4);

// Revolut's published Irish rates for Instant Access Savings. Check the sheet when Revolut announces a change.
const REVOLUT = { asOf: '2026-10-05', url: 'https://www.revolut.com/en-IE/legal/pre-contractual-information-instant-access-savings-account/', plans: [
  ['standard', 'Standard, Plus or 16-17', { ratePct: 2.5, limitC: 250000, aboveRatePct: 1 }],
  ['premium', 'Premium', { ratePct: 2.5, limitC: 500000, aboveRatePct: 1.25 }],
  ['metal', 'Metal', { ratePct: 2.5 }],
  ['ultra', 'Ultra', { ratePct: 2.75, limitC: 10000000, aboveRatePct: 2.5 }]] };

function store() {
  const m = DB.money = DB.money || {};
  if (!m.accounts) m.accounts = [{ id: 'bank', name: 'Revolut savings', kind: 'bank', savings: true }, { id: 'etf', name: 'Trading 212', kind: 'invest' }, { id: 'biz', name: 'Business bank', kind: 'business' }];
  ['snaps', 'lines', 'pots', 'trades', 'flows', 'moves', 'trash'].forEach(k => { if (!m[k]) m[k] = []; });
  if (!m.invest) m.invest = { monthlyC: 0, priorCostC: null };
  if (!m.cycle) m.cycle = { targetC: 0, orderMinC: 0, orderMaxC: 0 };
  if (!m.look) m.look = { ratePct: 5, years: 10 };
  if (!m.safetyMonths) m.safetyMonths = 3;
  if (!m.v) { // pages set up before savings accounts existed
    const a = m.accounts.find(x => x.id === 'bank'); if (a && a.name === 'Revolut') { a.name = 'Revolut savings'; a.savings = true; }
    m.v = 2;
  }
  if (m.v < 3) { m.accounts = C.splitPockets(m.accounts, REVOLUT.plans[0][2]); m.v = 3; } // savings and spending kept apart
  return m;
}
const byKind = k => store().accounts.filter(a => a.kind === k);
const latest = a => C.balanceAt(store().snaps, a.id, today());
const total = kind => byKind(kind).reduce((s, a) => { const b = latest(a); return s + (b ? b.amountC : 0); }, 0);
const safetyPot = () => store().pots.find(p => p.kind === 'safety');
const potTarget = p => p.kind === 'safety' ? C.planSummary(store()).needC * store().safetyMonths : (p.targetC || 0);
function bin(kind, item) { const t = store().trash; t.unshift({ kind, item, at: today() }); t.length = Math.min(t.length, 30); }
function commit() { mnSettle(); save(); renderMoney(); }

// ---------- linked to the business ----------
// Supplier payments, buyers' money, costs and investor payouts come from the Business records themselves. Moves made here are in DB.money.moves.
const bizEvents = () => { try { return window.bzMoneyEvents ? window.bzMoneyEvents() : []; } catch (e) { console.warn('Business money not available', e); return null; } };
function mnSettle() {
  const m = DB.money; if (!m || !m.snaps || !m.snaps.length) return;
  const ev = bizEvents(); if (ev) m.snaps = C.settle(m.snaps, (m.moves || []).concat(C.tradeMoves(m.trades), ev));
}
const ready = () => !!(DB.money && DB.money.snaps && DB.money.snaps.length);
const accById = id => store().accounts.find(a => a.id === id);
// The two accounts business money goes through, with what's in them. Null until the Money page is set up.
function mnAccs() {
  if (!ready()) return null; mnSettle();
  const f = a => { const b = a && latest(a); return a ? { id: a.id, name: a.name, c: b ? b.amountC : 0, known: !!b } : null; };
  return { s: f(mainSavings()), b: f(mainBusiness()) };
}
// What a move would do, account by account, before it's saved. same: a balance was typed in that day, so only you know if it's already in there.
function fxSay(fx, cx, date) {
  mnSettle(); const ids = [...new Set(Object.keys(fx).concat(Object.keys(cx)))].filter(k => fx[k] || cx[k]), lines = []; let same = false, live = false;
  ids.forEach(id => {
    const a = accById(id); if (!a) return;
    const b = latest(a), st = C.covers(store().snaps, id, date);
    if (st === 'none') { lines.push(`${a.name} has no balance from before this date, so it stays as it is.`); return; }
    if (st === 'later') { lines.push(`${a.name} stays at ${eur2(b.amountC)}, because you entered that balance after this date.`); return; }
    if (st === 'same') same = true; live = true;
    const d = fx[id] || 0, dc = cx[id] || 0;
    lines.push(d ? `${a.name} goes from ${eur2(b.amountC)} to ${eur2(b.amountC + d)}${dc && dc !== d ? `, with ${eur2((b.cashC || 0) + dc)} of it in cash` : ''}.` : `${a.name} stays at ${eur2(b.amountC)}, with ${eur2((b.cashC || 0) + dc)} of it in cash instead of ${eur2(b.cashC || 0)}.`);
  });
  return { lines, same, live };
}
function sayBox(id, r, keep) {
  const had = $(id + '-had'), on = had && had.checked && keep !== false;
  $(id).innerHTML = r && r.lines.length ? `<p class="mn-say">${esc(on ? 'Balances stay as they are.' : r.lines.join(' '))}</p>${r.same ? `<label class="mn-check"><input type="checkbox" id="${id}-had"${on ? ' checked' : ''} onchange="mnSayAgain()"> The balance I entered that day already includes this</label>` : ''}` : '';
}
const sayHad = id => { const h = $(id + '-had'); return !!(h && h.checked); };
let _sayAgain = null; function mnSayAgain() { if (_sayAgain) _sayAgain(); }
// What logging an amount would do to a balance. `state` is 'yes' or 'same' when it would change it.
function mnSay(mv, date, c) {
  const a = ready() && mv && accById(mv.s || mv.b); if (!a) return { state: 'none', text: '' };
  mnSettle(); const b = latest(a), via = mv.s && mv.b && accById(mv.b), state = C.covers(store().snaps, a.id, date), to = (b ? b.amountC : 0) + c;
  if (state === 'none') return { state, text: `${a.name} has no balance from before this date, so nothing changes there.` };
  if (state === 'later') return { state, name: a.name, to: b.amountC, text: `${a.name} stays at ${eur2(b.amountC)}. You entered that balance after this date, so it already includes this.` };
  return { state, name: a.name, to, below: to < 0 && c < 0, text: `${a.name} goes from ${eur2(b.amountC)} to ${eur2(to)}.${via ? ` The money passes through ${via.name}, so that stays the same.` : ''}` };
}

// Tax comes straight from the Business section, so both places always show the same figure and follow the same settings.
// It covers this year so far, plus last year until it is marked as paid.
function bizTax() {
  if (!window.bzTaxFor) return null;
  try {
    const y = thisYear(), paid = store().taxPaid || {}, now = window.bzTaxFor(y), list = [];
    [y - 1, y].forEach(k => { const X = k === y ? now : window.bzTaxFor(k); if (X.R.sole && X.est.total > 0 && !paid[k]) list.push({ year: k, c: X.est.total }); });
    return { parts: list, totalC: list.reduce((a, p) => a + p.c, 0), profitC: now.profit, from: now.st.soleTraderStart, shared: !!now.t.includePartnership };
  } catch (e) { console.warn('Tax estimate not available', e); return null; }
}
function mnOpenTax() {
  setMode('business');
  requestAnimationFrame(() => { const t = document.querySelector('#page-b-dashboard .tax-big'), c = t && t.closest('.card'); if (c) c.scrollIntoView({ block: 'center' }); });
}
// Savings hold the business's spare cash and its tax as well, so this works out what is really free.
const savingAccs = () => { const b = byKind('bank'), s = b.filter(a => a.savings); return s.length ? s : b.slice(0, 1); };
const savingsTotal = () => savingAccs().reduce((s, a) => { const b = latest(a); return s + (b ? b.amountC : 0); }, 0);
const mainSavings = () => savingAccs()[0];
const mainBusiness = () => byKind('business')[0];
function cycle(T) {
  const m = store(), taxC = T ? T.totalC : 0, savingsC = savingsTotal(), potsC = m.pots.reduce((a, p) => a + (p.savedC || 0), 0);
  return Object.assign({ savingsC, taxC, potsC }, m.cycle, C.savingsPlan(Object.assign({ savingsC, taxC, potsC }, m.cycle)));
}
const orderText = c => c.orderMinC && c.orderMaxC && c.orderMinC !== c.orderMaxC ? `${eur(c.orderMinC)} to ${eur(c.orderMaxC)}` : eur(c.orderMaxC || c.orderMinC);
function investStats() {
  const m = store(), H = C.holdings(m.trades), valueC = total('invest');
  const cashC = byKind('invest').reduce((s, a) => { const b = latest(a); return s + (b && b.cashC || 0); }, 0);
  const known = m.invest.priorCostC != null || H.costC > 0, costC = H.costC + (m.invest.priorCostC || 0), heldC = valueC - cashC;
  // Purchases logged after the last balance aren't in that balance yet, so the gain leaves them out.
  const asOf = byKind('invest').map(latest).filter(Boolean).map(b => b.date).sort()[0] || today();
  // Purchases are in the balance if it was entered after them, or if they were logged with an account to pay from.
  const typed = byKind('invest').map(a => C.balanceAt(C.entered(m.snaps), a.id, today())).filter(Boolean).map(b => b.date).sort()[0] || today();
  const laterC = costC - (C.holdings(m.trades.filter(t => t.date <= typed || (t.mv && t.mv.to))).costC + (m.invest.priorCostC || 0));
  const gainC = heldC - (costC - laterC), rate = C.exitRate(today());
  return { H, asOf, laterC, cashC, heldC, costC, known, gainC, rate, outside: H.lots.some(l => !C.exitTaxFund(l)), taxC: Math.round(Math.max(0, gainC) * rate / 100), monthC: C.investedIn(m.trades, thisMonth()) };
}

// ---------- page ----------
let _watch = null, _width = 0;
function renderMoney() {
  const el = $('money-body'); if (!el) return;
  const set = store().snaps.length > 0;
  $('money-actions').style.display = set ? '' : 'none'; mnSettle();
  if (!set) { if (!$('mns-bank')) el.innerHTML = setupHtml(); return; }
  const open = [...el.querySelectorAll('details[open]')].map(d => d.dataset.k);
  el.innerHTML = `<div class="mn-top">${heroHtml()}${businessHtml()}</div>${planHtml()}${investHtml()}${potsHtml()}${lookHtml()}${actualHtml()}${rulesHtml()}${binHtml()}`;
  open.forEach(k => { const d = el.querySelector(`details[data-k="${k}"]`); if (d) d.open = true; });
  _width = el.clientWidth; draw();
  if (!_watch && window.ResizeObserver) {
    _watch = new ResizeObserver(() => { const w = el.clientWidth; if (w && w !== _width) { _width = w; requestAnimationFrame(draw); } });
    _watch.observe(el);
  }
}
function draw() { drawHistory(); drawInvest(); drawLook(); }

// The setup form asks for the first account of each type.
const setupAccs = () => [['mns-bank', mainSavings()], ['mns-spend', byKind('bank').find(a => a !== mainSavings())], ['mns-etf', byKind('invest')[0]], ['mns-biz', mainBusiness()]].filter(x => x[1]);
const SETUP_HINT = { 'mns-bank': 'The pocket that earns interest', 'mns-spend': 'What you pay day to day things from', 'mns-etf': 'Total account value', 'mns-biz': 'Kept apart from your own money' };
function setupHtml() {
  const S = setupAccs();
  const row = (id, label, hint) => `<div class="mn-field"><label for="${id}">${label}</label><div class="mn-eur"><span aria-hidden="true">€</span><input type="number" id="${id}" min="0" step="0.01" inputmode="decimal" placeholder="0"></div>${hint ? `<small>${hint}</small>` : ''}</div>`;
  return `<form class="card mn-setup" onsubmit="mnSetup(event)">
    <h3 class="mn-h">Set up your money page</h3>
    <p class="mn-sub">A few numbers, and rough ones are fine. You can change all of them later.</p>
    <div class="mn-setup-grid">
      <fieldset><legend>In each account today</legend>
        ${S.map(([id, a]) => row(id, esc(a.name), SETUP_HINT[id]) + (id === 'mns-etf' ? row('mns-cost', `Put into ${esc(a.name)} so far`, 'Without gains or losses. Leave it blank if you\'re not sure') : '')).join('')}
      </fieldset>
      <fieldset><legend>A normal month</legend>
        ${row('mns-in', 'Money in', 'Pay from the business, a job, allowance')}${row('mns-need', 'Needs', 'Phone, transport, food, anything you have to pay')}${row('mns-fun', 'Everything else', 'Going out, clothes, subscriptions')}${row('mns-inv', 'Investing', 'What you plan to invest each month')}
      </fieldset>
    </div>
    <button class="btn btn-primary" type="submit">Save and open</button>
  </form>`;
}
function mnSetup(ev) {
  ev.preventDefault();
  const m = store(), v = id => $(id).value.trim(), c = id => C.toCents(v(id));
  const S = setupAccs();
  if (!S.some(([id]) => v(id))) { alert('Enter at least one balance to start. Use 0 if an account is empty.'); $('mns-bank').focus(); return; }
  S.forEach(([id, a]) => { if (v(id)) setBalance(a.id, today(), c(id), 0); });
  [['mns-in', 'in', 'Money in'], ['mns-need', 'need', 'Needs'], ['mns-fun', 'fun', 'Everything else']].forEach(([id, kind, name]) => { if (c(id) > 0) m.lines.push({ id: uid(), kind, name, amountC: c(id), every: 'month' }); });
  m.invest.monthlyC = c('mns-inv'); if ($('mns-cost') && v('mns-cost')) m.invest.priorCostC = c('mns-cost');
  if (!safetyPot()) m.pots.push({ id: uid(), kind: 'safety', name: 'Safety fund', savedC: 0, monthlyC: 0 });
  commit(); window.scrollTo(0, 0);
}

// ---------- your money ----------
const personal = () => store().accounts.filter(a => a.kind !== 'business');
const accColour = a => a.kind === 'invest' ? COL.green : byKind('bank').indexOf(a) > 0 ? COL.plum : COL.blue;
function accRow(a, colour) {
  const b = latest(a);
  return `<li><button type="button" class="mn-acc" onclick="mnBalances('${a.id}')"><span class="mn-key" style="background:${colour}"></span><span class="mn-acc-n">${esc(a.name)}</span><span class="mn-acc-d">${b ? (b.date === today() ? 'Updated today' : 'Updated ' + dShort(b.date)) : 'No balance yet'}</span><span class="mn-acc-v">${b ? eur(b.amountC) : 'Add'}</span></button></li>`;
}
function heroHtml() {
  const list = personal(), sum = total('bank') + total('invest'), T = bizTax();
  const h = C.history(store().snaps, list.map(a => a.id), today(), 24), prev = h.length > 1 ? h[h.length - 2] : null;
  const diff = prev && prev.complete ? sum - prev.totalC : null;
  return `<section class="card mn-hero" aria-label="Your own money">
    <div class="mn-label">Savings and investments</div>
    <div class="mn-big">${eur(sum)}</div>
    <div class="mn-sub">${diff == null ? 'Includes business money kept in your savings' : `${diff >= 0 ? 'Up' : 'Down'} ${eur(Math.abs(diff))} since the end of ${mon(prev.month)}`}${T && T.totalC ? `. ${eur(sum - T.totalC)} once tax is paid` : ''}</div>
    ${sum > 0 ? `<div class="mn-split thin" aria-hidden="true">${list.map(a => { const b = latest(a); return b && b.amountC > 0 ? `<span style="flex:${b.amountC};background:${accColour(a)}"></span>` : ''; }).join('')}</div>` : ''}
    <ul class="mn-accs">${list.map(a => accRow(a, accColour(a))).join('')}</ul>
    <div class="mn-chart" id="mn-hist"></div>
    ${h.length > 1 ? `<details class="mn-more" data-k="hist"><summary>Month by month</summary><table class="mn-table"><thead><tr><th>Month end</th><th class="num">Total</th></tr></thead><tbody>${h.slice().reverse().map(x => `<tr><td>${mLong(x.month)}${x.complete ? '' : ' <span class="mn-dim">some accounts missing</span>'}</td><td class="num">${eur(x.totalC)}</td></tr>`).join('')}</tbody></table></details>` : ''}
  </section>`;
}
function businessHtml() {
  const accs = byKind('business'), sum = total('business'), T = bizTax(), some = accs.some(latest), y = thisYear();
  const last = T && T.parts.find(p => p.year < y);
  return `<section class="card mn-biz" aria-label="Business account">
    <div class="mn-label">Business account</div>
    ${accs.length ? `<ul class="mn-accs">${accs.map(a => accRow(a, COL.biz)).join('')}</ul>` : '<p class="mn-sub">No business account added</p>'}
    ${some && mainSavings() ? `<p class="mn-sub">${sum > 0 ? `${eur(sum)} is waiting to go to savings.` : sum < 0 ? 'More was paid out than went in. Check the balance in your bank, then update it here.' : 'Nothing waiting. Everything is in savings.'}</p>` : ''}
    ${T ? `<dl class="mn-sum">${T.parts.length ? T.parts.map(p => `<div><dt>Tax estimate, ${p.year}${p.year === y ? ' so far' : ''}<small>Due 31 October ${p.year + 1}</small></dt><dd>${eur(p.c)}</dd></div>`).join('') : '<div><dt>Tax estimate</dt><dd>€0</dd></div>'}</dl>` : ''}
    <p class="mn-note">Moving money between your accounts doesn't change your tax. Tax is on profit.${T ? ` You've made ${eur(T.profitC)} in ${T.shared ? 'profit, counting your partnership share,' : 'sole trader profit'} ${!T.shared && T.from.slice(0, 4) === String(y) ? 'since ' + dLong(T.from) : 'in ' + y}. <button class="mn-link" onclick="mnOpenTax()">See tax in Business</button>` : ''}</p>
    <div class="mn-btns">${sum > 0 && mainSavings() ? `<button class="btn btn-primary btn-sm" onclick="mnMove('sweep')">Move to savings</button>` : ''}${last ? `<button class="btn btn-secondary btn-sm" onclick="mnTaxPaid(${last.year})">Mark ${last.year} tax as paid</button>` : ''}<button class="mn-link" onclick="setMode('business')">Open Business</button></div>
  </section>`;
}
function mnTaxPaid(y) {
  const m = store(), s = mainSavings(), b = s && latest(s), p = ((bizTax() || {}).parts || []).find(x => x.year === y);
  dialog(`${y} tax paid`, `<p class="mn-sub">This stops the hub setting money aside for ${y}. Pay Revenue first. Nothing is sent from here.</p>
    <div class="form-row">${field('mntp-amt', 'Amount you paid (€)', amt('mntp-amt', p ? p.c : null))}${field('mntp-date', 'Date paid', `<input type="date" id="mntp-date" value="${today()}" max="${today()}">`)}</div>
    ${b ? `<label class="mn-check"><input type="checkbox" id="mntp-take" checked> Take it off ${esc(s.name)}. Untick this if the balance already has it taken off</label>` : ''}`, () => {
    const c = C.toCents(val('mntp-amt')), d = val('mntp-date'); if (c <= 0) return err('Enter the amount you paid.', 'mntp-amt');
    if (!d || d > today()) return err('Pick a date that isn\'t in the future.', 'mntp-date');
    m.taxPaid = Object.assign({}, m.taxPaid, { [y]: true });
    if (b && $('mntp-take').checked) logMove({ way: 'tax', year: y, date: d, amountC: c, note: '', fx: { [s.id]: -c } });
  }, { focus: '#mntp-amt', save: 'Mark as paid' });
}
function logMove(x) { const m = store(); m.moves.push(Object.assign({ id: uid(), t: Date.now() }, x)); m.moves = C.trimMoves(m.moves, m.snaps, 300); }

// ---------- the plan ----------
const split = P => [['Needs', P.needC, COL.blue], ['Everything else', P.funC, COL.amber], ['Investing', P.investC, COL.green], ['Pots', P.potsC, COL.plum]];
function bar(now, of, label) {
  const p = of > 0 ? Math.max(0, Math.min(100, now / of * 100)) : 0;
  return `<div class="mn-bar" role="progressbar" aria-label="${esc(label)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(p)}"><span style="width:${p}%"></span></div>`;
}
function planHtml() {
  const m = store(), P = C.planSummary(m), I = investStats(), mo = thisMonth(), T = bizTax(), sp = safetyPot(), steps = [];
  const btn = (fn, t) => `<button class="btn btn-secondary btn-sm" onclick="${fn}">${t}</button>`;
  const cy = cycle(T), wait = total('business'), big = cy.orderMaxC || cy.orderMinC;
  if (mainSavings()) steps.push({ t: cy.targetC ? `Keep about ${eur(cy.targetC)} in savings` : 'Keep a steady amount in savings', done: cy.near, b: cy.targetC ? bar(cy.savingsC, cy.targetC, 'Savings') : '',
    a: cy.targetC ? '' : btn('mnPlan()', 'Set amount'),
    d: cy.targetC ? `${eur(cy.savingsC)} now${Math.round(cy.diffC / 100) ? `, ${eur(Math.abs(cy.diffC))} ${cy.diffC < 0 ? 'under' : 'over'}` : ''}. ${cy.near ? '' : 'It fills back up as sales come in.'}${earns()}` : 'Choose how much to hold, so it earns interest until you need it.' });
  if (mainBusiness() && mainSavings()) {
    steps.push({ t: 'Pay suppliers from savings', a: btn('bzPay()', 'Pay for an order'),
      d: `${big ? `When an order is due, move ${orderText(cy)} to the business account and pay from there.` : 'When an order is due, move the money to the business account and pay from there.'} Log it once on the order and these balances follow. ${cy.freeC > 0 ? eur(cy.freeC) : '€0'} is free to use now.`,
      w: big && !cy.covers ? `Not enough for ${cy.orderMaxC && cy.orderMinC && cy.freeC >= cy.orderMinC ? 'your biggest order' : `a ${eur(cy.orderMinC || big)} order`}${cy.taxC || cy.potsC ? ` once ${[cy.taxC && 'tax', cy.potsC && 'pots'].filter(Boolean).join(' and ')} money is left alone` : ''}.` : '' });
    steps.push({ t: 'Send business money back the same day', done: !!latest(mainBusiness()) && wait === 0, a: btn("mnMove('sweep')", 'Move to savings'),
      d: wait > 0 ? `${eur(wait)} is in the business account now.` : wait < 0 ? 'The balance here is below zero. Check your bank and update it.' : 'When you mark a sale as paid, the money shows up here to move.' });
  }
  if (T) steps.push({ a: btn('mnOpenTax()', 'See tax'), t: T.totalC ? `Leave ${eur(T.totalC)} for tax` : 'Leave money for tax', d: T.totalC ? `It sits in savings with the rest, but it isn't yours to spend. Due ${T.parts.map(p => '31 October ' + (p.year + 1)).join(' and ')}, and it grows as you make profit.` : `Nothing to set aside yet on ${eur(T.profitC)} of ${T.shared ? '' : 'sole trader '}profit. This updates from Business as you sell.` });
  if (sp && (sp.savedC > 0 || sp.monthlyC > 0)) {
    const tg = potTarget(sp), left = C.monthsToFill(sp.savedC, tg, sp.monthlyC);
    steps.push({ t: 'Build a safety fund', done: tg > 0 && sp.savedC >= tg, a: btn(`mnPot('${sp.id}')`, 'Edit'), b: tg > 0 ? bar(sp.savedC, tg, 'Safety fund') : '',
      d: tg > 0 ? `${eur(sp.savedC)} of ${eur(tg)}, which is ${plural(m.safetyMonths, 'month')} of needs.${left ? ` Full by ${mLong(C.addMonths(mo, left))} at ${eur(sp.monthlyC)} a month.` : left === null ? ' No monthly amount set.' : ''}` : 'Add your needs to the plan to get a target.' });
  }
  const run = C.streak(m.trades, P.investC, today());
  steps.push({ t: P.investC ? `Invest ${eur(P.investC)} every month` : 'Invest every month', done: P.investC > 0 && I.monthC >= P.investC, a: btn('mnTrade()', 'Log purchase'), b: P.investC ? bar(I.monthC, P.investC, 'Invested this month') : '',
    d: P.investC ? `${eur(I.monthC)} logged in ${mon(mo)}.${run > 1 ? ` ${run} months in a row.` : ''}` : 'Set a monthly amount in the plan.' });
  m.pots.filter(p => p.kind !== 'safety').forEach(p => {
    const left = C.monthsToFill(p.savedC, p.targetC, p.monthlyC), by = left ? C.addMonths(mo, left) : '';
    steps.push({ t: 'Save for ' + p.name, done: p.targetC > 0 && p.savedC >= p.targetC, a: btn(`mnPot('${p.id}')`, 'Edit'), b: bar(p.savedC, p.targetC, p.name),
      d: `${eur(p.savedC)} of ${eur(p.targetC)}.${by ? ` Full by ${mLong(by)}${p.date && by > p.date.slice(0, 7) ? `, after your date of ${dLong(p.date)}` : ''}.` : left === null ? ' No monthly amount set.' : ''}` });
  });
  const shown = split(P).filter(x => x[1] > 0);
  return `<section class="card mn-plan" aria-label="Your plan">
    <div class="mn-head"><h3 class="mn-h">Your plan</h3><button class="btn btn-secondary btn-sm" onclick="mnPlan()">${icon('pencil')} Edit plan</button></div>
    <div class="mn-plan-grid">
      <ol class="mn-steps">${steps.map((s, i) => `<li class="${s.done ? 'done' : ''}"><span class="mn-n">${s.done ? icon('check') + '<span class="sr-only">Done</span>' : i + 1}</span><div class="mn-step"><div class="mn-step-t">${esc(s.t)}</div><div class="mn-step-d">${esc(s.d)}${s.w ? ` <strong class="mn-warn">${esc(s.w)}</strong>` : ''}</div>${s.b || ''}</div>${s.a || ''}</li>`).join('')}${movesHtml()}</ol>
      <div class="mn-month">
        <h4>Jobs for ${mon(mo)}</h4>${jobsHtml(mo, P, I)}
        <h4>Where a month goes</h4>
        ${shown.length ? `<div class="mn-split tall" aria-hidden="true">${shown.map(x => `<span style="flex:${x[1]};background:${x[2]}"></span>`).join('')}${P.leftC > 0 ? `<span class="rest" style="flex:${P.leftC}"></span>` : ''}</div>` : ''}
        <dl class="mn-sum"><div><dt>Money in</dt><dd>${eur(P.inC)}</dd></div>
          ${split(P).map(x => `<div><dt><span class="mn-key" style="background:${x[2]}"></span>${x[0]}</dt><dd>${eur(x[1])}</dd></div>`).join('')}
          <div class="tot"><dt>${P.leftC < 0 ? 'Short by' : '<span class="mn-key rest"></span>Not planned yet'}</dt><dd class="${P.leftC < 0 ? 'mn-warn' : ''}">${eur(Math.abs(P.leftC))}</dd></div></dl>
        ${P.leftC < 0 ? `<p class="mn-note">${P.inC ? 'The plan uses more than comes in.' : 'Add your money in to see what\'s left.'}</p>` : ''}
      </div>
    </div></section>`;
}
const WAYS = { order: ['Paid supplier', 'Money back from supplier'], sale: ['Buyer paid', 'Buyer paid'], refund: ['Refunded buyer'], cost: ['Business cost'], investOut: ['Paid back investor'], investIn: ['', 'Investor put in'], sweep: ['', 'Moved to savings'], tax: ['Paid tax'], buy: ['Bought'], sell: ['', 'Sold'] };
const accName = id => id ? (accById(id) || { name: 'a removed account' }).name : 'outside';
function moveText(x) { return x.way === 'move' ? `${x.from ? accName(x.from) : 'In from outside'} to ${x.to ? accName(x.to) : 'outside'}` : x.way === 'tax' ? `Paid ${x.year} tax` : x.way === 'sweep' ? 'Moved to savings' : x.way === 'order' ? 'Out for an order' : 'Moved'; }
function allMoves() {
  const m = store(), old = x => x.way === 'order' ? -x.amountC : x.amountC, inBal = x => !(x.fx || x.cx) || C.counted(m.snaps, x);
  const all = m.moves.map(x => ({ date: x.date, t: x.t || 0, text: moveText(x), label: x.note, c: x.way === 'move' ? (x.to ? x.amountC : -x.amountC) : x.way === 'tax' ? -x.amountC : old(x), both: x.way === 'move' && x.from && x.to, off: !inBal(x), act: x.fx || x.cx ? `<button class="mn-link" onclick="mnMoveRemove('${x.id}')">Remove</button>` : '' }))
    .concat(C.tradeMoves(m.trades).map(x => ({ date: x.date, t: x.t, text: WAYS[x.kind][x.amountC < 0 ? 0 : 1], label: x.label, c: x.amountC, off: !inBal(x), act: `<button class="mn-link" onclick="mnTrade('${esc(x.trade)}')">Open</button>` })))
    .concat((bizEvents() || []).map(x => ({ date: x.date, t: x.t, text: (WAYS[x.kind] || ['Moved', 'Moved'])[x.amountC < 0 ? 0 : 1] || 'Moved', label: x.label, c: x.amountC, off: !inBal(x), act: x.go ? `<button class="mn-link" onclick="bzOpenRef('${x.go[0]}','${esc(x.go[1])}')">Open</button>` : '' })))
    .sort((a, b) => a.date > b.date ? -1 : a.date < b.date ? 1 : b.t - a.t);
  return all;
}
function movesHtml() {
  const all = allMoves(); if (!all.length) return '';
  return `<li class="mn-moves"><details class="mn-more" data-k="moves"><summary>${plural(all.length, 'move')} between your accounts</summary><p class="mn-note">Each one is logged once, where it happened: payments on their business page, fund purchases under Investing, and the rest with Move money. Open one to change it.</p><div class="mn-scroll"><table class="mn-table"><tbody>${all.slice(0, 20).map(x => `<tr><td>${dShort(x.date)}</td><td>${esc(x.text)}${x.label ? `, ${esc(x.label)}` : ''}${x.off ? ' <span class="mn-dim">already in a balance you entered</span>' : ''}</td><td class="num">${x.both ? '' : x.c < 0 ? '−' : '+'}${eur2(Math.abs(x.c))}</td><td class="num">${x.act}</td></tr>`).join('')}</tbody></table></div>${all.length > 20 ? '<p class="mn-note">Showing the latest 20.</p>' : ''}</details></li>`;
}
function mnMoveRemove(id) {
  const m = store(), x = m.moves.find(y => y.id === id); if (!x) return;
  if (x.way === 'tax' && m.taxPaid) delete m.taxPaid[x.year];
  bin('moves', x); m.moves = m.moves.filter(y => y !== x); commit();
}
function mnUndoMove() { const x = store().moves.filter(y => y.fx || y.cx).pop(); if (x) mnMoveRemove(x.id); }
// Money from one account to another, or in from or out to the outside world. Opens on business to savings, the usual one.
function mnMove(from, to) {
  mnSettle(); const m = store(), s = mainSavings(), b = mainBusiness(), bb = b && latest(b);
  if (!m.accounts.some(latest)) { mnBalances(); return; }
  if (from === 'sweep') { from = b ? b.id : ''; to = s ? s.id : ''; }
  if (from === undefined && to === undefined) { from = b && bb && bb.amountC > 0 ? b.id : ''; to = s ? s.id : ''; if (!from && s) { from = s.id; to = (byKind('bank').find(a => a !== s) || {}).id || ''; } }
  const list = m.accounts.map(a => [a.id, a.name]).concat([['', 'Outside, spent or received']]);
  const start = from && latest(accById(from)), pre = from && b && from === b.id && start && start.amountC > 0 ? start.amountC : null;
  const paint = () => {
    const f = $('mnm-from').value, t = $('mnm-to').value, c = C.toCents(val('mnm-amt')), d = val('mnm-date');
    if (!c || !d || f === t) { $('mnm-say').innerHTML = f === t && c ? '<p class="mn-say">Pick two different places.</p>' : ''; return; }
    const r = C.transfer(f, t, c, isInv); sayBox('mnm-say', fxSay(r.fx, r.cx, d));
  };
  dialog('Move money', `<p class="mn-sub">Make the transfer in your bank's app first. This only updates your balances here. Supplier payments, buyers paying and fund purchases each have their own place, so log those there.</p>
    <div class="form-row">${field('mnm-from', 'From', `<select id="mnm-from">${options(list, from || '')}</select>`)}${field('mnm-to', 'To', `<select id="mnm-to">${options(list, to || '')}</select>`)}</div>
    <div class="form-row">${field('mnm-amt', 'Amount (€)', amt('mnm-amt', pre))}${field('mnm-date', 'Date', `<input type="date" id="mnm-date" value="${today()}" max="${today()}">`)}</div>
    ${field('mnm-note', 'Note', '<input type="text" id="mnm-note" maxlength="40" placeholder="Optional">')}<div id="mnm-say" aria-live="polite"></div>`, () => {
    const f = $('mnm-from').value, t = $('mnm-to').value, c = C.toCents(val('mnm-amt')), d = val('mnm-date');
    if (f === t) return err(f ? 'Pick two different accounts.' : 'Pick at least one of your accounts.', 'mnm-to');
    if (c <= 0) return err('Enter an amount above zero.', 'mnm-amt');
    if (!d || d > today()) return err('Pick a date that isn\'t in the future.', 'mnm-date');
    if (sayHad('mnm-say')) return; // already in the balances, so there's nothing to change
    logMove(Object.assign({ way: 'move', from: f, to: t, date: d, amountC: c, note: val('mnm-note') }, C.transfer(f, t, c, isInv)));
  }, { focus: '#mnm-amt', save: 'Save move' });
  ['mnm-from', 'mnm-to', 'mnm-amt', 'mnm-date'].forEach(k => { $(k).addEventListener('input', paint); $(k).addEventListener('change', paint); });
  _sayAgain = paint; paint();
}
const isInv = id => !!id && (accById(id) || {}).kind === 'invest';
function jobList(mo, P, I) {
  const m = store(), jobs = [], stale = m.accounts.filter(a => { const b = latest(a); return !b || b.date.slice(0, 7) !== mo; });
  jobs.push([!stale.length, stale.length && stale.length < m.accounts.length ? 'Update ' + stale.map(a => a.name).join(' and ') : 'Update balances', `mnBalances(${stale.length ? `'${stale[0].id}'` : ''})`]);
  const waiting = total('business');
  if (mainBusiness() && waiting > 0) jobs.push([false, `Move ${eur(waiting)} from ${mainBusiness().name} to savings`, "mnMove('sweep')"]);
  if (P.investC) jobs.push([I.monthC >= P.investC, I.monthC && I.monthC < P.investC ? `Invest ${eur(P.investC - I.monthC)} more` : `Invest ${eur(P.investC)}`, 'mnTrade()']);
  m.pots.filter(p => p.monthlyC > 0).forEach(p => jobs.push([p.lastAdd === mo || (potTarget(p) > 0 && p.savedC >= potTarget(p)), `Move ${eur(p.monthlyC)} to ${p.name}`, `mnPotAdd('${p.id}')`]));
  return jobs;
}
function jobsHtml(mo, P, I) {
  const jobs = jobList(mo, P, I);
  return `<ul class="mn-jobs">${jobs.map(([done, t, fn]) => done ? `<li class="done">${icon('check')}<span>${esc(t)}</span><span class="mn-dim">Done</span></li>` : `<li><button type="button" onclick="${fn}"><i class="mn-box"></i><span>${esc(t)}</span>${icon('chevron-right')}</button></li>`).join('')}</ul>`;
}

// ---------- investing ----------
function investHtml() {
  const m = store(), I = investStats(), ds = C.eightYearDates(I.H.lots, today()), y = today().slice(0, 4);
  const sold = I.H.sales.filter(s => s.date.slice(0, 4) === y), soldC = sold.reduce((a, s) => a + s.gainC, 0);
  const fig = (l, v, n) => `<div><dt>${l}</dt><dd>${v}</dd>${n ? `<small>${n}</small>` : ''}</div>`;
  return `<section class="card" aria-label="Investing">
    <div class="mn-head"><h3 class="mn-h">Investing</h3><button class="btn btn-primary btn-sm" onclick="mnTrade()">Log purchase</button></div><p class="mn-note">Logging a purchase takes it from the account you choose and adds it here, so you don't move it twice.</p>
    <dl class="mn-figs">
      ${fig('Put in', I.known ? eur(I.costC) : '<button class="mn-link" onclick="mnPrior()">Add amount</button>', 'Cost of what you hold')}
      ${fig('Worth now', eur(I.heldC), `${I.cashC ? `Plus ${eur(I.cashC)} in cash. ` : ''}${byKind('invest').some(a => { const b = latest(a); return b && b.auto; }) ? 'Your last figure, with purchases since added at cost' : `On ${dShort(I.asOf)}`}`)}
      ${fig('Gain', I.known ? `<span class="${I.gainC < 0 ? 'mn-warn' : 'mn-good'}">${I.gainC > 0 ? '+' : ''}${eur(I.gainC)}</span>` : 'Unknown', I.known && I.costC > I.laterC ? `${(I.gainC / (I.costC - I.laterC) * 100).toFixed(1).replace('-', '−')}% of what you put in` : '')}
      ${fig('Tax if you sold today', I.known ? eur(I.taxC) : 'Unknown', `Estimate, ${I.rate}% of the gain`)}
    </dl>
    <div class="mn-chart" id="mn-inv"></div>
    ${I.laterC ? `<p class="mn-note">You've bought or sold since your last balance, so the gain only covers up to ${dShort(I.asOf)}. <button class="mn-link" onclick="mnBalances('${(byKind('invest')[0] || {}).id}')">Update balance</button></p>` : ''}
    ${I.H.problems.length ? `<p class="mn-note"><strong class="mn-warn">${plural(I.H.problems.length, 'sale')} can't be matched to purchases.</strong> Add share counts, or import your full history.</p>` : ''}
    ${I.outside ? '<p class="mn-note">Some holdings have a non-EU ISIN. They can be taxed differently, so check those before using the tax figure.</p>' : ''}
    ${sold.length ? `<p class="mn-note">Sold in ${y}: ${eur(Math.abs(soldC))} ${soldC < 0 ? 'loss' : 'gain'}. Tax on gains is yours to declare, because the broker doesn't take Irish tax.</p>` : ''}
    ${ds.length ? `<details class="mn-more" data-k="eight"><summary>8-year tax dates, the first on ${dLong(ds[0].first)}</summary><p class="mn-note">Each purchase is taxed on its gain 8 years after you bought it, even if you keep it. That tax counts towards the bill when you sell.</p><table class="mn-table"><thead><tr><th>Year</th><th>First date</th><th class="num">Purchases</th><th class="num">Cost</th></tr></thead><tbody>${ds.map(g => `<tr><td>${g.year}</td><td>${dLong(g.first)}</td><td class="num">${g.count}</td><td class="num">${eur(g.costC)}</td></tr>`).join('')}</tbody></table></details>` : ''}
    ${m.trades.length ? `<details class="mn-more" data-k="trades"><summary>${plural(m.trades.length, 'purchase or sale', 'purchases and sales')} logged</summary><div class="mn-scroll"><table class="mn-table"><thead><tr><th>Date</th><th>Fund</th><th class="num">Shares</th><th class="num">Amount</th><th><span class="sr-only">Edit</span></th></tr></thead><tbody>${m.trades.slice().reverse().map(t => `<tr><td>${dLong(t.date)}</td><td>${esc(t.name)}${t.type === 'sell' ? ' <span class="mn-dim">sold</span>' : ''}</td><td class="num">${t.shares ? +t.shares.toFixed(4) : ''}</td><td class="num">${eur2(t.amountC)}</td><td class="num"><button class="mn-link" onclick="mnTrade('${t.id}')">Edit</button></td></tr>`).join('')}</tbody></table></div></details>` : ''}
    ${m.invest.priorCostC ? `<p class="mn-note">${eur(m.invest.priorCostC)} went in before you started logging, so its 8-year dates aren't shown. Importing your Trading 212 history adds them. <button class="mn-link" onclick="mnPrior()">Change amount</button></p>` : ''}
  </section>`;
}

// ---------- pots ----------
// Short line for the plan: what the savings earn in a year once DIRT is taken.
function earns() {
  const n = savingAccs().reduce((s, a) => { const b = latest(a); return s + (b && a.rate ? C.savingsInterest(b.amountC, a.rate).netC : 0); }, 0);
  return n ? ` Earns about ${eur(n)} a year after tax.` : '';
}
function interestHtml(a) {
  const b = latest(a); if (!b) return '';
  const t = a.rate, i = t && C.savingsInterest(b.amountC, t), many = savingAccs().length > 1 ? esc(a.name) + ': ' : '', over = t && t.limitC ? Math.max(0, b.amountC - t.limitC) : 0;
  if (!i) return `<div class="mn-int"><span>${many}Add your interest rate to see what your savings earn</span><button class="mn-link" onclick="mnRate('${a.id}')">Add rate</button></div>`;
  return `<div class="mn-int"><span>${many}<strong>${eur2(i.netC)} a year in interest</strong> after ${eur2(i.dirtC)} DIRT, at today's balance.<small>${over ? `${eur(t.limitC)} earns ${t.ratePct}% and the other ${eur(over)} earns ${t.aboveRatePct || 0}%. Your app may show this as one rate, about ${C.blendedRate(b.amountC, t)}%.` : `All of it earns ${t.ratePct}%.${t.limitC ? ` Anything over ${eur(t.limitC)} would earn ${t.aboveRatePct || 0}%.` : ''}`}</small></span><button class="mn-link" onclick="mnRate('${a.id}')">Change rate</button></div>`;
}
function potsHtml() {
  const m = store(), saving = savingAccs(), T = bizTax(), cy = cycle(T), used = cy.potsC, free = cy.freeC;
  return `<section class="card" aria-label="Pots">
    <div class="mn-head"><div><h3 class="mn-h">What your savings are for</h3><p class="mn-sub">${eur(cy.savingsC)} in savings. ${cy.taxC ? `${eur(cy.taxC)} is for tax. ` : ''}${used ? `${eur(used)} is in pots. ` : ''}${free < 0 ? `<strong class="mn-warn">That's ${eur(-free)} more than you have.</strong>` : `${eur(free)} is free for supplier orders.`}</p></div><button class="btn btn-secondary btn-sm" onclick="mnPot()">New pot</button></div>
    ${saving.map(interestHtml).join('')}
    <div class="mn-pots">${m.pots.map(p => { const tg = potTarget(p); return `<button type="button" class="mn-pot" onclick="mnPot('${p.id}')"><span class="mn-pot-n">${esc(p.name)}</span><span class="mn-pot-v">${eur(p.savedC)}</span><span class="mn-pot-d">${tg ? `of ${eur(tg)}` : 'Add your needs to set a target'}${p.monthlyC ? `, ${eur(p.monthlyC)} a month` : ''}</span>${tg ? bar(p.savedC, tg, p.name) : ''}</button>`; }).join('')}</div>
  </section>`;
}

// ---------- looking ahead ----------
function lookOpts() {
  const m = store(), I = investStats(), held = Math.max(0, I.heldC + I.laterC);
  return { startC: held, startCostC: I.known ? I.costC : held, monthlyC: m.look.monthlyC == null ? m.invest.monthlyC : m.look.monthlyC, ratePct: m.look.ratePct, years: m.look.years, exitPct: 35 };
}
function lookHtml() {
  const o = lookOpts(), r = (id, label, min, max, step, v) => `<div class="mn-range"><label for="${id}">${label}</label><output id="${id}-o" for="${id}"></output><input type="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${v}" oninput="mnLook()" onchange="mnLook(true)"></div>`;
  return `<section class="card" aria-label="Looking ahead">
    <h3 class="mn-h">If you keep going</h3>
    <p class="mn-sub">A sum, not a forecast. The growth rate is your own guess. Real markets move up and down, and you can end up with less than you put in.</p>
    <div class="mn-ranges">${r('mnl-m', 'Each month', 0, Math.max(1500, Math.ceil(o.monthlyC / 10000) * 100), 25, o.monthlyC / 100)}${r('mnl-r', 'Growth a year', -5, 10, 0.5, o.ratePct)}${r('mnl-y', 'Years', 1, 30, 1, o.years)}</div>
    <div id="mn-look-fig"></div><div class="mn-chart" id="mn-look"></div><p class="mn-note" id="mn-look-note"></p>
  </section>`;
}
function mnLook(keep) {
  const L = store().look; L.monthlyC = Math.round(+$('mnl-m').value * 100); L.ratePct = +$('mnl-r').value; L.years = +$('mnl-y').value;
  if (L.monthlyC === store().invest.monthlyC) delete L.monthlyC;
  drawLook(); if (keep) save();
}

// ---------- actual months ----------
function actualHtml() {
  const m = store(); if (!m.flows.length) return '';
  const A = C.averageMonth(m.flows, today()), P = C.planSummary(m), plan = P.needC + P.funC;
  return `<section class="card" aria-label="What actually happened">
    <h3 class="mn-h">What actually happened</h3>
    <p class="mn-sub">${A ? `You spent ${eur(A.outC)} a month on average over the last ${A.months === 1 ? 'finished month' : A.months + ' finished months'}.${plan ? ` Your plan says ${eur(plan)}.` : ''}` : 'An average appears once you have a finished month.'}</p>
    <div class="mn-scroll"><table class="mn-table"><thead><tr><th>Month</th><th class="num">In</th><th class="num">Spent</th><th class="num">To Trading 212</th><th class="num">Left</th></tr></thead><tbody>${m.flows.slice().reverse().slice(0, 12).map(x => `<tr><td>${mLong(x.m)}${x.m === thisMonth() ? ' <span class="mn-dim">so far</span>' : ''}</td><td class="num">${eur(x.inC)}</td><td class="num">${eur(x.outC)}</td><td class="num">${eur(x.invC)}</td><td class="num">${eur(x.inC - x.outC - x.invC)}</td></tr>`).join('')}</tbody></table></div>
  </section>`;
}

// ---------- rules ----------
const RULES = [
  { d: '2027-01-01', t: 'Tax on ETF gains drops from 38% to 35%', x: 'You work it out and declare it yourself. The 8-year rule stays.', s: 'KPMG', u: 'https://kpmg.com/ie/en/insights/tax/finance-bill-2026/investment-funds-life-assurance.html' },
  { d: '2027-07-01', t: 'The new Investment Account is due to open', x: 'For Irish residents aged 18 or over. Up to €12,000 a year in, no tax on the first €50,000 of value, then 1% a year on the part above. No 8-year rule inside it. ETFs you already own can\'t be moved in without selling them first.', s: 'etf.ie', u: 'https://etf.ie/investment-account/' },
  { d: '2027-10-31', t: 'Tax return and payment for 2026', x: 'Form 11 covers your sole trader profit. ETF sales and 8-year tax are due by 31 October of the year after they happen. Savings interest goes on the return too, as the amount before DIRT.', s: 'etf.ie', u: 'https://etf.ie/blog/8-year-deemed-disposal/' },
];
function rulesHtml() {
  return `<section class="card" aria-label="Dates and rules"><h3 class="mn-h">Dates that affect this plan</h3>
    <ul class="mn-rules">${RULES.map(r => `<li class="${r.d < today() ? 'past' : ''}"><time datetime="${r.d}">${dLong(r.d)}</time><div><strong>${r.t}</strong><p>${r.x} <a href="${r.u}" target="_blank" rel="noopener">${r.s}</a></p></div></li>`).join('')}</ul>
    <p class="mn-note">Checked on 18 December 2026, when the bill behind the first two dates was still going through the Seanad and not yet signed. This page does sums with your figures. It isn't financial or tax advice.</p></section>`;
}
function binHtml() {
  const t = store().trash; if (!t.length) return '';
  return `<details class="mn-more mn-bin" data-k="bin"><summary>Recently deleted</summary><table class="mn-table"><tbody>${t.map((x, i) => `<tr><td>${esc(x.kind === 'moves' ? moveText(x.item) : x.item.name)}</td><td>${x.kind === 'trades' || x.kind === 'moves' ? eur2(x.item.amountC) + ', ' + dLong(x.item.date) : x.kind === 'pots' ? 'Pot' : 'Account'}</td><td class="num"><button class="mn-link" onclick="mnRestore(${i})">Restore</button></td></tr>`).join('')}</tbody></table></details>`;
}
function mnRestore(i) {
  const m = store(), x = m.trash.splice(i, 1)[0]; if (!x) return;
  m[x.kind].push(x.item); if (x.kind === 'trades') sortTrades(m);
  if (x.kind === 'moves' && x.item.way === 'tax') m.taxPaid = Object.assign({}, m.taxPaid, { [x.item.year]: true });
  commit();
}
function sortTrades(m) { m.trades.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0); }

// ---------- charts ----------
function nice(max) { if (max <= 0) return 100; const p = Math.pow(10, Math.floor(Math.log10(max))); return [1, 1.2, 1.6, 2, 2.4, 3, 4, 5, 6, 8, 10].map(k => k * p).find(v => v >= max - 1e-6); }
const axis = c => { const v = c / 100; return Math.abs(v) >= 10000 ? '€' + +(v / 1000).toFixed(1) + 'k' : '€' + Math.round(v).toLocaleString('en-IE'); };
function grid(top, y, L, W, R) { return [0, .5, 1].map(k => `<line x1="${L}" x2="${W - R}" y1="${y(top * k)}" y2="${y(top * k)}" class="g"/><text x="${L - 8}" y="${y(top * k) + 4}" text-anchor="end">${axis(top * k)}</text>`).join(''); }
// Line chart with a crosshair readout. series: [{name, colour, pts:[cents]}], labels: one per point.
function lineChart(el, labels, series, o) {
  const W = el.clientWidth, H = o.h, L = 60, R = 8, T = 12, B = 26, n = labels.length; if (W < 80) return;
  const top = nice(Math.max(...series.flatMap(s => s.pts))), x = i => L + i / Math.max(1, n - 1) * (W - L - R), y = v => H - B - v / top * (H - T - B);
  const path = p => p.map((v, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1)).join(''), every = Math.ceil(n / Math.max(2, Math.floor((W - L) / 64)));
  el.innerHTML = `<svg width="${W}" height="${H}" role="img" aria-label="${esc(o.label)}" tabindex="0">${grid(top, y, L, W, R)}
    ${labels.map((l, i) => (n - 1 - i) % every === 0 ? `<text x="${x(i)}" y="${H - 6}" text-anchor="${i === n - 1 ? 'end' : i ? 'middle' : 'start'}">${esc(l)}</text>` : '').join('')}
    ${o.wash ? `<path d="${path(series[0].pts)}L${x(n - 1)} ${H - B}L${x(0)} ${H - B}Z" fill="${series[0].colour}" opacity=".1"/>` : ''}
    <line class="cross" y1="${T}" y2="${H - B}" style="display:none"/>
    ${series.map(s => `<path d="${path(s.pts)}" fill="none" stroke="${s.colour}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${x(n - 1)}" cy="${y(s.pts[n - 1])}" r="4" fill="${s.colour}" stroke="#fff" stroke-width="2"/>`).join('')}
  </svg><div class="mn-tip" hidden></div>`;
  const svg = el.firstElementChild, tip = el.lastElementChild, cross = svg.querySelector('.cross'); let at = n - 1;
  const show = i => { at = Math.max(0, Math.min(n - 1, i)); cross.style.display = ''; cross.setAttribute('x1', x(at)); cross.setAttribute('x2', x(at)); fillTip(tip, (o.tip || labels)[at], series.map(s => [s.name, eur(s.pts[at]), s.colour])); placeTip(tip, x(at), W); };
  const hide = () => { tip.hidden = true; cross.style.display = 'none'; };
  svg.onpointermove = e => show(Math.round((e.clientX - svg.getBoundingClientRect().left - L) / (W - L - R) * (n - 1)));
  svg.onpointerleave = hide; svg.onblur = hide; svg.onfocus = () => { if (svg.matches(':focus-visible')) show(at); };
  svg.onkeydown = e => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); show(at + d); } };
}
function fillTip(tip, head, rows) {
  tip.textContent = ''; const h = document.createElement('div'); h.className = 'h'; h.textContent = head; tip.appendChild(h);
  rows.forEach(([n, v, c]) => { const r = document.createElement('div'), k = document.createElement('i'), b = document.createElement('b'), s = document.createElement('span'); k.style.background = c; b.textContent = v; s.textContent = n; r.append(k, b, s); tip.appendChild(r); });
}
function placeTip(tip, x, W) { tip.hidden = false; const w = tip.offsetWidth; tip.style.left = Math.max(0, Math.min(W - w, x + 14 + w > W ? x - w - 14 : x + 14)) + 'px'; }

function drawHistory() {
  const el = $('mn-hist'); if (!el) return;
  const h = C.history(store().snaps, personal().map(a => a.id), today(), 24);
  if (h.length < 2) { el.innerHTML = '<p class="mn-note">A chart of your total starts here once you have balances in two different months.</p>'; return; }
  lineChart(el, h.map(x => mShort(x.month)), [{ name: 'Your own money', colour: COL.blue, pts: h.map(x => Math.max(0, x.totalC)) }], { h: 180, wash: true, label: 'Your own money at each month end', tip: h.map(x => x.month === thisMonth() ? 'Today' : 'End of ' + mLong(x.month)) });
}
function drawInvest() {
  const el = $('mn-inv'); if (!el) return;
  const m = store(), goal = m.invest.monthlyC, W = el.clientWidth, H = 180, L = 60, R = 8, T = 24, B = 26; if (W < 80) return;
  if (!m.trades.some(t => t.type !== 'sell')) { el.innerHTML = '<p class="mn-note">No purchases logged yet. Log each one by hand, or export your history from Trading 212 and import the file.</p>'; return; }
  const ms = Array.from({ length: 12 }, (_, i) => C.addMonths(thisMonth(), i - 11)), v = ms.map(x => C.investedIn(m.trades, x)), top = nice(Math.max(goal, ...v));
  const slot = (W - L - R) / 12, bw = Math.min(24, slot - 6), y = c => H - B - c / top * (H - T - B);
  const one = (x, i) => {
    const X = L + slot * i + (slot - bw) / 2, h = H - B - y(v[i]), r = Math.min(4, h);
    return `<g class="b" tabindex="0" role="img" aria-label="${mLong(x)}, ${eur(v[i])}" data-i="${i}"><rect x="${L + slot * i}" y="${T}" width="${slot}" height="${H - T - B}" fill="transparent"/>${h > 0 ? `<path d="M${X} ${H - B}v${r - h}q0 ${-r} ${r} ${-r}h${bw - 2 * r}q${r} 0 ${r} ${r}v${h - r}z" fill="${COL.green}"/>` : ''}</g>${W > 560 || i % 2 ? `<text x="${L + slot * (i + .5)}" y="${H - 6}" text-anchor="middle">${W > 760 ? mShort(x) : mon(x).slice(0, 3)}</text>` : ''}`;
  };
  el.innerHTML = `<div class="mn-cap">Invested each month</div><svg width="${W}" height="${H}" role="group" aria-label="Invested each month">${grid(top, y, L, W, R)}${ms.map(one).join('')}
    ${goal ? `<line x1="${L}" x2="${W - R}" y1="${y(goal)}" y2="${y(goal)}" class="goal"/><text x="${L + 4}" y="${y(goal) - 6}" class="goal-t">Plan ${eur(goal)}</text>` : ''}</svg><div class="mn-tip" hidden></div>`;
  const tip = el.lastElementChild, hide = () => { tip.hidden = true; };
  el.querySelectorAll('.b').forEach(g => {
    const i = +g.dataset.i, show = () => { fillTip(tip, mLong(ms[i]), [['Invested', eur(v[i]), COL.green]].concat(goal ? [['Plan', eur(goal), COL.grey]] : [])); placeTip(tip, L + slot * (i + .5), W); };
    g.onpointerenter = show; g.onpointerleave = hide; g.onblur = hide; g.onfocus = () => { if (g.matches(':focus-visible')) show(); };
  });
}
function drawLook() {
  const el = $('mn-look'); if (!el) return;
  const o = lookOpts(), p = C.project(o), end = p.rows[p.rows.length - 1], y0 = thisYear();
  $('mnl-m-o').textContent = eur(o.monthlyC); $('mnl-r-o').textContent = String(o.ratePct).replace('-', '−') + '%'; $('mnl-y-o').textContent = o.years;
  const S = [['Put in', 'putC', COL.grey], ['Ordinary account, after tax', 'ordinaryC', COL.blue]]; if (!p.overLimit) S.push(['Investment Account, after tax', 'accountC', COL.green]);
  $('mn-look-fig').innerHTML = `<dl class="mn-figs three">${S.map(s => `<div><dt><span class="mn-key line" style="background:${s[2]}"></span>${s[0]}</dt><dd>${eur(end[s[1]])}</dd><small>by ${y0 + o.years}</small></div>`).join('')}</dl>`;
  lineChart(el, p.rows.map(r => String(y0 + r.year)), S.map(s => ({ name: s[0], colour: s[2], pts: p.rows.map(r => r[s[1]]) })), { h: 220, label: `What ${eur(o.monthlyC)} a month could add up to over ${plural(o.years, 'year')}` });
  $('mn-look-note').textContent = `The ordinary account pays 35% on gains every 8 years and when you sell. The Investment Account line treats new money as if that account were already open, paying 1% a year on value above €50,000 whether it grew or not${o.startC ? '. What you already hold stays in the ordinary account in both' : ''}. Fees and inflation are left out.${p.overLimit ? ' The Investment Account is hidden because this is more than its €12,000 a year limit.' : ''}`;
}

// ---------- dialogs ----------
let _onSave = null, _onDelete = null, _back = null;
function dialog(title, body, onSave, o) {
  o = o || {}; let ov = $('mn-modal');
  if (!ov) {
    ov = document.createElement('div'); ov.className = 'modal-overlay'; ov.id = 'mn-modal';
    ov.innerHTML = '<form class="modal" role="dialog" aria-modal="true" aria-labelledby="mn-modal-t" novalidate></form>'; document.body.appendChild(ov);
    ov.addEventListener('mousedown', e => { if (e.target === ov) mnClose(); });
    ov.addEventListener('keydown', e => {
      if (e.key === 'Escape') { e.stopPropagation(); mnClose(); }
      if (e.key === 'Tab') { const f = [...ov.querySelectorAll('button,input,select,a')].filter(x => x.offsetParent), a = f[0], z = f[f.length - 1]; if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); } }
    });
    ov.firstElementChild.addEventListener('submit', e => { e.preventDefault(); if (_onSave && _onSave() !== false) { mnClose(); commit(); } });
  }
  if (!ov.classList.contains('open')) _back = document.activeElement;
  _onSave = onSave; _onDelete = o.onDelete || null;
  ov.firstElementChild.innerHTML = `<h3 id="mn-modal-t">${esc(title)}</h3>${body}<p class="mn-err" id="mn-err" role="alert"></p><div class="form-actions">${o.onDelete ? '<button type="button" class="btn btn-danger btn-sm" style="margin-right:auto" onclick="mnDelete()">Delete</button>' : ''}<button type="button" class="btn btn-secondary" onclick="mnClose()">Cancel</button><button type="submit" class="btn btn-primary">${esc(o.save || 'Save')}</button></div>`;
  ov.classList.add('open'); ov.firstElementChild.scrollTop = 0;
  const f = ov.querySelector(o.focus || 'input,select'); if (f) f.focus();
}
function mnClose() { const ov = $('mn-modal'); if (ov) ov.classList.remove('open'); if (_back && _back.isConnected) _back.focus(); }
function mnDelete() { if (_onDelete) { _onDelete(); mnClose(); commit(); } }
function err(t, id) { $('mn-err').textContent = t; if (id && $(id)) $(id).focus(); return false; }
const field = (id, label, input, hint) => `<div class="form-group"><label for="${id}">${label}</label>${input}${hint ? `<small class="mn-hint">${hint}</small>` : ''}</div>`;
const amt = (id, c, ph) => `<input type="number" id="${id}" step="0.01" min="0" inputmode="decimal" value="${c == null ? '' : c / 100}" placeholder="${ph || '0.00'}">`;
const val = id => $(id).value.trim();

function setBalance(accId, date, amountC, cashC) {
  const m = store(), s = { id: uid(), accId, date, amountC, t: Date.now() }; if (cashC) s.cashC = cashC;
  m.snaps = m.snaps.filter(x => !(x.accId === accId && x.date === date)); m.snaps.push(s);
}
function mnBalances(focusId) {
  const m = store(), f2 = c => (c / 100).toFixed(2);
  const row = a => { const b = latest(a), inv = a.kind === 'invest';
    return `<div class="form-row${inv ? '' : ' one'}">${field('mnb-' + a.id, esc(a.name) + ' (€)', `<input type="number" id="mnb-${a.id}" step="0.01" inputmode="decimal" placeholder="${b ? f2(b.amountC) : '0.00'}">`, b ? 'Last entered ' + dLong(b.date) : 'No balance yet')}${inv ? field('mnc-' + a.id, 'Of which cash (€)', amt('mnc-' + a.id, null, b && b.cashC ? f2(b.cashC) : ''), 'Not invested yet') : ''}</div>`; };
  dialog('Update balances', `<p class="mn-sub">Copy the figures from each app. Leave a box empty to skip that account.</p>${m.accounts.map(row).join('')}${field('mnb-date', 'Date', `<input type="date" id="mnb-date" value="${today()}" max="${today()}">`)}
    <button type="button" class="mn-link" onclick="mnAccounts()">Rename or add accounts</button>`, () => {
    const d = val('mnb-date'); if (!d || d > today()) return err('Pick a date that isn\'t in the future.', 'mnb-date');
    const rows = m.accounts.filter(a => val('mnb-' + a.id) !== ''); if (!rows.length) return err('Enter at least one balance.', 'mnb-' + m.accounts[0].id);
    for (const a of rows) if (a.kind === 'invest' && C.toCents(val('mnc-' + a.id)) > C.toCents(val('mnb-' + a.id))) return err('Cash can\'t be more than the account total.', 'mnc-' + a.id);
    rows.forEach(a => setBalance(a.id, d, C.toCents(val('mnb-' + a.id)), a.kind === 'invest' ? C.toCents(val('mnc-' + a.id)) : 0));
  }, { focus: focusId ? '#mnb-' + focusId : 'input' });
}
const options = (list, sel) => list.map(k => `<option value="${k[0]}"${String(k[0]) === String(sel) ? ' selected' : ''}>${k[1]}</option>`).join('');
const removeBtn = t => `<button type="button" class="mn-x" aria-label="${t}" onclick="this.parentNode.remove()">${icon('x')}</button>`;
function mnAccounts() {
  const m = store(), row = a => `<div class="mn-line" data-id="${a.id}"><input type="text" aria-label="Account name" value="${esc(a.name)}" maxlength="40"><select aria-label="Type">${options([['savings', 'Savings'], ['bank', 'Spending or current'], ['invest', 'Investments'], ['business', 'Business']], a.savings ? 'savings' : a.kind)}</select>${removeBtn('Remove account')}</div>`;
  window._mnAccRow = () => { const l = $('mna-list'); l.insertAdjacentHTML('beforeend', row({ id: uid(), name: '', kind: 'bank' })); l.lastElementChild.querySelector('input').focus(); };
  dialog('Accounts', `<div id="mna-list">${m.accounts.map(row).join('')}</div><button type="button" class="btn btn-secondary btn-sm" onclick="_mnAccRow()">Add account</button><p class="mn-note">If you remove an account its balances are kept, and you can bring it back from Recently deleted.</p>`, () => {
    const rows = [...document.querySelectorAll('#mna-list .mn-line')].map(r => {
      const k = r.querySelector('select').value, a = Object.assign({}, m.accounts.find(x => x.id === r.dataset.id), { id: r.dataset.id, name: r.querySelector('input').value.trim(), kind: k === 'savings' ? 'bank' : k });
      if (k === 'savings') a.savings = true; else { delete a.savings; delete a.rate; }
      return a;
    });
    if (!rows.length || rows.some(r => !r.name)) return err('Every account needs a name.');
    m.accounts.filter(a => !rows.some(r => r.id === a.id)).forEach(a => bin('accounts', a)); m.accounts = rows;
  });
}
const planOf = t => { const p = t && REVOLUT.plans.find(x => x[2].ratePct === t.ratePct && (x[2].limitC || 0) === (t.limitC || 0) && (x[2].aboveRatePct || 0) === (t.aboveRatePct || 0)); return p ? p[0] : ''; };
function mnRatePlan(key) {
  const p = REVOLUT.plans.find(x => x[0] === key), t = p ? p[2] : {};
  $('mni-r').value = t.ratePct || ''; $('mni-l').value = t.limitC ? t.limitC / 100 : ''; $('mni-a').value = t.aboveRatePct || '';
  if (!p) $('mni-r').focus();
}
function mnRate(id) {
  const m = store(), a = m.accounts.find(x => x.id === id), t = a.rate || {}, pct = (i, v) => `<input type="number" id="${i}" step="0.01" min="0" max="20" inputmode="decimal" value="${v == null ? '' : v}" placeholder="%">`;
  dialog('Interest on ' + a.name, `<p class="mn-sub">Pick your Revolut plan, or type the yearly rate (AER) from your bank's app.</p>
    ${field('mni-plan', 'Revolut plan', `<select id="mni-plan" onchange="mnRatePlan(this.value)">${options(REVOLUT.plans.map(p => [p[0], p[1]]).concat([['', 'Another rate']]), planOf(a.rate))}</select>`, `From Revolut's <a href="${REVOLUT.url}" target="_blank" rel="noopener">rate sheet</a>, updated ${dLong(REVOLUT.asOf)}. Joint and Kids & Teens savings have different rates`)}
    ${field('mni-r', 'Interest rate (% a year)', pct('mni-r', t.ratePct))}
    <div class="form-row">${field('mni-l', 'Only on the first (€)', amt('mni-l', t.limitC || null, ' '), 'Leave blank if one rate covers it all')}${field('mni-a', 'Rate above that (%)', pct('mni-a', t.limitC ? t.aboveRatePct : null))}</div>
    <p class="mn-note">The bank takes 33% DIRT before paying you. The interest still goes on your tax return, as the amount before DIRT, and PRSI can apply to it. <a href="https://www.revenue.ie/en/additional-incomes/dirt/how-do-you-declare-deposit-interest.aspx" target="_blank" rel="noopener">Revenue</a></p>
    <p class="mn-note">This is for a savings account. A Revolut Flexible Cash Fund is an investment and is taxed differently.</p>`, () => {
    if (val('mni-r') === '') { delete a.rate; return; }
    const r = +val('mni-r'), l = C.toCents(val('mni-l')), x = +val('mni-a') || 0;
    if (!(r >= 0 && r <= 20)) return err('Enter a rate between 0 and 20.', 'mni-r');
    if (l < 0) return err('The limit can\'t be below zero.', 'mni-l');
    if (!(x >= 0 && x <= 20)) return err('Enter a rate between 0 and 20.', 'mni-a');
    a.rate = l ? { ratePct: r, limitC: l, aboveRatePct: x } : { ratePct: r };
  });
}
function mnPlan() {
  const m = store(), A = C.averageMonth(m.flows, today());
  const row = l => `<div class="mn-line three" data-id="${l.id}"><input type="text" aria-label="Name" value="${esc(l.name)}" placeholder="Name" maxlength="40"><input type="number" aria-label="Amount in euro" step="0.01" min="0" inputmode="decimal" value="${l.amountC ? l.amountC / 100 : ''}" placeholder="€"><select aria-label="How often">${options([['month', 'a month'], ['week', 'a week'], ['year', 'a year']], l.every || 'month')}</select>${removeBtn('Remove line')}</div>`;
  window._mnLine = k => { const g = document.querySelector(`.mn-lines[data-kind="${k}"]`); g.insertAdjacentHTML('beforeend', row({ id: uid(), name: '' })); g.lastElementChild.querySelector('input').focus(); };
  const group = (k, t, h) => { const own = m.lines.filter(l => l.kind === k); return `<fieldset class="mn-group"><legend>${t}</legend><small class="mn-hint">${h}</small><div class="mn-lines" data-kind="${k}">${(own.length ? own : [{ id: uid(), name: '' }]).map(row).join('')}</div><button type="button" class="mn-link" onclick="_mnLine('${k}')">Add a line</button></fieldset>`; };
  dialog('Edit plan', `${A ? `<p class="mn-sub">From your statements: ${eur(A.inC)} in and ${eur(A.outC)} spent in an average month.</p>` : ''}
    <fieldset class="mn-group"><legend>Savings and supplier orders</legend><div class="form-row">${field('mnp-keep', 'Keep in savings, about (€)', amt('mnp-keep', m.cycle.targetC || null))}<div></div></div>
      <div class="form-row">${field('mnp-omin', 'Usual order, from (€)', amt('mnp-omin', m.cycle.orderMinC || null))}${field('mnp-omax', 'Up to (€)', amt('mnp-omax', m.cycle.orderMaxC || null))}</div></fieldset>
    ${group('in', 'Money in', 'Pay you take from the business, a job, allowance')}${group('need', 'Needs', 'What you have to pay. This sets the safety fund target')}${group('fun', 'Everything else', 'Going out, clothes, subscriptions')}
    <div class="form-row">${field('mnp-inv', 'Invest each month (€)', amt('mnp-inv', m.invest.monthlyC || null))}${field('mnp-safe', 'Safety fund covers', `<select id="mnp-safe">${options([1, 2, 3, 4, 5, 6, 9, 12].map(n => [n, plural(n, 'month') + ' of needs']), m.safetyMonths)}</select>`, 'The <a href="https://ccpc.ie/consumers/money/jargon-buster" target="_blank" rel="noopener">CCPC</a> suggests three to six')}</div>`, () => {
    const lines = [];
    for (const r of document.querySelectorAll('.mn-lines .mn-line')) {
      const [n, a] = r.querySelectorAll('input'), c = C.toCents(a.value), name = n.value.trim();
      if (!name && !c) continue;
      if (!name || c <= 0) { (name ? a : n).focus(); return err('Each line needs a name and an amount above zero.'); }
      lines.push({ id: r.dataset.id, kind: r.parentNode.dataset.kind, name, amountC: c, every: r.querySelector('select').value });
    }
    const inv = C.toCents(val('mnp-inv')); if (inv < 0) return err('Investing can\'t be below zero.', 'mnp-inv');
    const cy = { targetC: C.toCents(val('mnp-keep')), orderMinC: C.toCents(val('mnp-omin')), orderMaxC: C.toCents(val('mnp-omax')) };
    if (Object.values(cy).some(v => v < 0)) return err('Amounts can\'t be below zero.', 'mnp-keep');
    if (cy.orderMaxC && cy.orderMinC > cy.orderMaxC) return err('The smaller order should come first.', 'mnp-omin');
    m.cycle = cy; m.lines = lines; m.invest.monthlyC = inv; m.safetyMonths = +val('mnp-safe');
  });
}
const invAcc = () => byKind('invest')[0];
// Where the money for a purchase comes from, or where a sale's money goes.
function tradeSources() {
  const inv = invAcc(), list = byKind('bank').map(a => [a.id, a.name]);
  return (inv ? [[inv.id, `Cash already in ${inv.name}`]] : []).concat(list, [['', 'Don\'t change any balance']]);
}
function mnTrade(id) {
  const m = store(), t = id ? m.trades.find(x => x.id === id) : null, last = m.trades[m.trades.length - 1], names = [...new Set(m.trades.map(x => x.name))], inv = invAcc();
  const left = Math.max(0, m.invest.monthlyC - C.investedIn(m.trades, thisMonth()));
  const src = t ? (t.mv ? t.mv.from : '') : (m.invest.from !== undefined && (m.invest.from === '' || accById(m.invest.from)) ? m.invest.from : (mainSavings() || {}).id || '');
  const paint = () => {
    const sell = val('mnt-type') === 'sell', from = $('mnt-from').value, c = C.toCents(val('mnt-amt')), d = val('mnt-date');
    $('mnt-from-l').textContent = sell ? 'Money from the sale goes to' : 'Paid from';
    if (inv) $('mnt-from').options[0].textContent = sell ? `Stays as cash in ${inv.name}` : `Cash already in ${inv.name}`;
    if (t && t.mv && from === t.mv.from && (t.type === 'sell') === sell) { $('mnt-say').innerHTML = '<p class="mn-say">Balances follow any change you make here.</p>'; return; }
    if (!inv || !from || c <= 0 || !d) { $('mnt-say').innerHTML = !inv && from ? `<p class="mn-say">Add an investment account in Rename or add accounts first.</p>` : ''; return; }
    const r = C.tradeMoves([{ id: 'x', type: sell ? 'sell' : 'buy', date: d, amountC: c, mv: { from, to: inv.id } }])[0];
    sayBox('mnt-say', fxSay(r.fx, r.cx, d));
  };
  dialog(t ? 'Edit entry' : 'Log purchase', `<div class="form-row">${field('mnt-type', 'Type', `<select id="mnt-type">${options([['buy', 'Bought'], ['sell', 'Sold']], t ? t.type : 'buy')}</select>`)}${field('mnt-date', 'Date', `<input type="date" id="mnt-date" max="${today()}" value="${t ? t.date : today()}">`)}</div>
    ${field('mnt-name', 'Fund', `<input type="text" id="mnt-name" list="mnt-names" maxlength="80" value="${esc(t ? t.name : last ? last.name : '')}" placeholder="Name or ticker"><datalist id="mnt-names">${names.map(n => `<option value="${esc(n)}">`).join('')}</datalist>`)}
    <div class="form-row">${field('mnt-amt', 'Amount (€)', amt('mnt-amt', t ? t.amountC : left || null))}${field('mnt-sh', 'Shares', `<input type="number" id="mnt-sh" step="any" min="0" inputmode="decimal" value="${t && t.shares || ''}" placeholder="Optional">`, 'Used to work out gains if you sell')}</div>
    <div class="form-group"><label for="mnt-from" id="mnt-from-l">Paid from</label><select id="mnt-from">${options(tradeSources(), src)}</select><div id="mnt-say" aria-live="polite"></div></div>`, () => {
    const c = C.toCents(val('mnt-amt')), d = val('mnt-date'), name = val('mnt-name'), from = $('mnt-from').value, type = val('mnt-type');
    if (!d || d > today()) return err('Pick a date that isn\'t in the future.', 'mnt-date');
    if (!name) return err('Enter the fund name.', 'mnt-name');
    if (c <= 0) return err('Enter an amount above zero.', 'mnt-amt');
    const rec = Object.assign({}, t || { id: uid() }, { type, date: d, name, amountC: c, shares: Number(val('mnt-sh')) || 0 });
    if (!t || t.name !== name) { const same = m.trades.find(x => x.name === name && x.isin); if (same) rec.isin = same.isin; else delete rec.isin; }
    const kept = t && t.mv && t.mv.from === from && (t.type === 'sell') === (type === 'sell'); // same source: the balances already have it, and follow edits
    if (!kept) { delete rec.mv; if (from && inv && !sayHad('mnt-say')) rec.mv = { from, to: inv.id, t: Date.now() }; }
    if (type === 'buy') m.invest.from = from;
    m.trades = m.trades.filter(x => x.id !== rec.id).concat(rec); sortTrades(m);
  }, { focus: t || last ? '#mnt-amt' : '#mnt-name', onDelete: t ? () => { bin('trades', t); m.trades = m.trades.filter(x => x.id !== t.id); } : null });
  ['mnt-type', 'mnt-from', 'mnt-amt', 'mnt-date'].forEach(k => { $(k).addEventListener('input', paint); $(k).addEventListener('change', paint); });
  _sayAgain = paint; paint();
}
function mnPrior() {
  const m = store();
  dialog('Put in before logging', field('mnr', 'Amount already invested (€)', amt('mnr', m.invest.priorCostC), 'Only what went in before the purchases logged here. Leave it blank if you don\'t know'), () => {
    const c = C.toCents(val('mnr')); if (c < 0) return err('This can\'t be below zero.', 'mnr'); m.invest.priorCostC = val('mnr') === '' ? null : c;
  });
}
function mnPot(id) {
  const m = store(), p = id ? m.pots.find(x => x.id === id) : null, safe = p && p.kind === 'safety';
  const saved = field('mno-saved', 'Saved so far (€)', amt('mno-saved', p ? p.savedC : null)), month = field('mno-month', 'Add each month (€)', amt('mno-month', p && p.monthlyC || null));
  dialog(p ? p.name : 'New pot', safe
    ? `<p class="mn-sub">The target is ${eur(potTarget(p))}, ${plural(m.safetyMonths, 'month')} of your needs. Change either one in Edit plan.</p><div class="form-row">${saved}${month}</div>`
    : `${field('mno-name', 'Saving for', `<input type="text" id="mno-name" maxlength="40" value="${esc(p ? p.name : '')}" placeholder="e.g. summer trip">`)}<div class="form-row">${field('mno-target', 'Target (€)', amt('mno-target', p ? p.targetC : null))}${saved}</div><div class="form-row">${month}${field('mno-date', 'Needed by', `<input type="date" id="mno-date" value="${p && p.date || ''}">`, 'Optional')}</div>`, () => {
    const r = { savedC: C.toCents(val('mno-saved')), monthlyC: C.toCents(val('mno-month')) };
    if (!safe) { r.name = val('mno-name'); r.targetC = C.toCents(val('mno-target')); r.date = val('mno-date'); if (!r.name) return err('Give the pot a name.', 'mno-name'); if (r.targetC <= 0) return err('Enter a target above zero.', 'mno-target'); }
    if (r.savedC < 0 || r.monthlyC < 0) return err('Amounts can\'t be below zero.');
    if (p) Object.assign(p, r); else m.pots.push(Object.assign({ id: uid(), kind: 'goal' }, r));
  }, { onDelete: p && !safe ? () => { bin('pots', p); m.pots = m.pots.filter(x => x.id !== p.id); } : null });
}
function mnPotAdd(id) { const p = store().pots.find(x => x.id === id); if (!p) return; p.savedC = (p.savedC || 0) + p.monthlyC; p.lastAdd = thisMonth(); commit(); }

// ---------- import ----------
// Pairs each statement balance with the right account, so a current account figure never lands on savings.
function closings(r) {
  const b = byKind('bank');
  return [[b.find(a => a.savings), r.savings], [b.find(a => !a.savings), r.closing]].filter(x => x[0] && x[1]);
}
let _imp = null;
function mnImport() {
  _imp = null;
  dialog('Import a file', `<p class="mn-sub">Choose a CSV file: an account statement from Revolut (for what you spend), or your history export from Trading 212. It's read on this device. Only monthly totals and fund purchases are saved, never your individual payments.</p>
    ${field('mni-file', 'CSV file', '<input type="file" id="mni-file" accept=".csv,text/csv" onchange="mnRead()">')}${field('mni-own', 'Your business account\'s name on the statement', `<input type="text" id="mni-own" maxlength="60" value="${esc(store().bizName || '')}" placeholder="Optional" onchange="mnRead()">`, 'For Revolut files. Moves to and from it won\'t count as income or spending')}<div id="mni-out" aria-live="polite"></div>`, () => {
    if (!_imp) return err('Choose a file first.', 'mni-file');
    const m = store();
    if (_imp.kind === 'revolut') {
      m.bizName = val('mni-own');
      m.flows = C.mergeMonths(m.flows, _imp.r.months);
      closings(_imp.r).forEach(([a, b]) => { const k = $('mni-bal-' + a.id); if (k && k.checked) setBalance(a.id, b.date, b.amountC, 0); });
    } else {
      m.trades = C.mergeTrades(m.trades, _imp.r.trades, uid).list;
      const k = $('mni-all'); if (k && k.checked) m.invest.priorCostC = null;
    }
  }, { save: 'Import' });
}
async function mnRead() {
  const f = $('mni-file').files[0], out = $('mni-out'); _imp = null; $('mn-err').textContent = ''; out.innerHTML = ''; if (!f) return;
  if (f.size > 20e6) return err('That file is too big to be a statement.');
  const p = C.parseCSV(await f.text()), kind = C.fileKind(p.head), m = store(), li = (n, t) => n ? `<li>${t}</li>` : '';
  if (!kind) return err('This doesn\'t look like a Revolut personal statement or a Trading 212 history file. Check that it\'s the CSV version.');
  if (kind === 'revolut') {
    const r = C.readRevolut(p.rows, val('mni-own')); if (!r.months.length) return err('No finished euro payments found in that file.');
    const found = closings(r), missed = byKind('bank').some(a => a.savings) && !r.savings;
    out.innerHTML = `<div class="mn-found"><strong>Revolut, ${dLong(r.from)} to ${dLong(r.to)}</strong><table class="mn-table"><thead><tr><th>Month</th><th class="num">In</th><th class="num">Spent</th><th class="num">Invested</th></tr></thead><tbody>${r.months.slice(-12).map(x => `<tr><td>${mShort(x.m)}</td><td class="num">${eur(x.inC)}</td><td class="num">${eur(x.outC)}</td><td class="num">${eur(x.invC)}</td></tr>`).join('')}</tbody></table>
      <ul class="mn-note">${li(r.skipped.own, `Left out ${plural(r.skipped.own, 'move')} between your own pockets or currencies`)}${li(r.skipped.business, `Left out ${plural(r.skipped.business, 'move')} to or from your business account`)}${li(r.skipped.pending, `Left out ${r.skipped.pending} not completed`)}${li(r.skipped.currency, `Left out ${r.skipped.currency} in other currencies`)}</ul>
      ${found.map(([a, b]) => { const c = C.balanceAt(m.snaps, a.id, b.date); return `<label class="mn-check"><input type="checkbox" id="mni-bal-${a.id}" checked> Save ${eur2(b.amountC)} as the ${esc(a.name)} balance on ${dShort(b.date)}${c && c.date === b.date ? ', replacing that day\'s figure' : ''}</label>`; }).join('')}
      ${missed ? '<p class="mn-note">This file has no savings balance in it, so your savings figure stays as it is. Change it with Update balances.</p>' : ''}</div>`;
    _imp = { kind, r };
  } else {
    const r = C.readT212(p.rows); if (!r.trades.length) return err('No euro purchases or sales found in that file.');
    const t = C.mergeTrades(m.trades, r.trades, uid), from = r.trades[0].date, to = r.trades[r.trades.length - 1].date, hand = m.trades.filter(x => x.src !== 't212' && x.date >= from && x.date <= to).length;
    out.innerHTML = `<div class="mn-found"><strong>Trading 212, ${dLong(from)} to ${dLong(to)}</strong><ul class="mn-note"><li>${t.added} new, ${t.updated} updated, ${r.trades.length - t.added - t.updated} already here</li><li>${eur(r.trades.filter(x => x.type === 'buy').reduce((a, x) => a + x.amountC, 0))} bought in total</li>${li(r.skipped.currency, `Left out ${r.skipped.currency} not in euro`)}${li(hand, `You typed in ${hand} over the same dates. Delete any that now appear twice`)}</ul>
      ${m.invest.priorCostC ? `<label class="mn-check"><input type="checkbox" id="mni-all"> This file covers everything I've ever bought, so drop the ${eur(m.invest.priorCostC)} entered earlier</label>` : ''}</div>`;
    _imp = { kind, r };
  }
}

// For the Business map: savings, what is free for orders, and anything still in the business account.
// For the Review page: balances now, this month's jobs still to do, and the moves on one day.
function mnReview(day) {
  if (!ready()) return null; mnSettle();
  const m = store(), mo = thisMonth();
  return {
    accs: m.accounts.map(a => { const b = latest(a); return { id: a.id, name: a.name, kind: a.kind, c: b ? b.amountC : null, cashC: b && b.cashC || 0, date: b ? b.date : '' }; }),
    jobs: jobList(mo, C.planSummary(m), investStats()).filter(j => !j[0]).map(j => ({ text: j[1], fn: j[2] })),
    moves: allMoves().filter(x => x.date === day).map(x => ({ text: x.label ? `${x.text}, ${x.label}` : x.text, c: x.c, both: !!x.both })),
  };
}
function mnCycle() { mnSettle(); return ready() ? Object.assign(cycle(bizTax()), { waitingC: total('business') }) : null; }

Object.assign(window, { mnReview, mnMoveRemove, mnSayAgain, renderMoney, mnCycle, mnAccs, mnSay, mnSettle, mnSetup, mnBalances, mnAccounts, mnRate, mnRatePlan, mnMove, mnUndoMove, mnOpenTax, mnPlan, mnTrade, mnPrior, mnPot, mnPotAdd, mnImport, mnRead, mnLook, mnClose, mnDelete, mnRestore, mnTaxPaid });
})();
