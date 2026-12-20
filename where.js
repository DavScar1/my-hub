// "Where do I…": type what you want to do and it takes you to the one place to do it.
// Each job has a single home, so the same thing is never logged twice. Nothing personal is in this file.
(function (root) {
'use strict';
const at = (page, then) => () => { if (page === 'money') showPage('money'); else bzGo(page); if (then) then(); };
const look = (sel, none, tip) => () => requestAnimationFrame(() => {
  const el = document.querySelector(sel); if (!el) { if (none) showToast(none); return; }
  el.scrollIntoView({ block: 'center', inline: 'center' }); el.classList.add('wh-flash'); setTimeout(() => el.classList.remove('wh-flash'), 2500);
  if (el.matches('button,a,input')) el.focus({ preventScroll: true }); if (tip) showToast(tip);
});
const GROUPS = ['Orders and stock', 'Selling', 'Money', 'Tax and records'];
const J = (id, group, what, where, words, go) => ({ id, group, what, where, words, go });
const JOBS = [
  J('order', GROUPS[0], 'Start a new order', 'Supplier orders', 'buy purchase boxes plan', () => at('b-calendar', () => openOrderModal())()),
  J('pay', GROUPS[0], 'Pay a supplier', 'Supplier orders', 'order payment send sent transfer bank mark paid guy', () => bzPay()),
  J('arrived', GROUPS[0], 'Mark boxes as arrived', 'Supplier orders', 'order delivered delivery came stock', () => bzArrive()),
  J('record', GROUPS[0], 'Record a purchase with no receipt', 'Supplier orders', 'invoice proof bought note missing', () => bzRecord()),
  J('proof', GROUPS[0], 'Upload a bank statement or photo', 'Supplier orders', 'proof document file add receipt screenshot pdf', () => { bzGo('b-calendar'); soView('docs'); soDoc(); }),
  J('stock', GROUPS[0], 'See what\'s in stock', 'Inventory', 'boxes left quantity', at('b-inventory')),
  J('count', GROUPS[0], 'Enter a stock count', 'Inventory', 'stocktake year end december value', at('b-inventory', look('#inv-snapshots'))),
  J('list', GROUPS[1], 'List a box for sale', 'Selling channels', 'listing put up advertise price ebay cardmarket vinted adverts', () => at('b-channels', () => chBox(''))()),
  J('channels', GROUPS[1], 'See where your boxes are listed', 'Selling channels', 'channel platform marketplace fees compare best where selling take down', at('b-channels')),
  J('sale', GROUPS[1], 'Log a sale', 'Sales log', 'sold sell add record', () => at('b-sales', () => openSaleModal())()),
  J('multi', GROUPS[1], 'Log one sale with several items', 'Sales log', 'multi bundle sold', () => at('b-sales', () => openMultiSaleModal())()),
  J('sent', GROUPS[1], 'Mark a sale as posted', 'Sales log', 'shipped ship sent unshipped post', at('b-sales', look('.pay-pill.pill-gray', 'Every sale is already marked as posted', 'Press Unshipped beside the sale you posted'))),
  J('paid', GROUPS[1], 'Mark that a buyer paid you', 'Sales log', 'customer received cash awaiting money came in me payout', at('b-sales', look('.pay-pill.pending', 'No sales are waiting for payment', 'Press Awaiting beside the sale that was paid'))),
  J('refund', GROUPS[1], 'Refund a buyer', 'Sales log', 'return customer money back cancel', at('b-sales', () => showToast('Press the refund button beside the sale'))),
  J('invoice', GROUPS[1], 'Make an invoice for a buyer', 'Invoices', 'bill customer pdf', () => at('b-invoices', () => openInvoiceModal())()),
  J('sweep', GROUPS[2], 'Move business money to savings', 'Money', 'transfer sweep account interest', () => at('money', () => mnMove('sweep'))()),
  J('move', GROUPS[2], 'Move money between your accounts', 'Money', 'transfer savings spending pocket trading 212 withdraw deposit top up', () => at('money', () => mnMove())()),
  J('balances', GROUPS[2], 'Update your bank balances', 'Money', 'account revolut trading 212 figure wrong correct', () => at('money', () => mnBalances())()),
  J('free', GROUPS[2], 'See what you can spend on the next order', 'Money', 'free savings plan afford', at('money', look('.mn-plan'))),
  J('cost', GROUPS[2], 'Add a business cost', 'Expenses', 'expense postage packaging supplies bubble wrap travel table fee spent', () => at('b-expenses', () => openExpenseModal())()),
  J('import', GROUPS[2], 'Import a Revolut or Trading 212 file', 'Money', 'csv statement spending history', () => at('money', () => mnImport())()),
  J('invest', GROUPS[2], 'Log shares you bought or sold', 'Money', 'invest bought etf trading 212 fund purchase sell', () => at('money', () => mnTrade())()),
  J('investor', GROUPS[2], 'Pay back an investor', 'Investors', 'partner owed share profit', at('b-investors')),
  J('flow', GROUPS[2], 'Follow the money in each order', 'Cash flow', 'coming in going out ledger', at('b-cashflow')),
  J('tax', GROUPS[3], 'See how much tax to keep aside', 'Dashboard', 'owe income estimate revenue', () => mnOpenTax()),
  J('vat', GROUPS[3], 'Check how close you are to the VAT limit', 'Dashboard', 'threshold 85000 register turnover', at('b-dashboard', look('#dash-thresholds'))),
  J('report', GROUPS[3], 'Open the tax report', 'Dashboard', 'return file profit loss year', () => at('b-dashboard', () => openTaxReport())()),
  J('pack', GROUPS[3], 'Make a pack for your accountant', 'Business settings', 'zip files export send', at('b-settings', look('#acct-pack-btn'))),
  J('restore', GROUPS[3], 'Get back something you deleted', 'Recently deleted', 'restore undo bin trash', () => at('b-dashboard', () => openTrashModal())()),
  J('star', GROUPS[3], 'Mark a business job as important', 'Business map, checklist', 'star priority checklist review to do task', () => at('b-map', () => bmView('list'))()),
  J('next', GROUPS[3], 'See what to do next', 'Business map', 'checklist jobs help guide', at('b-map')),
];
const QUICK = ['pay', 'arrived', 'sale', 'paid', 'sweep', 'cost'];
const SKIP = new Set('where do i the a an to my how can in on of for is it and with from want go'.split(' '));
const words = s => String(s).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
// Every word typed has to match the start of a word. Matches in the job's own name come first.
function find(q, extra) {
  const ask = words(q).filter(w => !SKIP.has(w)); if (!ask.length) return [];
  return JOBS.concat(extra || []).map((j, i) => {
    const name = words(j.what), rest = words(j.words + ' ' + j.where); let score = 0;
    for (const w of ask) { const n = name.some(x => x.startsWith(w)), r = rest.some(x => x.startsWith(w)); if (!n && !r) return null; score += n ? 3 : 1; if (name.includes(w)) score++; }
    return { j, i, score };
  }).filter(Boolean).sort((a, b) => b.score - a.score || a.i - b.i).map(x => x.j);
}
root.WhereCore = { JOBS, GROUPS, QUICK, find };
if (typeof document === 'undefined' || !document.getElementById('page-money')) return; // the tests page only needs the search

const esc = s => escapeHtml(String(s)), $ = id => document.getElementById(id);
// Every other page in the menu can be found by name too.
function pages() {
  return [...document.querySelectorAll('.sidebar .nav-item')].map(b => {
    const id = (/showPage\('([^']+)'\)/.exec(b.getAttribute('onclick') || '') || [])[1]; if (!id) return null;
    const mode = { c: 'college', l: 'life', b: 'business' }[(/^([clb])-/.exec(id) || [])[1]], name = [...b.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim();
    return name && { id: 'p' + id, what: 'Open ' + name, where: mode ? mode[0].toUpperCase() + mode.slice(1) : 'Everywhere', words: '', go: () => { if (mode && currentMode !== mode) setMode(mode); showPage(id); } };
  }).filter(Boolean);
}
let _back = null, _list = [];
function whereRun(id) { whereClose(true); const j = _list.find(x => x.id === id) || JOBS.find(x => x.id === id); if (j) j.go(); }
function whereClose(going) { const ov = $('wh-modal'); if (ov) ov.classList.remove('open'); if (!going && _back && _back.isConnected) _back.focus(); }
function paint() {
  const q = $('wh-q').value, row = j => `<li><button type="button" onclick="whereRun('${j.id}')"><span>${esc(j.what)}</span><small>${esc(j.where)}</small><svg class="ic" aria-hidden="true"><use href="#i-chevron-right"/></svg></button></li>`;
  if (!q.trim()) { _list = JOBS; $('wh-list').innerHTML = GROUPS.map(g => `<h4>${g}</h4><ul>${JOBS.filter(j => j.group === g).map(row).join('')}</ul>`).join(''); return; }
  _list = find(q, pages()).slice(0, 12);
  $('wh-list').innerHTML = _list.length ? `<ul>${_list.map(row).join('')}</ul>` : '<p>Nothing matches. Try one word, like "paid" or "refund".</p>'; $('wh-list').scrollTop = 0;
}
function whereOpen() {
  let ov = $('wh-modal');
  if (!ov) {
    ov = document.createElement('div'); ov.id = 'wh-modal'; ov.className = 'modal-overlay';
    ov.innerHTML = '<div class="modal" role="dialog" aria-modal="true" aria-labelledby="wh-t"><h3 id="wh-t">Where do I…</h3><input type="text" id="wh-q" placeholder="pay a supplier" aria-label="What do you want to do?" autocomplete="off"><div id="wh-list"></div></div>';
    document.body.appendChild(ov);
    ov.addEventListener('mousedown', e => { if (e.target === ov) whereClose(); });
    ov.addEventListener('keydown', e => {
      const f = [$('wh-q'), ...ov.querySelectorAll('#wh-list button')], i = f.indexOf(document.activeElement);
      if (e.key === 'Escape') { e.stopPropagation(); whereClose(); }
      else if (e.key === 'Enter' && i === 0) { e.preventDefault(); if ($('wh-q').value.trim() && _list[0]) whereRun(_list[0].id); }
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Tab') { e.preventDefault(); const up = e.key === 'ArrowUp' || (e.key === 'Tab' && e.shiftKey); f[(i + (up ? -1 : 1) + f.length) % f.length].focus(); }
    });
    $('wh-q').addEventListener('input', paint);
  }
  _back = document.activeElement; closeSidebar(); $('wh-q').value = ''; paint(); ov.classList.add('open'); $('wh-list').scrollTop = 0; $('wh-q').focus();
}
$('dash-do').innerHTML = `<h3>What do you want to do?</h3><div class="wh-quick">${QUICK.map(id => { const j = JOBS.find(x => x.id === id); return `<button type="button" class="btn btn-secondary" onclick="whereRun('${id}')">${esc(j.what)}</button>`; }).join('')}<button type="button" class="btn btn-secondary" onclick="whereOpen()">Something else</button></div>`;
Object.assign(root, { whereOpen, whereRun });
})(typeof window !== 'undefined' ? window : globalThis);
