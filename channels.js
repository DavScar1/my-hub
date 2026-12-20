// Selling channels: where each box is listed, what you keep on each channel, and how each one performs.
// Nothing personal is in this file. Listings live in DB.bz.listings, channels in DB.bz.channels.
(function () {
const low = s => String(s == null ? '' : s).trim().toLowerCase();
const r2 = n => Math.round((n + Number.EPSILON) * 100) / 100;
const num = v => Number(v) || 0;
const days = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 86400000);
const median = list => { const a = list.slice().sort((x, y) => x - y), m = a.length >> 1; return !a.length ? null : a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
const STALE = 30;

// The sums, kept apart from the page so they can be tested.
const Core = {
  label: c => c.owner ? `${c.name} (${c.owner})` : c.name,
  // A sale stores its channel as text. A renamed channel remembers its old names, so past sales stay with it.
  find: (channels, platform) => (channels || []).find(c => low(Core.label(c)) === low(platform)) || (channels || []).find(c => (c.was || []).some(w => low(w) === low(platform))) || null,
  fee: (price, c) => price > 0 ? r2(price * num(c && c.feePercent) / 100 + num(c && c.feeFixed)) : 0,
  keep: (price, c) => r2(price - Core.fee(price, c)),
  // The price on one channel that leaves you the same as `keep` from another.
  match(keep, c) { const p = 1 - num(c && c.feePercent) / 100; return p > 0 ? Math.ceil(r2((keep + num(c && c.feeFixed)) / p * 100)) / 100 : 0; },
  // Boxes still up: what was listed, less the sales linked to the listing. Deleting a sale puts its boxes back.
  left: (l, sales) => Math.max(0, num(l.qty) - (sales || []).reduce((a, s) => a + (s.li === l.id ? num(s.qty) : 0), 0)),
  live: (d) => (d.listings || []).filter(l => !l.ended && (d.channels || []).some(c => c.id === l.ch) && Core.left(l, d.sales) > 0),
  stock: (d, l) => (d.inventory || []).find(i => i.id === l.inv) || (d.inventory || []).find(i => low(i.name) === low(l.item)) || null,
  // The live listing a new sale came from: same channel, same box, listed on or before the sale.
  linkFor(d, sale) {
    const c = Core.find(d.channels, sale.platform); if (!c) return '';
    const l = Core.live(d).filter(x => x.ch === c.id && x.date <= sale.date && low((Core.stock(d, x) || { name: x.item }).name) === low(sale.item)).sort((a, b) => b.date.localeCompare(a.date))[0];
    return l ? l.id : '';
  },
  orders(sales) { const g = {}; (sales || []).forEach(s => { const k = s.groupId || s.id; (g[k] = g[k] || []).push(s); }); return Object.values(g); },
  takings: s => num(s.qty) * num(s.price) - (s.refunded ? num(s.refundAmount) : 0),
  profit: s => Core.takings(s) - num(s.qty) * num(s.cost) - num(s.fee) - num(s.shipping) - (s.refunded ? num(s.refundShippingCost) : 0),
  stats(sales) {
    const sum = f => sales.reduce((a, s) => a + f(s), 0), open = sales.filter(s => s.cashStatus !== 'received');
    const paid = Core.orders(sales).map(g => g[0]).filter(s => s.cashStatus === 'received' && s.cashInDate && s.cashInDate >= s.date).map(s => days(s.date, s.cashInDate));
    const takings = sum(Core.takings), profit = sum(Core.profit);
    return { orders: Core.orders(sales).length, boxes: sum(s => num(s.qty)), takings, fees: sum(s => num(s.fee)), mine: sum(s => Core.profit(s) * (s.profitShare != null ? s.profitShare : 1)),
      margin: takings > 0 ? profit / takings * 100 : null, waiting: open.reduce((a, s) => a + Core.takings(s) - num(s.fee) - num(s.shipping), 0), waitingN: Core.orders(open).length, paidIn: paid.length >= 3 ? Math.round(median(paid)) : null };
  },
  // EU rules leave out only small sellers: fewer than 30 sales and no more than €2,000 in a year.
  reports: (sales, year) => { const y = (sales || []).filter(s => (s.date || '').slice(0, 4) === year); return Core.orders(y).length >= 30 || y.reduce((a, s) => a + Core.takings(s), 0) > 2000; },
  noFee: (sales) => Core.orders(sales).filter(g => g.every(s => !num(s.fee) && !s.feeOk) && g.reduce((a, s) => a + Core.takings(s), 0) > 0),
  // What needs sorting out, most urgent first.
  issues(d, day) {
    const out = [], live = Core.live(d), by = {}, ch = id => d.channels.find(c => c.id === id);
    live.forEach(l => { const i = Core.stock(d, l), k = i ? i.id : low(l.item); (by[k] = by[k] || { name: i ? i.name : l.item, inv: i, list: [] }).list.push(l); });
    Object.values(by).forEach(b => {
      const have = b.inv ? Math.max(0, num(b.inv.qty)) : 0;
      if (!have) { out.push({ type: 'soldout', urgent: true, name: b.name, ids: b.list.map(l => l.id), where: b.list.map(l => ch(l.ch).name) }); return; }
      b.list.forEach(l => {
        const c = ch(l.ch), up = Core.left(l, d.sales), last = (d.sales || []).filter(s => s.li === l.id).reduce((m, s) => s.date > m ? s.date : m, l.checked && l.checked > l.date ? l.checked : l.date);
        if (up > have) out.push({ type: 'over', urgent: true, name: b.name, ids: [l.id], where: [c.name], up, have });
        if (Core.keep(num(l.price), c) < num(b.inv.cost)) out.push({ type: 'loss', name: b.name, inv: b.inv.id, ch: c.id, where: [c.name], loss: r2(num(b.inv.cost) - Core.keep(num(l.price), c)) });
        else if (days(last, day) >= STALE) out.push({ type: 'stale', name: b.name, inv: b.inv.id, ch: c.id, where: [c.name], days: days(last, day) });
      });
    });
    const lost = Core.orders((d.sales || []).filter(s => !Core.find(d.channels, s.platform)));
    if (lost.length) out.push({ type: 'where', n: lost.length });
    (d.channels || []).filter(c => num(c.feePercent) || num(c.feeFixed)).forEach(c => { const n = Core.noFee((d.sales || []).filter(s => Core.find(d.channels, s.platform) === c)).length; if (n) out.push({ type: 'fee', n, ch: c.id, where: [c.name] }); });
    const rank = ['soldout', 'over', 'loss', 'stale', 'where', 'fee'];
    return out.sort((a, b) => rank.indexOf(a.type) - rank.indexOf(b.type));
  },
};
window.ChannelCore = Core;
if (/tests\.html/.test(location.pathname)) return;

// ---------- the page ----------
const K = window.bzKit, BZ = K.BZ, $ = id => document.getElementById(id);
const esc = s => escapeHtml(String(s == null ? '' : s));
const icon = n => `<svg class="ic" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const eur = n => (n < -0.004 ? '−' : '') + '€' + Math.abs(n || 0).toLocaleString('en-IE', Math.abs(n % 1) < 0.005 ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const eur0 = n => (Math.round(n) < 0 ? '−' : '') + '€' + Math.abs(Math.round(n || 0)).toLocaleString('en-IE');
const N = (n, one, many) => n + ' ' + (n === 1 ? one : many || one + 's');
const and = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
const uniq = a => [...new Set(a)];
const web = u => { const s = String(u || '').trim(); if (!s) return ''; const x = /^[a-z][a-z0-9+.-]*:/i.test(s) ? s : 'https://' + s; return /^https?:\/\//i.test(x) ? x : ''; };
const feeText = c => [num(c.feePercent) ? num(c.feePercent) + '%' : '', num(c.feeFixed) ? eur(num(c.feeFixed)) + ' a sale' : ''].filter(Boolean).join(' plus ') || 'No fee';
const data = () => ({ channels: BZ.channels, listings: BZ.listings || [], sales: BZ.sales, inventory: BZ.inventory });
const chan = id => BZ.channels.find(c => c.id === id);
const nameOf = c => BZ.channels.filter(x => low(x.name) === low(c.name)).length > 1 ? Core.label(c) : c.name;
const FROM = { year: ['This year', () => today().slice(0, 4) + '-01-01'], d90: ['Last 90 days', () => { const d = new Date(); d.setDate(d.getDate() - 90); return dateStr(d); }], all: ['All time', () => ''] };
let _from = 'year', _back = null;

// Channels worth a column: the active ones, and a paused one that still has something up.
function shown(live) { return BZ.channels.filter(c => c.status !== 'Paused' || live.some(l => l.ch === c.id)); }
function boxes(live) {
  const list = BZ.inventory.filter(i => i.qty > 0).sort((a, b) => a.name.localeCompare(b.name)), d = data();
  live.forEach(l => { const i = Core.stock(d, l); if (i && !list.includes(i)) list.push(i); });
  return list;
}
const liveOf = (live, inv, c) => live.find(l => l.ch === c.id && Core.stock(data(), l) === inv);

function issueRow(x) {
  const at = x.where ? and(x.where) : '';
  const t = {
    soldout: () => [`${x.name} is sold out but still listed on ${at}`, 'Take it down there first, then press the button', `<button type="button" class="btn btn-secondary btn-sm" onclick="chDown('${x.ids.join(',')}')">I've taken it down</button>`],
    over: () => [`${at} has ${x.up} of ${x.name} up, you have ${x.have}`, 'Lower it there so you don\'t sell one you can\'t send', `<button type="button" class="btn btn-secondary btn-sm" onclick="chLower('${x.ids[0]}',${x.have})">It's now ${x.have}</button>`],
    loss: () => [`${x.name} on ${at} would lose ${eur(x.loss)} a box`, 'After the fee, before postage', `<button type="button" class="btn btn-secondary btn-sm" onclick="chBox('${x.inv}','${x.ch}')">Change price</button>`],
    stale: () => [`${x.name} hasn't sold on ${at} in ${x.days} days`, 'Compare the price with other sellers', `<button type="button" class="btn btn-secondary btn-sm" onclick="chBox('${x.inv}','${x.ch}')">Check price</button>`],
    where: () => [`${N(x.n, 'sale')} with no channel`, 'Say where you sold them so the comparison is right', `<button type="button" class="btn btn-secondary btn-sm" onclick="chTidy('where')">Sort them</button>`],
    fee: () => [`${N(x.n, 'sale')} on ${at} with no fee logged`, 'Profit looks higher than it is', `<button type="button" class="btn btn-secondary btn-sm" onclick="chTidy('fee','${x.ch}')">Add fees</button>`],
  }[x.type]();
  return `<li class="${x.urgent ? 'urgent' : ''}"><div><strong>${esc(t[0])}</strong><span>${esc(t[1])}</span></div>${t[2]}</li>`;
}

function gridHtml(live) {
  const cols = shown(live), rows = boxes(live), d = data();
  if (!rows.length) return `<div class="ch-empty"><p>Nothing in stock to list. Boxes show here once an order arrives.</p><button type="button" class="btn btn-secondary btn-sm" onclick="bzGo('b-calendar')">Open supplier orders</button></div>`;
  return `<div class="ch-scroll"><table class="ch-grid"><thead><tr><th scope="col">Box</th>${cols.map(c => `<th scope="col">${esc(nameOf(c))}<small>${esc(feeText(c))}</small></th>`).join('')}</tr></thead><tbody>${rows.map(i => {
    const up = cols.map(c => liveOf(live, i, c)), keeps = up.map((l, k) => l ? Core.keep(num(l.price), cols[k]) : null), got = keeps.filter(k => k != null), top = Math.max(...got), best = got.length > 1 && got.filter(k => k === top).length === 1 ? top : null;
    return `<tr><th scope="row"><button type="button" onclick="chBox('${i.id}')">${esc(i.name)}</button><small>${i.qty > 0 ? `${i.qty} in stock, cost ${eur(i.cost)}` : 'Sold out'}</small>${!got.length ? '<small class="ch-none">Not listed yet</small>' : ''}</th>${cols.map((c, k) => {
      const l = up[k]; if (!l) return `<td class="no"><button type="button" class="ch-add" onclick="chBox('${i.id}','${c.id}')" aria-label="List ${esc(i.name)} on ${esc(nameOf(c))}">${icon('plus')}<span>List</span><span class="m">${esc(nameOf(c))}</span></button></td>`;
      const gain = keeps[k] - num(i.cost), link = web(l.url);
      return `<td data-ch="${esc(nameOf(c))}"><div class="ch-cell"><button type="button" class="ch-live" onclick="chBox('${i.id}','${c.id}')" aria-label="${esc(i.name)} on ${esc(nameOf(c))}, ${eur(num(l.price))}. Edit"><span><b>${eur(num(l.price))}</b>${best != null && keeps[k] === best ? '<em>Best</em>' : ''}</span><small>${Core.left(l, d.sales)} up, <span class="${gain < 0 ? 'neg' : ''}">${gain < 0 ? 'lose' : 'make'} ${eur(Math.abs(gain))}</span></small></button>${link ? `<a href="${esc(link)}" target="_blank" rel="noopener" aria-label="Open the listing on ${esc(nameOf(c))}" title="Open listing">${icon('link')}</a>` : ''}</div></td>`;
    }).join('')}</tr>`;
  }).join('')}</tbody></table></div><p class="ch-note">"Make" is per box after the channel's fee and what the box cost you, before postage.</p>`;
}

function compareHtml(live) {
  const from = FROM[_from][1](), year = today().slice(0, 4), sales = BZ.sales.filter(s => (s.date || '') >= from);
  const rows = BZ.channels.map(c => ({ c, s: Core.stats(sales.filter(x => Core.find(BZ.channels, x.platform) === c)) })).sort((a, b) => (a.c.status === 'Paused') - (b.c.status === 'Paused') || b.s.takings - a.s.takings);
  const none = sales.filter(x => !Core.find(BZ.channels, x.platform)), rep = BZ.channels.filter(c => c.kind !== 'direct' && Core.reports(BZ.sales.filter(x => Core.find(BZ.channels, x.platform) === c), year));
  const cells = s => [['Sales', s.orders || '0'], ['Boxes', s.boxes || '0'], ['Takings', eur0(s.takings)], ['Fees', eur0(s.fees)], ['Your profit', `<span class="${s.mine < 0 ? 'neg' : ''}">${eur0(s.mine)}</span>`], ['Margin', s.margin == null ? '–' : Math.round(s.margin) + '%'], ['Paid in', s.paidIn == null ? '–' : s.paidIn < 1 ? 'Same day' : N(s.paidIn, 'day')], ['Waiting', s.waitingN ? `${eur0(s.waiting)}<small>${N(s.waitingN, 'sale')}</small>` : '–']].map(([k, v]) => `<td data-ch="${k}">${v}</td>`).join('');
  return `<div class="ch-scroll"><table class="ch-cmp"><thead><tr><th scope="col">Channel</th>${['Sales', 'Boxes', 'Takings', 'Fees', 'Your profit', 'Margin', 'Paid in', 'Waiting'].map(h => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows.map(({ c, s }) => {
    const up = live.filter(l => l.ch === c.id).length, link = web(c.url);
    return `<tr class="${c.status === 'Paused' ? 'paused' : ''}"><th scope="row"><button type="button" onclick="chChannel('${c.id}')" aria-label="Edit ${esc(nameOf(c))}">${esc(nameOf(c))}${icon('pencil')}</button>${link ? `<a href="${esc(link)}" target="_blank" rel="noopener" aria-label="Open your ${esc(nameOf(c))} page" title="Open your page">${icon('link')}</a>` : ''}<small>${esc([c.status === 'Paused' ? 'Paused' : '', c.handle, feeText(c), up ? `${up} listed` : ''].filter(Boolean).join(', '))}</small></th>${cells(s)}</tr>`;
  }).join('')}${none.length ? `<tr><th scope="row"><span>No channel</span><button type="button" class="ch-link" onclick="chTidy('where')">Sort them</button></th>${cells(Core.stats(none))}</tr>` : ''}</tbody></table></div>
  <p class="ch-note">Margin is profit out of every €100 taken, before any split with a partner. Paid in is the usual wait from sale to money.</p>
  ${rep.length ? `<p class="ch-note">${esc(and(rep.map(nameOf)))} ${rep.length === 1 ? 'is' : 'are'} at 30 sales or over €2,000 for ${year}, so expect ${rep.length === 1 ? 'it' : 'them'} to report your sales to Revenue. Check the yearly summary you get against your Sales log.</p>` : ''}`;
}

let _all = false;
function renderChannelsPage() {
  const root = $('ch-root'); if (!root) return;
  const live = Core.live(data()), inStock = BZ.inventory.filter(i => i.qty > 0), listed = inStock.filter(i => live.some(l => Core.stock(data(), l) === i)).length, list = Core.issues(data(), today());
  const top = `<div class="page-header ch-top"><div><h2>Selling channels</h2><p>Where your boxes are listed, and what each place really pays you</p></div><div class="ch-acts"><button type="button" class="btn btn-secondary" onclick="chChannel()">Add channel</button>${BZ.channels.length && inStock.length ? `<button type="button" class="btn btn-primary" onclick="chBox('')">${icon('plus')} List a box</button>` : ''}</div></div>`;
  if (!BZ.channels.length) { root.innerHTML = top + `<div class="card ch-empty"><p>Add each place you sell, like eBay, Cardmarket or in person. Then you can see what's listed where.</p><button type="button" class="btn btn-primary" onclick="chChannel()">Add your first channel</button></div>`; return; }
  const cut = _all ? list : list.slice(0, 4);
  root.innerHTML = top +
    (list.length ? `<section class="card ch-card" aria-labelledby="ch-h1"><div class="ch-h"><h3 id="ch-h1">To sort out</h3><span>${list.length}</span></div><ul class="ch-iss">${cut.map(issueRow).join('')}</ul>${list.length > cut.length ? `<button type="button" class="ch-link" onclick="chAll()">Show ${list.length - cut.length} more</button>` : ''}</section>` : '') +
    `<section class="card ch-card" aria-labelledby="ch-h2"><div class="ch-h"><h3 id="ch-h2">What's listed where</h3><span>${inStock.length ? `${listed} of ${N(inStock.length, 'box', 'boxes')} in stock listed` : ''}</span></div>${gridHtml(live)}</section>
    <section class="card ch-card" aria-labelledby="ch-h3"><div class="ch-h"><h3 id="ch-h3">How each channel does</h3><div class="ch-seg" role="group" aria-label="Period">${Object.keys(FROM).map(k => `<button type="button" aria-pressed="${k === _from}" onclick="chFrom('${k}')">${FROM[k][0]}</button>`).join('')}</div></div>${compareHtml(live)}</section>`;
}
function chFrom(k) { _from = k; renderChannelsPage(); const b = document.querySelector(`.ch-seg [onclick="chFrom('${k}')"]`); if (b) b.focus(); }
function chAll() { _all = true; renderChannelsPage(); }

// ---------- dialogs ----------
function open(html, focus) {
  const ov = $('ch-modal'); if (!ov.classList.contains('open')) _back = document.activeElement;
  $('ch-in').innerHTML = html; ov.classList.add('open'); $('ch-in').scrollTop = 0;
  const f = focus && $('ch-in').querySelector(focus); if (f) { f.focus(); if (f.scrollIntoView) f.scrollIntoView({ block: 'nearest' }); }
}
function chClose() { const ov = $('ch-modal'); if (ov) ov.classList.remove('open'); if (_back && _back.isConnected) _back.focus(); _back = null; }
document.addEventListener('keydown', e => { const ov = $('ch-modal'); if (e.key === 'Escape' && ov && ov.classList.contains('open')) { e.stopPropagation(); chClose(); } });
const foot = (save, label, left) => `<p class="ch-err" id="ch-err" role="alert"></p><div class="modal-actions">${left || ''}<button type="button" class="btn btn-secondary" onclick="chClose()">Cancel</button><button type="submit" class="btn btn-primary">${label}</button></div>`;
const fail = (t, el) => { $('ch-err').textContent = t; if (el) el.focus(); return false; };

// One box, every channel: set a price to list it, take it down, or change it.
function chBox(invId, chId) {
  const live = Core.live(data()), all = boxes(live), inv = all.find(i => i.id === invId) || all.find(i => !live.some(l => Core.stock(data(), l) === i)) || all[0];
  if (!inv) { showToast('Nothing in stock to list yet'); return; }
  const cols = shown(live); if (!cols.length) { chChannel(); return; }
  const pick = !invId && all.length > 1 ? `<div class="form-group"><label for="ch-pick">Box</label><select id="ch-pick" onchange="chPick(this.value)">${all.map(i => `<option value="${i.id}"${i === inv ? ' selected' : ''}>${esc(i.name)}</option>`).join('')}</select></div>` : '';
  open(`<form id="ch-form" data-inv="${inv.id}" onsubmit="return chBoxSave(event)"><h3 id="ch-title">${invId ? esc(inv.name) : 'List a box'}</h3>${pick}
    <p class="ch-sub">${inv.qty > 0 ? `${inv.qty} in stock, cost ${eur(inv.cost)} each.` : 'Sold out.'} Add a price on each channel you've listed it on. Leave the rest empty.</p>
    ${cols.map(c => { const l = liveOf(live, inv, c), up = l ? Core.left(l, BZ.sales) : ''; return `<fieldset class="ch-f" data-c="${c.id}" data-l="${l ? l.id : ''}"><legend>${esc(nameOf(c))}<small>${esc(feeText(c))}</small></legend>
      <div class="ch-fg"><label>Price each (€)<input type="number" class="p" min="0.01" step="0.01" inputmode="decimal" value="${l ? num(l.price) : ''}" oninput="chKeep()"></label><label>Boxes up<input type="number" class="q" min="1" step="1" inputmode="numeric" value="${up}" placeholder="${Math.max(1, inv.qty)}" oninput="chKeep()"></label><div class="ch-out" aria-live="polite"></div></div>
      <div class="ch-fa"><details><summary>Link and date</summary><div class="ch-fg2"><label>Link to the listing<input type="text" class="u" inputmode="url" value="${esc(l ? l.url || '' : '')}" placeholder="Paste it here"></label><label>Listed on<input type="date" class="d" max="${today()}" value="${l ? l.date : today()}"></label></div></details>${l ? `<button type="button" class="ch-link" onclick="chSell('${l.id}')">Log a sale</button><button type="button" class="ch-link" onclick="chClear('${c.id}')">Take down</button>` : ''}</div></fieldset>`; }).join('')}
    ${foot('', 'Save')}</form>`, chId ? `[data-c="${chId}"] .p` : invId ? '.p' : '#ch-pick, .p');
  $('ch-in').setAttribute('aria-labelledby', 'ch-title'); chKeep();
}
function chPick(id) { chBox(id); const t = $('ch-title'); if (t) { const p = document.querySelector('#ch-form .p'); if (p) p.focus(); } }
function chKeep() {
  const inv = BZ.inventory.find(i => i.id === $('ch-form').dataset.inv), rows = [...document.querySelectorAll('#ch-form .ch-f')];
  const keeps = rows.map(f => { const p = num(f.querySelector('.p').value); return p > 0 ? Core.keep(p, chan(f.dataset.c)) : null; }), best = Math.max(...keeps.filter(k => k != null), 0);
  rows.forEach((f, n) => {
    const c = chan(f.dataset.c), q = num(f.querySelector('.q').value), out = f.querySelector('.ch-out'), k = keeps[n], gain = k == null ? 0 : k - num(inv.cost);
    if (k != null) out.innerHTML = `<b>You keep ${eur(k)}</b><small class="${gain < 0 || q > inv.qty ? 'neg' : ''}">${q > inv.qty ? `You only have ${Math.max(0, inv.qty)}` : gain < 0 ? `A loss of ${eur(-gain)} a box` : `${eur(gain)} profit a box, before postage`}</small>`;
    else if (f.dataset.l) out.innerHTML = '<small>Comes down when you save</small>';
    else if (best > 0) out.innerHTML = `<button type="button" class="ch-link" onclick="chMatch('${c.id}',${Core.match(best, c)})">${eur(Core.match(best, c))} keeps you the same</button>`;
    else out.innerHTML = '<small>Not listed</small>';
  });
}
function chMatch(id, p) { const i = document.querySelector(`#ch-form [data-c="${id}"] .p`); i.value = p; i.focus(); chKeep(); }
function chClear(id) { const f = document.querySelector(`#ch-form [data-c="${id}"]`); f.querySelector('.p').value = ''; chKeep(); f.querySelector('.p').focus(); }
function chBoxSave(ev) {
  ev.preventDefault();
  const inv = BZ.inventory.find(i => i.id === $('ch-form').dataset.inv), t = today(), plan = [];
  for (const f of document.querySelectorAll('#ch-form .ch-f')) {
    const g = k => f.querySelector('.' + k), c = chan(f.dataset.c), l = (BZ.listings || []).find(x => x.id === f.dataset.l), raw = g('p').value.trim(), price = r2(num(raw)), q = g('q').value.trim() === '' ? Math.max(1, inv.qty) : Number(g('q').value);
    if (!raw) { if (l) plan.push([`took it down on ${Core.label(c)}`, () => { l.ended = t; }]); continue; }
    if (price <= 0) return fail(`Enter a price above zero for ${c.name}.`, g('p'));
    if (!Number.isInteger(q) || q < 1) return fail(`Enter how many boxes are up on ${c.name}.`, g('q'));
    const url = g('u').value.trim(), date = g('d').value || t;
    if (date > t) { f.querySelector('details').open = true; return fail('The date can\'t be in the future.', g('d')); }
    if (url && !web(url)) { f.querySelector('details').open = true; return fail('That link doesn\'t look right. It should start with https.', g('u')); }
    if (l) {
      const changed = price !== num(l.price) || q !== Core.left(l, BZ.sales) || url !== (l.url || '') || date !== l.date;
      const up = () => Object.assign(l, { price, qty: q + num(l.qty) - Core.left(l, BZ.sales), url, date, checked: t });
      if (changed) plan.push([`${Core.label(c)} now ${eur(price)}`, up]); else if ((l.checked || '') !== t && days(l.checked || l.date, t) >= STALE) plan.push([`checked the price on ${Core.label(c)}`, up]);
    } else plan.push([`listed on ${Core.label(c)} at ${eur(price)}`, () => BZ.listings.push({ id: uid(), inv: inv.id, item: inv.name, ch: c.id, price, qty: q, url, date, checked: t })]);
  }
  if (!plan.length && ![...document.querySelectorAll('#ch-form .ch-f')].some(f => f.dataset.l)) return fail('Add a price for at least one channel.', document.querySelector('#ch-form .p'));
  if (plan.length) { BZ.listings = BZ.listings || []; plan.forEach(p => p[1]()); K.logActivity(`Listing, ${inv.name}: ${plan.map(p => p[0]).join(', ')}`); }
  chClose(); if (plan.length) { K.save(); showToast('Listing saved', [['Undo', () => performUndo()]]); }
  return false;
}
function chDown(ids) {
  const list = (BZ.listings || []).filter(l => ids.split(',').includes(l.id)); if (!list.length) return;
  list.forEach(l => { l.ended = today(); }); K.logActivity(`Listing taken down: ${uniq(list.map(l => l.item)).join(', ')}`); K.save();
  showToast('Marked as taken down', [['Undo', () => performUndo()]]);
}
function chLower(id, n) {
  const l = (BZ.listings || []).find(x => x.id === id); if (!l) return;
  l.qty = num(l.qty) - Core.left(l, BZ.sales) + n; K.logActivity(`Listing lowered to ${n}: ${l.item}`); K.save();
  showToast(`Now ${n} up`, [['Undo', () => performUndo()]]);
}

// A sale straight from a listing, with the box, channel, price and fee filled in.
function chSell(id) {
  const l = (BZ.listings || []).find(x => x.id === id); if (!l) return; const i = Core.stock(data(), l), c = chan(l.ch);
  _back = null; chClose(); openSaleModal('', i ? i.name : l.item);
  const sel = $('sale-platform'), lab = Core.label(c); if (![...sel.options].some(o => o.value === lab)) sel.add(new Option(lab, lab), 0);
  sel.value = lab; $('sale-price').value = num(l.price); computeSalePreview(); $('sale-price').focus();
}
// Called after a new sale is saved: other places may still show more than you have.
function chAfterSale(items) {
  const d = data(), hit = Core.issues(d, today()).filter(x => x.urgent && items.some(n => low(n) === low(x.name)));
  if (!hit.length) return;
  const names = uniq(hit.flatMap(x => x.where)), one = hit[0];
  showToast(hit.every(x => x.type === 'soldout') ? `${one.name} is sold out. Take it down on ${and(names)}.` : `Lower ${one.name} on ${and(names)}. You have ${one.have || 0} left.`, [['Open listings', () => bzGo('b-channels')]]);
}

// The fee on a new sale fills itself in from the channel, until you type one.
const _auto = { sale: false, msale: false };
function chFeeMode(p, on) { _auto[p] = on; const h = $(p + '-fee-hint'); if (h) h.textContent = ''; if (on) chFee(p); }
function chFeeTyped(p) { _auto[p] = false; const h = $(p + '-fee-hint'); if (h) h.textContent = ''; }
function chFee(p) {
  if (!_auto[p]) return; const c = Core.find(BZ.channels, $(p + '-platform').value), h = $(p + '-fee-hint');
  const rev = p === 'sale' ? num($('sale-qty').value) * num($('sale-price').value) : num($('msale-revenue').value), fee = c ? Core.fee(rev, c) : 0;
  $(p + '-fee').value = fee ? fee.toFixed(2) : 0; if (h) h.textContent = fee ? `${feeText(c)} on ${c.name}. Change it if the real fee was different.` : '';
}

// Old sales with a gap: which channel it was, or what the fee was.
function chTidy(mode, chId) {
  const c = chan(chId), fee = mode === 'fee', groups = (fee ? Core.noFee(BZ.sales.filter(s => Core.find(BZ.channels, s.platform) === c)) : Core.orders(BZ.sales.filter(s => !Core.find(BZ.channels, s.platform)))).sort((a, b) => b[0].date.localeCompare(a[0].date));
  if (!groups.length) { showToast('Nothing left to sort'); return; }
  const opts = first => `<option value="">${first}</option>${BZ.channels.map(x => `<option value="${x.id}">${esc(nameOf(x))}</option>`).join('')}`;
  open(`<form id="ch-form" data-mode="${mode}" onsubmit="return chTidySave(event)"><h3 id="ch-title">${fee ? `Fees on ${esc(nameOf(c))}` : 'Where did these sell?'}</h3>
    <p class="ch-sub">${fee ? `Use the real fee from ${esc(c.name)} if you have it, as it counts for tax. Type 0 if there wasn't one. Empty rows stay as they are.` : 'Pick a channel for each. Sold some in person or by message? Add that as a channel first.'}</p>
    <div class="ch-bulk">${fee ? `<button type="button" class="btn btn-secondary btn-sm" onclick="chFill(1)">Estimate all at ${esc(feeText(c))}</button><button type="button" class="btn btn-secondary btn-sm" onclick="chFill(0)">None had a fee</button>` : `<label>Set all to <select onchange="chSetAll(this.value)">${opts('Choose')}</select></label><button type="button" class="ch-link" onclick="chChannel()">Add a channel</button>`}</div>
    <ul class="ch-tidy">${groups.map(g => { const s = g[0], amt = g.reduce((a, x) => a + Core.takings(x), 0), what = g.map(x => `${x.item} × ${x.qty}`).join(', '); return `<li data-ids="${g.map(x => x.id).join(',')}" data-amt="${amt}"><div><strong>${esc(what)}</strong><span>${esc([new Date(s.date + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }), eur(amt), s.buyer].filter(Boolean).join(', '))}</span></div>${fee ? `<label><span class="ch-vh">Fee for ${esc(what)}</span><input type="number" min="0" step="0.01" inputmode="decimal" placeholder="Fee €"></label>` : `<label><span class="ch-vh">Channel for ${esc(what)}</span><select>${opts('Leave it')}</select></label>`}</li>`; }).join('')}</ul>${foot('', 'Save')}</form>`, '.ch-bulk select, .ch-bulk button');
  $('ch-form').dataset.ch = chId || '';
}
function chFill(est) { const c = chan($('ch-form').dataset.ch); document.querySelectorAll('.ch-tidy li').forEach(li => { li.querySelector('input').value = est ? Core.fee(num(li.dataset.amt), c).toFixed(2) : 0; }); }
function chSetAll(v) { document.querySelectorAll('.ch-tidy select').forEach(s => { s.value = v; }); }
function chTidySave(ev) {
  ev.preventDefault(); let n = 0; const fee = $('ch-form').dataset.mode === 'fee';
  for (const li of document.querySelectorAll('.ch-tidy li')) {
    const el = li.querySelector('input,select'), v = el.value.trim(); if (!v) continue;
    if (fee && num(v) < 0) return fail('A fee can\'t be below zero.', el);
    if (fee && num(v) >= num(li.dataset.amt) && num(v) > 0) return fail('That fee is as much as the sale. Check the amount.', el);
  }
  document.querySelectorAll('.ch-tidy li').forEach(li => {
    const v = li.querySelector('input,select').value.trim(); if (!v) return; const ids = li.dataset.ids.split(','), list = BZ.sales.filter(s => ids.includes(s.id)); n++;
    if (!fee) { const c = chan(v); list.forEach(s => { s.platform = Core.label(c); }); return; }
    const cents = Math.round(num(v) * 100), each = Math.floor(cents / list.length); // split evenly, spare cents on the first lines
    list.forEach((s, i) => { if (cents) s.fee = (each + (i < cents - each * list.length ? 1 : 0)) / 100; else s.feeOk = 1; });
  });
  chClose(); if (n) { K.logActivity(fee ? `Added fees to ${N(n, 'sale')}` : `Set the channel on ${N(n, 'sale')}`); K.save(); showToast(`${N(n, 'sale')} updated`, [['Undo', () => performUndo()]]); }
  return false;
}

// Add or edit a channel. Only the name is needed.
function chChannel(id) {
  const c = chan(id) || {}, v = (k, d) => esc(c[k] == null ? d || '' : c[k]), owners = uniq(BZ.channels.map(x => x.owner).filter(Boolean)), sel = (a, b) => a === b ? ' selected' : '';
  open(`<form id="ch-form" data-id="${id || ''}" onsubmit="return chChannelSave(event)"><h3 id="ch-title">${id ? 'Edit channel' : 'Add channel'}</h3>
    <div class="form-row"><div class="form-group"><label for="chc-name">Name</label><input type="text" id="chc-name" list="chc-names" maxlength="40" value="${v('name')}" placeholder="eBay, card shows, WhatsApp"><datalist id="chc-names">${['eBay', 'Cardmarket', 'Vinted', 'Adverts', 'DoneDeal', 'Facebook Marketplace', 'Whatnot', 'Instagram', 'WhatsApp', 'Discord', 'Card shows', 'In person', 'Shops', 'Own website'].filter(n => !BZ.channels.some(x => low(x.name) === low(n))).map(n => `<option value="${n}">`).join('')}</datalist></div>
    <div class="form-group"><label for="chc-kind">Type</label><select id="chc-kind"><option value="market"${sel(c.kind, 'market')}>Online marketplace</option><option value="direct"${sel(c.kind, 'direct')}>In person, message or own site</option></select></div></div>
    <div class="form-row"><div class="form-group"><label for="chc-pct">Fee (%)</label><input type="number" id="chc-pct" min="0" max="99" step="0.01" inputmode="decimal" value="${v('feePercent')}" placeholder="0"></div><div class="form-group"><label for="chc-fix">Fixed fee a sale (€)</label><input type="number" id="chc-fix" min="0" step="0.01" inputmode="decimal" value="${v('feeFixed')}" placeholder="0"></div></div>
    <p class="ch-sub">Fees change, so copy these from the channel's own fee page. New sales fill the fee in for you.</p>
    <div class="form-row"><div class="form-group"><label for="chc-handle">Username</label><input type="text" id="chc-handle" maxlength="60" value="${v('handle')}" placeholder="Optional"></div><div class="form-group"><label for="chc-url">Link to your page</label><input type="text" id="chc-url" inputmode="url" value="${v('url')}" placeholder="Optional"></div></div>
    <div class="form-row"><div class="form-group"><label for="chc-owner">Whose account</label><input type="text" id="chc-owner" list="chc-owners" maxlength="30" value="${v('owner')}" placeholder="Optional"><datalist id="chc-owners">${owners.map(o => `<option value="${esc(o)}">`).join('')}</datalist></div><div class="form-group"><label for="chc-status">Status</label><select id="chc-status"><option${sel(c.status, 'Active')}>Active</option><option${sel(c.status, 'Paused')}>Paused</option></select></div></div>
    <div class="form-group"><label for="chc-notes">Notes</label><textarea id="chc-notes" rows="2" placeholder="Postage rules, payout days, anything to remember">${v('notes')}</textarea></div>
    ${foot('', id ? 'Save' : 'Add channel', id ? `<button type="button" class="ch-link ch-del" onclick="chDelete('${id}')">Delete</button>` : '')}</form>`, id ? '' : '#chc-name');
}
function chChannelSave(ev) {
  ev.preventDefault(); const g = k => $('chc-' + k).value.trim(), id = $('ch-form').dataset.id, c = chan(id), pct = num(g('pct')), fix = num(g('fix'));
  if (!g('name')) return fail('Give the channel a name.', $('chc-name'));
  if (pct < 0 || pct >= 100) return fail('The fee should be between 0 and 99%.', $('chc-pct'));
  if (fix < 0) return fail('The fixed fee can\'t be below zero.', $('chc-fix'));
  if (g('url') && !web(g('url'))) return fail('That link doesn\'t look right. It should start with https.', $('chc-url'));
  const rec = { name: g('name'), owner: g('owner'), kind: g('kind'), status: g('status'), handle: g('handle'), url: g('url'), notes: g('notes'), feePercent: pct || null, feeFixed: fix || null }, label = Core.label(rec);
  const clash = Core.find(BZ.channels, label); if (clash && clash !== c) return fail('You already have a channel with that name. Add whose account it is to tell them apart.', $('chc-name'));
  if (c) { const old = Core.label(c); if (low(old) !== low(label)) rec.was = uniq((c.was || []).concat(old)).filter(w => low(w) !== low(label)); Object.assign(c, rec); } else BZ.channels.push(Object.assign({ id: uid() }, rec));
  K.logActivity(`${c ? 'Edited' : 'Added'} channel: ${label}`); chClose(); K.save(); showToast(c ? 'Channel saved' : `${rec.name} added`); return false;
}
function chDelete(id) {
  const c = chan(id), n = Core.live(data()).filter(l => l.ch === id).length;
  if (!confirm(`Delete ${c.name}? ${n ? `Its ${N(n, 'listing')} will be hidden too. ` : ''}Past sales keep the name. You can restore it from Recently deleted. To stop using it for now, set it to Paused instead.`)) return;
  _back = null; chClose(); K.softDelete('channels', id, Core.label(c));
}

const chUrgent = () => Core.issues(data(), today()).filter(x => x.urgent).length;
const chLink = sale => Core.linkFor(data(), sale);
const chPlatform = p => { const c = Core.find(BZ.channels, p); return c ? Core.label(c) : p; };
Object.assign(window, { renderChannelsPage, chFrom, chAll, chClose, chBox, chPick, chKeep, chMatch, chClear, chBoxSave, chDown, chLower, chSell, chAfterSale, chFeeMode, chFeeTyped, chFee, chTidy, chFill, chSetAll, chTidySave, chChannel, chChannelSave, chDelete, chUrgent, chLink, chPlatform });
})();
