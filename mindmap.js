// Mind map: boxes that open the rest of the hub, show what's going on there, and bring you back.
// Maps are DB.mindMaps. The first one starts from the old single map (DB.collegeMindmap), which is left as it was.
(function () {
const GAP = { x: 56, y: 16, tree: 48, down: 52 };
const TONES = { college: ['College blue', '#2a55b8'], life: ['Life green', '#44704f'], business: ['Business orange', '#b4441c'], plum: ['Plum', '#8a3b5c'], teal: ['Teal', '#1f6f74'], gold: ['Gold', '#80600f'], grey: ['Grey', '#55554d'] };
// Words that mean a section, for boxes you haven't linked yourself.
const WORDS = [
  ['c-essays', /\bsupp?l[ei]?i?m[ae]nt\w*|\bessays?\b|personal statement/i], ['c-commonapp', /common app/i], ['c-recs', /\brec(s|ommend\w*)?\b|letters? of rec/i], ['c-sat', /\bsat\b/i], ['c-colleges', /\bcolleges?\b|\buniversit\w+|\bapplications?\b/i], ['c-leavingcert', /leaving cert|\bcao\b|\bgrades?\b/i], ['c-homework', /\bschool\b|home ?work|\btests?\b|\bstud(y|ying)\b|\bexams?\b/i],
  ['l-looks', /\blm\b|\blooks?(maxx?ing)?\b|\bskin ?care\b|\bgym\b|\bwork ?outs?\b/i], ['l-trips', /\bexperiences?\b|\btrips?\b|\btravel\w*|\bholidays?\b|\bgoing out\b/i], ['l-goals', /\bgoals?\b/i], ['l-todo', /\bto.?dos?\b|\btasks?\b/i], ['l-habits', /\bhabits?\b/i], ['l-journal', /\bjournal\b/i], ['l-ideas', /\bideas?\b/i], ['l-wardrobe', /\bclothes\b|\bwardrobe\b|\boutfits?\b/i],
  ['b-inventory', /\binventory\b|\bstock\b/i], ['b-sales', /\bsales?\b|\bselling\b/i], ['b-calendar', /\borders?\b|\bsuppliers?\b/i], ['b-dashboard', /\bbusiness\b|\bresell\w*|\bpok[eé]mon\b/i], ['money', /\bmoney\b|\bfinances?\b|\binvest\w*|\bsavings?\b/i], ['calendar', /\bcalendar\b/i], ['review', /\breview\b/i],
];
// A map in groups has no lines. The first group is the main column, the next sits under it, the last down the side.
const DAY = [['main', 'Main things today', 'main', true], ['all', 'All day', 'below', false], ['later', 'When I have time', 'side', true]];
const Z = { main: 440, half: 214, side: 210, pad: 20, head: 48, gap: 12, between: 20 };
const areaOf = t => { const [k, v = ''] = String(t || '').split(':'); return k === 'college' || k === 'essays' ? 'college' : k === 'trip' ? 'life' : k !== 'p' ? '' : v.startsWith('c-') ? 'college' : v.startsWith('l-') ? 'life' : v.startsWith('b-') ? 'business' : 'grey'; };

// The parts that only work on a map, kept apart so they can be tested.
const Core = {
  TONES,
  load(db) {
    if ((db.mindMaps || []).length) return db.mindMaps; const m = db.collegeMindmap || {};
    return [{ id: 'main', name: 'My map', layout: 'both', nodes: (m.nodes || []).map(n => ({ id: n.id, text: n.text || '', x: n.x, y: n.y })), edges: (m.edges || []).map(e => ({ from: e.from, to: e.to })) }];
  },
  // Who sits under whom. A box has one parent; any other line to it, or one that would go in a circle, is a dotted link.
  tree(map) {
    const has = new Set(map.nodes.map(n => n.id)), parent = {}, kids = {}, links = []; map.nodes.forEach(n => { kids[n.id] = []; });
    const above = (id, a) => { for (let p = id; p; p = parent[p]) if (p === a) return true; return false; };
    // in groups, lines don't mean anything
    (map.layout === 'zones' ? [] : map.edges.concat(map.nodes.filter(n => n.in).map(n => ({ from: n.in, to: n.id })))).forEach(e => { if (!has.has(e.from) || !has.has(e.to) || e.from === e.to || (!e.link && parent[e.to] === e.from)) return; if (e.link || parent[e.to] || above(e.from, e.to)) return links.push(e); parent[e.to] = e.from; kids[e.from].push(e.to); });
    return { parent, kids, links, roots: map.nodes.filter(n => !parent[n.id]).map(n => n.id) };
  },
  below(T, id) { return T.kids[id].flatMap(k => [k].concat(Core.below(T, k))); },
  depth(T, id) { let d = 0; for (let p = T.parent[id]; p; p = T.parent[p]) d++; return d; },
  // Where every box goes. size(id) gives its measured size; folded branches take no room.
  layout(map, T, size, kind) {
    const pos = {}, shut = id => (map.nodes.find(n => n.id === id) || {}).fold, ks = id => shut(id) ? [] : T.kids[id], down = kind === 'down', memo = {};
    const len = s => down ? s.w : s.h, sum = l => l.reduce((a, k) => a + span(k), 0) + GAP.y * Math.max(0, l.length - 1);
    const span = id => memo[id] || (memo[id] = Math.max(len(size(id)), sum(ks(id))));
    const put = (id, main, from, dir) => { const s = size(id), l = ks(id), S = span(id), at = from + (S - len(s)) / 2; pos[id] = down ? { x: at, y: main, w: s.w, h: s.h, dir: 2 } : { x: dir > 0 ? main : main - s.w, y: at, w: s.w, h: s.h, dir };
      let c = from + (S - sum(l)) / 2; l.forEach(k => { put(k, down ? main + s.h + GAP.down : dir > 0 ? main + s.w + GAP.x : main - s.w - GAP.x, c, dir); c += span(k) + GAP.y; }); };
    let cursor = 0; const big = T.roots.filter(r => T.kids[r].length), alone = T.roots.filter(r => !T.kids[r].length);
    big.forEach(r => {
      const l = ks(r), s = size(r); if (kind !== 'both' || l.length < 4) { put(r, 0, cursor, 1); cursor += span(r) + GAP.tree; return; }
      // four or more branches: half go each way, so the middle stays in the middle
      let right = [], left = l.slice(), half = sum(l) / 2; while (left.length > 1 && sum(right) < half - span(left[0]) / 2) right.push(left.shift());
      const H = Math.max(s.h, sum(right), sum(left)); pos[r] = { x: 0, y: cursor + (H - s.h) / 2, w: s.w, h: s.h, dir: 1 };
      [[right, 1, s.w + GAP.x], [left, -1, -GAP.x]].forEach(([list, dir, x]) => { let c = cursor + (H - sum(list)) / 2; list.forEach(k => { put(k, x, c, dir); c += span(k) + GAP.y; }); }); cursor += H + GAP.tree;
    });
    // boxes on their own sit together in rows
    if (down) alone.forEach(r => { put(r, 0, cursor, 1); cursor += span(r) + GAP.y; }); else { let x = 0, tall = 0; alone.forEach((r, i) => { const s = size(r); if (i && i % 4 === 0) { x = 0; cursor += tall + GAP.y; tall = 0; } pos[r] = { x, y: cursor, w: s.w, h: s.h, dir: 1 }; x += s.w + GAP.y; tall = Math.max(tall, s.h); }); }
    return pos;
  },
  dayZones: () => DAY.map(([id, name, place, daily]) => ({ id, name, place, daily })),
  zoneOf: (map, n) => (map.zones || []).find(z => z.id === n.zone) || null,
  // In groups, a box can hold others: pressing it opens it up. Only one level deep.
  holder: (map, n) => n.in ? map.nodes.find(x => x.id === n.in && !x.in) || null : null,
  parts: (map, id) => map.nodes.filter(n => n.in === id && Core.holder(map, n)),
  putIn(map, id, to) { const n = map.nodes.find(x => x.id === id); if (!to) { const h = Core.holder(map, n); delete n.in; if (h && h.zone) n.zone = h.zone; return true; } if (to === id || Core.parts(map, id).length || (map.nodes.find(x => x.id === to) || { in: 1 }).in) return false; n.in = to; delete n.zone; return true; },
  inZone: (map, z) => map.nodes.filter(n => !Core.holder(map, n) && ((Core.zoneOf(map, n) || {}).id || '') === (z ? z.id : '')),
  // Two to a row, a last one on its own sits in the middle.
  // Groups as panels: main ones and wide ones on the left, side ones down the right. Boxes in no group go last.
  panels(map, size) {
    const pos = {}, rects = {}, zones = (map.zones || []).slice(), loose = Core.inZone(map, null); if (loose.length) zones.push({ id: '', name: 'Not in a group', place: 'below' });
    const left = zones.filter(z => z.place === 'main').concat(zones.filter(z => z.place === 'below')), side = zones.filter(z => z.place === 'side'), W = Z.main + Z.pad * 2;
    const fill = (z, x, y) => { const l = z.id ? Core.inZone(map, z) : loose, two = z.place === 'below', w = z.place === 'main' ? Z.main : two ? Z.half : Z.side; let c = y + Z.head;
      for (let i = 0; i < l.length; i += two ? 2 : 1) { const r = l.slice(i, i + (two ? 2 : 1)), h = Math.max(...r.map(n => size(n.id).h)), mid = two && r.length === 1 ? (Z.half + Z.gap) / 2 : 0; r.forEach((n, k) => { pos[n.id] = { x: x + Z.pad + mid + k * (w + Z.gap), y: c, w, h, dir: 1 }; }); c += h + Z.gap; }
      const h = l.length ? c - Z.gap + Z.pad - y : Z.head + 56; rects[z.id] = { x, y, w: w * (two ? 2 : 1) + (two ? Z.gap : 0) + Z.pad * 2, h }; return y + h; };
    let a = 0, b = 0; left.forEach(z => { a = fill(z, 0, a) + Z.between; }); side.forEach(z => { b = fill(z, left.length ? W + Z.between : 0, b) + Z.between; });
    // the two sides finish level
    const last = side[side.length - 1], lastL = left[left.length - 1]; if (last && lastL) { if (a > b) rects[last.id].h += a - b; else rects[lastL.id].h += b - a; } return { pos, rects };
  },
  // Put a box in a group, at a place in its order.
  toZone(map, id, zone, at) {
    const n = map.nodes.find(x => x.id === id); delete n.in; if (zone) n.zone = zone; else delete n.zone; const l = Core.inZone(map, zone ? { id: zone } : null).filter(x => x !== n); l.splice(at === undefined ? l.length : at, 0, n);
    const rest = map.nodes.filter(x => !l.includes(x)); map.nodes = rest.concat(l);
  },
  bounds(pos) { const p = Object.values(pos); if (!p.length) return { x: 0, y: 0, w: 0, h: 0 }; const x = Math.min(...p.map(a => a.x)), y = Math.min(...p.map(a => a.y)); return { x, y, w: Math.max(...p.map(a => a.x + a.w)) - x, h: Math.max(...p.map(a => a.y + a.h)) - y }; },
  // The line from a box to one under it.
  line(a, b, free) {
    const ac = [a.x + a.w / 2, a.y + a.h / 2], bc = [b.x + b.w / 2, b.y + b.h / 2], up = free ? Math.abs(bc[0] - ac[0]) - (a.w + b.w) / 2 < Math.abs(bc[1] - ac[1]) - (a.h + b.h) / 2 : b.dir === 2, r = Math.round;
    if (up) { const s = bc[1] > ac[1] ? 1 : -1, y1 = ac[1] + s * a.h / 2, y2 = bc[1] - s * b.h / 2, m = (y1 + y2) / 2; return `M${r(ac[0])} ${r(y1)}C${r(ac[0])} ${r(m)} ${r(bc[0])} ${r(m)} ${r(bc[0])} ${r(y2)}`; }
    const s = bc[0] > ac[0] ? 1 : -1, x1 = ac[0] + s * a.w / 2, x2 = bc[0] - s * b.w / 2, m = (x1 + x2) / 2; return `M${r(x1)} ${r(ac[1])}C${r(m)} ${r(ac[1])} ${r(m)} ${r(bc[1])} ${r(x2)} ${r(bc[1])}`;
  },
  // What a box opens: what you chose, or the section its name means.
  guess(text, pages) { const t = String(text || '').trim(), low = t.toLowerCase(), p = pages.find(x => x.label.toLowerCase() === low); if (p) return 'p:' + p.id; const w = WORDS.find(([id, re]) => re.test(t) && pages.some(x => x.id === id)); return w ? 'p:' + w[0] : ''; },
  target: (n, pages) => n.link !== undefined && n.link !== null ? n.link : Core.guess(n.text, pages),
  // Its colour: yours, or the area it opens, or the box above it.
  tone(map, T, id, pages) { for (let p = id, n; p; p = T.parent[p] || (Core.holder(map, n) || {}).id) { n = map.nodes.find(x => x.id === p); if (n.tone && TONES[n.tone]) return n.tone; const a = areaOf(Core.target(n, pages)); if (a) return a; } return 'grey'; },
  progress(map, T, id) { const l = Core.below(T, id).map(k => map.nodes.find(n => n.id === k)).filter(n => n.todo); return { total: l.length, done: l.filter(n => n.todo === 'done').length }; },
  find(map, q) { const s = String(q || '').trim().toLowerCase(); return s ? map.nodes.filter(n => (n.text + ' ' + (n.note || '')).toLowerCase().includes(s)).map(n => n.id) : []; },

  // Changes. Each one edits the map it's given.
  add(map, parent, text, uid, after) {
    const n = { id: 'n' + uid(), text: text || '' }; if (map.plain) n.link = ''; const near = map.layout === 'zones' && map.nodes.find(x => x.id === (after || parent)); if (map.layout === 'zones') { if (near && near.in) n.in = near.in; else if (near && near.zone) n.zone = near.zone; else if (!near && (map.zones || []).length) n.zone = map.zones[0].id; map.nodes.splice(near ? map.nodes.indexOf(near) + 1 : map.nodes.length, 0, n); return n; } const i = after ? map.edges.findIndex(e => e.to === after && e.from === parent && !e.link) : -1; map.nodes.push(n);
    if (parent) { const e = { from: parent, to: n.id }; if (i >= 0) map.edges.splice(i + 1, 0, e); else map.edges.push(e); const p = map.nodes.find(x => x.id === parent); if (p) delete p.fold; } return n;
  },
  remove(map, id) { const gone = new Set([id].concat(Core.below(Core.tree(map), id), Core.parts(map, id).map(n => n.id))); map.nodes = map.nodes.filter(n => !gone.has(n.id)); map.edges = map.edges.filter(e => !gone.has(e.from) && !gone.has(e.to)); return gone.size; },
  // Put a box, with everything under it, somewhere else. '' makes it stand on its own.
  under(map, id, to) {
    const T = Core.tree(map); if (to === id || (to && Core.below(T, id).includes(to)) || (T.parent[id] || '') === (to || '')) return false; delete map.nodes.find(n => n.id === id).in;
    map.edges = map.edges.filter(e => !(e.to === id && e.from === T.parent[id] && !e.link) && !(to && e.link && ((e.from === to && e.to === id) || (e.from === id && e.to === to)))); if (to) { map.edges.push({ from: to, to: id }); delete map.nodes.find(n => n.id === to).fold; } return true;
  },
  order(map, id, at) {
    const T = Core.tree(map), p = T.parent[id], l = (p ? T.kids[p] : T.roots).filter(k => k !== id); l.splice(at, 0, id);
    if (p) { const tree = e => !e.link && e.from === p && T.parent[e.to] === p; map.edges = map.edges.filter(e => !tree(e)).concat(l.map(k => ({ from: p, to: k }))); } else map.nodes = l.map(k => map.nodes.find(n => n.id === k)).concat(map.nodes.filter(n => !l.includes(n.id)));
  },
  join(map, a, b) { const i = map.edges.findIndex(e => e.link && ((e.from === a && e.to === b) || (e.from === b && e.to === a))); if (i >= 0) map.edges.splice(i, 1); else map.edges.push({ from: a, to: b, link: true }); },
  // Ready-made starts.
  make(kind, name, pages, uid) {
    const m = { id: 'm' + uid(), name, layout: 'both', nodes: [], edges: [] }; if (kind === 'day') return Object.assign(m, { layout: 'zones', zones: Core.dayZones() }); const top = Core.add(m, '', name, uid);
    if (kind === 'hub') { top.link = ''; ['College', 'Life', 'Business', 'Everyday'].forEach(g => { const l = pages.filter(p => p.group === g); if (!l.length) return; const b = Core.add(m, top.id, g, uid); b.link = ''; b.tone = { College: 'college', Life: 'life', Business: 'business', Everyday: 'grey' }[g]; l.forEach(p => { Core.add(m, b.id, p.label, uid).link = 'p:' + p.id; }); b.fold = true; }); } // starts closed, so it opens at a size you can read
    if (kind === 'study') { m.plain = true; top.link = ''; top.tone = 'teal'; ['Key ideas', 'Definitions', 'Formulas and rules', 'Examples', 'Mistakes to avoid'].forEach(t => { Core.add(m, top.id, t, uid).link = ''; }); }
    return m;
  },
};
window.MapCore = Core;
if (/tests\.html/.test(location.pathname)) return;

// ---------- the page ----------
const $ = id => document.getElementById(id), root = () => $('mm-root');
const esc = s => escapeHtml(String(s == null ? '' : s));
const icon = n => `<svg class="ic" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const N = (n, one, many) => n + ' ' + (n === 1 ? one : many || one + 's');
const eur = n => (Math.round(n) < 0 ? '−' : '') + '€' + Math.abs(Math.round(n)).toLocaleString('en-IE');
const fmt = ds => new Date(ds + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const days = ds => Math.round((new Date(ds + 'T12:00:00') - new Date(today() + 'T12:00:00')) / 86400000), when = ds => { const n = days(ds); return n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`; };
const safe = (f, d) => { try { return f(); } catch (e) { return d; } };
const V = { map: '', mode: 'open', view: innerWidth <= 700 ? 'list' : 'map', sel: '', edit: '', fresh: '', note: '', q: '', hit: 0, x: 0, y: 0, z: 1, fitted: '', undo: [], redo: [], ret: null, trail: [], test: null, pos: {}, rects: {}, open: new Set(), drag: null };
const grouped = () => map().layout === 'zones', daily = n => grouped() && !!(Core.zoneOf(map(), n) || {}).daily, ticked = n => daily(n) ? n.did === today() : n.todo === 'done';
const maps = () => (DB.mindMaps && DB.mindMaps.length ? DB.mindMaps : (DB.mindMaps = Core.load(DB))), map = () => maps().find(m => m.id === V.map) || maps()[0], node = id => map().nodes.find(n => n.id === id);

// Every page in the hub, read from the menu, so new pages turn up here by themselves.
let _pages = null;
function pages() {
  if (_pages) return _pages; const groups = [['College', '#nav-college'], ['Life', '#nav-life'], ['Business', '#nav-business'], ['Everyday', '.sidebar-nav-pinned']];
  return (_pages = groups.flatMap(([group, sel]) => [...document.querySelectorAll(sel + ' .nav-item')].map(b => { const m = (b.getAttribute('onclick') || '').match(/showPage\('([\w-]+)'\)/), u = b.querySelector('use'); return m && m[1] !== 'c-mindmap' ? { id: m[1], label: [...b.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join(' ').trim(), icon: u ? u.getAttribute('href').slice(3) : 'link', group } : null; }).filter(Boolean)));
}
const page = id => pages().find(p => p.id === id);
const allColleges = () => (DB.colleges || []).concat(DB.intlColleges || []);
function opens(t) { // the name and picture of what a box opens
  const i = String(t).indexOf(':'), k = i < 0 ? t : t.slice(0, i), v = i < 0 ? '' : t.slice(i + 1); if (!t) return null;
  if (k === 'p') { const p = page(v); return p ? { name: p.label, icon: p.icon } : null; } if (k === 'url') return v ? { name: v.replace(/^https?:\/\/(www\.)?/, '').split('/')[0], icon: 'globe' } : null;
  const f = (l, ic) => { const x = (l || []).find(a => a.id === v); return x ? { name: x.name || x.title, icon: ic } : null; };
  return k === 'college' ? f(allColleges(), 'graduation-cap') : k === 'essays' ? f(DB.caSchools, 'file-text') : k === 'trip' ? f(DB.trips, 'plane') : k === 'map' ? f(maps(), 'network') : null;
}
// What's going on there right now, in a few words.
const LIVE = {
  'c-essays': () => { const L = EssayCore.list(DB, today()); return L.left ? `${L.left} left, first due ${fmt(L.first)}` : 'All done'; },
  'c-colleges': () => { const G = CollegeCore.groups(DB, today()); return [G.send.length ? `${G.send.length} to send` : '', G.offer.length ? N(G.offer.length, 'offer') : ''].filter(Boolean).join(', '); },
  'c-homework': () => { const t = (DB.tests || []).filter(x => x.date >= today()).sort((a, b) => a.date.localeCompare(b.date))[0], h = (DB.homework || []).filter(x => !x.done).length; return [h ? `${h} homework` : '', t ? `${t.subject || 'Test'} test ${when(t.date)}` : ''].filter(Boolean).join(', '); },
  'c-sat': () => { const b = getBestSAT(); return b ? `Best ${b.total}` : ''; },
  'l-looks': () => { const s = _lkScore(today()); return s.total ? `${s.done} of ${s.total} today` : ''; },
  'l-trips': () => { const c = XpCore.feed(DB, today()).coming[0]; return !c ? '' : c.trip && c.date <= today() ? `${N(days(c.trip.endDate || c.date), 'day')} left of ${c.trip.title}` : `${(c.trip || c.x).title} ${when(c.date)}`; },
  'l-goals': () => { const d = GoalCore.view(DB, today().slice(0, 4), today(), ''); return d.due.length ? `${d.due.length} to answer` : `${d.tally.open} open this year`; },
  'l-todo': () => { const n = (DB.todoTasks || []).filter(t => !t.completed).length; return n ? `${n} to do` : 'All done'; },
  'l-habits': () => { const h = DB.habits || []; return h.length ? `${h.filter(x => (DB.habitLog || {})[x.id + '_' + today()]).length} of ${h.length} today` : ''; },
  'b-dashboard': () => `${eur(bzReview().months[5].profit)} profit this month`,
  'b-inventory': () => N(bzReview().boxes, 'box', 'boxes'),
  'b-calendar': () => { const n = bzReview().orders.length; return n ? `${N(n, 'order')} on the way` : 'Nothing on the way'; },
  'b-map': () => { const n = bmImportant().length; return n ? N(n, 'important job') : ''; },
  calendar: () => { const n = (CalCore.byDate(gcalItems())[today()] || []).filter(i => !i.done).length; return n ? `${n} today` : 'Nothing today'; },
};
function live(t) {
  const i = t.indexOf(':'), k = t.slice(0, i), v = t.slice(i + 1);
  return safe(() => {
    if (k === 'p') return LIVE[v] ? LIVE[v]() : '';
    if (k === 'college') { const x = CollegeCore.all(DB).find(a => a.c.id === v), w = x && CollegeCore.view(DB, x, today()); return !w ? '' : w.stage === 'send' ? [w.plan && w.plan.left ? N(w.plan.left, 'essay') + ' left' : '', w.date ? 'due ' + fmt(w.date) : ''].filter(Boolean).join(', ') : w.stage === 'wait' ? (w.hears ? 'Decision ' + fmt(w.hears) : 'Waiting to hear') : w.stage === 'offer' ? 'You got in' : w.stage === 'no' ? 'Said no' : 'Might apply'; }
    if (k === 'essays') { const s = DB.caSchools.find(a => a.id === v), p = s && EssayCore.plan(s); return p ? (p.left ? `${p.left} of ${p.total} left` : 'Essays done') : ''; }
    if (k === 'trip') { const x = DB.trips.find(a => a.id === v), s = XpCore.state(x, today()), b = XpCore.sum(x); return [s === 'now' ? 'You\'re there now' : s === 'soon' ? when(x.startDate) : s === 'done' ? 'Been there' : '', s === 'soon' && b.total ? `${b.booked} of ${b.total} booked` : ''].filter(Boolean).join(', '); }
    if (k === 'map') return N(maps().find(m => m.id === v).nodes.length, 'box', 'boxes'); return '';
  }, '');
}

// ---------- going there and coming back ----------
const holds = id => grouped() && Core.parts(map(), id).length > 0, isOpen = id => V.open.has(id) || (!!V.q && Core.parts(map(), id).some(n => Core.find(map(), V.q).includes(n.id)));
function openUp(id) { if (V.open.has(id)) V.open.delete(id); else V.open.add(id); paint({ focus: id }); }
function visit(id) {
  if (holds(id)) return openUp(id); // it opens up into what's inside
  const n = node(id), t = Core.target(n, pages()), i = t.indexOf(':'), k = t.slice(0, i), v = t.slice(i + 1); if (!opens(t)) return nothing(id);
  if (k === 'url') return window.open(/^https?:\/\//i.test(v) ? v : 'https://' + v, '_blank', 'noopener');
  if (k === 'map') { V.trail.push({ map: map().id, node: id }); return show(v); }
  V.ret = { map: map().id, node: id }; try { history.pushState({ hubMap: 1 }, ''); } catch (e) {}
  const mode = areaOf(t); if (['college', 'life', 'business'].includes(mode) && currentMode !== mode) setMode(mode);
  if (k === 'p') showPage(v); else if (k === 'college') coOpen(v); else if (k === 'essays') jumpToEssaysSchool(v); else if (k === 'trip') xpOpenTrip(v);
  backBar();
}
function nothing(id) {
  const n = node(id), T = Core.tree(map()); if (n.note) { V.note = V.note === id ? '' : id; return paint(); } if (T.kids[id].length) return fold(id);
  showToast(`${n.text || 'This box'} doesn't open anything yet`, [['Choose what it opens', () => { V.mode = 'edit'; V.sel = id; paint(); const s = $('mm-link'); if (s) s.focus(); }]]);
}
function backBar() {
  let b = $('map-back'); if (!b) { b = document.createElement('div'); b.id = 'map-back'; b.innerHTML = `<button type="button" id="map-back-go">${icon('chevron-left')}Back to mind map</button><button type="button" id="map-back-x" aria-label="Stay here, hide this button">${icon('x')}</button>`; document.body.appendChild(b); $('map-back-go').onclick = () => goBack(); $('map-back-x').onclick = () => { V.ret = null; backBar(); }; }
  const on = !!V.ret && currentPageId !== 'c-mindmap', bar = $('timer-bar'); b.classList.toggle('on', on); b.style.bottom = (bar && bar.offsetHeight ? bar.offsetHeight + 16 : 20) + 'px';
}
function goBack(popped) {
  if (!V.ret) return; if (!popped && history.state && history.state.hubMap) return history.back(); // the same as pressing the browser's Back
  const r = V.ret; V.ret = null; document.querySelectorAll('.modal-overlay.open').forEach(m => m.classList.remove('open')); V.map = r.map; showPage('c-mindmap'); backBar(); focusNode(r.node, true);
}
window.addEventListener('popstate', () => { if (V.ret && currentPageId !== 'c-mindmap') goBack(true); });
function show(id) { V.map = id; V.sel = V.edit = V.note = ''; V.undo = []; V.redo = []; V.test = null; V.fitted = ''; paint(); const s = $('mm-stage'); if (s) s.focus({ preventScroll: true }); }

// ---------- drawing ----------
function shell() {
  root().innerHTML = `<header class="mm-bar" id="mm-bar"></header><div class="mm-body"><div class="mm-stage" id="mm-stage" tabindex="-1"><div class="mm-world" id="mm-world"><svg class="mm-lines" id="mm-lines" aria-hidden="true"></svg><div id="mm-zones"></div><div id="mm-nodes" role="tree"></div></div></div><div class="mm-outline" id="mm-outline" hidden></div><div class="mm-empty" id="mm-empty" hidden></div>
    <div class="mm-zoom" id="mm-zoom" role="group" aria-label="Zoom"><button type="button" data-act="zoom" data-k="0.8" aria-label="Zoom out">−</button><button type="button" data-act="fit">Fit</button><button type="button" data-act="zoom" data-k="1.25" aria-label="Zoom in">+</button></div><aside class="mm-panel" id="mm-panel" aria-label="This box" hidden></aside></div>`;
}
function bar() {
  const m = map(), T = V.test, hits = Core.find(m, V.q), from = V.trail[V.trail.length - 1], prev = from && maps().find(x => x.id === from.map), item = (a, k, l, on) => `<button type="button" data-act="${a}" data-k="${esc(k)}" ${on === undefined ? '' : `aria-pressed="${on}"`}>${on ? icon('check') : ''}${l}</button>`;
  const q = document.activeElement && document.activeElement.id === 'mm-find';
  $('mm-bar').innerHTML = T ? `<p class="mm-testing"><b>Test yourself</b> ${T.left.size ? `${T.got.size + T.missed.size} of ${T.got.size + T.missed.size + T.left.size} answered` : `You got ${T.got.size} of ${T.got.size + T.missed.size}`}</p><span class="mm-gap"></span>${!T.left.size && T.missed.size ? `<button type="button" class="btn btn-primary" data-act="again">Try the ${T.missed.size} you missed</button>` : ''}<button type="button" class="btn btn-secondary" data-act="test">${T.left.size ? 'Stop' : 'Finish'}</button>` :
    `${prev ? `<button type="button" class="mm-ib" data-act="up" aria-label="Back to ${esc(prev.name)}" title="Back to ${esc(prev.name)}">${icon('chevron-left')}</button>` : ''}<details class="mm-menu mm-maps"><summary><b>${esc(m.name)}</b>${icon('chevron-down')}</summary><div>${maps().map(x => item('map', x.id, esc(x.name), x.id === m.id)).join('')}<hr>${item('new', '', 'New map')}${item('rename', '', 'Rename this map')}${maps().length > 1 ? `<button type="button" class="bad" data-act="drop">Delete this map</button>` : ''}</div></details>
    <div class="mm-seg" role="group" aria-label="What pressing a box does"><button type="button" data-act="mode" data-k="open" aria-pressed="${V.mode === 'open'}">Use</button><button type="button" data-act="mode" data-k="edit" aria-pressed="${V.mode === 'edit'}">Edit</button></div>
    ${V.mode === 'edit' ? `<button type="button" class="btn btn-primary mm-add" data-act="add">Add a box</button><button type="button" class="mm-ib" data-act="undo" ${V.undo.length ? '' : 'disabled'} aria-label="Undo" title="Undo">${icon('undo-2')}</button>` : ''}<span class="mm-gap"></span>
    <button type="button" class="mm-ib mm-swap" data-act="view" data-k="${V.view === 'map' ? 'list' : 'map'}" aria-label="Show as a ${V.view === 'map' ? 'list' : 'map'}" title="Show as a ${V.view === 'map' ? 'list' : 'map'}">${icon(V.view === 'map' ? 'list-checks' : 'network')}</button><label class="mm-find"><span class="mm-vh">Find a box</span><input type="text" id="mm-find" value="${esc(V.q)}" placeholder="Find" autocomplete="off">${V.q ? `<i>${hits.length ? `${Math.min(V.hit + 1, hits.length)} of ${hits.length}` : 'None'}</i>` : ''}</label>
    <details class="mm-menu mm-more"><summary>More</summary><div><p>Show as</p>${item('view', 'map', 'Map', V.view === 'map')}${item('view', 'list', 'List', V.view === 'list')}<p>Arrange</p>${[['zones', 'In groups'], ['both', 'Both sides'], ['side', 'Left to right'], ['down', 'Top to bottom'], ['free', 'Where I put them']].map(([k, l]) => item('layout', k, l, (m.layout || 'both') === k)).join('')}<hr>${grouped() ? item('zone', '', 'Add a group') : item('foldall', '', m.nodes.some(n => n.fold) ? 'Open every branch' : 'Close every branch') + item('test', '', 'Test myself')}${item('keys', '', 'Keyboard shortcuts')}</div></details>`;
  if (q) { const i = $('mm-find'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }
}
const hidden = T => { const h = new Set(); map().nodes.filter(n => n.fold).forEach(n => Core.below(T, n.id).forEach(k => h.add(k))); return h; };
function boxHtml(n, T, list) {
  const P = pages(), t = Core.target(n, P), o = opens(t), kids = T.kids[n.id], d = Core.depth(T, n.id), tone = TONES[Core.tone(map(), T, n.id, P)][1], id = esc(n.id), pr = Core.progress(map(), T, n.id), says = o ? live(t) : '', test = V.test, quiz = test && T.parent[n.id];
  const q = quiz && test.left.has(n.id), ask = quiz && test.ask === n.id, hit = V.q && Core.find(map(), V.q).includes(n.id), edit = V.edit === n.id, sub = [grouped() && Core.parts(map(), n.id).length && isOpen(n.id) ? '' : says || (grouped() && !o && Core.holder(map(), n) ? 'No section yet' : ''), pr.total ? `${pr.done} of ${pr.total} ticked` : ''].filter(Boolean).join('. ');
  const inn = grouped() ? Core.parts(map(), n.id) : [], part = grouped() && Core.holder(map(), n), up = inn.length > 0 && isOpen(n.id), day = daily(n), did = ticked(n), cls = ['mm-n', part ? 'part' : '', inn.length ? 'holds' : '', up ? 'up' : '', !d && kids.length ? 'top' : '', grouped() && !part ? 'z-' + ((Core.zoneOf(map(), n) || {}).place || 'below') : '', o ? 'opens' : '', did ? 'done' : '', V.sel === n.id && V.mode === 'edit' ? 'sel' : '', V.q && !hit ? 'dim' : '', hit ? 'hit' : '', q ? 'hush' : '', test && test.missed.has(n.id) ? 'miss' : ''].filter(Boolean).join(' ');
  return `<div class="${cls}" id="mm-${id}" data-id="${id}" role="treeitem" tabindex="${V.sel === n.id || (!V.sel && n.id === T.roots[0]) ? 0 : -1}" aria-level="${part ? 2 : d + 1}" aria-selected="${V.sel === n.id}" ${kids.length ? `aria-expanded="${!n.fold}"` : inn.length ? `aria-expanded="${up}"` : ''} aria-label="${q ? 'Hidden answer' : esc([n.text || 'Empty box', sub, inn.length ? N(inn.length, 'box', 'boxes') + ' inside' : o && V.mode === 'open' ? `opens ${o.name}` : ''].filter(Boolean).join(', '))}" style="--t:${tone}${list ? `;--d:${d}` : ''}">
    ${(n.todo || day) && !q ? `<button type="button" class="mm-tick" data-act="tick" data-k="${id}" aria-pressed="${did}" aria-label="${day ? 'Done today' : 'Tick off'}: ${esc(n.text)}" tabindex="${day ? 0 : -1}">${did ? icon('check') : ''}</button>` : ''}${o && !q && (day || !n.todo) ? `<span class="mm-ico">${icon(o.icon)}</span>` : ''}
    <span class="mm-tx">${edit ? `<textarea id="mm-edit" rows="1" maxlength="200" aria-label="Name of this box">${esc(n.text)}</textarea>` : q ? '<b>?</b>' : `<b>${esc(n.text || 'Untitled')}</b>`}${sub && !edit && !q && !test ? `<small>${esc(sub)}</small>` : ''}${V.note === n.id && n.note ? `<em>${esc(n.note)}</em>` : ''}</span>
    ${ask ? `<span class="mm-ask"><button type="button" data-act="got" data-k="${id}">Knew it</button><button type="button" data-act="missed" data-k="${id}">Missed it</button></span>` : ''}
    ${n.note && !q && !edit && !test ? `<button type="button" class="mm-nb" data-act="note" data-k="${id}" aria-label="Note for ${esc(n.text)}" aria-expanded="${V.note === n.id}" tabindex="-1">${icon('sticky-note')}</button>` : ''}${inn.length ? `<span class="mm-go">${icon('chevron-down')}</span>` : o && V.mode === 'open' && !test ? `<span class="mm-go">${icon('chevron-right')}</span>` : ''}
    ${kids.length ? `<button type="button" class="mm-fold" data-act="fold" data-k="${id}" tabindex="-1" aria-label="${n.fold ? `Open the ${Core.below(T, n.id).length} under` : 'Close'} ${esc(n.text)}">${n.fold ? Core.below(T, n.id).length : '−'}</button>` : ''}${V.mode === 'edit' && V.sel === n.id && !edit && !list && !grouped() ? `<button type="button" class="mm-plus" data-act="child" data-k="${id}" tabindex="-1" aria-label="Add a box under ${esc(n.text)}">+</button>` : ''}${up ? `<div class="mm-parts" role="group">${inn.map(x => boxHtml(x, T, list)).join('')}</div>` : ''}</div>`;
}
function paint(o) {
  if (!root()) return; if (!$('mm-stage')) shell(); const m = map(); V.map = m.id; if (V.sel && !node(V.sel)) V.sel = ''; const T = Core.tree(m), hide = hidden(T), list = V.view === 'list', tb = $('timer-bar');
  root().classList.toggle('editing', V.mode === 'edit'); root().style.setProperty('--mm-b', (tb && tb.offsetHeight ? 70 : 0) + 'px'); bar(); panel(T);
  const none = !m.nodes.length && !(m.layout === 'zones' && (m.zones || []).length); $('mm-stage').hidden = list || none; $('mm-zoom').hidden = list || none; $('mm-outline').hidden = !list || none; $('mm-empty').hidden = !!m.nodes.length || (m.layout === 'zones' && (m.zones || []).length > 0);
  if (none) { $('mm-nodes').innerHTML = $('mm-outline').innerHTML = $('mm-lines').innerHTML = ''; $('mm-empty').innerHTML = `<h2>Start your map</h2><p>Add boxes for what's on your mind. A box named after a section, like Essays or Business, opens it when you press it.</p><div><button type="button" class="btn btn-primary" data-act="add">Add a box</button><button type="button" class="btn btn-secondary" data-act="fillhub">Start with my whole hub</button></div>`; return; }
  const boxes = m.nodes.filter(n => !hide.has(n.id) && !(m.layout === 'zones' && Core.holder(m, n))); // ones inside a box are drawn by it
  const zs = m.layout === 'zones' ? (m.zones || []).concat(Core.inZone(m, null).length ? [{ id: '', name: 'Not in a group' }] : []) : null, zhead = z => { const l = Core.inZone(m, z.id ? z : null), n = z.daily && l.length ? `<span>${l.filter(ticked).length} of ${l.length}${z.place === 'side' ? '' : ' done today'}</span>` : ''; return V.mode === 'edit' && z.id ? `<button type="button" data-act="zone" data-k="${esc(z.id)}" aria-label="Edit the group ${esc(z.name)}">${esc(z.name)}${icon('pencil')}</button>${n}` : `<b>${esc(z.name)}</b>${n}`; };
  if (list) $('mm-zones').innerHTML = $('mm-lines').innerHTML = '';
  if (list && zs) { $('mm-outline').innerHTML = zs.map(z => `<section class="mm-zl"><h3>${zhead(z)}</h3><div role="tree" aria-label="${esc(z.name)}">${Core.inZone(m, z.id ? z : null).map(n => boxHtml(n, T, true)).join('') || '<p>Nothing here yet</p>'}</div></section>`).join(''); $('mm-nodes').innerHTML = ''; }
  else if (list) { const walk = id => [id].concat((node(id).fold ? [] : T.kids[id]).flatMap(walk)); $('mm-outline').innerHTML = `<div role="tree" aria-label="${esc(m.name)}">${T.roots.flatMap(walk).map(id => boxHtml(node(id), T, true)).join('')}</div>`; $('mm-nodes').innerHTML = ''; }
  else {
    $('mm-outline').innerHTML = ''; $('mm-nodes').setAttribute('aria-label', m.name); $('mm-nodes').innerHTML = boxes.map(n => boxHtml(n, T)).join(''); if (V.edit) sizeEdit();
    const size = {}; boxes.forEach(n => { const el = $('mm-' + n.id); size[n.id] = { w: el.offsetWidth, h: el.offsetHeight }; });
    const free = m.layout === 'free', G = zs ? Core.panels(m, id => size[id]) : null, auto = G ? G.pos : Core.layout(m, T, id => size[id], free ? 'both' : m.layout || 'both'); V.pos = auto; V.rects = G ? G.rects : {};
    $('mm-zones').innerHTML = G ? zs.map(z => { const r = G.rects[z.id]; return `<section class="mm-z at-${z.place || 'below'}" data-zone="${esc(z.id)}" style="left:${r.x}px;top:${Math.round(r.y)}px;width:${r.w}px;height:${Math.round(r.h)}px"><h3>${zhead(z)}</h3>${Core.inZone(m, z.id ? z : null).length ? '' : '<p>Drag a box here, or add one</p>'}</section>`; }).join('') : '';
    if (free) boxes.forEach(n => { if (typeof n.x !== 'number') { n.x = Math.round(auto[n.id].x); n.y = Math.round(auto[n.id].y); } V.pos[n.id] = Object.assign({ dir: 1 }, size[n.id], { x: n.x, y: n.y }); });
    const open = !$('mm-panel').hidden; place(T); if (V.fitted !== m.id || (open !== V.paneled && !V.moved)) fit(true); else view(); V.paneled = open;
  }
  if (V.edit) { const e = $('mm-edit'); if (e) { e.focus({ preventScroll: true }); if (!o || !o.keep) e.select(); if (list) { sizeEdit(); e.scrollIntoView({ block: 'center' }); } } } else if (o && o.focus) focusNode(o.focus);
}
function place(T, shift) {
  const m = map(), P = pages(), at = id => { const p = V.pos[id], s = shift && shift.ids.has(id) ? shift : null; return s ? Object.assign({}, p, { x: p.x + s.dx, y: p.y + s.dy }) : p; };
  Object.keys(V.pos).forEach(id => { const el = $('mm-' + id), p = at(id); if (el) { el.style.left = Math.round(p.x) + 'px'; el.style.top = Math.round(p.y) + 'px'; if (m.layout === 'zones') el.style.minHeight = p.h + 'px'; el.dataset.side = p.dir === 2 ? 'd' : p.dir < 0 ? 'l' : 'r'; } });
  const ln = (a, b, x) => V.pos[a] && V.pos[b] ? `<path d="${Core.line(at(a), at(b), x || m.layout === 'free')}" ${x ? 'class="x"' : `stroke="${TONES[Core.tone(m, T, b, P)][1]}" stroke-width="${Core.depth(T, b) < 2 ? 2.5 : 1.75}"`}/>` : '';
  $('mm-lines').innerHTML = Object.entries(T.parent).map(([k, p]) => ln(p, k)).join('') + T.links.map(e => ln(e.from, e.to, true)).join('');
}
function view() { const s = $('mm-stage'); $('mm-world').style.transform = `translate(${V.x}px,${V.y}px) scale(${V.z})`; s.style.backgroundPosition = `${V.x}px ${V.y}px`; s.style.backgroundSize = `${24 * V.z}px ${24 * V.z}px`; }
function room() { const s = $('mm-stage').getBoundingClientRect(), p = $('mm-panel'), side = !p.hidden && innerWidth > 860 ? p.offsetWidth : 0, sheet = !p.hidden && innerWidth <= 860 ? p.offsetHeight : 0; return { w: s.width - side, h: s.height - sheet }; }
function fit(first) { const b = Core.bounds(Object.assign({}, V.pos, V.rects)), r = room(); if (!b.w || !r.w) return; const pad = r.w < 600 ? 28 : 64; V.z = Math.max(.3, Math.min(first ? 1.1 : 1.4, (r.w - pad * 2) / b.w, (r.h - pad * 2) / b.h)); V.x = (r.w - b.w * V.z) / 2 - b.x * V.z; V.y = (r.h - b.h * V.z) / 2 - b.y * V.z; V.fitted = map().id; V.moved = false; view(); }
function zoom(f, cx, cy) { const r = room(), x = cx === undefined ? r.w / 2 : cx, y = cy === undefined ? r.h / 2 : cy, z = Math.max(.25, Math.min(2.5, V.z * f)); V.x = x - (x - V.x) * z / V.z; V.y = y - (y - V.y) * z / V.z; V.z = z; V.moved = true; view(); }
function focusNode(id, flash) {
  const el = $('mm-' + id); if (!el) return; const p = V.pos[id] || V.pos[(node(id) || {}).in];
  if (V.view === 'map' && p) { const r = room(), a = p.x * V.z + V.x, b = p.y * V.z + V.y, w = p.w * V.z, h = p.h * V.z, m = 24; if (a < m) V.x += m - a; else if (a + w > r.w - m) V.x -= a + w - r.w + m; if (b < m) V.y += m - b; else if (b + h > r.h - m) V.y -= b + h - r.h + m; view(); } else el.scrollIntoView({ block: !$('mm-panel').hidden && innerWidth <= 860 ? 'start' : 'nearest' });
  document.querySelectorAll('.mm-n[tabindex="0"]').forEach(x => { x.tabIndex = -1; }); el.tabIndex = 0; el.focus({ preventScroll: true }); if (flash) { el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 1400); }
}

// ---------- the panel beside the map, for one box ----------
function panel(T) {
  const p = $('mm-panel'), n = V.mode === 'edit' && V.sel && !V.test && !(V.edit && innerWidth <= 860) ? node(V.sel) : null; // on a phone it would cover the box you're typing in
  p.hidden = !n; if (!n) { p.innerHTML = ''; return; }
  const P = pages(), g = Core.guess(n.text, P), t = n.link === undefined || n.link === null ? '*' : n.link.startsWith('url:') ? 'url' : n.link, op = (v, l) => `<option value="${esc(v)}" ${v === t ? 'selected' : ''}>${esc(l)}</option>`, grp = (l, x) => x.length ? `<optgroup label="${l}">${x.join('')}</optgroup>` : '', others = map().nodes.filter(x => x.id !== n.id && T.parent[n.id] !== x.id && T.parent[x.id] !== n.id), joined = T.links.filter(e => e.from === n.id || e.to === n.id).map(e => e.from === n.id ? e.to : e.from);
  p.innerHTML = `<div class="mm-ph"><h2>${esc(n.text || 'New box')}</h2><button type="button" class="mm-ib" data-act="close" aria-label="Close">${icon('x')}</button></div>
    <label for="mm-text">Name</label><textarea id="mm-text" rows="1" maxlength="200">${esc(n.text)}</textarea>
    <label for="mm-link">Pressing it opens</label><select id="mm-link">${op('*', g && opens(g) ? `${opens(g).name} (matched by name)` : 'Nothing yet')}${g ? op('', 'Nothing') : ''}${op('url', 'A website')}${['Everyday', 'College', 'Life', 'Business'].map(k => grp(k, P.filter(x => x.group === k).map(x => op('p:' + x.id, x.label)))).join('')}${grp('One college', allColleges().map(c => op('college:' + c.id, c.name)))}${grp('One trip', (DB.trips || []).map(c => op('trip:' + c.id, c.title)))}${grp('Another map', maps().filter(m => m.id !== map().id).map(m => op('map:' + m.id, m.name)))}</select>
    ${t === 'url' ? `<label for="mm-url">Address</label><input type="url" id="mm-url" value="${esc((n.link || '').slice(4))}" placeholder="example.com">` : ''}
    <fieldset><legend>Colour</legend><div class="mm-tones"><button type="button" data-act="tone" data-k="" aria-pressed="${!n.tone}">Match</button>${Object.entries(TONES).map(([k, [l, c]]) => `<button type="button" class="sw" style="--t:${c}" data-act="tone" data-k="${k}" aria-pressed="${n.tone === k}" aria-label="${l}" title="${l}"></button>`).join('')}</div></fieldset>
    <label for="mm-note">Note</label><textarea id="mm-note" rows="3" placeholder="Details, a link to remember, what to revise">${esc(n.note || '')}</textarea>
    ${daily(n) ? '' : `<label class="mm-chk"><input type="checkbox" id="mm-todo" ${n.todo ? 'checked' : ''}>Something to tick off</label>`}
    ${grouped() && !Core.holder(map(), n) ? `<label for="mm-zone">Group</label><select id="mm-zone">${(map().zones || []).map(z => `<option value="${esc(z.id)}" ${z.id === n.zone ? 'selected' : ''}>${esc(z.name)}</option>`).join('')}<option value="" ${Core.zoneOf(map(), n) ? '' : 'selected'}>No group</option></select>` : ''}
    ${grouped() && !Core.parts(map(), n.id).length ? `<label for="mm-in">Inside another box</label><select id="mm-in"><option value="">No, on its own</option>${map().nodes.filter(x => x.id !== n.id && !Core.holder(map(), x)).map(x => `<option value="${esc(x.id)}" ${x.id === n.in ? 'selected' : ''}>${esc(x.text || 'Untitled')}</option>`).join('')}</select>` : ''}
    ${others.length && !grouped() ? `<label for="mm-join">Dotted link to</label><select id="mm-join"><option value="">Choose a box</option>${others.map(x => `<option value="${esc(x.id)}">${joined.includes(x.id) ? 'Remove: ' : ''}${esc(x.text || 'Untitled')}</option>`).join('')}</select>` : ''}
    <div class="mm-pb"><button type="button" class="btn btn-primary" data-act="${grouped() ? 'sib' : 'child'}" data-k="${esc(n.id)}">${grouped() ? 'Add another' : 'Add below'}</button>${grouped() && !Core.holder(map(), n) ? `<button type="button" class="btn btn-secondary" data-act="inside" data-k="${esc(n.id)}">Add inside</button>` : ''}${grouped() ? '' : `<button type="button" class="btn btn-secondary" data-act="sib" data-k="${esc(n.id)}">Add beside</button>`}${T.parent[n.id] ? `<button type="button" class="btn btn-secondary" data-act="loose" data-k="${esc(n.id)}">Separate it</button>` : ''}<button type="button" class="btn btn-secondary bad" data-act="del" data-k="${esc(n.id)}">Delete</button></div>`;
}

// ---------- changing the map ----------
const snap = () => JSON.stringify(map()), restore = s => { const i = maps().findIndex(m => m.id === map().id); DB.mindMaps[i] = JSON.parse(s); };
function change(fn, o) { V.undo.push(snap()); if (V.undo.length > 40) V.undo.shift(); V.redo = []; const r = fn(map()); save(); if (!o || !o.quiet) paint(o); return r; }
function undo(back) { const from = back ? V.redo : V.undo, to = back ? V.undo : V.redo; if (!from.length) return; to.push(snap()); restore(from.pop()); V.edit = V.fresh = ''; save(); paint(); }
function start(id, fresh) { V.sel = V.edit = id; V.fresh = fresh ? id : ''; paint(); focusless(id); }
function focusless(id) { const e = $('mm-edit'); if (V.pos[id]) { const el = document.activeElement; focusNode(id); (e || el).focus({ preventScroll: true }); if (e) e.select(); } }
function addInside(id) { V.open.add(id); const k = change(m => { const n = Core.add(m, '', '', uid); Core.putIn(m, n.id, id); return n.id; }, { quiet: true }); start(k, true); }
function addUnder(p, after) { const mine = map().layout === 'free' && p && V.pos[p], k = change(m => { const T = Core.tree(m), n = Core.add(m, p, '', uid, after); if (mine) { const l = T.kids[p].map(c => V.pos[c]).filter(Boolean); n.x = Math.round(mine.x + mine.w + GAP.x); n.y = Math.round(l.length ? Math.max(...l.map(c => c.y + c.h)) + GAP.y : mine.y); } return n.id; }, { quiet: true }); start(k, true); }
function commit(next) {
  const id = V.edit, e = $('mm-edit'); if (!id || !e) return; const v = e.value.trim(), n = node(id), fresh = V.fresh === id; V.edit = V.fresh = '';
  if (fresh && !v) { V.undo.pop(); Core.remove(map(), id); save(); V.sel = ''; paint(); return; }
  if (n.text !== v) { if (fresh) { n.text = v; save(); } else change(() => { n.text = v; }, { quiet: true }); }
  if (next === 'child') return addUnder(id); paint({ focus: id });
}
const sizeEdit = () => { const e = $('mm-edit'); if (e) { e.style.height = 'auto'; e.style.height = e.scrollHeight + 'px'; } };
function del(id) { const n = node(id), T = Core.tree(map()), up = T.parent[id], k = change(m => Core.remove(m, id), { quiet: true }); V.sel = up || ''; paint(up ? { focus: up } : undefined); showToast(k > 1 ? `Deleted ${n.text || 'a box'} and ${N(k - 1, 'box', 'boxes')} under it` : `Deleted ${n.text || 'a box'}`, [['Undo', () => undo()]]); }
function fold(id) { const n = node(id); if (n.fold) delete n.fold; else n.fold = true; save(); paint({ focus: id }); }
function tick(id) { change(() => { const n = node(id); if (daily(n)) { if (n.did === today()) delete n.did; else n.did = today(); } else n.todo = n.todo === 'done' ? 'open' : 'done'; }, { focus: id }); }
function quiz(ids) { const T = Core.tree(map()); V.test = { left: new Set(ids || map().nodes.filter(n => T.parent[n.id]).map(n => n.id)), got: new Set(), missed: new Set(), ask: '' }; if (!V.test.left.size) { V.test = null; showToast('Add some boxes under your topic first'); } else { map().nodes.forEach(n => { delete n.fold; }); V.mode = 'open'; V.sel = ''; V.q = ''; } V.fitted = ''; paint(); }
function press(id) {
  if (V.test) { const t = V.test; if (t.ask && t.ask !== id) return showToast('Say if you knew the last one first'); if (t.left.has(id)) { t.left.delete(id); t.ask = id; paint(); const b = document.querySelector('.mm-ask button'); if (b) b.focus({ preventScroll: true }); } return; }
  if (V.mode === 'edit') { V.sel = id; if (holds(id)) V.open.add(id); paint({ focus: id }); } else visit(id);
}
const mark = (id, k) => { V.test[k].add(id); V.test.ask = ''; paint(); const n = map().nodes.find(x => V.test.left.has(x.id)); if (n) focusNode(n.id); };
function newMap() {
  const F = HubForm; F.open('New map', [{ k: 'name', l: 'What it\'s about', html: F.inp('name', '', 'text', 'maxlength="60" placeholder="e.g. Costing, or Summer 2027"') }, { k: 'kind', l: 'Start with', html: F.sel('kind', { day: 'A plan for the day: main things, all day, when I have time', blank: 'Just that, in the middle', study: 'A study topic, with places for ideas, definitions and examples', hub: 'My whole hub, every section linked' }, 'day') }],
    () => { if (!F.need('name', 'Give it a name')) return false; const m = Core.make(F.val('kind'), F.val('name').trim(), pages(), uid); if (F.val('kind') === 'blank') m.nodes[0].link = ''; maps().push(m); V.trail = []; V.map = m.id; V.sel = m.nodes.length ? m.nodes[0].id : ''; V.mode = F.val('kind') === 'hub' ? 'open' : 'edit'; V.undo = []; V.redo = []; V.fitted = ''; }, null, () => paint());
}
function rename() { const F = HubForm, m = map(); F.open('Rename this map', [{ k: 'name', l: 'Name', html: F.inp('name', m.name, 'text', 'maxlength="60"') }], () => { if (!F.need('name', 'Give it a name')) return false; m.name = F.val('name').trim(); }, null, () => paint()); }
function dropMap() { const i = maps().findIndex(m => m.id === map().id), m = maps()[i]; DB.mindMaps.splice(i, 1); save(); V.trail = []; show(maps()[0].id); showToast(`${m.name} deleted`, [['Undo', () => { DB.mindMaps.splice(i, 0, m); save(); show(m.id); }]]); }
function keys() { HubForm.open('Keyboard shortcuts', [{ html: `<dl class="mm-keys">${[['Arrow keys', 'Move between boxes'], ['Enter', 'Open the section. When editing, add a box beside'], ['Tab', 'When editing, add a box below'], ['F2', 'Rename a box'], ['Space', 'Close or open a branch'], ['Delete', 'Delete a box'], ['Ctrl and Z', 'Undo'], ['E', 'Switch between Use and Edit'], ['/', 'Find a box'], ['0', 'Fit the map on screen'], ['Esc', 'Leave the box you\'re on']].map(([k, l]) => `<div><dt><kbd>${k}</kbd></dt><dd>${l}</dd></div>`).join('')}</dl>` }], () => {}, null, () => {}); const s = document.querySelector('#xp-form [type=submit]'); s.textContent = 'Done'; s.focus(); s.previousElementSibling.hidden = true; s.previousElementSibling.style.display = 'none'; }

function zoneForm(id) {
  const F = HubForm, z = id ? map().zones.find(x => x.id === id) : null;
  F.open(z ? 'Edit group' : 'Add a group', [{ k: 'name', l: 'Name', html: F.inp('name', z && z.name, 'text', 'maxlength="40" placeholder="e.g. Weekend"') }, { k: 'place', l: 'Where it sits', html: F.sel('place', { main: 'Main column', below: 'Underneath', side: 'Down the side' }, z ? z.place : 'below') }, { html: `<label class="xp-tick"><input type="checkbox" id="xp-f-daily" ${z && z.daily ? 'checked' : ''}>Tick these off each day. They clear overnight.</label>` }], () => {
    if (!F.need('name', 'Give it a name')) return false; const o = { name: F.val('name').trim(), place: F.val('place'), daily: F.on('daily') }; V.undo.push(snap()); V.redo = []; const m = map(); if (z) Object.assign(m.zones.find(x => x.id === id), o); else (m.zones = m.zones || []).push(Object.assign({ id: 'z' + uid() }, o)); V.fitted = '';
  }, z ? () => { V.undo.push(snap()); map().zones = map().zones.filter(x => x.id !== id); V.fitted = ''; showToast(`${z.name} removed. Its boxes are still here.`, [['Undo', () => undo()]]); } : null, () => paint());
}
const ACT = {
  inside: k => addInside(k), zone: k => zoneForm(k),
  mode: k => { V.mode = k; if (k === 'edit' && !V.sel) V.sel = ''; V.note = ''; paint(); document.querySelector(`[data-act=mode][data-k=${k}]`).focus({ preventScroll: true }); }, fit: () => fit(), zoom: k => zoom(+k), add: () => { V.mode = 'edit'; addUnder(''); }, undo: () => undo(), close: () => { const id = V.sel; V.sel = ''; paint({ focus: id }); }, view: k => { V.view = k; V.fitted = ''; paint(); },
  layout: k => { change(m => { m.layout = k; if (k === 'zones' && !(m.zones || []).length) m.zones = Core.dayZones(); }, { quiet: true }); V.sel = ''; if (innerWidth > 700 || k !== 'zones') V.view = 'map'; V.fitted = ''; paint(); }, map: k => { V.trail = []; show(k); }, up: () => { const r = V.trail.pop(); show(r.map); focusNode(r.node, true); }, new: newMap, rename, drop: dropMap, keys, test: () => { if (V.test) { V.test = null; V.fitted = ''; paint(); } else quiz(); }, again: () => quiz([...V.test.missed]), got: k => mark(k, 'got'), missed: k => mark(k, 'missed'),
  foldall: () => { const T = Core.tree(map()), any = map().nodes.some(n => n.fold); map().nodes.forEach(n => { if (any) delete n.fold; else if (T.kids[n.id].length && T.parent[n.id]) n.fold = true; }); if (!any && !map().nodes.some(n => n.fold)) T.roots.forEach(r => { if (T.kids[r].length) node(r).fold = true; }); save(); V.fitted = ''; paint(); },
  fold, tick, note: k => { V.note = V.note === k ? '' : k; paint({ focus: k }); }, child: k => addUnder(k), sib: k => { const p = Core.tree(map()).parent[k] || ''; addUnder(p, k); }, loose: k => change(m => Core.under(m, k, ''), { focus: k }), del, tone: k => { change(() => { const n = node(V.sel); if (k) n.tone = k; else delete n.tone; }); document.querySelector(`.mm-tones [data-k="${k}"]`).focus(); },
  fillhub: () => { const h = Core.make('hub', map().name === 'My map' ? 'My hub' : map().name, pages(), uid); change(m => { m.nodes = h.nodes; m.edges = h.edges; }, { quiet: true }); V.mode = 'open'; V.fitted = ''; paint(); },
};

// ---------- mouse, touch and keys ----------
(function wire() {
  const r = root(); if (!r) return; const pts = new Map(); let g = null, slid = false;
  const at = e => { const s = $('mm-stage').getBoundingClientRect(); return [e.clientX - s.left, e.clientY - s.top]; }, under = (x, y, not) => Object.keys(V.pos).reverse().find(id => { const p = V.pos[id]; return !not.has(id) && x >= p.x - 6 && x <= p.x + p.w + 6 && y >= p.y - 6 && y <= p.y + p.h + 6; });
  r.addEventListener('click', e => { document.querySelectorAll('.mm-menu[open]').forEach(d => { if (!d.contains(e.target) || e.target.closest('[data-act]')) d.open = false; }); if (slid) { slid = false; if (e.target.closest('#mm-stage')) return; }
    const b = e.target.closest('[data-act]'); if (b) return ACT[b.dataset.act](b.dataset.k); if (e.target.id === 'mm-edit') return; const n = e.target.closest('.mm-n'); if (n) { if (V.edit && V.edit !== n.dataset.id) commit(); return press(n.dataset.id); } if (e.target.closest('#mm-stage')) { if (V.edit) commit(); else if (V.sel && V.mode === 'edit') { V.sel = ''; paint(); } } });
  r.addEventListener('dblclick', e => { const n = e.target.closest('.mm-n'); if (V.test) return; if (n && V.mode === 'edit' && !e.target.closest('[data-act]') && V.edit !== n.dataset.id) start(n.dataset.id); else if (!n && V.mode === 'edit' && e.target.closest('#mm-stage')) { const [x, y] = at(e), free = map().layout === 'free'; const id = change(m => { const k = Core.add(m, '', '', uid); if (free) { k.x = Math.round((x - V.x) / V.z); k.y = Math.round((y - V.y) / V.z); } return k.id; }, { quiet: true }); start(id, true); } });
  r.addEventListener('pointerdown', e => { if (!e.target.closest('#mm-stage') || e.target.id === 'mm-edit' || e.button > 0) return; slid = false; pts.set(e.pointerId, at(e)); const n = e.target.closest('.mm-n'), a = e.target.closest('[data-act]');
    if (pts.size === 2) { const [p, q] = [...pts.values()]; g = { pinch: Math.hypot(p[0] - q[0], p[1] - q[1]) }; return; } const [x, y] = at(e); g = { x, y, vx: V.x, vy: V.y, id: n && !a && V.mode === 'edit' && !V.edit && V.pos[n.dataset.id] ? n.dataset.id : '', el: e.pointerId }; });
  r.addEventListener('pointermove', e => { if (!pts.has(e.pointerId) || !g) return; pts.set(e.pointerId, at(e));
    if (g.pinch) { if (pts.size < 2) return; const [p, q] = [...pts.values()], d = Math.hypot(p[0] - q[0], p[1] - q[1]); zoom(d / g.pinch, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2); g.pinch = d; slid = true; return; }
    const [x, y] = at(e), dx = x - g.x, dy = y - g.y; if (!g.on && Math.hypot(dx, dy) < 6) return; if (!g.on) { g.on = slid = true; try { $('mm-stage').setPointerCapture(e.pointerId); } catch (z) {} $('mm-stage').classList.add('grab'); if (g.id) { const T = Core.tree(map()); g.T = T; g.ids = new Set([g.id].concat(Core.below(T, g.id))); V.drag = g; } }
    if (!g.id) { V.x = g.vx + dx; V.y = g.vy + dy; V.moved = true; return view(); }
    place(g.T, { ids: g.ids, dx: dx / V.z, dy: dy / V.z });
    if (grouped()) { const wx = (x - V.x) / V.z, wy = (y - V.y) / V.z, z = Object.keys(V.rects).find(k => { const q = V.rects[k]; return wx >= q.x && wx <= q.x + q.w && wy >= q.y && wy <= q.y + q.h; }); if (z !== g.zone) { g.zone = z; document.querySelectorAll('.mm-z').forEach(s => s.classList.toggle('over', s.dataset.zone === z)); } return; } const over = under((x - V.x) / V.z, (y - V.y) / V.z, g.ids); if (over !== g.over) { document.querySelectorAll('.mm-n.over').forEach(z => z.classList.remove('over')); g.over = over; if (over && over !== g.T.parent[g.id]) $('mm-' + over).classList.add('over'); } });
  const end = e => { if (!pts.delete(e.pointerId)) return; const k = g; setTimeout(() => { slid = false; }, 60); if (pts.size) { g = null; return; } g = null; V.drag = null; $('mm-stage').classList.remove('grab'); if (!k || !k.on || !k.id || e.type === 'pointercancel') { if (k && k.id && k.on) paint(); return; }
    const [x, y] = at(e), dx = (x - k.x) / V.z, dy = (y - k.y) / V.z, p = V.pos[k.id], T = k.T; V.sel = k.id;
    if (grouped()) { if (k.zone === undefined) return paint({ focus: k.id }); const z = (map().zones || []).find(q => q.id === k.zone), two = !z || z.place === 'below', cx = p.x + p.w / 2 + dx, cy = p.y + p.h / 2 + dy, l = Core.inZone(map(), z || null).filter(n => n.id !== k.id), at = l.filter(n => { const q = V.pos[n.id], qy = q.y + q.h / 2; return two && Math.abs(qy - cy) < q.h / 2 ? q.x + q.w / 2 < cx : qy < cy; }).length; return change(m => Core.toZone(m, k.id, z ? z.id : '', at), { focus: k.id }); }
    if (k.over && k.over !== T.parent[k.id]) { change(m => { Core.under(m, k.id, k.over); if (m.layout === 'free') k.ids.forEach(i => { const n = node(i); if (typeof n.x === 'number') { n.x = Math.round(n.x + dx + 40); n.y = Math.round(n.y + dy + 40); } }); }, { focus: k.id }); return showToast(`${node(k.id).text} is now under ${node(k.over).text}`, [['Undo', () => undo()]]); }
    if (map().layout === 'free') return change(() => { k.ids.forEach(i => { const n = node(i); n.x = Math.round(n.x + dx); n.y = Math.round(n.y + dy); }); }, { focus: k.id });
    const down = map().layout === 'down', mid = down ? p.x + p.w / 2 + dx : p.y + p.h / 2 + dy, sib = (T.parent[k.id] ? T.kids[T.parent[k.id]] : T.roots).filter(i => i !== k.id && V.pos[i] && V.pos[i].dir === p.dir), all = (T.parent[k.id] ? T.kids[T.parent[k.id]] : T.roots).filter(i => i !== k.id), next = sib.find(i => (down ? V.pos[i].x + V.pos[i].w / 2 : V.pos[i].y + V.pos[i].h / 2) > mid), to = next ? all.indexOf(next) : sib.length ? all.indexOf(sib[sib.length - 1]) + 1 : all.length;
    change(m => Core.order(m, k.id, to), { focus: k.id }); };
  r.addEventListener('pointerup', end); r.addEventListener('pointercancel', end);
  r.addEventListener('wheel', e => { if (!e.target.closest('#mm-stage')) return; e.preventDefault(); const pad = !e.ctrlKey && e.deltaMode === 0 && (e.deltaX !== 0 || Math.abs(e.deltaY) < 40); if (pad) { V.x -= e.deltaX; V.y -= e.deltaY; V.moved = true; return view(); } const [x, y] = at(e); zoom(Math.exp(-e.deltaY * (e.ctrlKey && Math.abs(e.deltaY) < 40 ? .01 : .0015)), x, y); }, { passive: false });
  r.addEventListener('input', e => { const i = e.target.id; if (i === 'mm-edit') sizeEdit(); else if (i === 'mm-find') { V.q = e.target.value; V.hit = 0; paint(); const h = Core.find(map(), V.q)[0], f = $('mm-find'); if (h && V.pos[h] && V.view === 'map') { focusNode(h); f.focus(); } } });
  r.addEventListener('change', e => { const i = e.target.id, v = e.target.value, n = node(V.sel); if (!n) return;
    if (i === 'mm-text') change(() => { n.text = v.trim(); }); else if (i === 'mm-note') change(() => { if (v.trim()) n.note = v.trim(); else delete n.note; }); else if (i === 'mm-todo') { change(() => { if (e.target.checked) n.todo = 'open'; else delete n.todo; }); $('mm-todo').focus(); } else if (i === 'mm-url') change(() => { n.link = 'url:' + v.trim(); });
    else if (i === 'mm-link') { change(() => { if (v === '*') delete n.link; else n.link = v === 'url' ? 'url:' : v; }); ($('mm-url') || $('mm-link')).focus(); } else if (i === 'mm-in') { if (v) V.open.add(v); change(m => Core.putIn(m, n.id, v)); $('mm-in').focus(); } else if (i === 'mm-zone') { change(m => Core.toZone(m, n.id, v)); $('mm-zone').focus(); } else if (i === 'mm-join' && v) { change(m => Core.join(m, n.id, v)); $('mm-join').focus(); } });
  r.addEventListener('focusout', e => { if (e.target.id === 'mm-edit' && V.edit) setTimeout(() => { if (V.edit && $('mm-edit') && document.activeElement !== $('mm-edit')) commit(); }, 0); });
  document.addEventListener('keydown', e => {
    if (currentPageId !== 'c-mindmap' || document.querySelector('.modal-overlay.open')) return; const a = document.activeElement, id = a && a.classList.contains('mm-n') ? a.dataset.id : '', box = a && a.matches('input,textarea,select'), ed = V.mode === 'edit' && !V.test, stop = () => e.preventDefault();
    if (a && a.id === 'mm-edit') { if (e.key === 'Enter' && !e.shiftKey) { stop(); commit(); } else if (e.key === 'Tab') { stop(); commit('child'); } else if (e.key === 'Escape') { stop(); if (V.fresh) a.value = ''; else a.value = node(V.edit).text; commit(); } return; }
    if (a && a.id === 'mm-find') { const h = Core.find(map(), V.q); if (e.key === 'Enter' && h.length) { stop(); if (h.length === 1) { focusNode(h[0], true); return; } V.hit = (V.hit + 1) % h.length; bar(); const f = $('mm-find'); focusNode(h[V.hit]); f.focus(); } else if (e.key === 'Escape') { V.q = ''; paint(); const s = $('mm-stage'); s.focus({ preventScroll: true }); } return; }
    if ((e.ctrlKey || e.metaKey) && /^[zy]$/i.test(e.key) && !box) { stop(); return undo(e.key.toLowerCase() === 'y' || e.shiftKey); } if (box || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape') { document.querySelectorAll('.mm-menu[open]').forEach(d => { d.open = false; }); if (V.test) { V.test = null; V.fitted = ''; return paint(); } if (V.sel) { V.sel = ''; paint(); } const m = document.querySelector('[data-act=mode][aria-pressed=true]'); if (m) m.focus(); return; }
    if (e.key === '/') { stop(); const f = $('mm-find'); return f && f.focus(); } if (e.key === '0') return fit(); if (e.key === '+' || e.key === '=') return zoom(1.25); if (e.key === '-') return zoom(.8); if (e.key.toLowerCase() === 'e' && !V.test) { V.mode = V.mode === 'edit' ? 'open' : 'edit'; if (id) V.sel = id; return paint(id ? { focus: id } : undefined); }
    if (!id) { if (/^Arrow/.test(e.key) && a && a.id === 'mm-stage') { const f = Object.keys(V.pos)[0]; if (f) { stop(); focusNode(f); } } return; }
    if (e.key === 'Enter') { stop(); return ed ? ACT.sib(id) : press(id); } if (e.key === ' ') { stop(); return V.test ? press(id) : Core.tree(map()).kids[id].length ? fold(id) : node(id).todo ? tick(id) : undefined; }
    if (ed && e.key === 'Tab' && !e.shiftKey) { stop(); return grouped() ? ACT.sib(id) : addUnder(id); } if (ed && e.key === 'F2') { stop(); return start(id); } if (ed && (e.key === 'Delete' || e.key === 'Backspace')) { stop(); return del(id); }
    if (/^Arrow/.test(e.key)) { stop(); if (V.view === 'list') { const l = [...document.querySelectorAll('#mm-outline .mm-n')], k = l.indexOf(a) + (e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0); if (l[k]) focusNode(l[k].dataset.id); return; }
      const h = (node(id) || {}).in, step = /Down|Right/.test(e.key) ? 1 : -1, go = k => { if (ed) { V.sel = k; paint({ focus: k }); } else focusNode(k); };
      if (h && grouped()) { const l = Core.parts(map(), h).map(n => n.id); return go(l[l.indexOf(id) + step] || h); } if (e.key === 'ArrowDown' && holds(id) && isOpen(id)) return go(Core.parts(map(), id)[0].id);
      const p = V.pos[id], c = [p.x + p.w / 2, p.y + p.h / 2], [ax, s] = { ArrowRight: [0, 1], ArrowLeft: [0, -1], ArrowDown: [1, 1], ArrowUp: [1, -1] }[e.key]; let best = '', far = 1e9; Object.entries(V.pos).forEach(([k, q]) => { const d = [q.x + q.w / 2 - c[0], q.y + q.h / 2 - c[1]], along = d[ax] * s, off = Math.abs(d[1 - ax]); if (k === id || along < 8) return; const w = along + off * 2; if (w < far) { far = w; best = k; } }); if (best) { if (ed) { V.sel = best; paint({ focus: best }); } else focusNode(best); } }
  });
  window.addEventListener('resize', () => { if (currentPageId === 'c-mindmap' && V.view === 'map' && map().nodes.length) { clearTimeout(V.rz); V.rz = setTimeout(() => fit(true), 150); } });
})();

// Also runs when the cloud syncs, so it waits while you're typing or dragging.
function renderMindmap() { backBar(); const a = document.activeElement; if (V.edit || V.drag || (a && a.closest && a.closest('#mm-panel') && a.matches('textarea,input'))) return; paint(); }
// Moving around the menu keeps the way back until you use it or close it.
function mmLand() { if (V.ret) { V.ret = null; } V.note = ''; }
Object.assign(window, { renderMindmap, mmLand, mmBackBar: backBar });
})();
