// Experiences: trips you're planning (and what to book, by when), nights out, get-togethers and new things, and how they went.
// Trips stay in DB.trips, so the calendar and pack lists keep working. Everything else is DB.experiences.
(function () {
const pad = n => String(n).padStart(2, '0');
const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const addDays = (ds, n) => { const d = new Date(ds + 'T12:00:00'); d.setDate(d.getDate() + n); return iso(d); };
const days = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 86400000);
const num = v => { const n = parseFloat(String(v == null ? '' : v).replace(/[^\d.-]/g, '')); return isFinite(n) ? n : 0; };

const KINDS = { out: 'Night out', party: 'Party', together: 'Get-together', event: 'Event or show', new: 'Something new', solo: 'On my own', sport: 'Sport or outdoors', other: 'Other' };
// What to book for a trip, and how long before you leave. Flights: about 8 weeks for a European route (12 in summer
// or at Christmas). A room: about 4 weeks (8 in peak season). Insurance: the day the flights are booked, so cancellation is covered.
const BOOK = {
  flight: { name: 'Flights', first: 'Flights there and back', weeks: [8, 12], why: 'Short flights in Europe are usually cheapest about 8 weeks out, or 12 in summer and at Christmas' },
  stay: { name: 'Somewhere to stay', first: 'Somewhere to stay', weeks: [4, 8], why: 'Rooms are usually cheapest about a month out, earlier in peak season' },
  insurance: { name: 'Travel insurance', first: 'Travel insurance', weeks: [8, 12], why: 'Get it the day you book flights, so it covers you if you have to cancel' },
  transfer: { name: 'Getting around', first: 'From the airport and back', weeks: [2, 2], why: 'Trains and buses rarely sell out. Two weeks gives you time to compare' },
  passport: { name: 'Passport and documents', first: 'Check your passport and EHIC card', weeks: [6, 6], why: 'A renewal can take weeks, so check early. The EHIC card covers EU trips' },
  activity: { name: 'Tickets and activities', first: '', weeks: [2, 3], why: 'Popular places sell out, so book anything you really want to see early' },
  other: { name: 'Other', first: '', weeks: [0, 0], why: '' },
};

// Which picture suits a place. Anything unknown gets one of the town pictures, always the same one.
const PLACE = [
  ['campus', /\b(university|college|campus|rally|homecoming|notre dame|oxford|cambridge|harvard|yale)\b/i],
  ['castle', /\b(edinburgh|scotland|glasgow|inverness|cardiff|wales|kilkenny|luxembourg|transylvania|castle)\b/i],
  ['mountains', /\b(ski\w*|snowboard\w*|hik\w+|trek\w*|mountains?|alps|dolomites|andorra|switzerland|austria|innsbruck|chamonix|norway|iceland|nepal|peru|georgia|tbilisi|armenia|azerb\w*|baku|slovenia|patagonia|tatras|zakopane)\b/i],
  ['coast', /\b(amalfi|positano|sorrento|capri|naples|napoli|italy|sicily|calabria|cinque terre|croatia|dubrovnik|split|montenegro|kotor|malta|madeira|santorini|lake como)\b/i],
  ['beach', /\b(beach|island|sun holiday|cannes|nice|riviera|zante|zakynthos|corfu|crete|kos|rhodes|mykonos|ibiza|m[ae]jorca|mallorca|menorca|tenerife|lanzarote|canar\w+|malaga|marbella|algarve|albufeira|magaluf|ayia napa|cyprus|bali|phuket|thailand|hawaii|miami|cancun|dubai|turkey|antalya)\b/i],
  ['cathedral', /\b(milan\w*|barcelona|paris|rome|roma|florence|cologne|seville|madrid|reims|vatican|valencia|lisbon|porto)\b/i],
  ['oldtown', /\b(prague|praha|vienna|budapest|krak[oó]w|riga|tallinn|vilnius|bruges|munich|copenhagen|stockholm|warsaw|gdansk|bratislava|ljubljana|dresden|dublin|galway|belfast)\b/i],
  ['metro', /\b(london|new york|nyc|chicago|boston|tokyo|osaka|seoul|hong kong|singapore|berlin|amsterdam|los angeles|toronto|manchester|liverpool|frankfurt)\b/i],
];
const COLOURS = { campus: 'dusk', castle: 'night', mountains: 'field', coast: 'dusk', beach: 'day', cathedral: 'rose', oldtown: 'rose', metro: 'night' };
// Three kinds of thing on the page: trips, going out, and trying something.
const OUT = ['out', 'party', 'together', 'event'];

// The parts that only read data, kept apart so they can be tested.
const Core = {
  KINDS, BOOK, addDays, days,
  group: kind => OUT.includes(kind) ? 'out' : 'new',
  // The picture for a trip: the one you chose, or the first place it recognises in the name, then in the places you'll go.
  picture(t) {
    const find = s => { let best = null, at = 1e9; PLACE.forEach(([k, re]) => { const m = String(s || '').match(re); if (m && m.index < at) { best = k; at = m.index; } }); return best; };
    const any = ['oldtown', 'cathedral', 'metro'], h = [...String(t.title || '')].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 9973, 7), kind = t.scene || find(t.title) || find((t.places || []).map(p => p.name).join(', ')) || any[h % 3];
    const m = t.startDate ? +t.startDate.slice(5, 7) : 0, cold = m === 12 || m === 1;
    return { kind, colours: cold && kind !== 'beach' ? 'winter' : COLOURS[kind] || 'rose', snow: cold && kind !== 'beach' };
  },
  // What's left to book, trip by trip, the most urgent trip first.
  bookGroups(db, day) { const g = new Map(); Core.toBook(db, day).forEach(r => { if (!g.has(r.trip)) g.set(r.trip, { trip: r.trip, rows: [], late: 0 }); const x = g.get(r.trip); x.rows.push(r); x.late += +r.late; }); return [...g.values()]; },
  // Summer holidays and Christmas cost more and sell out sooner.
  peak: ds => { const m = +ds.slice(5, 7), d = +ds.slice(8, 10); return m >= 6 && m <= 8 || (m === 12 && d >= 15) || (m === 1 && d <= 6); },
  // When to book something for a trip leaving on `start`. Never earlier than today.
  bookBy(kind, start, day) { const b = BOOK[kind] || BOOK.other, w = b.weeks[Core.peak(start) ? 1 : 0]; if (!start || !w) return ''; const d = addDays(start, -7 * w); return d < day ? day : d; },
  // The usual list for a new trip.
  usual(start, day, abroad) { return ['flight', 'stay', 'insurance', 'transfer'].concat(abroad === false ? [] : ['passport']).map(kind => ({ kind, title: BOOK[kind].first, bookBy: Core.bookBy(kind, start, day), status: 'todo' })); },
  state(t, day) { const s = t.startDate, e = t.endDate || s; return !s ? 'idea' : e < day ? 'done' : s <= day ? 'now' : 'soon'; },
  // How far along a trip's bookings are.
  sum(t) {
    const b = t.bookings || [], open = b.filter(x => x.status !== 'booked'), next = open.filter(x => x.bookBy).sort((a, c) => a.bookBy.localeCompare(c.bookBy))[0] || null;
    return { total: b.length, booked: b.length - open.length, spent: b.filter(x => x.status === 'booked').reduce((a, x) => a + num(x.cost), 0), guess: open.reduce((a, x) => a + num(x.cost), 0), next };
  },
  // Everything still to book across trips that haven't happened, the latest first.
  toBook(db, day) {
    return (db.trips || []).filter(t => Core.state(t, day) !== 'done').flatMap(t => (t.bookings || []).filter(b => b.status !== 'booked').map(b => ({ trip: t, b, late: !!b.bookBy && b.bookBy < day, left: b.bookBy ? days(day, b.bookBy) : null })))
      .sort((a, c) => (a.b.bookBy || '9').localeCompare(c.b.bookBy || '9') || (a.trip.startDate || '9').localeCompare(c.trip.startDate || '9'));
  },
  // Trips and plans on one list. `check` holds plans whose date has passed: did you go?
  feed(db, day) {
    const xs = db.experiences || [], trips = db.trips || [];
    const plan = xs.filter(x => x.status === 'plan'), went = xs.filter(x => x.status === 'went');
    const coming = trips.filter(t => ['soon', 'now'].includes(Core.state(t, day))).map(t => ({ trip: t, date: t.startDate }))
      .concat(plan.filter(x => x.date && x.date >= day).map(x => ({ x, date: x.date }))).sort((a, b) => a.date.localeCompare(b.date) || String((a.x || {}).time || '').localeCompare(String((b.x || {}).time || '')));
    const done = trips.filter(t => Core.state(t, day) === 'done').map(t => ({ trip: t, date: t.startDate })).concat(went.map(x => ({ x, date: x.date || '' }))).sort((a, b) => b.date.localeCompare(a.date));
    return { check: plan.filter(x => x.date && x.date < day).sort((a, b) => b.date.localeCompare(a.date)), coming, ideas: plan.filter(x => !x.date).concat(trips.filter(t => Core.state(t, day) === 'idea')), done };
  },
  // How much you've been doing. Trips count once each.
  stats(db, day) {
    const went = (db.experiences || []).filter(x => x.status === 'went' && x.date), trips = (db.trips || []).filter(t => t.startDate && t.startDate <= day);
    const all = went.map(x => ({ date: x.date, stretch: !!x.stretch })).concat(trips.map(t => ({ date: t.startDate, stretch: !!t.stretch })));
    const m = day.slice(0, 7), y = day.slice(0, 4), last = addDays(m + '-01', -1).slice(0, 7), n = f => all.filter(f).length;
    return { month: n(a => a.date.slice(0, 7) === m), last: n(a => a.date.slice(0, 7) === last), year: n(a => a.date.slice(0, 4) === y), stretch: n(a => a.date.slice(0, 4) === y && a.stretch), trips: trips.filter(t => t.startDate.slice(0, 4) === y).length };
  },
};
window.XpCore = Core;
if (/tests\.html/.test(location.pathname)) return;

// ---------- the page ----------
const $ = id => document.getElementById(id), root = () => $('xp-root');
const esc = s => escapeHtml(String(s == null ? '' : s));
const icon = n => `<svg class="ic" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const N = (n, one, many) => n + ' ' + (n === 1 ? one : many || one + 's');
const eur = n => '€' + Math.round(n).toLocaleString('en-IE');
const fmt = (ds, o) => new Date(ds + 'T12:00:00').toLocaleDateString('en-GB', o || { day: 'numeric', month: 'short' });
const when = ds => { const n = days(today(), ds); return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n === -1 ? 'Yesterday' : n < 0 ? N(-n, 'day') + ' ago' : 'In ' + n + ' days'; };
const range = t => t.startDate ? (t.endDate && t.endDate !== t.startDate ? `${fmt(t.startDate)} to ${fmt(t.endDate, t.endDate.slice(0, 4) === today().slice(0, 4) ? undefined : { day: 'numeric', month: 'short', year: 'numeric' })}` : fmt(t.startDate)) : 'No dates yet';
const who = t => !t.companions ? '' : /^(just me|me|solo|alone|on my own)$/i.test(t.companions.trim()) ? 'On your own' : 'With ' + t.companions;
const xs = () => DB.experiences || (DB.experiences = []);
const trip = id => (DB.trips || []).find(t => t.id === id);
const V = { trip: '', more: {}, focus: '' };
const art = t => { const p = Core.picture(t); return XpArt.scene(p.kind, p.colours, p.snow); }, ink = t => XpArt.ink(Core.picture(t).colours);

const dateBox = ds => ds ? `<span class="xp-d"><b>${+ds.slice(8, 10)}</b>${fmt(ds, { month: 'short' })}</span>` : `<span class="xp-d xp-d0">${icon('lightbulb')}</span>`;
const xpRow = (x, day) => `<li><button type="button" class="xp-row" data-act="edit" data-k="${esc(x.id)}">${dateBox(x.date)}<span class="xp-t"><b>${esc(x.title)}</b><small>${esc([KINDS[x.kind], x.time, x.with ? 'with ' + x.with : '', x.place].filter(Boolean).join(', '))}</small>${x.status === 'went' && x.reflect ? `<span class="xp-q">${esc(x.reflect)}</span>` : ''}</span><span class="xp-r">${x.status === 'plan' && x.date ? when(x.date) : ''}${x.stretch ? '<small>Out of comfort zone</small>' : ''}</span></button></li>`;
// Pictures for things to try, from a word in the name.
const TRY = [['chef-hat', /cook|bak|kitchen|food|recipe/i], ['mountain', /climb|boulder|hik|mountain|trek/i], ['dumbbell', /gym|flip|gymnast|box|martial|judo|train|fitness|lift/i], ['briefcase', /start.?up|business|entrepreneur|pitch|network/i], ['music', /music|guitar|piano|sing|dj|dance|dancing/i], ['palette', /art|paint|draw|pottery|ceramic|craft/i], ['book-open', /read|book|language|course|learn|chess|debat/i], ['handshake', /volunteer|charity|help/i], ['sun', /surf|swim|sea|sail|kayak|outdoor|camp/i], ['users', /club|society|meet/i]];
const tryIcon = x => (TRY.find(([, re]) => re.test(x.title)) || [x.kind === 'sport' ? 'dumbbell' : x.kind === 'solo' ? 'compass' : 'sprout'])[0];
const tint = x => [...x.id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 9973, 7) % 5;
const low1 = s => s.charAt(0).toLowerCase() + s.slice(1);
const span = t => t.startDate ? `${fmt(t.startDate)}${t.endDate && t.endDate !== t.startDate ? ' to ' + fmt(t.endDate) : ''}` : 'No dates yet';
const progress = t => { const s = Core.sum(t); return s.total ? `<span class="xp-strip" aria-hidden="true">${(t.bookings || []).map(b => `<i class="${b.status === 'booked' ? 'on' : ''}"></i>`).join('')}</span><small>${s.booked === s.total ? 'All booked' : `${s.booked} of ${s.total} booked`}</small>` : ''; };
function banner(t, day, page) {
  const st = Core.state(t, day), n = st === 'now' ? days(day, t.endDate || t.startDate) : t.startDate ? days(day, t.startDate) : null;
  const count = st === 'now' ? (n === 0 ? ['Last', 'day'] : [n, n === 1 ? 'day left' : 'days left']) : st === 'soon' ? [n, n === 1 ? 'day to go' : 'days to go'] : null;
  return `${art(t)}<span class="xp-ban-t">${page ? `<h2 tabindex="-1" id="xp-h">${esc(t.title)}</h2>` : `<b>${esc(t.title)}</b>`}<span>${esc([st === 'now' ? 'You\'re there now' : '', st === 'now' ? 'until ' + fmt(t.endDate || t.startDate) : range(t), low1(who(t))].filter(Boolean).join(', '))}</span></span>${count ? `<span class="xp-count"><b>${count[0]}</b>${count[1]}</span>` : ''}`;
}
const poster = (t, day) => `<li><button type="button" class="xp-poster" data-act="trip" data-k="${esc(t.id)}"><span class="xp-print" style="color:${ink(t)}">${art(t)}<b>${esc(t.title)}</b></span><span class="xp-cap"><span>${esc(span(t))}</span><small>${esc([t.startDate ? when(t.startDate) : '', low1(who(t))].filter(Boolean).join(', '))}</small>${progress(t)}</span></button></li>`;
const stamp = t => `<li><button type="button" class="xp-stamp" data-act="trip" data-k="${esc(t.id)}"><i><span>${art(t)}</span></i><b>${esc(t.title.replace(/\s+(19|20)\d\d$/, ''))}</b><small>${esc(fmt(t.startDate, { month: 'short', year: 'numeric' }))}${t.stretch ? ', comfort zone' : ''}</small></button></li>`;
const ticket = x => `<li><button type="button" class="xp-ticket" style="--c:${XpArt.tone(x.kind)}" data-act="edit" data-k="${esc(x.id)}"><span class="xp-stub">${x.date ? `<small>${fmt(x.date, { weekday: 'short' })}</small><b>${+x.date.slice(8, 10)}</b><small>${fmt(x.date, { month: 'short' })}</small>` : '<small>Any</small><small>night</small>'}</span><span class="xp-tbody"><small>${esc(KINDS[x.kind])}</small><b>${esc(x.title)}</b><small>${esc([x.time, x.with ? 'with ' + x.with : '', x.place].filter(Boolean).join(', ') || (x.date ? '' : 'No date yet'))}</small>${x.date ? `<small>${when(x.date)}</small>` : ''}</span>${XpArt.ticket(x.kind)}</button></li>`;
const badge = x => `<li><button type="button" class="xp-badge t${tint(x)} ${x.status === 'went' ? 'done' : x.date ? 'set' : ''}" data-act="edit" data-k="${esc(x.id)}"><span>${icon(tryIcon(x))}</span><b>${esc(x.title)}</b><small>${x.status === 'went' ? (x.date ? 'Done ' + fmt(x.date) : 'Done') : x.date ? `${fmt(x.date)}, ${when(x.date).toLowerCase()}` : 'Not yet'}</small></button></li>`;
const head = (t, n, act, label) => `<div class="xp-sh"><h3>${t}${n ? `<span>${n}</span>` : ''}</h3><button type="button" class="xp-link" data-act="${act}">${label}</button></div>`;

// One line until you open it, so what's due next is never hidden. Inside, it's trip by trip.
function toBook(day) {
  const G = Core.bookGroups(DB, day); if (!G.length) return ''; const all = G.flatMap(g => g.rows), late = all.filter(r => r.late).length, on = !!V.more.book, nx = all[0], low = s => s.charAt(0).toLowerCase() + s.slice(1);
  const row = r => `<li class="xp-book${r.late ? ' late' : ''}"><label><input type="checkbox" data-booked="${esc(r.b.id)}" data-trip="${esc(r.trip.id)}"><span class="xp-t"><b>${esc(r.b.title || BOOK[r.b.kind].name)}</b><small>${r.b.bookBy ? (r.late ? `Was due ${fmt(r.b.bookBy)}` : `Book by ${fmt(r.b.bookBy)}, ${when(r.b.bookBy).toLowerCase()}`) : 'No date to book by'}</small></span></label></li>`;
  return `<section class="xp-tb"><h3><button type="button" class="xp-tb-h" aria-expanded="${on}" aria-controls="xp-tb-b" data-act="more" data-k="book">${icon('chevron-right')}<b>${N(all.length, 'thing')} to book</b><span class="${late || nx.left != null && nx.left <= 3 ? 'bad' : ''}">${late ? `${late} late` : nx.b.bookBy ? `Next: ${esc(nx.trip.title)}, ${esc(low(nx.b.title))} by ${fmt(nx.b.bookBy)}` : ''}</span></button></h3>
    <div id="xp-tb-b" ${on ? '' : 'hidden'}>${on ? G.map((g, i) => { const k = 'bk' + g.trip.id, open = V.more[k] === undefined ? i === 0 : V.more[k], n = g.rows[0].b.bookBy; return `<div class="xp-tb-g"><h4><button type="button" aria-expanded="${open}" aria-controls="xp-tb-${esc(g.trip.id)}" data-act="bookgroup" data-k="${esc(g.trip.id)}">${icon('chevron-right')}<span class="xp-thumb">${art(g.trip)}</span><b>${esc(g.trip.title)}</b><small class="${g.late ? 'bad' : ''}">${g.late ? `${g.late} late` : `${g.rows.length} left${n ? ', next by ' + fmt(n) : ''}`}</small></button></h4><ul class="xp-list" id="xp-tb-${esc(g.trip.id)}" ${open ? '' : 'hidden'}>${open ? g.rows.map(row).join('') : ''}</ul></div>`; }).join('') : ''}</div></section>`;
}
function fold(k, label, n, body) { const on = !!V.more[k]; return n ? `<div class="xp-fold"><h4><button type="button" aria-expanded="${on}" aria-controls="xp-f${k}" data-act="more" data-k="${k}">${icon('chevron-right')}${label}<span>${n}</span></button></h4><div id="xp-f${k}" ${on ? '' : 'hidden'}>${on ? body() : ''}</div></div>` : ''; }

function home() {
  const day = today(), F = Core.feed(DB, day), S = Core.stats(DB, day), is = g => i => i.x && Core.group(i.x.kind) === g, nights = F.coming.filter(is('out')).map(i => i.x).concat(F.ideas.filter(v => v.startDate === undefined && Core.group(v.kind) === 'out'));
  const trips = F.coming.filter(i => i.trip).map(i => i.trip), next = trips[0], rest = trips.slice(1).concat(F.ideas.filter(v => v.startDate !== undefined)), been = F.done.filter(i => i.trip).map(i => i.trip), past = F.done.filter(is('out')).map(i => i.x);
  const tries = F.coming.filter(is('new')).map(i => i.x).concat(F.ideas.filter(v => v.startDate === undefined && Core.group(v.kind) === 'new'), F.done.filter(is('new')).map(i => i.x));
  root().innerHTML = `<div class="page-header xp-head"><div><h2>Experiences</h2><p>${S.year ? `${N(S.year, 'thing')} done this year${S.trips ? `, ${S.trips} of them ${S.trips === 1 ? 'a trip' : 'trips'}` : ''}${S.stretch ? `, and ${S.stretch} out of your comfort zone` : ''}` : 'Trips, nights out and new things, and how they went'}</p></div><div class="xp-btns"><button type="button" class="btn btn-secondary" data-act="newtrip">Plan a trip</button><button type="button" class="btn btn-primary" data-act="new">Add an experience</button></div></div>
    ${next ? `<button type="button" class="xp-ban" style="color:${ink(next)}" data-act="trip" data-k="${esc(next.id)}">${banner(next, day)}</button>` : ''}
    ${F.check.length ? `<section class="xp-sec"><h3>Did you go?</h3><ul class="xp-list xp-box">${F.check.map(x => `<li class="xp-check"><span class="xp-t"><b>${esc(x.title)}</b><small>${esc([KINDS[x.kind], fmt(x.date, { weekday: 'long', day: 'numeric', month: 'short' })].filter(Boolean).join(', '))}</small></span><span class="xp-btns"><button type="button" class="btn btn-primary btn-sm" data-act="went" data-k="${esc(x.id)}">I went</button><button type="button" class="btn btn-secondary btn-sm" data-act="skip" data-k="${esc(x.id)}">I didn't</button></span></li>`).join('')}</ul></section>` : ''}
    ${toBook(day)}
    <section class="xp-sec" id="xp-trips">${head('Trips', trips.length, 'newtrip', 'Plan a trip')}${rest.length ? `<ul class="xp-posters">${rest.map(t => poster(t, day)).join('')}</ul>` : next ? '' : '<p class="xp-none">No trips planned. Each one gets its own poster and a list of what to book.</p>'}
      ${been.length ? `<h4 class="xp-h4">Been there</h4><ul class="xp-stamps">${been.map(stamp).join('')}</ul>` : ''}</section>
    <section class="xp-sec" id="xp-out">${head('Going out', nights.length, 'newout', 'Add a night out')}${nights.length ? `<ul class="xp-tickets">${nights.map(ticket).join('')}</ul>` : '<p class="xp-none">Nothing on. Add a party, a gig or a night with friends.</p>'}${fold('nights', 'Past nights', past.length, () => `<ul class="xp-list xp-box">${past.map(x => xpRow(x, day)).join('')}</ul>`)}</section>
    <section class="xp-sec" id="xp-new">${head('New things', tries.length, 'newtry', 'Add with details')}<form class="xp-add" id="xp-idea"><input type="text" id="xp-idea-t" maxlength="140" aria-label="Something you want to try" placeholder="Something you'd like to try, like a cooking class"><button type="submit" class="btn btn-secondary">Add</button></form>${tries.length ? `<ul class="xp-badges">${tries.map(badge).join('')}</ul>` : ''}</section>`;
  if (V.focus) { const f = root().querySelector(V.focus) || root().querySelector('.xp-tb-h'); V.focus = ''; if (f) f.focus({ preventScroll: true }); }
}

function tripPage() {
  const t = trip(V.trip); if (!t) { V.trip = ''; return home(); }
  const day = today(), s = Core.sum(t), st = Core.state(t, day), bs = (t.bookings || []).slice().sort((a, b) => (a.status === 'booked') - (b.status === 'booked') || (a.bookBy || '9').localeCompare(b.bookBy || '9'));
  const pack = (DB.packTrips || []).find(p => p.tripId === t.id || p.name === t.title);
  const brow = b => { const late = b.status !== 'booked' && b.bookBy && b.bookBy < day, why = (BOOK[b.kind] || BOOK.other).why;
    return `<li class="xp-book${late ? ' late' : ''}${b.status === 'booked' ? ' on' : ''}"><label><input type="checkbox" data-booked="${esc(b.id)}" data-trip="${esc(t.id)}" ${b.status === 'booked' ? 'checked' : ''}><span class="xp-t"><b>${esc(b.title || BOOK[b.kind].name)}</b><small>${esc(b.status === 'booked' ? ['Booked', b.when ? fmt(b.when) + (b.time ? ' ' + b.time : '') : '', b.ref ? 'ref ' + b.ref : ''].filter(Boolean).join(', ') : b.bookBy ? (late ? `Was due ${fmt(b.bookBy)}` : `Book by ${fmt(b.bookBy)}, ${when(b.bookBy).toLowerCase()}`) : 'No date to book by')}</small>${b.status !== 'booked' && why && b.bookBy ? `<small class="xp-why">${esc(why)}</small>` : ''}</span></label><span class="xp-r">${num(b.cost) ? eur(num(b.cost)) : ''}${b.status !== 'booked' && num(b.cost) ? '<small>estimate</small>' : ''}</span>${b.link ? `<a class="xp-ic" href="${esc(/^https?:\/\//i.test(b.link) ? b.link : 'https://' + b.link)}" target="_blank" rel="noopener" aria-label="Open the link for ${esc(b.title)}">${icon('link')}</a>` : ''}<button type="button" class="xp-ic" data-act="book" data-k="${esc(b.id)}" aria-label="Edit ${esc(b.title)}">${icon('pencil')}</button></li>`; };
  root().innerHTML = `<button type="button" class="xp-back" data-act="home">${icon('chevron-left')}All experiences</button>
    <div class="xp-ban page" style="color:${ink(t)}">${banner(t, day, true)}</div><div class="xp-btns xp-under"><button type="button" class="btn btn-secondary" data-act="packlist">${pack ? 'Pack list' : 'Make a pack list'}</button><button type="button" class="btn btn-secondary" data-act="edittrip">Edit</button></div>
    ${st !== 'done' || s.total ? `<section class="xp-sec"><div class="xp-sh"><h3>Bookings</h3>${s.total ? `<p>${s.booked} of ${s.total} booked${s.spent ? `, ${eur(s.spent)} spent` : ''}${s.guess ? `, about ${eur(s.guess)} still to pay` : ''}</p>` : ''}</div>
      ${s.total ? `<ul class="xp-list xp-box">${bs.map(brow).join('')}</ul>` : `<div class="xp-box xp-empty"><p>Nothing to book yet. Start with the usual list, flights, a room, insurance and getting from the airport, each with a date to book by.${t.startDate ? '' : ' Add the trip\'s dates first so the dates can be worked out.'}</p><button type="button" class="btn btn-primary" data-act="usual">Add the usual bookings</button></div>`}
      <form class="xp-add" id="xp-bk"><input type="text" id="xp-bk-t" maxlength="120" aria-label="Something else to book" placeholder="Something else to book, like a museum or a show"><button type="submit" class="btn btn-secondary">Add</button></form></section>` : ''}
    <section class="xp-sec"><div class="xp-sh"><h3>Where you're going</h3></div>${(t.places || []).length ? `<ol class="xp-list xp-box xp-places">${t.places.map((p, i) => `<li><span class="xp-n">${i + 1}</span><span class="xp-t"><b>${esc(p.name)}</b>${p.arriveDate ? `<small>${esc(p.departDate && p.departDate !== p.arriveDate ? fmt(p.arriveDate) + ' to ' + fmt(p.departDate) : fmt(p.arriveDate))}</small>` : ''}${p.notes ? `<span class="xp-q">${esc(p.notes)}</span>` : ''}</span><button type="button" class="xp-ic" data-act="place" data-k="${esc(p.id)}" aria-label="Edit ${esc(p.name)}">${icon('pencil')}</button></li>`).join('')}</ol>` : ''}
      <button type="button" class="xp-link" data-act="place">Add a place</button></section>
    <section class="xp-sec"><h3><label for="xp-notes">${st === 'done' ? 'How it went' : 'Notes'}</label></h3><textarea id="xp-notes" class="xp-notes" placeholder="${st === 'done' ? 'What you\'ll remember, what you\'d do differently' : 'Ideas, things to see, what to bring'}">${esc(st === 'done' ? t.reflect || t.notes || '' : t.notes || '')}</textarea>
      ${st === 'done' ? `<label class="xp-tick"><input type="checkbox" id="xp-stretch" ${t.stretch ? 'checked' : ''}>It took me out of my comfort zone</label>` : ''}</section>`;
  if (V.focus) { const f = root().querySelector(V.focus) || $('xp-h'); V.focus = ''; f.focus({ preventScroll: true }); }
}

function renderTrips() { if (!root()) return; const a = document.activeElement; if (a && root().contains(a) && a.value && (a.id === 'xp-notes' || a.matches('.xp-add input'))) return; V.trip ? tripPage() : home(); }

// ---------- one form for everything ----------
let form = null;
function modal(title, fields, onSave, onDelete, after) {
  after = after || renderTrips;
  let el = $('xp-modal');
  if (!el) { el = document.createElement('div'); el.className = 'modal-overlay'; el.id = 'xp-modal'; el.addEventListener('click', e => { if (e.target === el) closeModal('xp-modal'); }); document.body.appendChild(el); }
  const f = (k, l, input) => `<div class="form-group"><label for="xp-f-${k}">${l}</label>${input}</div>`;
  el.innerHTML = `<form class="modal" style="max-width:520px;" id="xp-form" novalidate><div class="modal-header"><div class="modal-title" id="xp-m-h">${esc(title)}</div><button type="button" class="modal-close" aria-label="Close" onclick="closeModal('xp-modal')">×</button></div>
    ${fields.map(x => x.row ? `<div class="form-row">${x.row.map(r => f(r.k, r.l, r.html)).join('')}</div>` : x.html && !x.l ? x.html : f(x.k, x.l, x.html)).join('')}
    <div class="form-actions">${onDelete ? '<button type="button" class="btn btn-danger btn-sm" id="xp-del" style="margin-right:auto;">Delete</button>' : ''}<button type="button" class="btn btn-secondary" onclick="closeModal('xp-modal')">Cancel</button><button type="submit" class="btn btn-primary">Save</button></div></form>`;
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-labelledby', 'xp-m-h');
  $('xp-form').onsubmit = e => { e.preventDefault(); if (onSave() !== false) { closeModal('xp-modal'); save(); after(); } };
  if (onDelete) $('xp-del').onclick = () => { closeModal('xp-modal'); onDelete(); save(); after(); };
  openModal('xp-modal', 'keep'); const first = el.querySelector('input:not([type=checkbox]),select,textarea'); if (first) first.focus();
}
const val = k => ($('xp-f-' + k) || {}).value || '', on = k => !!($('xp-f-' + k) || {}).checked;
const inp = (k, v, type, extra) => `<input type="${type || 'text'}" id="xp-f-${k}" value="${esc(v || '')}" ${extra || ''}>`;
const sel = (k, opts, v) => `<select id="xp-f-${k}">${Object.entries(opts).map(([a, b]) => `<option value="${a}" ${a === v ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select>`;
const need = (k, msg) => { if (val(k).trim()) return true; const i = $('xp-f-' + k); i.setAttribute('aria-invalid', 'true'); i.focus(); showToast(msg); return false; };

function editXp(id, opts) {
  const x = xs().find(e => e.id === id) || Object.assign({ id: uid(), kind: 'out', status: 'plan', date: '' }, opts && opts.fresh), isNew = !xs().includes(x), past = x.status === 'went' || (opts && opts.went);
  modal(isNew ? 'Add an experience' : past ? 'How it went' : 'Edit', [
    { k: 'title', l: 'What', html: inp('title', x.title, 'text', 'maxlength="140" placeholder="e.g. Sam\'s birthday, comedy night, climbing for the first time"') },
    { row: [{ k: 'kind', l: 'Kind', html: sel('kind', KINDS, x.kind) }, { k: 'date', l: 'Date', html: inp('date', x.date, 'date') }, { k: 'time', l: 'Time', html: inp('time', x.time, 'time') }] },
    { row: [{ k: 'with', l: 'Who with', html: inp('with', x.with, 'text', 'placeholder="Leave empty if it\'s just you"') }, { k: 'place', l: 'Where', html: inp('place', x.place) }] },
    { row: [{ k: 'cost', l: 'Cost (€)', html: inp('cost', x.cost, 'text', 'inputmode="decimal"') }, { k: 'status', l: 'Did it happen?', html: sel('status', { plan: 'Not yet', went: 'Yes, I went', skip: 'No, I didn\'t go' }, past ? 'went' : x.status) }] },
    { k: 'reflect', l: past ? 'How did it go?' : 'Notes', html: `<textarea id="xp-f-reflect" rows="3" placeholder="${past ? 'What you\'ll remember, who you met, what you\'d do again' : 'Tickets, what to bring, why you want to go'}">${esc(x.reflect || '')}</textarea>` },
    { html: `<label class="xp-tick"><input type="checkbox" id="xp-f-stretch" ${x.stretch ? 'checked' : ''}>It took me out of my comfort zone</label>` },
  ], () => {
    if (!need('title', 'Say what it is')) return false;
    Object.assign(x, { title: val('title').trim(), kind: val('kind'), date: val('date'), time: val('time'), with: val('with').trim(), place: val('place').trim(), cost: val('cost').trim(), reflect: val('reflect').trim(), stretch: on('stretch') });
    x.status = val('status') === 'skip' ? 'skip' : val('status'); if (x.status === 'skip') { xs().splice(xs().indexOf(x), 1); if (!isNew) showToast(`${x.title} removed, as you didn't go`, [['Undo', () => { x.status = 'plan'; xs().push(x); save(); renderTrips(); }]]); return; }
    if (isNew) xs().push(x);
  }, isNew ? null : () => { const i = xs().indexOf(x); xs().splice(i, 1); showToast(`${x.title} deleted`, [['Undo', () => { xs().splice(i, 0, x); save(); renderTrips(); }]]); });
}
function editTrip(id) {
  const t = trip(id) || { id: uid(), title: '', startDate: '', endDate: '', companions: '', notes: '', places: [], bookings: [] }, isNew = !trip(id);
  modal(isNew ? 'Plan a trip' : 'Edit trip', [
    { k: 'title', l: 'Where to', html: inp('title', t.title, 'text', 'maxlength="100" placeholder="e.g. Lisbon"') },
    { row: [{ k: 'start', l: 'Leave', html: inp('start', t.startDate, 'date') }, { k: 'end', l: 'Come back', html: inp('end', t.endDate, 'date') }] },
    { k: 'scene', l: 'Picture', html: sel('scene', { '': 'Choose for me', oldtown: 'Old town', cathedral: 'Cathedral', metro: 'City lights', castle: 'Castle', beach: 'Beach', coast: 'Seaside village', mountains: 'Mountains', campus: 'Campus' }, t.scene || '') },
    { k: 'with', l: 'Who with', html: inp('with', t.companions, 'text', 'placeholder="Leave empty, or write Just me, for a solo trip"') },
    { html: isNew ? `<label class="xp-tick"><input type="checkbox" id="xp-f-usual" checked>Add the usual bookings, each with a date to book by</label><label class="xp-tick"><input type="checkbox" id="xp-f-abroad" checked>It's abroad, so check my passport</label>` : '' },
  ], () => {
    if (!need('title', 'Say where you\'re going')) return false; if (val('end') && val('start') && val('end') < val('start')) { showToast('The return date is before you leave'); $('xp-f-end').focus(); return false; }
    const moved = t.startDate !== val('start');
    Object.assign(t, { title: val('title').trim(), startDate: val('start'), endDate: val('end'), companions: val('with').trim(), scene: val('scene') });
    if (isNew) { if (on('usual')) t.bookings = Core.usual(t.startDate, today(), on('abroad')).map(b => Object.assign({ id: uid() }, b)); (DB.trips = DB.trips || []).push(t); V.trip = t.id; V.focus = '#xp-h'; }
    // new dates move the book-by dates you didn't set yourself
    else if (moved && t.startDate) (t.bookings || []).forEach(b => { if (b.status !== 'booked' && !b.ownDate) b.bookBy = Core.bookBy(b.kind, t.startDate, today()); });
  }, isNew ? null : () => { if (!confirm(`Delete ${t.title}, with its bookings and places?`)) return; DB.trips = DB.trips.filter(x => x !== t); V.trip = ''; });
}
function editBooking(id) {
  const t = trip(V.trip), b = (t.bookings || []).find(x => x.id === id); if (!b) return;
  modal('Booking', [
    { k: 'title', l: 'What', html: inp('title', b.title || BOOK[b.kind].name, 'text', 'maxlength="120"') },
    { row: [{ k: 'kind', l: 'Kind', html: sel('kind', Object.fromEntries(Object.entries(BOOK).map(([k, v]) => [k, v.name])), b.kind) }, { k: 'status', l: 'Booked?', html: sel('status', { todo: 'Not yet', booked: 'Booked' }, b.status) }] },
    { row: [{ k: 'by', l: 'Book by', html: inp('by', b.bookBy, 'date') }, { k: 'cost', l: b.status === 'booked' ? 'Cost (€)' : 'Cost or estimate (€)', html: inp('cost', b.cost, 'text', 'inputmode="decimal"') }] },
    { row: [{ k: 'when', l: 'Date of it', html: inp('when', b.when, 'date') }, { k: 'time', l: 'Time', html: inp('time', b.time, 'time') }, { k: 'ref', l: 'Reference', html: inp('ref', b.ref) }] },
    { k: 'link', l: 'Link', html: inp('link', b.link, 'url', 'placeholder="The booking or the page to book on"') },
    { k: 'notes', l: 'Notes', html: `<textarea id="xp-f-notes" rows="2">${esc(b.notes || '')}</textarea>` },
  ], () => {
    if (!need('title', 'Say what it is')) return false; if (val('by') !== (b.bookBy || '')) b.ownDate = true;
    Object.assign(b, { title: val('title').trim(), kind: val('kind'), status: val('status'), bookBy: val('by'), cost: val('cost').trim(), when: val('when'), time: val('time'), ref: val('ref').trim(), link: val('link').trim(), notes: val('notes').trim() });
  }, () => { const i = t.bookings.indexOf(b); t.bookings.splice(i, 1); showToast(`${b.title} removed`, [['Undo', () => { t.bookings.splice(i, 0, b); save(); renderTrips(); }]]); });
}
function editPlace(id) {
  const t = trip(V.trip), list = t.places = t.places || [], p = list.find(x => x.id === id) || { id: uid(), name: '' }, isNew = !list.includes(p);
  modal(isNew ? 'Add a place' : 'Edit place', [
    { k: 'name', l: 'Place', html: inp('name', p.name, 'text', 'maxlength="100" placeholder="e.g. Old Town"') },
    { row: [{ k: 'from', l: 'Arrive', html: inp('from', p.arriveDate, 'date') }, { k: 'to', l: 'Leave', html: inp('to', p.departDate, 'date') }] },
    { k: 'notes', l: 'Notes', html: `<textarea id="xp-f-notes" rows="2">${esc(p.notes || '')}</textarea>` },
  ], () => { if (!need('name', 'Name the place')) return false; Object.assign(p, { name: val('name').trim(), arriveDate: val('from'), departDate: val('to'), notes: val('notes').trim() }); if (isNew) list.push(p); },
  isNew ? null : () => { const i = list.indexOf(p); list.splice(i, 1); showToast(`${p.name} removed`, [['Undo', () => { list.splice(i, 0, p); save(); renderTrips(); }]]); });
}

// ---------- actions ----------
function booked(tripId, id, on) {
  const t = trip(tripId), b = t && (t.bookings || []).find(x => x.id === id); if (!b) return;
  b.status = on ? 'booked' : 'todo'; save(); renderTrips();
  if (on) showToast(`${b.title} booked`, [['Undo', () => booked(tripId, id, false)], ['Add the details', () => { V.trip = tripId; renderTrips(); editBooking(id); }]]);
}
function openTrip(id) { V.trip = id; V.focus = '#xp-h'; tripPage(); window.scrollTo(0, 0); }
function went(id, yes) {
  const x = xs().find(e => e.id === id); if (!x) return;
  if (!yes) { const i = xs().indexOf(x); xs().splice(i, 1); save(); renderTrips(); return showToast(`${x.title} removed`, [['Undo', () => { xs().splice(i, 0, x); save(); renderTrips(); }]]); }
  x.status = 'went'; save(); renderTrips(); showToast(`Marked as done: ${x.title}`, [['Say how it went', () => editXp(id)]]);
}
function packList() {
  const t = trip(V.trip); let p = (DB.packTrips || []).find(x => x.tripId === t.id || x.name === t.title);
  if (!p) { p = { id: uid(), name: t.title, date: t.startDate || '', tripId: t.id, items: [] }; (DB.packTrips = DB.packTrips || []).push(p); save(); }
  showPage('l-packlist'); openPackTrip(p.id);
}
const ACT = {
  new: () => editXp(''), newout: () => editXp('', { fresh: { kind: 'out' } }), newtry: () => editXp('', { fresh: { kind: 'new' } }),
  bookgroup: (k, b) => { V.more['bk' + k] = b.getAttribute('aria-expanded') !== 'true'; V.focus = `[data-act=bookgroup][data-k="${CSS.escape(k)}"]`; renderTrips(); },
  newtrip: () => editTrip(''), edit: editXp, trip: openTrip, edittrip: () => editTrip(V.trip), book: editBooking, place: k => editPlace(k || ''), packlist: packList,
  went: k => went(k, true), skip: k => went(k, false),
  home: () => { const id = V.trip; V.trip = ''; home(); const b = root().querySelector(`[data-act=trip][data-k="${CSS.escape(id)}"]`); if (b) b.focus({ preventScroll: true }); },
  more: k => { V.more[k] = !V.more[k]; V.focus = `[data-act=more][data-k="${k}"]`; renderTrips(); },
  usual: () => { const t = trip(V.trip); t.bookings = (t.bookings || []).concat(Core.usual(t.startDate, today(), true).map(b => Object.assign({ id: uid() }, b))); save(); V.focus = '.xp-book input'; tripPage(); },
};
(function wire() {
  const r = root(); if (!r) return;
  r.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b) ACT[b.dataset.act](b.dataset.k, b); });
  r.addEventListener('change', e => { const t = e.target; if (t.dataset.booked) { V.focus = `[data-booked="${CSS.escape(t.dataset.booked)}"]`; booked(t.dataset.trip, t.dataset.booked, t.checked); if (V.trip && V.focus) tripPage(); } else if (t.id === 'xp-stretch') { trip(V.trip).stretch = t.checked; save(); } });
  r.addEventListener('input', e => { if (e.target.id !== 'xp-notes') return; const t = trip(V.trip); t[Core.state(t, today()) === 'done' ? 'reflect' : 'notes'] = e.target.value; clearTimeout(V.timer); V.timer = setTimeout(save, 600); });
  r.addEventListener('submit', e => {
    e.preventDefault();
    if (e.target.id === 'xp-idea') { const v = $('xp-idea-t').value.trim(); if (!v) return; xs().push({ id: uid(), title: v, kind: 'new', status: 'plan', date: '' }); save(); home(); $('xp-idea-t').focus(); }
    if (e.target.id === 'xp-bk') { const v = $('xp-bk-t').value.trim(), t = trip(V.trip); if (!v) return; (t.bookings = t.bookings || []).push({ id: uid(), kind: 'activity', title: v, status: 'todo', bookBy: Core.bookBy('activity', t.startDate, today()) }); save(); tripPage(); $('xp-bk-t').focus(); }
  });
})();

// Bookings due soon show on Review's to-do list.
function xpReviewTodo(day) { return Core.toBook(DB, day).filter(r => r.b.bookBy && r.left <= 14).map(r => ({ kind: 'booking', id: r.b.id, extra: r.trip.id, text: `Book ${r.b.title.charAt(0).toLowerCase() + r.b.title.slice(1)}`, sub: `${r.trip.title}, ${r.late ? 'was due ' + fmt(r.b.bookBy) : 'by ' + fmt(r.b.bookBy)}`, date: r.b.bookBy, rank: r.late ? 0 : r.left === 0 ? 1 : 3 })); }
function xpToggleBooked(tripId, id) { const t = trip(tripId), b = t && (t.bookings || []).find(x => x.id === id); if (!b) return ''; b.status = b.status === 'booked' ? 'todo' : 'booked'; save(); return b.title; }
// Book-by dates and plans for the calendar.
function xpCalendarItems() {
  return (DB.trips || []).filter(t => Core.state(t, today()) !== 'done').flatMap(t => (t.bookings || []).filter(b => b.bookBy && b.status !== 'booked').map(b => ({ date: b.bookBy, title: `Book: ${b.title}`, sub: t.title })))
    .concat(xs().filter(x => x.status === 'plan' && x.date).map(x => ({ date: x.date, title: x.title, sub: KINDS[x.kind] || '', time: x.time || '' })));
}
// Coming to the page from the menu starts at the overview, unless you asked for a trip.
function xpLand() { V.trip = V.go || ''; V.go = ''; if (V.trip) V.focus = '#xp-h'; }
function xpOpenTrip(id) { V.go = id; showPage('l-trips'); }
window.HubForm = { open: modal, val, on, inp, sel, need }; // the Colleges page uses the same form
Object.assign(window, { renderTrips, xpLand, xpReviewTodo, xpToggleBooked, xpCalendarItems, xpOpenTrip });
})();
