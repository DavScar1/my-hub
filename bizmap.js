// The Business map: how the business works, what to do at each step, and what needs doing now.
// The guide below is general. Live figures come from the Business and Money pages, and your ticks and notes are saved in DB.bizMap behind your login.
(function () {
'use strict';

// ---------- the guide ----------
const CHECKED = '2026-12-18'; // when the rules below were last read at the source
const SRC = {
  vat: ['Revenue, VAT thresholds', 'https://www.revenue.ie/en/vat/vat-registration/who-should-register-for-vat/persons-required-register-goods-services-abroad.aspx'],
  vatWho: ['Revenue, who registers for VAT', 'https://www.revenue.ie/en/vat/vat-registration/who-should-register-for-vat/vat-thresholds.aspx'],
  vatOther: ['Revenue, other VAT thresholds', 'https://www.revenue.ie/en/vat/vat-registration/who-should-register-for-vat/elect-register-vat.aspx'],
  euVat: ['Revenue, distance sales', 'https://www.revenue.ie/en/tax-professionals/tdm/value-added-tax/Part04-place-of-taxable-transactions-place-of-supply/distance-sales/vat-and-intra-community-distance-sales-of-goods.pdf'],
  prelim: ['Revenue, preliminary tax', 'https://www.revenue.ie/en/self-assessment-and-self-employment/guide-to-self-assessment/preliminary-tax.aspx'],
  records: ['Revenue, keeping records', 'https://www.revenue.ie/en/starting-a-business/starting-a-business/keeping-records.aspx'],
  register: ['Revenue, registering as a sole trader', 'https://www.revenue.ie/en/starting-a-business/registering-for-tax/how-to-register-for-tax-as-a-sole-trader.aspx'],
  partner: ['Revenue, partnerships', 'https://www.revenue.ie/en/tax-professionals/tdm-wm/income-tax-capital-gains-tax-corporation-tax/part-43/43-00-03.pdf'],
  dac7: ['Grant Thornton, platform reporting', 'https://www.grantthornton.ie/insights/factsheets/dac-7-reporting-obligations-for-digital-platforms/'],
  imports: ['Revenue, importing', 'https://www.revenue.ie/en/customs/businesses/importing-exporting/new-customs/index.aspx'],
  duty: ['European Commission, customs change', 'https://trade.ec.europa.eu/access-to-markets/en/news/eu-applies-eu3-customs-duty-item-low-value-e-commerce-consignments'],
  cro: ['CRO, business names', 'https://cro.ie/registration/business-name/'],
  ccpc: ['CCPC, selling products', 'https://www.ccpc.ie/information-for-businesses/selling-goods-and-services/selling-products'],
  cancel: ['William Fry, cancel button', 'https://www.williamfry.com/knowledge/world-consumer-rights-day-part-3-mandatory-withdrawal-button-coming-june-2026/'],
  gpsr: ['EU product safety law, Article 19', 'https://eur-lex.europa.eu/eli/reg/2023/988/oj/eng'],
  safety: ['CCPC, product safety', 'https://www.ccpc.ie/news-and-media/news/article/2024/12/13/new-eu-product-safety-laws-now-in-place'],
  german: ['German packaging register', 'https://www.verpackungsregister.org/en/knowledge-bases/authorising-a-representative'],
  cardmarket: ['Cardmarket, seller guide', 'https://help.cardmarket.com/en/professional-seller-guide'],
  vinted: ['Vinted, business accounts', 'https://www.vinted.com/help/918-vinted-pro-service'],
};
// Each topic: why it matters, steps to follow every time, checks to tick off, and facts with their source.
// do: [id, how often, text, 1 if it belongs in "Start with these"]
const MAP = [
  { id: 'fund', step: 1, name: 'Fund', say: 'Money ready for the next order', group: 'money', icon: 'wallet', topics: [
    { id: 'float', name: 'Savings float', why: 'Your buying money sits in savings and earns interest until an order is due.', page: ['money', 'Open Money'],
      each: ['Every order', ['Check what\'s free once tax is set aside', 'Move only what the order needs', 'Pay from the business account and log it on the order']],
      do: [['sweep', 'week', 'Move anything left in the business account to savings']] },
    { id: 'limit', name: 'Order limit', why: 'A limit means one bad order can\'t hurt everything else.',
      do: [['max', 'once', 'Decide the most you\'d put into one order, and into one set']] },
    { id: 'gap', name: 'Cash gap', why: 'Your money is tied up from the day you pay a supplier until buyers pay you.', page: ['b-cashflow', 'Open Cash flow'],
      do: [['ahead', 'month', 'Look at what\'s due in and out over the next 30 days']] },
    { id: 'investors', name: 'Investors', why: 'Anyone who puts money into an order should know what they get back, and when.', page: ['b-investors', 'Open Investors'],
      each: ['Every deal', ['Log the amount and their share', 'Mark it paid when you settle up']],
      do: [['terms', 'once', 'Put each deal in writing: amount, share and payback date']] },
  ] },
  { id: 'buy', step: 2, name: 'Buy', say: 'Stock that will sell for more than it costs', group: 'goods', icon: 'shopping-cart', topics: [
    { id: 'pick', name: 'Choosing stock', why: 'Most of your profit is decided when you buy, not when you sell.', page: ['b-analytics', 'Open Analytics'],
      each: ['Every order', ['Check recent sold prices, not asking prices', 'See how fast the last lot sold', 'Set the lowest price you\'d accept before you buy']] },
    { id: 'cost', name: 'True cost and customs', why: 'The supplier\'s price isn\'t what a box really costs you.', page: ['b-calendar', 'Open Supplier orders'],
      each: ['Every order', ['Add delivery, customs duty, import VAT and bank fees', 'Divide the total by the number of boxes', 'Keep the customs papers with the order']],
      do: [['eori', 'once', 'Get an EORI number if you buy from outside the EU']],
      know: [['You need an EORI number to trade with countries outside the EU. Duty and VAT can be charged when goods arrive.', 'imports'],
        ['The duty-free limit of €150 ended on 1 July 2026.', 'duty'], ['Only VAT-registered businesses can claim import VAT back. Until then it\'s part of your cost.']] },
    { id: 'supplier', name: 'Your supplier', why: 'You pay before you get the boxes, so proof is what protects you.', page: ['b-calendar', 'Open Supplier orders'],
      each: ['Every order', ['Agree the boxes, price and their cut in a message', 'Send a bank transfer with the order name on it', 'Ask for a photo of the boxes once they\'ve bought', 'Log the payment and fill in the purchase record']],
      do: [['terms', 'once', 'Agree in writing who pays if boxes are lost, damaged or never bought'], ['second', 'once', 'Find a second supplier you\'d trust']] },
    { id: 'arrive', name: 'When stock arrives', why: 'Damage is easiest to claim for on the day.', page: ['b-calendar', 'Open Supplier orders'],
      each: ['Every delivery', ['Count the boxes and check the seals', 'Photograph any damage straight away', 'Mark the order as arrived']] },
  ] },
  { id: 'stock', step: 3, name: 'Stock', say: 'Know what you have and keep it safe', group: 'goods', icon: 'package', topics: [
    { id: 'count', name: 'Stock count', why: 'Unsold stock isn\'t a cost for tax yet, so the year-end count changes your tax bill.', page: ['b-inventory', 'Open Inventory'],
      do: [['shelf', 'month', 'Check your shelf matches Inventory'], ['yearend', 'year', 'Count everything on 31 December']] },
    { id: 'store', name: 'Storage and insurance', why: 'Home insurance may not cover things you keep to sell.',
      do: [['insure', 'once', 'Ask your insurer if stock at home is covered, and get the answer in writing', 1], ['dry', 'once', 'Keep boxes dry, off the floor and out of sunlight'], ['photos', 'once', 'Photograph your stock as proof of what you own']] },
    { id: 'slow', name: 'Slow sellers', why: 'Stock that sits is money you can\'t use for the next order.', page: ['b-analytics', 'Open Analytics'],
      do: [['move', 'month', 'Pick one thing that isn\'t moving: cut the price, bundle it, or keep it on purpose']] },
    { id: 'real', name: 'Real and sealed', why: 'One fake or resealed box can cost you your reputation.',
      each: ['Every box', ['Keep the photos and messages that show where it came from', 'Don\'t sell a box you\'re unsure about']] },
  ] },
  { id: 'sell', step: 4, name: 'Sell', say: 'List it, price it, look after the buyer', group: 'people', icon: 'shopping-bag', topics: [
    { id: 'where', name: 'Where you sell', why: 'Each marketplace has its own fees and its own rules for businesses.', page: ['b-channels', 'Open Selling channels'],
      do: [['accounts', 'once', 'Check each marketplace knows you\'re a business', 1]],
      know: [['Cardmarket asks business sellers for proof of registration. Outside Germany, it also asks for a VAT number before you can sell to other countries.', 'cardmarket', 'cardmarket'],
        ['Vinted doesn\'t list Ireland for business accounts yet, so check what it allows before you sell there.', 'vinted', 'vinted']] },
    { id: 'price', name: 'Pricing', why: 'A sale only counts if there\'s money left at the end of it.', page: ['b-sales', 'Open Sales log'],
      each: ['Every sale', ['Take off fees, postage and packaging', 'Take off the true cost of the box', 'Don\'t go below your lowest price']] },
    { id: 'list', name: 'Listings', why: 'A clear listing sells faster and leads to fewer arguments.',
      each: ['Every listing', ['Your own photos of the actual item', 'Condition, language and what\'s included', 'The full price with delivery']],
      do: [['template', 'once', 'Write one listing template and reuse it']],
      know: [['Online buyers should be able to see your business name, address, phone, email and the total price before they buy.', 'ccpc']] },
    { id: 'buyers', name: 'Buyers and invoices', why: 'Repeat buyers cost nothing to find.', page: ['b-invoices', 'Open Invoices'],
      each: ['Every sale', ['Reply the same day', 'Save the buyer\'s country, because it counts for VAT', 'Send an invoice if the buyer is a business']] },
  ] },
  { id: 'ship', step: 5, name: 'Ship', say: 'Get it there safely, with proof', group: 'people', icon: 'truck', topics: [
    { id: 'pack', name: 'Packing', why: 'Your photos are your proof if something goes wrong.',
      each: ['Every parcel', ['Photograph the item, then the packed box', 'Protect the corners and fill empty space', 'Put a copy of the address inside']] },
    { id: 'send', name: 'Sending', why: 'Until the buyer has the parcel, the loss is yours.', page: ['b-sales', 'Open Sales log'],
      each: ['Every parcel', ['Keep the proof of postage', 'Fill in the customs form if it\'s leaving the EU', 'Mark the sale as shipped']],
      do: [['insure', 'once', 'Pick a value above which you always use tracked, insured post']],
      know: [['Business sellers have to refund orders that get lost in the post.', 'cardmarket']] },
    { id: 'packaging', name: 'Packaging rules', why: 'Some EU countries make online sellers register for the packaging they send.',
      do: [['list', 'once', 'List the EU countries you post to'], ['germany', 'once', 'Sort out German registration before you post there', 1], ['ask', 'once', 'Ask each marketplace if it handles this for you']],
      know: [['Germany: if you post to buyers there from abroad, you must join its packaging register and name a representative in Germany. The register says there are no exemptions.', 'german']] },
    { id: 'lost', name: 'Lost or damaged', why: 'Claims have deadlines, so act the day you hear.',
      each: ['Every problem', ['Open a claim with the courier', 'Send your photos and proof of postage', 'Refund or replace, then log it']] },
  ] },
  { id: 'paid', step: 6, name: 'Get paid', say: 'Collect it, then send it back to savings', group: 'money', icon: 'coins', topics: [
    { id: 'payouts', name: 'Payouts', why: 'Marketplaces hold your money for a while, so it\'s easy to lose track.', page: ['b-sales', 'Open Sales log'],
      do: [['match', 'week', 'Match payouts to sales and mark them as paid'], ['fees', 'month', 'Check the fees you paid are the fees you logged']] },
    { id: 'back', name: 'Back to savings', why: 'This closes the loop. The money earns interest until the next order.', page: ['money', 'Open Money'],
      each: ['Every payout', ['Mark the sale as paid', 'Move the money to savings on the Money page']] },
    { id: 'disputes', name: 'Disputes', why: 'The seller with the better proof usually wins.',
      each: ['Every dispute', ['Answer before the deadline', 'Send photos, tracking and messages', 'Keep refunds inside the marketplace']] },
  ] },
  { id: 'tax', name: 'Tax', say: 'Know what you owe before it\'s due', group: 'base', icon: 'receipt', topics: [
    { id: 'income', name: 'Income tax', why: 'You pay tax on profit, once a year, and nobody sends you a bill.', page: ['b-dashboard', 'Open Dashboard'],
      do: [['register', 'once', 'Register with Revenue as self-employed', 1], ['aside', 'month', 'Check the estimate and keep that much in savings'], ['file', 'year', 'File your tax return and pay by 31 October']],
      know: [['Register for Income Tax through Revenue\'s online service, then use it to file and pay.', 'register'], ['You may not need to pay preliminary tax in your first year.', 'prelim']] },
    { id: 'vat', name: 'VAT limit', why: 'Passing the limit changes your prices, so see it coming.', page: ['b-dashboard', 'Open Dashboard'],
      do: [['meter', 'month', 'Look at the VAT meter'], ['fees', 'once', 'Ask an accountant if marketplace fees from abroad mean you must register sooner']],
      know: [['The limit is €85,000 of sales in a year for goods.', 'vat'], ['Once a sale takes you past it, you have 30 days to apply.', 'vatWho'], ['Buying more than €41,000 of goods from other EU countries also means registering.', 'vatOther']] },
    { id: 'eu', name: 'Selling to the EU', why: 'Sales to people in other EU countries have their own, much lower limit.', page: ['b-sales', 'Open Sales log'],
      each: ['Every sale', ['Set the buyer\'s country']],
      know: [['Above €10,000 a year, VAT is due in the buyer\'s country. One online return, the One Stop Shop, can cover them all.', 'euVat']] },
    { id: 'records', name: 'Records', why: 'A cost you can\'t show proof of is hard to claim. With no receipt, keep your own record and the bank transfer.', page: ['b-expenses', 'Open Expenses'],
      do: [['expenses', 'month', 'Log every expense with a photo of the receipt'], ['platforms', 'year', 'Check marketplace totals match your Sales log']],
      know: [['Keep receipts and sales records for six years.', 'records'], ['Marketplaces report sellers to tax offices. Only small sellers, under 30 sales and €2,000 a year, are left out.', 'dac7']] },
    { id: 'partner', name: 'Closing the partnership', why: 'A few things are still open after a partnership ends.', when: 'partnership',
      do: [['split', 'once', 'Agree the final split of stock, money and debts in writing'], ['return', 'once', 'Ask an accountant about your share of the partnership profit', 1]],
      know: [['A partnership doesn\'t pay the tax itself. Each partner is taxed on their own share.', 'partner']] },
  ] },
  { id: 'rules', name: 'Rules', say: 'What the law expects from a seller', group: 'base', icon: 'file-check', topics: [
    { id: 'name', name: 'Business name', why: 'Trading under a name that isn\'t your own means registering it.',
      do: [['cro', 'once', 'Register your business name with the CRO', 1]],
      know: [['You have to register if you trade under any name that isn\'t your true surname.', 'cro']] },
    { id: 'returns', name: 'Returns and faults', why: 'Online buyers can change their mind, even when nothing is wrong.', page: ['b-sales', 'Open Sales log'],
      each: ['Every return', ['Check the box is still sealed', 'Refund within 14 days, the way they paid', 'Log the refund']],
      do: [['message', 'once', 'Write a short returns message and send it with every order']],
      know: [['Buyers have 14 days from delivery to cancel. If you don\'t tell them, they get up to 12 months more.', 'ccpc'], ['You can refund less if they handled it in a way that lowered its value.', 'ccpc'],
        ['If something is faulty, they have 30 days to reject it for a full refund.', 'ccpc'], ['If you open your own website, an EU rule from June 2026 asks for a cancel button on it.', 'cancel']] },
    { id: 'safety', name: 'Product safety', why: 'Imported boxes are often made for another market, so details can be missing.',
      do: [['contact', 'once', 'Check your boxes for the maker\'s address and an EU contact', 1], ['ask', 'once', 'Ask your supplier for the EU contact if it\'s missing']],
      know: [['Online listings must show the maker\'s name and contact details, a picture and any warnings. If the maker is outside the EU, they must show an EU contact too.', 'gpsr'],
        ['If you import from outside the EU yourself, you take on extra duties as the importer.', 'safety']] },
    { id: 'privacy', name: 'Buyer details', why: 'You hold people\'s names and addresses, so keep them safe.',
      do: [['only', 'once', 'Keep buyer details only in this hub and the marketplaces'], ['clear', 'year', 'Delete addresses saved anywhere else']] },
  ] },
  { id: 'control', name: 'Control', say: 'Small habits that stop big surprises', group: 'base', icon: 'compass', topics: [
    { id: 'review', name: 'Monthly review', why: 'Ten minutes a month beats worrying every day.', page: ['b-analytics', 'Open Analytics'],
      do: [['three', 'month', 'Note your best seller, your worst seller and one thing to change']] },
    { id: 'backup', name: 'Backups', why: 'Your records are the business. Keep a copy somewhere else.', page: ['!exportBackup', 'Export backup'],
      do: [['export', 'month', 'Export a backup and store it safely']] },
    { id: 'blocked', name: 'If an account is blocked', why: 'A marketplace can pause your account without warning.',
      do: [['two', 'once', 'Keep at least two places to sell'], ['copies', 'once', 'Save your listings and photos outside the marketplace']] },
    { id: 'away', name: 'Time off', why: 'Exams and holidays are easier when buyers know.',
      each: ['Every break', ['Post everything that\'s sold', 'Turn on holiday mode everywhere', 'Tell open buyers when you\'re back']] },
    { id: 'help', name: 'When to get help', why: 'An hour with an accountant can save you far more than it costs.',
      do: [['accountant', 'once', 'Find an accountant before your first tax return']],
      know: [['Good times to ask: the VAT meter passes 75%, you want to hire someone, or you\'re thinking about a company.']] },
  ] },
];
const GROUPS = { money: ['Money', '#1f8a4c'], goods: ['Stock', '#2f6fd6'], people: ['Customers', '#8b4fb3'], base: ['Underneath it all', '#9a5b00'] };
const EVERY = { week: ['This week', 'Every week'], month: ['This month', 'Every month'], year: ['This year', 'Every year'], once: ['Set up once', 'Once'] };

// ---------- sums (no page needed, so they can be tested) ----------
// A tick counts for the week, month or year it was made in, then clears itself.
function periodKey(every, day) {
  if (every === 'year') return day.slice(0, 4);
  if (every === 'month') return day.slice(0, 7);
  if (every === 'week') { const d = new Date(day + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7); return d.toISOString().slice(0, 10); }
  return 'done';
}
const findTopic = key => { const [b, t] = String(key || '').split('.'), B = MAP.find(x => x.id === b); return B && { b: B, t: B.topics.find(x => x.id === t) }; };
// Every check, as one flat list: the guide's own plus any the user added.
function checks(saved, facts) {
  const out = [], S = saved || {}, F = facts || {};
  MAP.forEach(b => b.topics.forEach(t => {
    if (t.when && !F[t.when]) return;
    const key = b.id + '.' + t.id;
    (t.do || []).forEach(d => out.push({ id: key + '.' + d[0], key, every: d[1], text: d[2], first: !!d[3] }));
    (S.own || []).filter(o => o.key === key).forEach(o => out.push({ id: o.id, key, every: o.every, text: o.text, own: true }));
  }));
  (S.own || []).filter(o => o.key === 'own').forEach(o => out.push({ id: o.id, key: 'own', every: o.every, text: o.text, own: true })); // jobs that belong to no topic
  return out.map(c => Object.assign(c, { hidden: !!(S.hide || {})[c.id], star: !!(S.star || {})[c.id] }));
}
const under = (c, key) => !key || c.key === key || c.key.startsWith(key + '.');
const isDone = (c, saved, day) => ((saved && saved.done) || {})[c.id] === periodKey(c.every, day);
// Starred jobs still to do, the soonest to come round first. The Review page shows these.
const important = (saved, facts, day) => checks(saved, facts).filter(c => c.star && !c.hidden).map(c => Object.assign(c, { done: isDone(c, saved, day) })).sort((a, b) => Object.keys(EVERY).indexOf(a.every) - Object.keys(EVERY).indexOf(b.every));
function search(q, facts) {
  const words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean); if (!words.length) return [];
  const hits = [];
  MAP.forEach(b => b.topics.forEach(t => {
    if (t.when && !(facts || {})[t.when]) return;
    const name = (b.name + ' ' + t.name).toLowerCase(), all = [name, t.why, (t.each || ['', []])[1].join(' '), (t.do || []).map(d => d[2]).join(' '), (t.know || []).map(k => k[0]).join(' ')].join(' ').toLowerCase();
    if (words.every(w => all.includes(w))) hits.push({ key: b.id + '.' + t.id, b, t, score: words.filter(w => name.includes(w)).length });
  }));
  return hits.sort((a, b) => b.score - a.score);
}
window.BizMapCore = { MAP, SRC, GROUPS, EVERY, periodKey, checks, under, isDone, important, search, findTopic };

if (!document.getElementById('bm-body')) return; // the tests load this file without the page

// ---------- saved state and live figures ----------
const $ = id => document.getElementById(id);
const esc = s => escapeHtml(String(s == null ? '' : s));
const icon = n => `<svg class="ic" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const eur = n => (Math.round(n || 0) < 0 ? '−' : '') + '€' + Math.abs(Math.round(n || 0)).toLocaleString('en-IE');
const many = (n, one, more) => n + ' ' + (n === 1 ? one : more || one + 's');
const day = d => new Date(d + 'T12:00:00').toLocaleDateString('en-IE', { day: 'numeric', month: 'long', year: 'numeric' });
const FACTS = () => { const p = DB.bz && bzSettings().partnership; return { partnership: !!(p && p.end && p.end < today()) }; };
function saved() { return DB.bizMap || {}; }
function edit(part) { const m = DB.bizMap = DB.bizMap || {}; return m[part] = m[part] || (part === 'own' ? [] : {}); }
const open = key => checks(saved(), FACTS()).filter(c => !c.hidden && under(c, key) && !isDone(c, saved(), today()));

// Reads the rest of the hub once per render. If one figure fails, the others still show.
function readLive() {
  const L = { line: {}, need: [], topic: {} }, safe = f => { try { return f(); } catch (e) { console.warn('Business map figure', e); return null; } };
  const need = (key, text) => L.need.push({ key, text }), now = today(), y = now.slice(0, 4), bz = DB.bz || {};
  const I = safe(() => bzInsights()), M = safe(() => window.mnCycle && window.mnCycle()), T = safe(() => bzTaxFor(y)), st = safe(() => bzSettings()), U = safe(() => window.bzSupplier && window.bzSupplier());
  const V = safe(() => BzCalc.thresholdStatus(bz.sales, st, y)), D = safe(() => BzCalc.nextDeadlines(st.deadlines, now)) || [];
  const coming = (bz.orders || []).filter(o => o.status === 'Ordered').length, unsent = (bz.sales || []).filter(s => s.cashStatus === 'unshipped').length;
  if (V && V.vat.level !== 'ok') need('tax.vat', `Sales are at ${Math.round(Math.max(V.vat.pct, V.vat.prevPct))}% of the VAT limit`);
  if (V && V.eu.level !== 'ok') need('tax.eu', `EU sales are at ${Math.round(Math.max(V.eu.pct, V.eu.prevPct))}% of the EU limit`);
  if (unsent) need('ship.send', `${many(unsent, 'sale')} to send`);
  if (I && I.fulf7) need('ship.send', `${many(I.fulf7, 'delivery or collection', 'deliveries or collections')} due this week`);
  if (M && M.waitingC > 0) need('fund.float', `${eur(M.waitingC / 100)} is waiting to go to savings`);
  if (I && I.pendingCount) need('paid.payouts', `${many(I.pendingCount, 'sale')} not marked as paid, worth ${eur(I.awaitingRevenue)}`);
  // The year-end count: a reminder from mid December until the count is entered or mid January passes.
  const md = now.slice(5), stockYear = md >= '12-10' ? y : md <= '01-15' ? String(+y - 1) : '';
  if (stockYear && !(bz.stockSnapshots || []).some(s => s.date === stockYear + '-12-31' && s.countedC != null)) need('stock.count', md >= '12-10' ? 'Count your stock on 31 December' : `Enter your 31 December ${stockYear} stock count`);
  D.filter(d => d.daysLeft <= 45).forEach(d => need('tax.income', `${d.label}, ${d.daysLeft ? 'in ' + many(d.daysLeft, 'day') : 'today'}`));
  if (I && I.unpaidInvestors) need('fund.investors', `${many(I.unpaidInvestors, 'investor deal')} to settle, ${eur(I.owed)}`);
  if (I && I.lowStock) need('stock.count', `${many(I.lowStock, 'item')} running low`);
  if (U && U.late) need('buy.arrive', `${many(U.late, 'supplier order')} running late`);
  if (U && U.missing) need('buy.supplier', `${many(U.missing, 'supplier order')} missing proof`);
  if ((bz.sales || []).length && !(bz.expenses || []).length) need('tax.records', 'No expenses logged yet');
  if (V && V.noCountry) need('tax.eu', `${many(V.noCountry, 'sale')} with no buyer country`);
  L.line = {
    fund: M ? `${eur(Math.max(0, M.freeC) / 100)} free` : '', buy: coming ? `${coming} on the way` : 'None on the way', stock: I ? `${eur(I.stock)} in stock` : '',
    sell: I && I.cur ? `${eur(I.cur.revenue)} this month` : '', ship: unsent + (I ? I.fulf.length : 0) ? `${unsent + (I ? I.fulf.length : 0)} to send` : 'All sent',
    paid: I ? (I.pendingCount ? `${eur(I.awaitingRevenue)} to come` : 'All paid') : '', tax: T ? `${eur(T.est.total / 100)} so far` : '',
    rules: (n => n ? `${n} to set up` : 'All set up')(open('rules').length), control: (n => n ? many(n, 'check') + ' left' : 'All done')(open('control').length),
  };
  const ch = (bz.channels || []).filter(c => c.status === 'Active'), sup = [...new Set((bz.orders || []).map(o => (o.supplier || '').trim().toLowerCase()).filter(Boolean))];
  L.channels = ch.map(c => (c.name || '').toLowerCase());
  L.topic = {
    'fund.float': M && `${eur(M.savingsC / 100)} in savings, ${eur(Math.max(0, M.freeC) / 100)} free for orders${M.taxC ? ` and ${eur(M.taxC / 100)} held for tax` : ''}.`,
    'fund.investors': I && (I.unpaidInvestors ? `${eur(I.owed)} owed on ${many(I.unpaidInvestors, 'deal')}.` : 'Nothing owed right now.'),
    'buy.supplier': sup.length === 1 ? 'All your orders so far are from one supplier.' : sup.length ? `You've ordered from ${sup.length} suppliers.` : '',
    'buy.arrive': coming ? `${many(coming, 'order')} on the way.` : '', 'stock.count': I && `${eur(I.stock)} of stock at cost.`,
    'sell.where': ch.length ? ch.map(c => c.name + (c.feePercent ? ` (${c.feePercent}% fee)` : '')).join(', ') + '.' : '',
    'paid.payouts': I && (I.pendingCount ? `${eur(I.awaitingRevenue)} still to come from ${many(I.pendingCount, 'sale')}.` : 'Every sale is marked as paid.'),
    'tax.income': T && `About ${eur(T.est.total / 100)} for ${y} so far, on ${eur(T.profit / 100)} of profit.`,
    'tax.vat': V && `${eur(V.vat.cur / 100)} of sales in ${y}, ${Math.round(V.vat.pct)}% of the limit.`,
    'tax.eu': V && `${eur(V.eu.cur / 100)} of EU sales in ${y}${V.noCountry ? `, but ${many(V.noCountry, 'sale')} ${V.noCountry === 1 ? 'has' : 'have'} no country yet` : ''}.`,
    'tax.records': (n => `${many(n, 'expense')} logged in ${y}.`)((bz.expenses || []).filter(e => String(e.date || '').startsWith(y)).length),
    'control.review': I && I.cur ? `${eur(I.cur.revenue)} of sales and ${eur(I.cur.profit)} profit this month.` : '',
  };
  return L;
}

// ---------- page ----------
let S = { view: 'map', b: null, t: null, q: '', all: false }, L = null, cam = null, _seen = null, _noteTimer = 0;
const branch = id => MAP.find(b => b.id === id);
const topics = b => { const F = FACTS(); return b.topics.filter(t => !t.when || F[t.when]); };
const narrow = () => $('bm-map') && $('bm-map').clientWidth < 520;

function renderBizMap() {
  const el = $('bm-body'); if (!el) return;
  if (el.contains(document.activeElement) && document.activeElement.matches('textarea,input')) return; // a sync shouldn't interrupt typing
  L = readLive();
  el.innerHTML = `<div class="bm-bar">
      <div class="bm-tabs" role="group" aria-label="View">${[['map', 'Map'], ['list', 'Checklist']].map(([v, n]) => `<button type="button" data-v="${v}" aria-pressed="${S.view === v}" onclick="bmView('${v}')">${n}</button>`).join('')}</div>
      <input type="search" id="bm-q" aria-label="Search the map" placeholder="Search, like VAT or refund" value="${esc(S.q)}" oninput="bmSearch(this.value)">
    </div>
    <div id="bm-main"></div>
    <p class="bm-foot">A guide, not legal or tax advice. Rules last checked on ${day(CHECKED)}.</p>`;
  paintMain();
}
function paintMain() {
  const el = $('bm-main');
  document.querySelectorAll('.bm-tabs button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === S.view && !S.q)));
  if (_seen) { _seen.disconnect(); _seen = null; }
  if (S.q) { el.innerHTML = resultsHtml(); return; }
  if (S.view === 'list') { el.innerHTML = listHtml(); return; }
  el.innerHTML = `<div class="bm-grid"><div class="bm-left"><div class="bm-map" id="bm-map"><div class="bm-world" id="bm-world"></div>
      <div class="bm-zoom"><button type="button" onclick="bmZoom(1.2)" aria-label="Zoom in">${icon('plus')}</button><button type="button" onclick="bmZoom(1/1.2)" aria-label="Zoom out"><span aria-hidden="true">−</span></button><button type="button" onclick="bmFit()">Fit</button></div></div>
      <ul class="bm-legend" aria-label="Colours">${Object.values(GROUPS).map(g => `<li><i style="background:${g[1]}"></i>${g[0]}</li>`).join('')}</ul></div>
    <section class="card bm-panel" id="bm-panel" aria-label="Details"></section></div>`;
  wireMap(); paintMap(false); paintPanel();
  _seen = new ResizeObserver(() => paintMap(false)); _seen.observe($('bm-map'));
}

// ---------- the map ----------
// Six steps in a ring, clockwise from the top left, and three branches underneath. Sizes are in map units.
function layout() {
  const n = narrow(), bw = n ? 144 : 164, bh = n ? 72 : 68, x = n ? 92 : 214, gap = n ? 100 : 146, P = {};
  const cy = n ? -gap * 1.5 - 44 : 0;
  P.me = { x: 0, y: cy, w: n ? 328 : 168, h: n ? 72 : 112 };
  [['fund', -1, -1], ['buy', 1, -1], ['stock', 1, 0], ['sell', 1, 1], ['ship', -1, 1], ['paid', -1, 0]].forEach(([id, sx, sy]) => { P[id] = { x: sx * x, y: sy * gap, w: bw, h: bh, side: sx }; });
  ['tax', 'rules', 'control'].forEach((id, i) => { P[id] = { x: (i - 1) * (n ? 112 : 180), y: n ? gap + 112 : gap + 132, w: n ? 104 : bw, h: n ? 64 : bh, side: 0 }; });
  const T = [];
  if (S.b && !n) {
    const b = P[S.b], list = topics(branch(S.b)), tw = 200, th = 52, g = 12;
    list.forEach((t, i) => {
      if (b.side) T.push({ t, x: b.x + b.side * (b.w / 2 + 48 + tw / 2), y: Math.max(-150, Math.min(150, b.y)) + (i - (list.length - 1) / 2) * (th + g), w: tw, h: th });
      else { const w = Math.min(148, (620 - 10 * (list.length - 1)) / list.length); T.push({ t, down: 1, x: (i - (list.length - 1) / 2) * (w + 10), y: b.y + b.h / 2 + 56 + 46, w, h: 92 }); }
    });
  }
  return { P, T, n };
}
function bounds(list) {
  const x0 = Math.min(...list.map(p => p.x - p.w / 2)), x1 = Math.max(...list.map(p => p.x + p.w / 2)), y0 = Math.min(...list.map(p => p.y - p.h / 2)), y1 = Math.max(...list.map(p => p.y + p.h / 2));
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 };
}
const box = p => `left:${p.x - p.w / 2}px;top:${p.y - p.h / 2}px;width:${p.w}px;height:${p.h}px`;
function paintMap(smooth) {
  const map = $('bm-map'), world = $('bm-world'); if (!map || !map.clientWidth) return;
  const { P, T, n } = layout(), name = (DB.bz && bzSettings().business.name) || 'Your business', needs = {};
  L.need.forEach(x => { const b = x.key.split('.')[0]; needs[b] = (needs[b] || 0) + 1; });
  const keep = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.k : null;
  map.classList.toggle('narrow', n);
  world.innerHTML = wires(P, T, n) + `<button type="button" class="bm-me" data-k="me" style="${box(P.me)}" onclick="bmPick()"><strong>${esc(name)}</strong><span>${L.need.length ? many(L.need.length, 'thing needs', 'things need') + ' you' : 'Nothing needs you'}</span></button>`
    + (n ? '' : `<span class="bm-under" style="left:${P.rules.x - 150}px;top:${P.rules.y - P.rules.h / 2 - 30}px;width:300px">Underneath it all</span>`)
    + MAP.map(b => `<button type="button" class="bm-node${S.b === b.id ? ' on' : S.b ? ' dim' : ''}" data-k="${b.id}" style="${box(P[b.id])};--c:${GROUPS[b.group][1]}" aria-expanded="${S.b === b.id}" onclick="bmPick('${b.id}',null,event)">
        <span class="bm-ic">${icon(b.icon)}</span><span class="bm-tx"><strong>${b.step ? `<i>${b.step}</i> ` : ''}${b.name}</strong><small>${esc(L.line[b.id] || b.say)}</small></span>${needs[b.id] ? `<span class="bm-flag"><span class="sr-only">Needs you: </span>${needs[b.id]}</span>` : ''}</button>`).join('')
    + T.map(({ t, x, y, w, h, down }, i) => { const key = S.b + '.' + t.id, left = open(key).length; return `<button type="button" class="bm-topic${S.t === t.id ? ' on' : ''}${smooth === 'grow' ? ' grow' : ''}${down ? ' down' : ''}" data-k="${key}" style="${box({ x, y, w, h })};--c:${GROUPS[branch(S.b).group][1]};animation-delay:${i * 30}ms" onclick="bmPick('${S.b}','${t.id}',event)"><span>${esc(t.name)}</span>${(t.do || []).length ? (left ? `<small>${left} to do</small>` : `<em>${icon('check')}<span class="sr-only">All done</span></em>`) : ''}</button>`; }).join('');
  if (keep) { const f = world.querySelector(`[data-k="${keep}"]`); if (f) f.focus({ preventScroll: true }); }
  const all = Object.values(P).concat(n ? [] : [{ x: 0, y: P.rules.y - 62, w: 10, h: 10 }]), B = bounds(S.b && !n ? [P[S.b], P.me].concat(T) : all), pad = n ? 8 : 20, vw = map.clientWidth;
  const fit = Math.min((vw - pad * 2) / B.w, n ? 1.15 : (640 - pad * 2) / B.h, 1.12);
  if (n) map.style.height = Math.round(B.h * fit + pad * 2) + 'px'; else map.style.height = '';
  cam = { s: fit, x: vw / 2 - B.x * fit, y: map.clientHeight / 2 - B.y * fit };
  if (!n) { const s = Math.min(fit, (map.clientHeight - pad * 2) / B.h); cam = { s, x: vw / 2 - B.x * s, y: map.clientHeight / 2 - B.y * s }; }
  move(!!smooth);
}
function move(smooth) { const w = $('bm-world'); w.classList.toggle('glide', smooth); w.style.transform = `translate(${cam.x}px,${cam.y}px) scale(${cam.s})`; }
function wires(P, T, n) {
  const loop = ['fund', 'buy', 'stock', 'sell', 'ship', 'paid'], out = [];
  if (!n) loop.forEach(id => { const p = P[id], sx = p.side, x0 = P.me.x + sx * P.me.w / 2, x1 = p.x - sx * p.w / 2, y0 = p.y ? Math.sign(p.y) * 30 : 0; out.push(`<path class="spoke${S.b === id ? ' on' : ''}" style="--c:${GROUPS[branch(id).group][1]}" d="M${x0} ${y0} C${(x0 + x1) / 2} ${y0} ${(x0 + x1) / 2} ${p.y} ${x1} ${p.y}"/>`); });
  loop.forEach((id, i) => {
    const a = P[id], b = P[loop[(i + 1) % 6]], g = 7;
    const d = a.y === b.y ? `M${a.x + Math.sign(b.x - a.x) * (a.w / 2 + g)} ${a.y - (n ? 0 : Math.sign(b.x - a.x) * 14)} H${b.x - Math.sign(b.x - a.x) * (b.w / 2 + g + 3)}` : `M${a.x} ${a.y + Math.sign(b.y - a.y) * (a.h / 2 + g)} V${b.y - Math.sign(b.y - a.y) * (b.h / 2 + g + 3)}`;
    out.push(`<path class="flow${S.b ? ' dim' : ''}" d="${d}" marker-end="url(#bm-arrow)"/>`);
  });
  T.forEach(t => { const b = P[S.b], c = GROUPS[branch(S.b).group][1];
    out.push(b.side ? (() => { const x0 = b.x + b.side * b.w / 2, x1 = t.x - b.side * t.w / 2, m = (x0 + x1) / 2; return `<path class="twig" style="--c:${c}" d="M${x0} ${b.y} C${m} ${b.y} ${m} ${t.y} ${x1} ${t.y}"/>`; })()
      : `<path class="twig" style="--c:${c}" d="M${b.x} ${b.y + b.h / 2} C${b.x} ${b.y + b.h / 2 + 30} ${t.x} ${b.y + b.h / 2 + 26} ${t.x} ${t.y - t.h / 2}"/>`); });
  return `<svg class="bm-wires" width="1" height="1" aria-hidden="true"><defs><marker id="bm-arrow" viewBox="0 0 8 8" refX="5" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M1 1 L6 4 L1 7" fill="none" stroke="#77776f" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></marker></defs>${out.join('')}</svg>`;
}
function wireMap() {
  const map = $('bm-map'); let drag = null;
  map.addEventListener('pointerdown', e => { if (e.pointerType === 'touch' || e.button || e.target.closest('button') || narrow()) return; drag = { x: e.clientX - cam.x, y: e.clientY - cam.y }; map.setPointerCapture(e.pointerId); map.classList.add('grab'); });
  map.addEventListener('pointermove', e => { if (!drag) return; cam.x = e.clientX - drag.x; cam.y = e.clientY - drag.y; move(false); });
  ['pointerup', 'pointercancel'].forEach(k => map.addEventListener(k, () => { drag = null; map.classList.remove('grab'); }));
  map.addEventListener('wheel', e => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); const r = map.getBoundingClientRect(); zoomAt(e.deltaY < 0 ? 1.1 : 1 / 1.1, e.clientX - r.left, e.clientY - r.top, false); }, { passive: false });
}
function zoomAt(f, x, y, smooth) { const s = Math.max(0.5, Math.min(1.8, cam.s * f)), k = s / cam.s; cam = { s, x: x - (x - cam.x) * k, y: y - (y - cam.y) * k }; move(smooth); }
const bmZoom = f => { const m = $('bm-map'); zoomAt(f, m.clientWidth / 2, m.clientHeight / 2, true); };
const bmFit = () => paintMap(true);

// ---------- the panel beside it ----------
function checkHtml(c, where) {
  const done = isDone(c, saved(), today()), T = where && findTopic(c.key); // a job of your own has no topic
  return `<li class="${done ? 'done' : ''}"><label><input type="checkbox" ${done ? 'checked' : ''} onchange="bmTick('${c.id}',this.checked)"><span>${esc(c.text)}${where ? '' : `<small>${EVERY[c.every][1]}</small>`}</span></label>${T ? `<button type="button" class="bm-tag" style="--c:${GROUPS[T.b.group][1]}" onclick="bmPick('${T.b.id}','${T.t.id}',event)"><span class="sr-only">Open </span>${esc(T.t.name)}</button>` : ''}<button type="button" class="bm-hide bm-star" onclick="bmStar('${c.id}')" aria-pressed="${c.star}" aria-label="Important: ${esc(c.text)}" title="${c.star ? 'Remove the star' : 'Mark as important. It shows in Review'}">${icon('star')}</button><button type="button" class="bm-hide" onclick="bmHide('${c.id}')" aria-label="Hide: ${esc(c.text)}" title="Hide this check">${icon('x')}</button></li>`;
}
function topicHtml(b, t) {
  const key = b.id + '.' + t.id, list = checks(saved(), FACTS()).filter(c => c.key === key && !c.hidden), live = L.topic[key], need = L.need.filter(n => n.key === key), all = topics(b), i = all.indexOf(t), next = all[i + 1];
  const know = (t.know || []).filter(k => !k[2] || L.channels.some(c => c.includes(k[2])));
  return `<button type="button" class="bm-back" onclick="bmPick('${b.id}',null,event)">${icon('chevron-left')} ${b.name}</button>
    <h3 tabindex="-1" id="bm-h">${esc(t.name)}</h3><p class="bm-why">${esc(t.why)}</p>
    ${live ? `<p class="bm-live">${esc(live)}</p>` : ''}${need.filter(n => !live || !/^(Sales are|EU sales)/.test(n.text)).slice(0, 1).map(n => `<p class="bm-now">${icon('triangle-alert')} ${esc(n.text)}</p>`).join('')}
    ${t.each ? `<h4>${t.each[0]}</h4><ol class="bm-each">${t.each[1].map(x => `<li>${esc(x)}</li>`).join('')}</ol>` : ''}
    ${list.length ? `<h4>Tick off</h4><ul class="bm-checks">${list.map(c => checkHtml(c)).join('')}</ul>` : ''}
    ${know.length ? `<h4>Good to know</h4><ul class="bm-know">${know.map(k => `<li>${esc(k[0])}${k[1] ? ` <a href="${SRC[k[1]][1]}" target="_blank" rel="noopener">${esc(SRC[k[1]][0])}</a>` : ''}</li>`).join('')}</ul>` : ''}
    ${t.page ? `<button type="button" class="btn btn-secondary btn-sm bm-open" onclick="bmOpen('${t.page[0]}')">${t.page[1]}</button>` : ''}
    <details class="bm-more"${(saved().notes || {})[key] ? ' open' : ''}><summary>Your notes</summary><textarea aria-label="Your notes on ${esc(t.name)}" rows="3" maxlength="2000" placeholder="Anything you want to remember" oninput="bmNote('${key}',this.value)" onblur="bmNoteSave()">${esc((saved().notes || {})[key] || '')}</textarea></details>
    <details class="bm-more"><summary>Add your own check</summary><form onsubmit="bmAdd(event,'${key}')"><input type="text" aria-label="What to check" maxlength="120" placeholder="What to check" required><select aria-label="How often">${Object.keys(EVERY).map(k => `<option value="${k}">${EVERY[k][1]}</option>`).join('')}</select><button class="btn btn-secondary btn-sm">Add</button></form></details>
    ${next ? `<button type="button" class="bm-next" onclick="bmPick('${b.id}','${next.id}',event)"><span>Next: ${esc(next.name)}</span>${icon('chevron-right')}</button>` : ''}`;
}
function rowsHtml(list) { return `<ul class="bm-rows">${list.map(r => `<li><button type="button" onclick="bmPick('${r.b}',${r.t ? `'${r.t}'` : 'null'},event)"><span>${esc(r.text)}${r.sub ? `<small>${esc(r.sub)}</small>` : ''}</span>${icon('chevron-right')}</button></li>`).join('')}</ul>`; }
function paintPanel() {
  const el = $('bm-panel'); if (!el) return;
  const b = S.b && branch(S.b), t = b && S.t && topics(b).find(x => x.id === S.t);
  if (t) { el.innerHTML = topicHtml(b, t); return; }
  if (b) {
    const after = b.step && MAP[b.step % 6];
    el.innerHTML = `<button type="button" class="bm-back" onclick="bmPick(null,null,event)">${icon('chevron-left')} Whole map</button><h3 tabindex="-1" id="bm-h">${b.name}</h3><p class="bm-why">${esc(b.say)}.</p>
      ${rowsHtml(topics(b).map(x => { const n = L.need.find(q => q.key === b.id + '.' + x.id), left = open(b.id + '.' + x.id).length; return { b: b.id, t: x.id, text: x.name, sub: n ? n.text : left ? `${left} to tick off` : '' }; }))}
      ${after ? `<button type="button" class="bm-next" onclick="bmPick('${after.id}',null,event)"><span>Then: ${after.name}</span>${icon('chevron-right')}</button>` : ''}`;
    return;
  }
  const show = S.all ? L.need : L.need.slice(0, 4), week = open('').filter(c => c.every === 'week');
  el.innerHTML = `<h3 tabindex="-1" id="bm-h">Needs you now</h3>
    ${L.need.length ? rowsHtml(show.map(n => { const f = findTopic(n.key); return { b: f.b.id, t: f.t.id, text: n.text }; })) : '<p class="bm-why">Nothing right now.</p>'}
    ${L.need.length > 4 && !S.all ? `<button type="button" class="bm-link" onclick="bmAll()">Show ${L.need.length - 4} more</button>` : ''}
    ${week.length ? `<h4>This week</h4><ul class="bm-checks">${week.map(c => checkHtml(c)).join('')}</ul>` : ''}
    <h4>How it works</h4><p class="bm-why">Savings pay for stock. Stock sells, you post it, and buyers pay you. The money goes back to savings for the next order. Tax, rules and good habits keep the loop safe. Pick any part to see what to do.</p>`;
}
function resultsHtml() {
  const hits = search(S.q, FACTS());
  return `<section class="card bm-results" aria-live="polite"><h3>${hits.length ? many(hits.length, 'match', 'matches') : 'Nothing found'}</h3>${hits.length ? rowsHtml(hits.map(h => ({ b: h.b.id, t: h.t.id, text: h.t.name, sub: `${h.b.name}. ${h.t.why}` }))) : '<p class="bm-why">Try a shorter word, like "tax" or "post".</p>'}</section>`;
}
function listHtml() {
  const all = checks(saved(), FACTS()).sort((a, b) => b.star - a.star), seen = all.filter(c => !c.hidden), hid = all.filter(c => c.hidden), d = today();
  const card = k => { const list = seen.filter(c => c.every === k), n = list.filter(c => isDone(c, saved(), d)).length, now = c => c.first || c.star || c.key === 'own', first = list.filter(now), rest = list.filter(c => !now(c));
    const body = k === 'once' ? `<h4>Start with these</h4><ul class="bm-checks">${first.map(c => checkHtml(c, 1)).join('')}</ul><details class="bm-more"${S.rest ? ' open' : ''} ontoggle="bmRest(this.open)"><summary>The rest, when you have time (${rest.filter(c => !isDone(c, saved(), d)).length} left)</summary><ul class="bm-checks">${rest.map(c => checkHtml(c, 1)).join('')}</ul></details>` : `<ul class="bm-checks">${list.map(c => checkHtml(c, 1)).join('')}</ul>`;
    return `<section class="card bm-card"><div class="bm-card-h"><h3>${EVERY[k][0]}</h3><span>${n === list.length ? 'All done' : `${n} of ${list.length} done`}</span></div><div class="bm-prog" aria-hidden="true"><i style="transform:scaleX(${list.length ? n / list.length : 0})"></i></div>${body}</section>`; };
  return `<section class="card bm-card bm-new"><h3>Add your own job</h3><form onsubmit="bmAdd(event,'own')"><input type="text" aria-label="Your job" maxlength="120" placeholder="What needs doing" required><select aria-label="How often">${['once', 'week', 'month', 'year'].map(k => `<option value="${k}">${EVERY[k][1]}</option>`).join('')}</select><label><input type="checkbox" checked>Important</label><button class="btn btn-secondary btn-sm">Add</button></form><p>Press the star beside any job to make it important. Important jobs show in Review.</p></section><div class="bm-lists"><div>${['week', 'month', 'year'].map(card).join('')}</div><div>${card('once')}${hid.length ? `<details class="bm-more bm-hidden"><summary>Hidden (${hid.length})</summary><ul class="bm-rows">${hid.map(c => `<li class="bm-hid"><span>${esc(c.text)}</span><button type="button" class="bm-link" onclick="bmShow('${c.id}')">Bring back</button></li>`).join('')}</ul></details>` : ''}</div></div>`;
}

// ---------- actions ----------
function bmPick(b, t, ev) {
  const was = S.b, fromMap = S.view === 'map' && !S.q;
  if (fromMap && !t && b && b === S.b && !S.t && ev && ev.currentTarget && ev.currentTarget.classList.contains('bm-node')) b = null; // pressing an open branch closes it
  bmNoteSave(); S.b = b || null; S.t = t || null; S.q = ''; S.view = 'map'; $('bm-q').value = '';
  if (!fromMap) { paintMain(); window.scrollTo(0, 0); } else { paintMap(S.b && S.b !== was ? 'grow' : 'glide'); paintPanel(); }
  const h = $('bm-h'), small = window.innerWidth <= 1100, keys = ev && ev.detail === 0;
  if (h && (small || keys || (ev && ev.currentTarget && ev.currentTarget.closest && ev.currentTarget.closest('#bm-panel')))) h.focus({ preventScroll: true });
  if (small && S.b) $('bm-panel').scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
}
function refresh() {
  if (!$('bm-main')) return; // ticked from Review before the map was ever opened
  L = readLive();
  if (S.view === 'list') { const y = window.scrollY; $('bm-main').innerHTML = listHtml(); window.scrollTo(0, y); } else { paintMap(false); paintPanel(); }
}
function bmTick(id, on) {
  const c = checks(saved(), FACTS()).find(x => x.id === id); if (!c) return;
  if (on) edit('done')[id] = periodKey(c.every, today()); else delete edit('done')[id];
  save(); refresh(); const back = document.querySelector(`.bm-checks input[onchange*="'${id}'"]`); if (back) back.focus({ preventScroll: true });
}
function bmHide(id) { edit('hide')[id] = 1; save(); refresh(); }
function bmStar(id) {
  const s = edit('star'); if (s[id]) delete s[id]; else s[id] = 1; save(); refresh();
  const b = document.querySelector(`#bm-main .bm-star[onclick*="'${id}'"]`); if (b && currentPageId === 'b-map') b.focus({ preventScroll: true });
}
const bmImportant = all => important(saved(), FACTS(), today()).filter(c => all || !c.done);
function bmAddImportant(text) { const id = 'own' + uid(); edit('own').push({ id, key: 'own', every: 'once', text }); edit('star')[id] = 1; save(); refresh(); }
function bmShow(id) { delete edit('hide')[id]; save(); refresh(); }
function bmAdd(ev, key) {
  ev.preventDefault(); const f = ev.target, text = f.querySelector('input').value.trim(); if (!text) return;
  const id = 'own' + uid(), imp = f.querySelector('input[type=checkbox]');
  edit('own').push({ id, key, every: f.querySelector('select').value, text }); if (imp && imp.checked) edit('star')[id] = 1; save(); refresh();
}
let _note = null;
function bmNote(key, v) { _note = [key, v]; clearTimeout(_noteTimer); _noteTimer = setTimeout(bmNoteSave, 800); }
function bmNoteSave() {
  clearTimeout(_noteTimer); if (!_note) return; const [k, v] = _note, n = edit('notes'); _note = null;
  if (v.trim()) n[k] = v; else delete n[k]; save();
}
function bmView(v) { bmNoteSave(); S.view = v; S.q = ''; $('bm-q').value = ''; paintMain(); }
function bmSearch(q) { bmNoteSave(); S.q = q.trim(); paintMain(); }
function bmAll() { S.all = true; paintPanel(); }
function bmRest(on) { S.rest = on; }
function bmOpen(page) { bmNoteSave(); if (page[0] === '!') window[page.slice(1)](); else showPage(page); }
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || currentPageId !== 'b-map' || document.querySelector('.modal-overlay.open') || (e.target.matches && e.target.matches('textarea,input,select')) || !S.b || S.view !== 'map') return;
  const at = S.t ? S.b + '.' + S.t : S.b; bmPick(S.t ? S.b : null, null); const f = document.querySelector(`#bm-world [data-k="${at}"]`); if (f) f.focus({ preventScroll: true });
});
Object.assign(window, { renderBizMap, bmPick, bmZoom, bmFit, bmTick, bmStar, bmImportant, bmAddImportant, bmHide, bmShow, bmAdd, bmNote, bmNoteSave, bmView, bmSearch, bmAll, bmRest, bmOpen });
})();
