// Colleges: every application by where it stands (to send, waiting, offers), and one page for each college.
// US colleges are DB.colleges and the rest DB.intlColleges. Essays and portal steps come from the matching Common App entry.
(function () {
const DONE = ['Accepted', 'Rejected'], SENT = ['Submitted', 'Interview', 'Waitlisted', 'Deferred'];
const PLAN = { 'Regular Decision': 'RD', 'Early Action (EA)': 'EA', 'Restrictive EA': 'REA', 'Early Decision (ED)': 'ED1', 'Early Decision II (ED2)': 'ED2' };
const PLAN_NAME = { RD: 'Regular Decision', EA: 'Early Action', REA: 'Restrictive Early Action', ED1: 'Early Decision', ED2: 'Early Decision II', ED: 'Early Decision', CAO: 'CAO' };
const IVY = ['brown', 'columbia', 'cornell', 'dartmouth', 'harvard', 'pennsylvania', 'princeton', 'yale'];
const days = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 86400000);
const num = v => { const n = parseFloat(String(v == null ? '' : v).replace(/,/g, '').replace(/[^\d.]/g, '')); return isFinite(n) ? n : null; };

// The parts that only read data, kept apart so they can be tested.
const Core = {
  PLAN, PLAN_NAME, num,
  all: db => (db.colleges || []).map(c => ({ c, intl: false })).concat((db.intlColleges || []).map(c => ({ c, intl: true }))),
  stage: c => c.status === 'Accepted' ? 'offer' : c.status === 'Rejected' ? 'no' : SENT.includes(c.status) ? 'wait' : c.applying === false ? 'maybe' : 'send',
  // The same college in Essays: the one you linked, then the same name, then a short name like "UK" for University of Kansas.
  link(db, c) {
    const list = db.caSchools || []; if (c.caId) { const s = list.find(x => x.id === c.caId); if (s) return s; }
    const taken = new Set(Core.all(db).map(x => x.c).filter(x => x !== c && x.caId).map(x => x.caId)), free = list.filter(s => !taken.has(s.id));
    return free.find(s => CalCore.college(c.name, s.name, true)) || free.find(s => CalCore.college(c.name, s.name)) || null;
  },
  // One due date for both places. If they disagree, the earlier one that's still ahead is the safe one.
  due(c, sc, day) {
    const a = c.deadline || '', b = sc ? sc.deadline || '' : ''; if (!a || !b || a === b) return { date: a || b, clash: '' };
    const ahead = [a, b].filter(d => d >= day).sort(), date = ahead[0] || (a > b ? a : b); return { date, clash: date === a ? b : a };
  },
  // When you'll hear: the date you set, or a "... Decision" on your timeline. Ivy Day counts for the Ivies.
  hears(db, c) {
    if (c.decisionOn) return c.decisionOn; const ev = (db.timelineEvents || []).concat(db.deadlines || []);
    const e = ev.find(x => { const n = CalCore.decision(x.title); return n && CalCore.college(n, c.name); }) || (IVY.includes(EssayCore.same(c.name)) ? ev.find(x => /\bivy day\b/i.test(x.title || '')) : null);
    return e ? e.date : '';
  },
  // Steps you still have to do. The ones for after you get in, and optional ones, are kept apart.
  steps(sc) { const r = sc ? sc.requirements || [] : [], now = r.filter(x => !x.optional && !x.later); return { all: r, now, left: now.filter(x => !x.done).length }; },
  view(db, x, day) {
    const { c, intl } = x, sc = Core.link(db, c), plan = sc ? EssayCore.plan(sc) : null, d = Core.due(c, sc, day), stage = Core.stage(c), a = PLAN[c.appType] || '', b = sc ? sc.dtype || '' : '';
    return { c, intl, sc, plan, stage, date: d.date, clash: stage === 'send' ? d.clash : '', left: d.date ? days(day, d.date) : null, steps: Core.steps(sc), hears: Core.hears(db, c), binding: /^ED/.test(a),
      // Early Decision is a promise to go, so it matters if the two places disagree about it
      planClash: stage === 'send' && !!a && !!b && /^ED/.test(a) !== /^ED/.test(b) ? b : '' };
  },
  pays(c) { const cost = num(c.cost), aid = num(c.aid); return cost == null ? null : Math.max(0, cost - (aid || 0)); },
  groups(db, day) {
    const g = { send: [], wait: [], offer: [], maybe: [], no: [] }; Core.all(db).forEach(x => { const v = Core.view(db, x, day); g[v.stage].push(v); });
    const by = (k, z) => (a, b) => String(a[k] || z).localeCompare(String(b[k] || z)) || a.c.name.localeCompare(b.c.name);
    g.send.sort(by('date', '9')); g.wait.sort(by('hears', '9')); g.maybe.sort(by('date', '9')); g.no.sort((a, b) => a.c.name.localeCompare(b.c.name));
    // favourites first, then the cheapest, then the ones with no cost yet
    g.offer.sort((a, b) => !!b.c.top - !!a.c.top || (Core.pays(a.c) == null) - (Core.pays(b.c) == null) || (Core.pays(a.c) || 0) - (Core.pays(b.c) || 0) || a.c.name.localeCompare(b.c.name));
    return g;
  },
  // Colleges in Essays that are still ahead but have no entry here.
  missing(db, day) { const used = new Set(Core.all(db).map(x => (Core.link(db, x.c) || {}).id)); return (db.caSchools || []).filter(s => !used.has(s.id) && s.archived !== true && s.deadline >= day); },
  balance(db) { const on = Core.all(db).filter(x => Core.stage(x.c) !== 'maybe'); return ['Reach', 'Match', 'Safety'].map(t => ({ type: t, n: on.filter(x => x.c.type === t).length, goal: (db.collegeTargets || {})[t] || 0 })); },
};
window.CollegeCore = Core;
if (/tests\.html/.test(location.pathname)) return;

// ---------- the page ----------
const $ = id => document.getElementById(id), root = () => $('co-root');
const esc = s => escapeHtml(String(s == null ? '' : s));
const icon = n => `<svg class="ic" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const N = (n, one) => n + ' ' + one + (n === 1 ? '' : 's');
const fmt = (ds, o) => new Date(ds + 'T12:00:00').toLocaleDateString('en-GB', o || { day: 'numeric', month: 'short' });
const when = ds => { const n = days(today(), ds); return n === 0 ? 'today' : n === 1 ? 'tomorrow' : n < 0 ? N(-n, 'day') + ' ago' : 'in ' + n + ' days'; };
const views = () => Core.all(DB).map(x => Core.view(DB, x, today()));
const get = id => views().find(v => v.c.id === id) || null;
const cur = v => v.c.cur || (v.intl ? '€' : '$');
const money = (v, n) => n == null ? '' : cur(v) + Math.round(n).toLocaleString('en-IE');
const V = { id: '', open: { maybe: false, no: false }, focus: '', timer: null };
const STAGES = { send: ['To send', 'to send'], wait: ['Waiting to hear', 'waiting'], offer: ['Offers', 'offer'], maybe: ['Might apply', 'might apply'], no: ['Said no', 'said no'] };
const tags = v => [v.c.type, v.intl ? v.c.country : '', v.c.appType && v.stage === 'send' ? PLAN_NAME[PLAN[v.c.appType]] : ''].filter(Boolean).join(', ');
const strip = v => v.plan && v.plan.total ? `<span class="co-strip" aria-hidden="true">${EssayCore.jobs(v.plan).flatMap(j => j.essay ? [j.essay.status || 'not_started'] : Array(j.pick).fill('not_started')).map(s => `<i class="${s}"></i>`).join('')}</span>` : '';
const dateBox = ds => ds ? `<span class="co-d"><b>${+ds.slice(8, 10)}</b>${fmt(ds, { month: 'short' })}</span>` : '<span class="co-d none">No date</span>';
const heard = v => `<select data-heard="${esc(v.c.id)}" aria-label="What ${esc(v.c.name)} said"><option value="">Heard back?</option><option value="Accepted">I got in</option><option value="Rejected">They said no</option>${v.c.status === 'Deferred' ? '' : '<option value="Deferred">Deferred</option>'}${v.c.status === 'Waitlisted' ? '' : '<option value="Waitlisted">Waitlisted</option>'}</select>`;
const open = v => `data-act="open" data-k="${esc(v.c.id)}"`;

function sendRow(v) {
  const p = v.plan, late = v.left != null && v.left < 0, soon = v.left != null && v.left <= 7, ready = p && p.total > 0 && !p.left;
  const todo = !v.sc ? (v.intl ? '' : 'Not in Essays yet') : ready ? 'Essays done, ready to send' : p.left ? N(p.left, 'essay') + ' left' : 'No essays added';
  return `<li class="co-row"><button type="button" class="co-main" ${open(v)}>${dateBox(v.date)}<span class="co-t"><b>${esc(v.c.name)}</b><small>${esc(tags(v))}${v.binding ? '. <em>Binding</em>' : ''}</small></span><span class="co-p">${strip(v)}<small class="${ready ? 'good' : ''}">${esc(todo)}</small>${v.date ? `<small class="${late || soon ? 'bad' : ''}">${late ? 'Was due ' + when(v.date) : 'Due ' + when(v.date)}</small>` : ''}</span></button><button type="button" class="btn ${ready ? 'btn-primary' : 'btn-secondary'} btn-sm" data-act="sent" data-k="${esc(v.c.id)}">Mark as sent</button></li>${v.clash || v.planClash ? `<li class="co-note">${icon('triangle-alert')}<span>${v.clash ? `Essays and this page have different dates, ${fmt(v.date)} and ${fmt(v.clash)}.` : `This page says ${PLAN_NAME[PLAN[v.c.appType]]}, but Essays says ${PLAN_NAME[v.planClash] || v.planClash}. Early Decision means you have to go if you get in.`}</span><button type="button" class="co-link" data-act="edit" data-k="${esc(v.c.id)}">Fix</button></li>` : ''}`;
}
const waitRow = v => `<li class="co-row"><button type="button" class="co-main" ${open(v)}>${dateBox(v.hears)}<span class="co-t"><b>${esc(v.c.name)}</b><small>${esc([v.c.status === 'Submitted' ? '' : v.c.status, tags(v)].filter(Boolean).join(', '))}</small></span><span class="co-p"><small class="${v.hears && v.hears < today() ? 'bad' : ''}">${v.hears ? (v.hears < today() ? 'Decision was due ' : 'Decision ') + when(v.hears) : 'No decision date yet'}</small>${v.steps.left ? `<small>${N(v.steps.left, 'portal step')} left</small>` : ''}</span></button>${heard(v)}</li>`; // most portal steps only open once you've sent it
function offers(list) {
  const add = (v, t, l) => `<button type="button" class="co-link" data-act="offer" data-k="${esc(v.c.id)}" aria-label="Add ${l} for ${esc(v.c.name)}">${t}</button>`;
  return `<div class="co-box co-scroll"><table class="co-table"><thead><tr><th scope="col">College</th><th scope="col">Cost a year</th><th scope="col">Scholarships</th><th scope="col">You'd pay</th><th scope="col">Reply by</th></tr></thead><tbody>${list.map(v => { const c = v.c, p = Core.pays(c), aid = num(c.aid);
    return `<tr><th scope="row"><button type="button" class="co-star" data-act="top" data-k="${esc(c.id)}" aria-pressed="${!!c.top}" aria-label="Favourite: ${esc(c.name)}" title="Keep at the top">${icon('star')}</button><button type="button" class="co-name" ${open(v)}>${esc(c.name)}<small>${esc(tags(v))}</small></button></th>
      <td data-l="Cost a year">${num(c.cost) == null ? add(v, 'Add', 'the cost') : money(v, num(c.cost))}</td><td data-l="Scholarships">${aid == null ? (num(c.cost) == null ? '–' : add(v, 'Add', 'scholarships')) : money(v, aid) + (c.aidFor === 'first' ? '<small class="warn">First year only</small>' : '')}</td><td data-l="You'd pay"><b>${p == null ? '–' : money(v, p)}</b></td><td data-l="Reply by">${c.replyBy ? `${fmt(c.replyBy)}<small class="${days(today(), c.replyBy) <= 14 ? 'bad' : ''}">${when(c.replyBy)}</small>` : add(v, 'Add', 'the reply date')}</td></tr>`; }).join('')}</tbody></table></div>
    <p class="co-help">"You'd pay" is the full yearly cost, with housing, food and books, minus scholarships and grants. Leave loans out, because you pay those back. Most US colleges want an answer by 1 May.</p>`;
}
const quiet = (v, btn) => `<li class="co-row"><button type="button" class="co-main" ${open(v)}><span class="co-t"><b>${esc(v.c.name)}</b><small>${esc([tags(v), v.stage === 'maybe' && v.date ? 'due ' + fmt(v.date) : '', v.c.notes].filter(Boolean).join(', '))}</small></span></button>${btn}</li>`;
const sec = (k, n, sub, body) => `<section class="co-sec" id="co-${k}"><h3 tabindex="-1">${STAGES[k][0]}<span>${n}</span>${sub ? `<em>${sub}</em>` : ''}</h3>${body}</section>`;
const fold = (k, list, body) => list.length ? `<section class="co-sec co-fold" id="co-${k}"><h3><button type="button" aria-expanded="${V.open[k]}" aria-controls="co-f-${k}" data-act="fold" data-k="${k}">${icon('chevron-right')}${STAGES[k][0]}<span>${list.length}</span></button></h3><div id="co-f-${k}" ${V.open[k] ? '' : 'hidden'}><ul class="co-box co-list">${body}</ul></div></section>` : '';

function home() {
  const day = today(), G = Core.groups(DB, day), miss = Core.missing(DB, day), first = G.send.find(v => v.date && v.date >= day), order = ['offer', 'wait', 'send', 'no', 'maybe'], total = order.reduce((a, k) => a + G[k].length, 0);
  root().innerHTML = `<div class="page-header co-head"><div><h2>Colleges</h2><p>Where every application stands, and what each one still needs</p></div><button type="button" class="btn btn-primary" data-act="add">Add a college</button></div>
    ${total ? `<div class="co-sum"><div class="co-tiles" aria-hidden="true">${order.flatMap(k => G[k].map(v => `<i class="${k}" title="${esc(v.c.name)}, ${STAGES[k][0].toLowerCase()}"></i>`)).join('')}</div><div class="co-keys">${order.filter(k => G[k].length).map(k => `<button type="button" data-act="jump" data-k="${k}"><i class="${k}"></i><b>${G[k].length}</b> ${k === 'offer' && G[k].length !== 1 ? 'offers' : STAGES[k][1]}</button>`).join('')}</div></div>` : ''}
    ${miss.length ? `<ul class="co-box co-list co-miss">${miss.map(s => `<li class="co-note">${icon('triangle-alert')}<span>${esc(s.name)} is in Essays but not on this page.</span><button type="button" class="co-link" data-act="bring" data-k="${esc(s.id)}">Add it</button></li>`).join('')}</ul>` : ''}
    ${sec('send', G.send.length, first ? `First due ${fmt(first.date, { day: 'numeric', month: 'long' })}, ${when(first.date)}` : '', G.send.length ? `<ul class="co-box co-list">${G.send.map(sendRow).join('')}</ul>` : `<p class="co-none">${total ? 'Every application is sent.' : 'Add the colleges you\'re applying to. Each one keeps its due date, essays and decision together.'}</p>`)}
    ${G.wait.length ? sec('wait', G.wait.length, '', `<ul class="co-box co-list">${G.wait.map(waitRow).join('')}</ul>`) : ''}
    ${G.offer.length ? sec('offer', G.offer.length, '', offers(G.offer)) : ''}
    ${fold('maybe', G.maybe, G.maybe.map(v => quiet(v, `<button type="button" class="btn btn-secondary btn-sm" data-act="apply" data-k="${esc(v.c.id)}">I'm applying</button>`)).join(''))}${fold('no', G.no, G.no.map(v => quiet(v, '')).join(''))}
    ${total ? `<section class="co-sec"><h3>Balance</h3><dl class="co-bal">${Core.balance(DB).map(b => `<div><dt>${b.type}</dt><dd><b>${b.n}</b> of <input type="number" min="0" max="50" value="${b.goal}" data-goal="${b.type}" aria-label="How many ${b.type} colleges you want"></dd></div>`).join('')}</dl></section>` : ''}`;
}

function collegePage() {
  const v = get(V.id); if (!v) { V.id = ''; return home(); } const { c, sc, plan, steps } = v, day = today();
  const act = v.stage === 'send' ? `<button type="button" class="btn btn-primary" data-act="sent" data-k="${esc(c.id)}">Mark as sent</button>` : v.stage === 'wait' ? heard(v) : v.stage === 'maybe' ? `<button type="button" class="btn btn-primary" data-act="apply" data-k="${esc(c.id)}">I'm applying</button>` : '';
  const line = { send: v.date ? `Due ${fmt(v.date, { day: 'numeric', month: 'long' })}, ${when(v.date)}` : 'No due date yet', wait: `${c.status === 'Submitted' ? 'Sent' + (c.sentOn ? ' ' + fmt(c.sentOn) : '') : c.status}${v.hears ? `, decision ${fmt(v.hears)}, ${when(v.hears)}` : ''}`, offer: 'You got in', maybe: 'Might apply', no: 'They said no' }[v.stage];
  const essay = j => { const e = j.essay, l = e ? EssayCore.label(e, j.set) : { title: j.set.name }, n = e ? EssayCore.words(e.content) : 0, st = e ? e.status || 'not_started' : 'not_started', id = e ? e.id : j.set.options[0].id;
    return `<li><button type="button" class="co-essay" data-act="essay" data-k="s:${esc(sc.id)}:${esc(id)}"><i class="${st}">${st === 'done' ? icon('check') : ''}</i><span class="co-t"><b>${esc(l.title)}</b>${e && e.prompt ? `<small class="co-q">${esc(e.prompt)}</small>` : e ? '' : `<small>Choose ${j.set.need} of ${j.set.options.length}</small>`}</span><span class="co-r">${st === 'done' ? 'Done' : n ? `${n}${parseInt(e.wordLimit) ? ' of ' + e.wordLimit : ''} words` : e && parseInt(e.wordLimit) ? e.wordLimit + ' words' : ''}</span></button></li>`; };
  const later = steps.all.filter(r => r.later), opt = steps.all.filter(r => r.optional), show = v.stage === 'offer' ? later : v.stage === 'no' ? [] : steps.now;
  const step = r => `<li><label><input type="checkbox" data-step="${esc(r.id)}" ${r.done ? 'checked' : ''}><span>${esc(r.name)}${r.optional ? '<small>Optional</small>' : ''}</span></label></li>`, p = Core.pays(c);
  root().innerHTML = `<button type="button" class="co-back" data-act="home">${icon('chevron-left')}All colleges</button>
    <div class="page-header co-head"><div><h2 tabindex="-1" id="co-h">${esc(c.name)}</h2><p>${esc([line, tags(v)].filter(Boolean).join('. '))}${v.binding && v.stage === 'send' ? '. Binding: if you get in, you go.' : ''}</p></div><div class="co-btns">${c.portal ? `<a class="btn btn-secondary" href="${esc(/^https?:\/\//i.test(c.portal) ? c.portal : 'https://' + c.portal)}" target="_blank" rel="noopener">Open portal</a>` : ''}<button type="button" class="btn btn-secondary" data-act="edit" data-k="${esc(c.id)}">Edit</button>${act}</div></div>
    ${v.clash ? `<div class="co-box co-note">${icon('triangle-alert')}<span>Two due dates are saved. Which is right?</span>${[v.date, v.clash].sort().map(d => `<button type="button" class="btn btn-secondary btn-sm" data-act="date" data-k="${d}">${fmt(d, { day: 'numeric', month: 'long' })}</button>`).join('')}</div>` : ''}
    <div class="co-cols"><div>
      ${v.stage === 'offer' ? `<section class="co-sec"><div class="co-sh"><h3>The offer</h3><button type="button" class="co-link" data-act="offer" data-k="${esc(c.id)}">${num(c.cost) == null ? 'Add the details' : 'Edit'}</button></div><dl class="co-box co-facts">${[['Full cost a year', num(c.cost) == null ? 'Not added' : money(v, num(c.cost))], ['Scholarships and grants', num(c.aid) == null ? 'Not added' : money(v, num(c.aid)) + (c.aidFor === 'first' ? ', first year only' : c.aidFor === 'all' ? ', every year' : '')], ['You\'d pay a year', p == null ? '–' : money(v, p)], ['Reply by', c.replyBy ? `${fmt(c.replyBy, { day: 'numeric', month: 'long', year: 'numeric' })}, ${when(c.replyBy)}` : 'Not added']].map(([a, b], i) => `<div class="${i === 2 ? 'big' : ''}"><dt>${a}</dt><dd>${esc(b)}</dd></div>`).join('')}</dl></section>` : ''}
      ${sc && plan.total && v.stage !== 'no' ? `<section class="co-sec"><div class="co-sh"><h3>Essays<span>${plan.done} of ${plan.total} done</span></h3></div><ul class="co-box co-list">${EssayCore.jobs(plan).map(essay).join('')}</ul></section>` : ''}
      ${show.length ? `<section class="co-sec"><div class="co-sh"><h3>${v.stage === 'offer' ? 'Now you\'re in' : 'Other steps'}<span>${show.filter(r => r.done).length} of ${show.length} done</span></h3></div>${v.stage === 'send' && show.some(r => !r.done) ? '<p class="co-help">Some of these only open after you send the application.</p>' : ''}<ul class="co-box co-steps">${show.concat(v.stage === 'offer' ? [] : opt).map(step).join('')}</ul></section>` : ''}
      ${!sc && !v.intl && v.stage !== 'no' ? `<section class="co-sec"><h3>Essays</h3><div class="co-box co-empty"><p>${v.stage === 'offer' ? 'No essays are linked to this college.' : 'This college isn\'t in Essays yet. Add it to keep its essays and portal steps here.'}</p><div class="co-btns">${v.stage === 'offer' ? '' : '<button type="button" class="btn btn-secondary" data-act="toessays">Add it to Essays</button>'}<button type="button" class="co-link" data-act="edit" data-k="${esc(c.id)}">It's there under another name</button></div></div></section>` : ''}
      ${c.requirements ? `<section class="co-sec"><h3>Entry requirements</h3><p class="co-text">${esc(c.requirements)}</p></section>` : ''}
    </div><aside>
      <section class="co-sec"><h3><label for="co-notes">Notes</label></h3><textarea id="co-notes" placeholder="Why you like it, aid, who you spoke to">${esc(c.notes || '')}</textarea></section>
      ${v.stage === 'send' ? '<button type="button" class="co-link" data-act="prep">Make a week-by-week plan</button>' : ''}
      ${c.satRange || sc && sc.fee ? `<dl class="co-small">${[['SAT range', c.satRange], ['Application fee', sc && sc.fee ? (/^\d/.test(sc.fee) ? '$' : '') + sc.fee : '']].filter(x => x[1]).map(([a, b]) => `<div><dt>${a}</dt><dd>${esc(b)}</dd></div>`).join('')}</dl>` : ''}
    </aside></div>`;
}
function renderColleges() {
  if (!root()) return; const a = document.activeElement; if (a && a.id === 'co-notes' && V.timer) { const v = get(V.id); if (v) v.c.notes = a.value; return; } // a sync mustn't wipe what you're typing
  V.id ? collegePage() : home();
  if (V.focus) { const f = root().querySelector(V.focus) || $('co-h'); V.focus = ''; if (f) f.focus({ preventScroll: true }); }
}

// ---------- changes ----------
const listOf = v => v.intl ? DB.intlColleges : DB.colleges;
function change(id, text, fn, more) {
  const v = get(id); if (!v) return; const was = JSON.stringify(v.c); fn(v); save(); const to = Core.stage(v.c); V.focus = V.id ? '#co-h' : to in V.open ? `#co-${to} h3 button` : `#co-${to} h3`; renderColleges();
  showToast(text, [['Undo', () => { const n = get(id); if (n) { Object.keys(n.c).forEach(k => delete n.c[k]); Object.assign(n.c, JSON.parse(was)); save(); renderColleges(); } }]].concat(more || []));
}
function setDate(v, d) { v.c.deadline = d; if (v.sc) v.sc.deadline = d; }
function hear(id, status) {
  const v = get(id), says = { Accepted: `You got into ${v.c.name}`, Rejected: `${v.c.name} said no`, Deferred: `${v.c.name} deferred you`, Waitlisted: `You're on the waitlist for ${v.c.name}` }[status];
  change(id, says, x => { x.c.status = status; x.c.heardOn = today(); }, status === 'Accepted' ? [['Add what it costs', () => offerForm(id)]] : []);
}
const STATUS = { maybe: 'Might apply', 'Planning to Apply': 'Applying, not started', 'In Progress': 'Applying, working on it', Submitted: 'Sent', Interview: 'Interview', Deferred: 'Deferred', Waitlisted: 'Waitlisted', Accepted: 'I got in', Rejected: 'They said no' };
function form(id) {
  const F = HubForm, v = id ? get(id) : null, c = v ? v.c : { id: uid(), name: '', type: 'Reach', status: 'Planning to Apply', applying: true, appType: 'Regular Decision', deadline: '', notes: '', portal: '', satRange: '' }, isNew = !v, intl = v ? v.intl : false;
  const st = v && v.stage === 'maybe' ? 'maybe' : c.status === 'Researching' ? 'Planning to Apply' : c.status, plan = Object.fromEntries(Object.entries(PLAN).map(([k, p]) => [k, PLAN_NAME[p] + (/^ED/.test(p) ? ' (binding)' : '')]));
  const link = { '': v && v.sc && !c.caId ? `Automatic (${v.sc.name})` : 'Not linked' }; DB.caSchools.forEach(s => { link[s.id] = s.name; });
  F.open(isNew ? 'Add a college' : 'Edit ' + c.name, [
    { row: [{ k: 'name', l: 'College', html: F.inp('name', c.name, 'text', 'maxlength="100"') }, { k: 'country', l: 'Country', html: F.inp('country', intl ? c.country : 'United States', 'text', isNew ? '' : intl ? '' : 'disabled') }] },
    { row: [{ k: 'status', l: 'Where it stands', html: F.sel('status', STATUS, st) }, { k: 'type', l: 'Chances', html: F.sel('type', { Reach: 'Reach', Match: 'Match', Safety: 'Safety' }, c.type) }] },
    { row: [{ k: 'plan', l: 'How you\'re applying', html: F.sel('plan', plan, c.appType || 'Regular Decision') }, { k: 'due', l: 'Due date', html: F.inp('due', v ? v.date : '', 'date') }] },
    { row: [{ k: 'dec', l: 'Decision date', html: F.inp('dec', c.decisionOn || (v ? v.hears : ''), 'date') }, { k: 'portal', l: 'Portal link', html: F.inp('portal', c.portal, 'url') }] },
    { row: [{ k: 'sat', l: 'SAT range', html: F.inp('sat', c.satRange, 'text', 'placeholder="e.g. 1500 to 1580"') }, { k: 'req', l: 'Entry requirements', html: F.inp('req', c.requirements) }] },
  ].concat(isNew ? [] : [{ k: 'link', l: 'Its entry in Essays', html: F.sel('link', link, c.caId || '') }]), () => {
    if (!F.need('name', 'Say which college')) return false; const away = !/^(|us|usa|u\.s\.a?\.?|united states.*|america)$/i.test(F.val('country').trim());
    const s = F.val('status'), old = v ? v.date : '', was = v ? v.hears : '';
    Object.assign(c, { name: F.val('name').trim(), type: F.val('type'), appType: F.val('plan'), portal: F.val('portal').trim(), satRange: F.val('sat').trim() });
    if (F.val('req').trim() || c.requirements) c.requirements = F.val('req').trim();
    if (s !== st) { if (s === 'maybe') { c.applying = false; if (DONE.includes(c.status) || SENT.includes(c.status)) c.status = 'Researching'; } else { c.applying = true; c.status = s; if (s === 'Submitted' && !c.sentOn) c.sentOn = today(); } }
    if (F.val('dec') !== was) c.decisionOn = F.val('dec');
    if (isNew) { if (away) c.country = F.val('country').trim(); c.deadline = F.val('due'); (away ? DB.intlColleges : DB.colleges).push(c); V.id = c.id; V.focus = '#co-h'; }
    else {
      if (intl) c.country = F.val('country').trim(); if (F.val('link') !== (c.caId || '')) { if (F.val('link')) c.caId = F.val('link'); else delete c.caId; }
      const now = get(c.id); // one date and one way of applying, in both places
      if (F.val('due') !== old || now.clash) setDate(now, F.val('due')); if (now.sc && PLAN[c.appType] && /^ED/.test(PLAN[c.appType]) !== /^ED/.test(now.sc.dtype || '')) now.sc.dtype = PLAN[c.appType];
    }
  }, isNew ? null : () => { const l = listOf(v), i = l.findIndex(x => x.id === c.id); l.splice(i, 1); V.id = ''; showToast(`${c.name} removed. Its essays are still in Essays.`, [['Undo', () => { l.splice(i, 0, c); save(); renderColleges(); }]]); }, () => { renderColleges(); updateEssayCollegeFilter(); });
}
function offerForm(id) {
  const F = HubForm, v = get(id), c = v.c;
  F.open('The offer from ' + c.name, [
    { row: [{ k: 'cost', l: 'Full cost a year', html: F.inp('cost', c.cost, 'text', 'inputmode="decimal" placeholder="Tuition, housing, food, books"') }, { k: 'cur', l: 'Currency', html: F.sel('cur', { $: 'Dollars ($)', '€': 'Euro (€)', '£': 'Pounds (£)' }, cur(v)) }] },
    { row: [{ k: 'aid', l: 'Scholarships and grants a year', html: F.inp('aid', c.aid, 'text', 'inputmode="decimal" placeholder="Not loans"') }, { k: 'for', l: 'How long it lasts', html: F.sel('for', { '': 'Not sure', all: 'Every year', first: 'First year only' }, c.aidFor || '') }] },
    { k: 'reply', l: 'Reply by', html: F.inp('reply', c.replyBy, 'date') },
  ], () => {
    if (['cost', 'aid'].some(k => F.val(k).trim() && num(F.val(k)) == null)) { showToast('Costs need to be a number'); return false; }
    Object.assign(c, { cost: F.val('cost').trim(), cur: F.val('cur'), aid: F.val('aid').trim(), aidFor: F.val('for'), replyBy: F.val('reply') });
  }, null, renderColleges);
}
function toEssays() {
  const v = get(V.id), c = v.c, s = { id: uid(), name: c.name, deadline: v.date, dtype: PLAN[c.appType] || 'RD', satCode: '', fee: '', notes: '', essays: [], requirements: _caMakeReqs(_CA_DEFAULT_REQS) };
  DB.caSchools.push(s); c.caId = s.id; save(); renderColleges(); showToast(`${c.name} is in Essays now`, [['Add a prompt', () => { ewOpenSchool(s.id); }]]);
}
const ewOpenSchool = id => jumpToEssaysSchool(id);
const ACT = {
  open: id => { V.y = window.scrollY; V.id = id; V.focus = '#co-h'; renderColleges(); window.scrollTo(0, 0); },
  home: () => { const id = V.id; V.id = ''; home(); window.scrollTo(0, V.y || 0); const b = root().querySelector(`[data-act=open][data-k="${CSS.escape(id)}"]`); if (b) b.focus({ preventScroll: true }); },
  add: () => form(''), edit: form, offer: offerForm, essay: k => ewOpen(k), toessays: toEssays,
  sent: id => { const v = get(id), left = v.plan ? v.plan.left : 0; change(id, `${v.c.name} sent${left ? `. ${N(left, 'essay')} still open in Essays` : ''}`, x => { x.c.status = 'Submitted'; x.c.applying = true; x.c.sentOn = today(); }); },
  apply: id => change(id, `${get(id).c.name} is on your list to send`, x => { x.c.applying = true; if (x.c.status === 'Researching') x.c.status = 'Planning to Apply'; }),
  top: id => { const v = get(id); v.c.top = !v.c.top; save(); V.focus = `.co-star[data-k="${CSS.escape(id)}"]`; renderColleges(); },
  date: d => { setDate(get(V.id), d); save(); renderColleges(); showToast(`Due ${fmt(d, { day: 'numeric', month: 'long' })}, here and in Essays`); },
  bring: id => { const s = DB.caSchools.find(x => x.id === id), c = { id: uid(), name: s.name, type: 'Reach', status: 'Planning to Apply', applying: true, appType: Object.keys(PLAN).find(k => PLAN[k] === s.dtype) || 'Regular Decision', deadline: s.deadline || '', notes: '', portal: '', satRange: '', caId: s.id }; DB.colleges.push(c); save(); renderColleges(); form(c.id); },
  fold: k => { V.open[k] = !V.open[k]; home(); root().querySelector(`[data-act=fold][data-k=${k}]`).focus({ preventScroll: true }); },
  jump: k => { if (k in V.open && !V.open[k]) { V.open[k] = true; home(); } const s = $('co-' + k); s.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth', block: 'start' }); s.querySelector('h3[tabindex],h3 button').focus({ preventScroll: true }); },
  prep: () => { const v = get(V.id); if (!v.c.deadline && v.date) { v.c.deadline = v.date; save(); } openPrepPlanModal(v.c.id, v.intl ? 'intlColleges' : 'colleges'); },
};
(function wire() {
  const r = root(); if (!r) return;
  r.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b) ACT[b.dataset.act](b.dataset.k); });
  r.addEventListener('change', e => { const t = e.target;
    if (t.dataset.heard) { if (t.value) hear(t.dataset.heard, t.value); }
    else if (t.dataset.goal) { DB.collegeTargets[t.dataset.goal] = Math.max(0, parseInt(t.value) || 0); save(); }
    else if (t.dataset.step) { const q = (get(V.id).sc.requirements || []).find(x => x.id === t.dataset.step); if (q) { q.done = t.checked; save(); V.focus = `[data-step="${CSS.escape(q.id)}"]`; renderColleges(); } } });
  r.addEventListener('input', e => { if (e.target.id !== 'co-notes') return; const v = get(V.id); v.c.notes = e.target.value; clearTimeout(V.timer); V.timer = setTimeout(() => { V.timer = null; save(); }, 600); });
})();
// From the menu you start with the whole list, unless you asked for one college.
function coLand() { V.id = V.go || ''; V.go = ''; }
function coOpen(id) { V.go = id; showPage('c-colleges'); }
// Decision and reply dates for the calendar. Due dates are there already.
function coCalendarItems() { return views().flatMap(v => (v.c.decisionOn && v.stage !== 'maybe' ? [{ date: v.c.decisionOn, title: v.c.name + ' Decision', done: v.stage === 'offer' || v.stage === 'no' }] : []).concat(v.stage === 'offer' && v.c.replyBy ? [{ date: v.c.replyBy, title: 'Reply to ' + v.c.name, done: false }] : [])); }
Object.assign(window, { renderColleges, coLand, coOpen, coCalendarItems });
})();
