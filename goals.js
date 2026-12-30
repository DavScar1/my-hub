// Goals by year, with mid-year and end-of-year goals, and an honest ending for the ones that don't happen.
(function () {
const OUTCOME = { time: 'Ran out of time', missed: 'Didn\'t get it', dropped: 'Not my goal any more' };
const pad = n => String(n).padStart(2, '0');

// The parts that only read data, kept apart so they can be tested.
const Core = {
  OUTCOME,
  days: (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 86400000),
  steps(g) { const s = g.steps || []; return { all: s, done: s.filter(x => x.completed).length }; },
  // An ending you wrote down wins. Otherwise it's done when you say so, or when every step is.
  state(g) { const s = Core.steps(g); return g.outcome ? 'missed' : g.completed || (s.all.length > 0 && s.done === s.all.length) ? 'done' : 'open'; },
  // The year a goal belongs to: the one it's aimed at, or for finished ones with no date, when it ended.
  year(g) {
    if (g.targetDate) return g.targetDate.slice(0, 4); if (Core.state(g) === 'open') return '';
    if (g.closedOn) return g.closedOn.slice(0, 4); return g.createdAt ? String(new Date(g.createdAt).getFullYear()) : '';
  },
  // "Mid 2027", "End of 2027", or the date itself.
  label(d) { return !d ? 'No date' : d.slice(5) === '06-30' ? 'Mid ' + d.slice(0, 4) : d.slice(5) === '12-31' ? 'End of ' + d.slice(0, 4) : new Date(d + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); },
  // The usual finishing lines still ahead: this year's, then next year's.
  periods(day) { const y = +day.slice(0, 4); return [`${y}-06-30`, `${y}-12-31`, `${y + 1}-06-30`, `${y + 1}-12-31`].filter(d => d >= day); },
  // A goal named after a college you've heard from: the Colleges page already knows the answer.
  hint(db, g) { const c = (db.colleges || []).concat(db.intlColleges || []).filter(x => ['Accepted', 'Rejected'].includes(x.status)).find(x => CalCore.college(g.title, x.name)); return c ? { yes: c.status === 'Accepted', text: c.status === 'Accepted' ? 'Colleges says you got in' : 'Colleges says they said no' } : null; },
  // Open goals that need an answer: the date has passed, or a college has replied.
  due: (db, g, day) => Core.state(g) === 'open' && ((!!g.targetDate && g.targetDate < day) || !!Core.hint(db, g)),
  years(db, day) { const y = +day.slice(0, 4); return [...new Set([String(y), String(y + 1)].concat((db.goals || []).map(Core.year).filter(Boolean)))].sort(); },
  // Each list goes by date until you move something. Your order belongs to that one list, so a goal that
  // changes year or gets finished starts fresh in the next one. New goals go after the ones you've placed.
  inOrder(list, key, byDate) { const n = g => g.pos && g.pos.in === key ? g.pos.n : 1e9; return list.slice().sort((a, b) => n(a) - n(b) || byDate(a, b)); },
  // Save a new order. `ids` can be only the ones on screen: they swap among their own places and the rest stay put.
  arrange(db, year, day, k, ids) { const full = Core.view(db, year, day, '')[k], shown = ids.map(id => full.find(g => g.id === id)).filter(Boolean); let i = 0; full.map(g => shown.includes(g) ? shown[i++] : g).forEach((g, n) => { g.pos = { in: `${year}/${k}`, n }; }); },
  view(db, year, day, area) {
    const all = (db.goals || []).filter(g => !area || g.categoryId === area), mine = all.filter(g => Core.year(g) === year), byDate = (a, b) => (a.targetDate || '9').localeCompare(b.targetDate || '9'), is = s => mine.filter(g => Core.state(g) === s);
    const open = is('open').filter(g => !Core.due(db, g, day)).sort(byDate), late = (a, b) => (b.closedOn || b.targetDate || '').localeCompare(a.closedOn || a.targetDate || ''), put = (k, l, by) => Core.inOrder(l, `${year}/${k}`, by);
    return { due: all.filter(g => Core.due(db, g, day)).sort(byDate), mid: put('mid', open.filter(g => g.targetDate && g.targetDate.slice(5) <= '06-30'), byDate), end: put('end', open.filter(g => g.targetDate && g.targetDate.slice(5) > '06-30'), byDate), none: put('none', open.filter(g => !g.targetDate), byDate),
      done: put('done', is('done'), late), missed: put('missed', is('missed'), late), tally: { done: is('done').length, open: is('open').length, missed: is('missed').length } };
  },
  // Trying again is a new goal. The steps you hadn't finished come along.
  again(g, title, date, uid) { return { id: uid(), title, categoryId: g.categoryId || '', description: g.description || '', targetDate: date, steps: Core.steps(g).all.filter(s => !s.completed).map(s => ({ id: uid(), text: s.text, completed: false })), completed: false, createdAt: Date.now(), fromId: g.id }; },
};
window.GoalCore = Core;
if (/tests\.html/.test(location.pathname)) return;

// ---------- the page ----------
const $ = id => document.getElementById(id), root = () => $('go-root');
const esc = s => escapeHtml(String(s == null ? '' : s));
const icon = n => `<svg class="ic" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const N = (n, one) => n + ' ' + one + (n === 1 ? '' : 's');
const when = d => { const n = Core.days(today(), d); return n === 0 ? 'today' : n === 1 ? 'tomorrow' : n === -1 ? 'yesterday' : n < 0 ? N(-n, 'day') + ' ago' : n < 60 ? 'in ' + n + ' days' : 'in ' + Math.round(n / 30.4) + ' months'; };
const goal = id => DB.goals.find(g => g.id === id), area = id => DB.goalCategories.find(c => c.id === id);
const V = { year: '', area: '', open: new Set(), fold: {}, focus: '' };
const areaName = g => { const c = area(g.categoryId); return c ? `${c.icon ? c.icon + ' ' : ''}${c.name}` : ''; };

function body(g) {
  const s = Core.steps(g), st = Core.state(g), from = g.fromId && goal(g.fromId), id = esc(g.id);
  return `<div class="go-body" id="go-b-${id}">${g.description ? `<p class="go-text">${esc(g.description)}</p>` : ''}${from ? `<p class="go-text">Trying again after ${esc(from.title)}${from.learnt ? `. What you learnt: ${esc(from.learnt)}` : ''}</p>` : ''}${(g.moved || []).length ? `<p class="go-text">Moved from ${g.moved.map(m => Core.label(m.from)).join(', then ')}</p>` : ''}
    ${s.all.length ? `<ul class="go-steps">${s.all.map(x => `<li><label><input type="checkbox" data-step="${esc(x.id)}" data-goal="${id}" ${x.completed ? 'checked' : ''}><span>${esc(x.text)}</span></label><button type="button" data-act="unstep" data-k="${id}" data-s="${esc(x.id)}" aria-label="Remove the step ${esc(x.text)}">${icon('x')}</button></li>`).join('')}</ul>` : ''}
    ${st === 'open' ? `<form class="go-add" data-stepfor="${id}"><input type="text" maxlength="160" aria-label="Add a step" placeholder="Add a step"><button type="submit" class="btn btn-secondary">Add</button></form>` : ''}
    <div class="go-btns">${st === 'open' ? `<button type="button" class="btn btn-primary" data-act="did" data-k="${id}">I did it</button><button type="button" class="btn btn-secondary" data-act="miss" data-k="${id}">Didn't make it</button>${g.targetDate ? `<button type="button" class="btn btn-secondary" data-act="move" data-k="${id}">More time</button>` : ''}` : `<button type="button" class="btn btn-secondary" data-act="reopen" data-k="${id}">Reopen</button>${st === 'missed' ? `<button type="button" class="btn btn-secondary" data-act="miss" data-k="${id}">Change what happened</button>` : ''}`}<button type="button" class="btn btn-secondary" data-act="edit" data-k="${id}">Edit</button></div></div>`;
}
// The handle on the left. Scenarios uses the same one, so it works by mouse, touch and the arrow keys.
const grip = g => `<button type="button" class="sc-grip" aria-label="Move ${esc(g.title)}. Drag, or use the up and down arrow keys" draggable="false" ondragstart="return false" onpointerdown="scDragStart(event,this)" onkeydown="scGripKey(event,this)">${icon('grip-vertical')}</button>`;
const yearKey = () => V.year === 'someday' ? '' : V.year;
const box = (k, rows, html) => `<ul class="go-box${rows.length > 1 ? ' sorts' : ''}" data-kind="goals" data-key="${k}">${rows.map(html).join('')}</ul>${rows.some(g => g.pos && g.pos.in === `${yearKey()}/${k}`) ? `<button type="button" class="go-link" data-act="bydate" data-k="${k}">Back to date order</button>` : ''}`;
function goCommitOrder(list, id, refocus) {
  Core.arrange(DB, yearKey(), today(), list.dataset.key, [...list.children].map(c => c.dataset.id)); save();
  setTimeout(() => { if (refocus) V.focus = `li[data-id="${CSS.escape(id)}"] .sc-grip`; renderGoals(); }, 170); // after the slide settles
}
function row(g) {
  const s = Core.steps(g), st = Core.state(g), on = V.open.has(g.id), id = esc(g.id), left = g.targetDate ? Core.days(today(), g.targetDate) : null;
  return `<li class="${st}" data-id="${id}">${grip(g)}<h4><button type="button" class="go-row" aria-expanded="${on}" aria-controls="go-b-${id}" data-act="toggle" data-k="${id}">${icon('chevron-right')}<span class="go-t"><b>${esc(g.title)}</b><small>${esc([V.area ? '' : areaName(g), g.fromId ? 'Second try' : ''].filter(Boolean).join(', '))}</small></span>
    <span class="go-p">${s.all.length ? `<span class="go-bar" aria-hidden="true"><i style="width:${s.done / s.all.length * 100}%"></i></span><small>${s.done} of ${N(s.all.length, 'step')}</small>` : ''}</span><span class="go-r">${st === 'open' && g.targetDate ? `${esc(Core.label(g.targetDate))}<small class="${left <= 14 ? 'soon' : ''}">${when(g.targetDate)}</small>` : ''}</span></button></h4>${on ? body(g) : ''}</li>`;
}
const doneRow = g => { const on = V.open.has(g.id), id = esc(g.id); return `<li class="done" data-id="${id}">${grip(g)}<h4><button type="button" class="go-row" aria-expanded="${on}" aria-controls="go-b-${id}" data-act="toggle" data-k="${id}"><span class="go-mark">${icon('check')}</span><span class="go-t"><b>${esc(g.title)}</b><small>${esc(V.area ? '' : areaName(g))}</small></span><span class="go-p"></span><span class="go-r">${g.closedOn || g.targetDate ? esc(Core.label(g.closedOn || g.targetDate)) : ''}</span></button></h4>${on ? body(g) : ''}</li>`; };
function missedRow(g) {
  const on = V.open.has(g.id), id = esc(g.id), next = g.nextId && goal(g.nextId);
  return `<li class="missed" data-id="${id}">${grip(g)}<h4><button type="button" class="go-row" aria-expanded="${on}" aria-controls="go-b-${id}" data-act="toggle" data-k="${id}"><span class="go-mark">${icon('x')}</span><span class="go-t"><b>${esc(g.title)}</b><small>${esc([OUTCOME[g.outcome], g.got ? 'got to ' + g.got : ''].filter(Boolean).join(', '))}</small></span><span class="go-p"></span><span class="go-r">${esc(V.area ? '' : areaName(g))}</span></button></h4>
    ${g.learnt ? `<p class="go-learnt">${esc(g.learnt)}</p>` : ''}${next ? `<p class="go-learnt"><button type="button" class="go-link" data-act="goto" data-k="${esc(next.id)}">Trying again: ${esc(next.title)}, ${esc(Core.label(next.targetDate).replace(/^(Mid|End|No)/, x => x.toLowerCase()))}</button></p>` : ''}${on ? body(g) : ''}</li>`;
}
function dueRow(g) {
  const h = Core.hint(DB, g), id = esc(g.id), s = Core.steps(g), past = g.targetDate && g.targetDate < today();
  return `<li class="go-due"><span class="go-t"><b>${esc(g.title)}</b><small>${esc([areaName(g), h ? h.text : past ? `was for ${Core.label(g.targetDate).replace(/^(Mid|End)/, x => x.toLowerCase())}` : '', s.all.length ? `${s.done} of ${N(s.all.length, 'step')} done` : ''].filter(Boolean).join(', '))}</small></span><span class="go-btns"><button type="button" class="btn ${h && !h.yes ? 'btn-secondary' : 'btn-primary'} btn-sm" data-act="did" data-k="${id}">I did it</button><button type="button" class="btn ${h && !h.yes ? 'btn-primary' : 'btn-secondary'} btn-sm" data-act="miss" data-k="${id}">Didn't make it</button>${h ? '' : `<button type="button" class="btn btn-secondary btn-sm" data-act="move" data-k="${id}">More time</button>`}</span></li>`;
}
function renderGoals() {
  if (!root() || root().querySelector('.is-sorting')) return; const a = document.activeElement; if (a && a.value && a.closest('.go-add') && root().contains(a)) return; // a sync shouldn't wipe what's being typed
  const day = today(), years = Core.years(DB, day); if (!V.year || (V.year !== 'someday' && !years.includes(V.year))) V.year = day.slice(0, 4);
  if (V.area && !area(V.area)) V.area = '';
  const some = V.year === 'someday', D = Core.view(DB, some ? '' : V.year, day, V.area), T = D.tally, total = T.done + T.open + T.missed, open = y => DB.goals.filter(g => Core.year(g) === y && Core.state(g) === 'open').length;
  const sec = (k, title, sub, rows, empty, date) => rows.length || empty ? `<section class="go-sec" id="go-${k}"><h3>${title}${rows.length ? `<span>${rows.length}</span>` : ''}${sub ? `<em>${sub}</em>` : ''}</h3>${rows.length ? box(k, rows, row) : `<p class="go-none">${empty}</p>`}${date !== undefined ? `<button type="button" class="go-link" data-act="add" data-k="${date}">Add a goal for this</button>` : ''}</section>` : '';
  const ahead = d => d >= day, mid = `${V.year}-06-30`, end = `${V.year}-12-31`, now = V.year === day.slice(0, 4);
  root().innerHTML = `<div class="page-header go-head"><div><h2>Goals</h2><p>What you're aiming for, and how it turned out</p></div><button type="button" class="btn btn-primary" data-act="add">Add a goal</button></div>
    <nav class="go-years" aria-label="Year">${years.map(y => `<button type="button" data-act="year" data-k="${y}" ${y === V.year ? 'aria-current="true"' : ''}>${y}${open(y) ? `<span>${open(y)}<i class="go-vh"> still open</i></span>` : ''}</button>`).join('')}<button type="button" data-act="year" data-k="someday" ${some ? 'aria-current="true"' : ''}>Someday${open('') ? `<span>${open('')}<i class="go-vh"> still open</i></span>` : ''}</button></nav>
    ${!some && total ? `<div class="go-sum"><div class="go-tiles" aria-hidden="true">${['done', 'open', 'missed'].flatMap(k => Array(T[k]).fill(`<i class="${k}"></i>`)).join('')}</div><p><i class="done"></i><b>${T.done}</b> done<i class="open"></i><b>${T.open}</b> still open${T.missed ? `<i class="missed"></i><b>${T.missed}</b> didn't happen` : ''}</p></div>` : ''}
    <div class="go-areas" role="group" aria-label="Show one area"><button type="button" data-act="area" data-k="" aria-pressed="${!V.area}">All</button>${DB.goalCategories.map(c => `<button type="button" data-act="area" data-k="${esc(c.id)}" aria-pressed="${V.area === c.id}">${esc((c.icon ? c.icon + ' ' : '') + c.name)}</button>`).join('')}<button type="button" class="go-link" data-act="${V.area ? 'editarea' : 'newarea'}" data-k="${esc(V.area)}">${V.area ? 'Edit this area' : 'Add an area'}</button></div>
    ${D.due.length ? `<section class="go-sec" id="go-due"><h3>How did these go?<span>${D.due.length}</span></h3><ul class="go-box">${D.due.map(dueRow).join('')}</ul></section>` : ''}
    ${some ? sec('none', 'No date yet', '', D.none, 'Things you want but haven\'t set a date for go here.', '') : sec('mid', 'By mid-year', ahead(mid) ? `30 June, ${when(mid)}` : '', D.mid, ahead(mid) ? 'No mid-year goals yet.' : '', ahead(mid) ? mid : undefined) + sec('end', 'By the end of the year', ahead(end) ? `31 December, ${when(end)}` : '', D.end, ahead(end) ? 'No end-of-year goals yet.' : '', ahead(end) ? end : undefined)}
    ${D.missed.length ? `<section class="go-sec" id="go-missed"><h3>Didn't happen<span>${D.missed.length}</span></h3>${box('missed', D.missed, missedRow)}</section>` : ''}
    ${D.done.length ? `<section class="go-sec" id="go-done"><h3>Done<span>${D.done.length}</span></h3>${box('done', V.fold[V.year] || D.done.length <= 6 ? D.done : D.done.slice(0, 5), doneRow)}${V.fold[V.year] || D.done.length <= 6 ? '' : `<button type="button" class="go-link" data-act="all">Show all ${D.done.length}</button>`}</section>` : ''}`;
  if (V.focus) { const f = root().querySelector(V.focus) || root().querySelector('[data-act=year][aria-current]'); V.focus = ''; if (f) f.focus({ preventScroll: true }); }
}

// ---------- changes ----------
// Every change can be undone: `was` holds the goals as they were.
function change(fn, text, more, focus) { const was = JSON.stringify(DB.goals), t = fn(); save(); V.focus = focus || '[data-act=year][aria-current]'; renderGoals(); showToast(t || text, [['Undo', () => { DB.goals = JSON.parse(was); save(); renderGoals(); }]].concat(more || [])); }
const whenOptions = () => Object.assign(Object.fromEntries(Core.periods(today()).map(p => [p, Core.label(p)])), { date: 'Another date', '': 'No date' });
// A list of the usual finishing lines, with a date box for anything else.
function whenField(d, noNone) { const o = whenOptions(), std = d === '' || d in o; if (noNone) delete o['']; return [{ k: 'when', l: 'By when', html: HubForm.sel('when', o, std ? d : 'date') }, { k: 'date', l: 'Date', html: HubForm.inp('date', std ? '' : d, 'date') }]; }
function whenWire() { const s = $('xp-f-when'), b = $('xp-f-date').closest('.form-group'), f = () => { b.hidden = s.value !== 'date'; b.style.display = b.hidden ? 'none' : ''; }; s.onchange = f; f(); }
function whenValue() { const v = HubForm.val('when'); if (v !== 'date') return v; if (!HubForm.val('date')) { showToast('Pick a date'); $('xp-f-date').focus(); return null; } return HubForm.val('date'); }

function form(id, date) {
  const F = HubForm, g = id ? goal(id) : null, d = g ? g.targetDate || '' : date !== undefined ? date : V.year === 'someday' ? '' : V.year > today().slice(0, 4) ? `${V.year}-12-31` : Core.periods(today()).find(p => p.endsWith('12-31'));
  F.open(g ? 'Edit goal' : 'Add a goal', [
    { k: 'title', l: 'Goal', html: F.inp('title', g && g.title, 'text', 'maxlength="140" placeholder="e.g. Run 5k in under 20 minutes"') },
    { row: whenField(d) },
    { k: 'area', l: 'Area', html: F.sel('area', Object.fromEntries(DB.goalCategories.map(c => [c.id, (c.icon ? c.icon + ' ' : '') + c.name]).concat([['', 'No area']])), g ? g.categoryId || '' : V.area || '') },
  ].concat(g ? [] : [{ k: 'steps', l: 'Steps on the way, one on each line', html: '<textarea id="xp-f-steps" rows="3" placeholder="Leave empty if there aren\'t any"></textarea>' }], [{ k: 'notes', l: 'Notes', html: `<textarea id="xp-f-notes" rows="2" placeholder="Why it matters">${esc(g ? g.description || '' : '')}</textarea>` }]), () => {
    if (!F.need('title', 'Say what the goal is')) return false; const t = whenValue(); if (t === null) return false;
    const o = { title: F.val('title').trim(), categoryId: F.val('area'), description: F.val('notes').trim(), targetDate: t };
    if (g) Object.assign(g, o); else { const n = Object.assign({ id: uid(), steps: F.val('steps').split('\n').map(x => x.trim()).filter(Boolean).map(text => ({ id: uid(), text, completed: false })), completed: false, createdAt: Date.now() }, o); DB.goals.push(n); V.year = t ? t.slice(0, 4) : 'someday'; if (V.area !== n.categoryId) V.area = ''; V.focus = `[data-act=toggle][data-k="${CSS.escape(n.id)}"]`; }
  }, g ? () => { const i = DB.goals.indexOf(g); DB.goals.splice(i, 1); showToast(`${g.title} deleted`, [['Undo', () => { DB.goals.splice(i, 0, g); save(); renderGoals(); }]]); } : null, renderGoals);
  whenWire();
}
function did(id) { const g = goal(id); change(() => { g.completed = true; delete g.outcome; g.closedOn = g.targetDate && g.targetDate < today() ? g.targetDate : today(); }, `Done: ${g.title}`); }
// How it ended, and what happens next: try again as a new goal, or move on.
function miss(id) {
  const F = HubForm, g = goal(id), h = Core.hint(DB, g), next = Core.periods(today()).filter(p => p > today() && p !== g.targetDate), opt = Object.fromEntries([['', 'Move on']].concat(next.map(p => [p, `Try again by ${Core.label(p).replace(/^(Mid|End)/, x => x.toLowerCase())}`]), [['date', 'Try again by another date']]));
  F.open(g.title, [
    { k: 'out', l: 'What happened', html: F.sel('out', OUTCOME, g.outcome || (h && !h.yes ? 'missed' : 'time')) },
    { k: 'got', l: 'How far did you get?', html: F.inp('got', g.got, 'text', 'maxlength="80" placeholder="e.g. €41k, or 72 kg. Leave empty if it doesn\'t fit"') },
    { k: 'learnt', l: 'What would you do differently?', html: `<textarea id="xp-f-learnt" rows="2" placeholder="One line is enough">${esc(g.learnt || '')}</textarea>` },
    { row: [{ k: 'when', l: 'What next', html: F.sel('when', opt, '') }, { k: 'date', l: 'Date', html: F.inp('date', '', 'date') }] },
    { k: 'title', l: 'The new goal', html: F.inp('title', g.title, 'text', 'maxlength="140"') },
  ], () => {
    const t = whenValue(); if (t === null || (t && !F.need('title', 'Say what the new goal is'))) return false; if (t && t < today()) { showToast('Pick a date that\'s still ahead'); return false; }
    const o = { outcome: F.val('out'), got: F.val('got').trim(), learnt: F.val('learnt').trim(), title: F.val('title').trim() };
    setTimeout(() => change(() => {
      const x = goal(id); Object.assign(x, { outcome: o.outcome, got: o.got, learnt: o.learnt, completed: false, closedOn: x.targetDate && x.targetDate < today() ? x.targetDate : today() });
      if (!t) return `Closed: ${x.title}`; const n = Core.again(x, o.title, t, uid); x.nextId = n.id; DB.goals.push(n); return `New goal for ${Core.label(t).replace(/^(Mid|End)/, w => w.toLowerCase())}: ${n.title}`;
    }, '', t ? [['See it', () => jump(goal(goal(id).nextId))]] : []), 0);
  }, null, () => {});
  whenWire(); const s = $('xp-f-when'), ti = $('xp-f-title').closest('.form-group'), f = () => { ti.style.display = s.value ? '' : 'none'; }; s.addEventListener('change', f); f();
}
function move(id) {
  const g = goal(id), F = HubForm; F.open(`More time for ${g.title}`, [{ row: whenField(Core.periods(today()).find(p => p > (g.targetDate || '')) || 'date', true) }], () => {
    const t = whenValue(); if (!t) return false; if (t <= today()) { showToast('Pick a date that\'s still ahead'); return false; }
    setTimeout(() => change(() => { const x = goal(id); (x.moved = x.moved || []).push({ from: x.targetDate, to: t }); x.targetDate = t; }, `${g.title} moved to ${Core.label(t).replace(/^(Mid|End)/, w => w.toLowerCase())}`), 0);
  }, null, () => {}); whenWire();
}
function reopen(id) { const g = goal(id); change(() => { delete g.outcome; delete g.closedOn; g.completed = false; const s = Core.steps(g); if (s.all.length && s.done === s.all.length) s.all[s.all.length - 1].completed = false; }, `Reopened: ${g.title}`); }
function jump(g) { if (!g) return; V.year = Core.year(g) || 'someday'; V.area = ''; V.open.add(g.id); V.focus = `[data-act=toggle][data-k="${CSS.escape(g.id)}"]`; renderGoals(); const b = document.activeElement; if (b && b.dataset.k === g.id) b.scrollIntoView({ block: 'center' }); }
function areaForm(id) {
  const F = HubForm, c = id ? area(id) : null;
  F.open(c ? 'Edit area' : 'Add an area', [{ row: [{ k: 'name', l: 'Name', html: F.inp('name', c && c.name, 'text', 'maxlength="40" placeholder="e.g. Fitness"') }, { k: 'icon', l: 'Icon, if you want one', html: F.inp('icon', c && c.icon, 'text', 'maxlength="6"') }] }], () => {
    if (!F.need('name', 'Give it a name')) return false; const o = { name: F.val('name').trim(), icon: F.val('icon').trim() }; if (c) Object.assign(c, o); else DB.goalCategories.push(Object.assign({ id: uid() }, o));
  }, c ? () => { const i = DB.goalCategories.indexOf(c); DB.goalCategories.splice(i, 1); V.area = ''; showToast(`${c.name} removed. Its goals are still here.`, [['Undo', () => { DB.goalCategories.splice(i, 0, c); save(); renderGoals(); }]]); } : null, renderGoals);
}
const ACT = {
  add: k => form('', k), edit: k => form(k), did, miss, move, reopen, goto: k => jump(goal(k)), newarea: () => areaForm(''), editarea: areaForm,
  year: k => { V.year = k; V.focus = '[data-act=year][aria-current]'; renderGoals(); },
  area: k => { V.area = k; V.focus = `[data-act=area][data-k="${CSS.escape(k)}"]`; renderGoals(); },
  toggle: k => { V.open.has(k) ? V.open.delete(k) : V.open.add(k); V.focus = `[data-act=toggle][data-k="${CSS.escape(k)}"]`; renderGoals(); },
  bydate: k => change(() => { DB.goals.forEach(g => { if (g.pos && g.pos.in === `${yearKey()}/${k}`) delete g.pos; }); }, 'Back in date order'),
  all: () => { V.fold[V.year] = true; V.focus = '#go-done li:nth-child(6) button'; renderGoals(); },
  unstep: (k, b) => { const g = goal(k); change(() => { g.steps = g.steps.filter(s => s.id !== b.dataset.s); }, 'Step removed', [], `[data-act=toggle][data-k="${CSS.escape(k)}"]`); },
};
(function wire() {
  const r = root(); if (!r) return;
  r.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b) ACT[b.dataset.act](b.dataset.k, b); });
  r.addEventListener('change', e => { const t = e.target; if (!t.dataset.step) return; const g = goal(t.dataset.goal), s = g && g.steps.find(x => x.id === t.dataset.step); if (!s) return; const was = Core.state(g); s.completed = t.checked;
    if (was === 'open' && Core.state(g) === 'done') { s.completed = false; return change(() => { s.completed = true; g.closedOn = today(); }, `That was the last step. Done: ${g.title}`); }
    if (was === 'done' && !g.completed) delete g.closedOn; save(); V.focus = `[data-step="${CSS.escape(s.id)}"]`; renderGoals(); });
  r.addEventListener('submit', e => { const f = e.target; if (!f.dataset.stepfor) return; e.preventDefault(); const i = f.querySelector('input'), v = i.value.trim(), g = goal(f.dataset.stepfor); if (!v || !g) return; (g.steps = g.steps || []).push({ id: uid(), text: v, completed: false }); i.value = ''; save(); V.focus = `[data-stepfor="${CSS.escape(g.id)}"] input`; renderGoals(); });
})();
// Open the page at one goal, from anywhere in the hub.
function goOpen(id) { showPage('l-goals'); jump(goal(id)); }
Object.assign(window, { renderGoals, goCommitOrder, goOpen });
})();
