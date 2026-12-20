// Essays: a list of colleges that starts closed, and a quiet full-screen page to write on.
// When a college lets you choose between prompts, the options count as one essay, not several.
(function () {
const pad = n => String(n).padStart(2, '0');
const words = s => String(s || '').trim().split(/\s+/).filter(Boolean).length;
const SENT = ['Submitted', 'Accepted', 'Rejected', 'Waitlisted', 'Deferred'];
const NUM = { one: 1, two: 2, three: 3, four: 4, five: 5 };
const low = s => String(s || '').trim().toLowerCase();

// The parts that only read data, kept apart so they can be tested.
const Core = {
  words,
  days: (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 86400000),
  // "Example" on the Colleges page and "Example University" in Essays are the same place.
  same: s => String(s || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(w => w && !['university', 'college', 'of', 'the', 'and', 'at', 'in'].includes(w)).join(' '),

  // Reads a choice out of a title: "Sup 2 (Opt 1)" or "1 - (Choose 2)".
  fromTitle(title) {
    const t = String(title || '').trim(), opt = t.match(/^(.*?)[\s,:(-]*\bopt(?:ion)?\.?\s*#?\d+\s*\)?$/i);
    if (opt) return { name: opt[1].trim() || 'Choice', need: 1 };
    const ch = t.match(/\(?\s*\b(?:choose|pick|select)\s+(\d+|one|two|three|four|five)\b(?:\s+(?:of|from)\s+\w+)?\s*\)?/i);
    if (!ch) return null;
    const need = Number(ch[1]) || NUM[ch[1].toLowerCase()], rest = t.replace(ch[0], ' ').replace(/^[\s\d.:-]+|[\s\d.:-]+$/g, '');
    return { name: rest || 'Choose ' + need, need };
  },
  // What you set yourself wins over the title. '' means "not a choice".
  choiceOf(e) { return e.choice !== undefined && e.choice !== null ? (e.choice ? { name: e.choice, need: 0 } : null) : Core.fromTitle(e.title); },
  started: e => (e.status || 'not_started') !== 'not_started' || words(e.content) > 0,

  // A college's essays as the slots you have to fill. A slot is one essay, or a choice between several.
  plan(school) {
    const sets = new Map(), slots = [];
    (school.essays || []).forEach(e => {
      const c = Core.choiceOf(e); if (!c) return slots.push({ essay: e });
      let s = sets.get(low(c.name));
      if (!s) { const own = (school.choose || []).find(x => low(x.name) === low(c.name)); s = { id: 'c:' + e.id, name: c.name, need: own ? own.need : 0, own: !!own, options: [] }; sets.set(low(c.name), s); slots.push(s); }
      if (!s.own) s.need = Math.max(s.need, c.need); s.options.push(e);
    });
    const out = [];
    slots.forEach(s => {
      if (s.essay) return out.push(s);
      s.need = Math.max(1, s.need);
      if (s.options.length <= s.need) return s.options.forEach(essay => out.push({ essay })); // nothing to choose between
      // your pick comes first, then anything you've started
      s.chosen = s.options.filter(e => e.pick !== false && (e.pick || Core.started(e))).sort((a, b) => !!b.pick - !!a.pick).slice(0, s.need);
      out.push(s);
    });
    const isDone = e => e.status === 'done';
    const total = out.reduce((a, s) => a + (s.essay ? 1 : s.need), 0), done = out.reduce((a, s) => a + (s.essay ? +isDone(s.essay) : s.chosen.filter(isDone).length), 0);
    return { slots: out, total, done, left: total - done };
  },
  // One entry for every essay you have to write: the essay itself, or a pick still to make.
  jobs(plan) { return plan.slots.flatMap(s => s.essay ? [{ essay: s.essay }] : s.chosen.map(essay => ({ essay, set: s })).concat(s.chosen.length < s.need ? [{ set: s, pick: s.need - s.chosen.length }] : [])); },
  // The name to show: inside a choice, "Sup 2 (Opt 1)" is "Sup 2", option 1.
  label(e, set) {
    if (!set) return { title: e.title || 'Essay', opt: '' };
    const auto = Core.fromTitle(e.title), mine = !auto || low(auto.name) !== low(set.name);
    return { title: mine && e.title ? e.title : set.name, opt: `Option ${set.options.indexOf(e) + 1} of ${set.options.length}` };
  },
  slotOf: (plan, id) => plan.slots.find(s => s.essay ? s.essay.id === id : s.options.some(o => o.id === id)) || null,
  // Choosing one puts the others aside. Their text stays.
  pick(set, e) { if (set.need === 1) set.options.forEach(o => { if (o !== e && (o.pick || Core.started(o))) o.pick = false; }); else if (set.chosen.length >= set.need && !set.chosen.includes(e)) return false; e.pick = true; return true; },

  // Colleges still to do, grouped by due date, then the finished ones and the ones whose date has passed.
  list(db, day) {
    const track = (db.colleges || []).concat(db.intlColleges || []), open = new Map(), finished = [], past = [];
    (db.caSchools || []).forEach(sc => {
      const t = track.find(c => Core.same(c.name) === Core.same(sc.name)), plan = Core.plan(sc), other = t && sc.deadline && t.deadline >= day && t.deadline !== sc.deadline ? t.deadline : '';
      const date = other && other < sc.deadline ? other : sc.deadline || '', x = { sc, plan, date, clash: other };
      if (sc.archived === true || (sc.archived !== false && sc.deadline && sc.deadline < day)) past.push(x);
      else if ((plan.total && !plan.left) || (t && SENT.includes(t.status))) finished.push(x);
      else { if (!open.has(date)) open.set(date, []); open.get(date).push(x); }
    });
    const dates = [...open.keys()].sort((a, b) => (a || '9').localeCompare(b || '9')).map(date => ({ date, colleges: open.get(date).sort((a, b) => b.plan.left - a.plan.left || a.sc.name.localeCompare(b.sc.name)) }));
    const all = dates.flatMap(d => d.colleges);
    return { dates, finished, past: past.sort((a, b) => (b.date || '').localeCompare(a.date || '')), left: all.reduce((a, x) => a + x.plan.left, 0), colleges: all.length, first: dates.length ? dates[0].date : '' };
  },
};
window.EssayCore = Core;
window.essayWordCount = words;
if (/tests\.html/.test(location.pathname)) return;

// ---------- the page ----------
const $ = id => document.getElementById(id), page = () => $('page-c-essays');
const esc = s => escapeHtml(String(s == null ? '' : s));
const icon = n => `<svg class="ic" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const N = (n, one) => n + ' ' + one + (n === 1 ? '' : 's');
const fmt = (ds, o) => new Date(ds + 'T12:00:00').toLocaleDateString('en-GB', o || { day: 'numeric', month: 'long' });
const when = ds => { const n = Core.days(today(), ds); return n === 0 ? 'today' : n === 1 ? 'tomorrow' : n < 0 ? N(-n, 'day') + ' ago' : 'in ' + n + ' days'; };
const STATUS = { not_started: 'Not started', drafting: 'Drafting', reviewing: 'Reviewing', done: 'Done' };
const FLAT = { not_started: 'Not Started', drafting: 'First Draft', reviewing: 'Revising', done: 'Complete' };
const FIELD = {
  common: { content: 'commonEssayContent', brainstorm: 'commonEssayNotes', feedback: 'commonEssayFeedback', status: 'commonEssayStatus' },
  school: { content: 'content', brainstorm: 'brainstorm', feedback: 'feedback', status: 'status' },
  flat: { content: 'content', brainstorm: 'ideas', feedback: 'feedback', status: 'status' },
};
const flatState = s => s === 'Complete' ? 'done' : ['Revising', 'Final Review'].includes(s) ? 'reviewing' : ['Brainstorming', 'Outlining', 'First Draft'].includes(s) ? 'drafting' : 'not_started';
// name: 'home', 'write' or 'choose'. open: the colleges and sections you've opened.
const V = { name: 'home', key: '', open: new Set(), q: '', notes: false, y: 0, go: null, sig: '', timer: null };

function items() {
  const p = DB.caProfile, out = [], first = Core.list(DB, today()).first;
  out.push({ key: 'common', kind: 'common', ref: p, group: 'Common App', date: first, title: 'Common App essay', opt: '', status: p.commonEssayStatus || 'not_started', prompt: _CA_COMMON_PROMPT_LABELS[p.commonEssayPrompt] || '', limit: 650, content: p.commonEssayContent || '', brainstorm: p.commonEssayNotes || '' });
  DB.caSchools.forEach(sc => { const plan = Core.plan(sc); (sc.essays || []).forEach(e => {
    const slot = Core.slotOf(plan, e.id), set = slot.essay ? null : slot, l = Core.label(e, set);
    out.push({ key: `s:${sc.id}:${e.id}`, kind: 'school', ref: e, sc, plan, set, chosen: !set || set.chosen.includes(e), group: sc.name, date: sc.deadline || '', title: l.title, opt: l.opt, status: e.status || 'not_started', prompt: e.prompt || '', limit: parseInt(e.wordLimit) || 0, content: e.content || '', brainstorm: e.brainstorm || '' });
  }); });
  DB.essays.forEach(e => out.push({ key: 'f:' + e.id, kind: 'flat', ref: e, group: e.college || 'Other', date: '', title: e.type || 'Essay', opt: '', status: flatState(e.status), prompt: e.prompt || '', limit: parseInt(e.wordLimit) || 0, content: e.content || '', brainstorm: e.ideas || '' }));
  return out;
}
const cur = () => items().find(i => i.key === V.key) || null;
function setField(it, field, v) {
  if (field === 'status' && it.kind === 'flat') { if (flatState(it.ref.status) !== v) it.ref.status = FLAT[v]; return; }
  it.ref[FIELD[it.kind][field]] = v;
  if (field === 'content' && it.kind !== 'common') it.ref.wordCount = String(words(v));
}
function feedback(it) { const k = FIELD[it.kind].feedback; if (!Array.isArray(it.ref[k])) it.ref[k] = []; return it.ref[k]; }
function findSet(key) { const [, sid, eid] = key.split(':'), sc = DB.caSchools.find(x => x.id === sid); if (!sc) return null; const plan = Core.plan(sc), set = Core.slotOf(plan, eid); return set && !set.essay ? { sc, plan, set } : null; }

// ---------- the list ----------
const mark = s => `<span class="ew-mark ${s}">${s === 'done' ? icon('check') : ''}</span>`;
const strip = plan => `<span class="ew-strip" aria-hidden="true">${Core.jobs(plan).flatMap(j => j.essay ? [j.essay.status || 'not_started'] : Array(j.pick).fill('not_started')).map(s => `<i class="${s}"></i>`).join('')}</span>`;
function row(it, where) {
  const n = words(it.content), over = it.limit && n > it.limit;
  return `<li><button type="button" class="ew-row" data-act="open" data-k="${esc(it.key)}">${mark(it.status)}<span class="ew-row-t"><b>${esc(it.title)}</b>${(where && it.kind !== 'common') || it.opt ? `<small>${esc([where && it.kind !== 'common' && it.group, it.opt].filter(Boolean).join(', '))}</small>` : ''}${it.prompt ? `<span class="ew-q">${esc(it.prompt)}</span>` : ''}</span><span class="ew-row-r">${n || !it.limit ? `${n}${it.limit ? ' of ' + it.limit : ''} words` : `${it.limit} words`}<small class="${over ? 'bad' : ''}">${over ? n - it.limit + ' over' : STATUS[it.status]}</small></span></button></li>`;
}
const pickRow = (sc, j) => { const lim = [...new Set(j.set.options.map(o => parseInt(o.wordLimit) || 0))]; return `<li><button type="button" class="ew-row" data-act="choose" data-k="s:${esc(sc.id)}:${esc(j.set.options[0].id)}">${mark('choice')}<span class="ew-row-t"><b>${esc(j.set.name)}</b><span class="ew-q">${j.set.chosen.length ? `Pick ${j.pick} more from ${j.set.options.length} prompts` : `Choose ${j.set.need} of ${j.set.options.length} prompts`}</span></span><span class="ew-row-r">${lim.length === 1 && lim[0] ? lim[0] + ' words' : ''}<small>Not chosen yet</small></span></button></li>`; };
function college(x, all) {
  const { sc, plan } = x, k = 's' + sc.id, on = V.open.has(k), id = 'ew-p-' + sc.id;
  return `<section class="ew-col"><h4><button type="button" class="ew-col-h" aria-expanded="${on}" aria-controls="${esc(id)}" data-act="toggle" data-k="${esc(k)}">${icon('chevron-right')}<span class="ew-name">${esc(sc.name)}</span>${strip(plan)}<span class="ew-n">${plan.total ? `${plan.done} of ${plan.total} done` : 'No essays added'}</span></button></h4>
    <div id="${esc(id)}" class="ew-panel" ${on ? '' : 'hidden'}>${on ? `${x.clash ? `<p class="ew-note">${icon('triangle-alert')}<span>The Colleges page says ${fmt(x.clash)}, but here it's ${fmt(sc.deadline)}. Check which is right.</span><button type="button" class="ew-link" data-act="college" data-k="${esc(sc.id)}">Change date</button></p>` : ''}
      <ul class="ew-rows">${Core.jobs(plan).map(j => j.essay ? row(all.find(i => i.ref === j.essay)) : pickRow(sc, j)).join('')}</ul><button type="button" class="ew-link ew-add" data-act="prompt" data-k="${esc(sc.id)}">Add a prompt</button>` : ''}</div></section>`;
}
function fold(k, title, n, body) { const on = V.open.has(k) || V.open.has(k + '!'); return n ? `<section class="ew-fold"><h3><button type="button" aria-expanded="${on}" aria-controls="ew-f-${k}" data-act="toggle" data-k="${k}">${icon('chevron-right')}${title}<span>${n}</span></button></h3><div id="ew-f-${k}" ${on ? '' : 'hidden'}>${on ? body() : ''}</div></section>` : ''; }
function paintHome() {
  const L = Core.list(DB, today()), all = items(), q = low(V.q), writing = all.filter(i => i.chosen !== false && ['drafting', 'reviewing'].includes(i.status) && !L.past.some(p => p.sc === i.sc)), common = all[0], flat = all.filter(i => i.kind === 'flat');
  $('ew-sum').textContent = L.left ? `${N(L.left, 'essay')} left for ${N(L.colleges, 'college')}${L.first ? `. The first are due ${fmt(L.first)}, ${when(L.first)}.` : '.'}` : 'Nothing left to write for your colleges.';
  const ids = L.dates.flatMap(d => d.colleges.map(x => 's' + x.sc.id)), some = ids.some(k => V.open.has(k));
  $('ew-all').hidden = !ids.length || !!q; $('ew-all').textContent = some ? 'Close all' : 'Open all';
  if (q) {
    const hits = all.filter(i => low([i.title, i.ref.title, i.group, i.prompt, i.content, i.brainstorm].join(' ')).includes(q)).sort((a, b) => (a.status === 'done') - (b.status === 'done'));
    $('ew-list').innerHTML = `<h3 class="ew-date">${N(hits.length, 'result')}</h3>${hits.length ? `<ul class="ew-rows ew-box">${hits.map(i => row(i, true)).join('')}</ul>` : '<p class="ew-none">No essay, question or text matches that.</p>'}`; return;
  }
  $('ew-list').innerHTML = (writing.length ? `<h3 class="ew-date">Writing now</h3><ul class="ew-rows ew-box">${writing.map(i => row(i, true)).join('')}</ul>` : '') +
    (common.status === 'not_started' ? `<h3 class="ew-date">Every college</h3><ul class="ew-rows ew-box">${row(common)}</ul>` : '') +
    L.dates.map(d => `<h3 class="ew-date">${d.date ? `Due ${fmt(d.date)}<span>${when(d.date)}</span>` : 'No due date'}</h3><div class="ew-box">${d.colleges.map(x => college(x, all)).join('')}</div>`).join('') +
    (L.dates.length || L.past.length || L.finished.length ? '' : '<p class="ew-none">Add a college to start. Each one keeps its own questions, word limits and due date.</p>') +
    `<div class="ew-folds">${fold('done', 'Finished', L.finished.length + (common.status === 'done' ? 1 : 0), () => (common.status === 'done' ? `<ul class="ew-rows ew-box">${row(common)}</ul>` : '') + (L.finished.length ? `<div class="ew-box">${L.finished.map(x => college(x, all)).join('')}</div>` : ''))}
    ${fold('past', 'Past the deadline', L.past.length, () => `<div class="ew-box">${L.past.map(x => college(x, all)).join('')}</div>`)}${fold('flat', 'Other writing', flat.length, () => `<ul class="ew-rows ew-box">${flat.map(i => row(Object.assign({}, i, { title: i.group, opt: i.title }))).join('')}</ul>`)}</div>`;
}

// ---------- writing ----------
const top = (name, date, right) => `<header class="ew-top"><button type="button" class="ew-back" data-act="home">${icon('chevron-left')}All essays</button><p class="ew-place">${esc(name)}${date ? `<span>Due ${fmt(date)}, ${when(date)}</span>` : ''}</p><div class="ew-top-r">${right || ''}</div></header>`;
const dueOf = sc => { const L = Core.list(DB, today()), x = L.dates.flatMap(d => d.colleges).concat(L.finished, L.past).find(y => y.sc === sc); return x ? x.date : ''; };
// The college's essays as small steps, so you can move between them without going back.
function steps(sc, plan, on) {
  const jobs = Core.jobs(plan); if (jobs.length < 2) return '';
  return `<nav class="ew-steps" aria-label="Essays for ${esc(sc.name)}">${jobs.map((j, i) => { const id = j.essay ? j.essay.id : j.set.options[0].id, here = j.essay ? on === j.essay : on === j.set, name = j.essay ? Core.label(j.essay, j.set).title : j.set.name, st = j.essay ? j.essay.status || 'not_started' : 'choice'; return `<button type="button" class="${st}" ${here ? 'aria-current="true"' : ''} data-act="${j.essay ? 'open' : 'choose'}" data-k="s:${esc(sc.id)}:${esc(id)}" aria-label="${esc(name)}, ${j.essay ? STATUS[st].toLowerCase() : 'not chosen yet'}" title="${esc(name)}">${st === 'done' ? icon('check') : i + 1}</button>`; }).join('')}</nav>`;
}
const sig = it => JSON.stringify([it.title, it.opt, it.prompt, it.limit, it.status, it.chosen, it.group, it.kind === 'common' ? DB.caProfile.commonEssayPrompt : '', it.plan ? Core.jobs(it.plan).map(j => [j.essay ? j.essay.id : 0, j.essay && j.essay.status]) : 0, feedback(it).length]);
function paintWrite(focus) {
  const it = cur(); if (!it) return home();
  const done = it.status === 'done', hasNotes = it.brainstorm.trim() || feedback(it).length;
  const menu = [['reuse', 'Reuse another essay'], ['copy', 'Copy the text']].concat(it.kind === 'common' ? [] : [['edit', 'Edit the question'], ['delete', 'Delete this essay']]);
  $('ew-write').innerHTML = top(it.group, it.kind === 'school' ? dueOf(it.sc) : it.date, `<button type="button" class="btn btn-secondary" data-act="notes" aria-expanded="${V.notes}" aria-controls="ew-notes">Notes${hasNotes ? '<i class="ew-has"></i><span class="ew-vh">, has notes</span>' : ''}</button>
      <details class="ew-more"><summary class="btn btn-secondary">More</summary><div>${menu.map(([a, l]) => `<button type="button" data-act="${a}" class="${a === 'delete' ? 'bad' : ''}">${l}</button>`).join('')}</div></details>
      <button type="button" class="btn ${done ? 'btn-secondary' : 'btn-primary'}" data-act="done">${done ? 'Reopen' : 'Mark done'}</button>`) +
    `<div class="ew-desk${V.notes ? ' with-notes' : ''}"><article class="ew-doc">${it.sc ? steps(it.sc, it.plan, it.ref) : ''}
      <h2 tabindex="-1" id="ew-h">${esc(it.title)}</h2>
      ${it.set ? `<p class="ew-opt">${it.chosen ? it.opt : `${it.opt}. This isn't the one you picked.`} <button type="button" class="ew-link" data-act="choose" data-k="${esc(it.key)}">${it.chosen ? 'Change my choice' : 'See the options'}</button></p>` : ''}
      ${it.kind === 'common' ? `<label class="ew-vh" for="ew-cp">Which prompt</label><select id="ew-cp"><option value="">Choose one of the 7 prompts</option>${Object.entries(_CA_COMMON_PROMPT_LABELS).map(([k, v]) => `<option value="${k}" ${DB.caProfile.commonEssayPrompt === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>` : ''}
      ${it.kind === 'common' ? `<p class="ew-prompt">${it.prompt.length > 70 ? esc(it.prompt.replace(/^\d+\.\s*/, '')) : ''}</p>` : it.prompt ? `<p class="ew-prompt">${esc(it.prompt)}</p>` : '<p class="ew-prompt none">No question saved. <button type="button" class="ew-link" data-act="edit">Paste it in</button></p>'}
      <textarea id="ew-text" aria-label="Your essay" placeholder="Start writing" data-key="${esc(it.key)}" spellcheck="true"></textarea></article>
      <aside class="ew-notes" id="ew-notes" aria-label="Notes" ${V.notes ? '' : 'hidden'}></aside></div>
    <footer class="ew-foot"><div class="ew-line" aria-hidden="true"><i id="ew-bar"></i></div><p id="ew-count"></p><p id="ew-saved" role="status"></p><label>Stage <select id="ew-status">${Object.entries(STATUS).map(([k, l]) => `<option value="${k}" ${k === it.status ? 'selected' : ''}>${l}</option>`).join('')}</select></label></footer>`;
  const t = $('ew-text'); t.value = it.content; V.sig = sig(it); count(it); if (V.notes) paintNotes(); grow();
  if (focus) { if (matchMedia('(pointer:fine)').matches) { t.focus({ preventScroll: true }); t.setSelectionRange(t.value.length, t.value.length); } else $('ew-h').focus({ preventScroll: true }); page().scrollTop = 0; }
}
function count(it) {
  const n = words($('ew-text').value), lim = it.limit, st = lim && n > lim ? 'over' : lim && n >= lim * .9 ? 'near' : '';
  $('ew-count').className = st; $('ew-count').innerHTML = lim ? `<b>${n}</b> of ${lim} words<span>${n > lim ? `${n - lim} over` : n ? `${lim - n} left` : ''}</span>` : `<b>${n}</b> ${n === 1 ? 'word' : 'words'}`;
  $('ew-bar').className = st; $('ew-bar').style.width = (lim ? Math.min(100, n / lim * 100) : 0) + '%';
}
// Browsers that can't size a text box to its text get it done here.
function grow() { const t = $('ew-text'); if (!t || CSS.supports('field-sizing', 'content')) return; const p = page(), y = p.scrollTop; t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; p.scrollTop = y; }
function paintNotes() {
  const it = cur(), el = $('ew-notes'); if (!it || !el) return;
  el.innerHTML = `<h3><label for="ew-brain">Plan and ideas</label></h3><textarea id="ew-brain" placeholder="Your angle, a moment to open with, points to hit">${esc(it.brainstorm)}</textarea>
    <h3>Feedback</h3><ul>${feedback(it).map(f => `<li><label><input type="checkbox" data-fb="${esc(f.id)}" ${f.done ? 'checked' : ''}><span>${f.who ? `<b>${esc(f.who)}</b> ` : ''}${esc(f.note)}</span></label><button type="button" data-act="fbdel" data-k="${esc(f.id)}" aria-label="Remove this feedback">${icon('x')}</button></li>`).join('')}</ul>
    <form id="ew-fb"><input type="text" id="ew-fb-who" aria-label="Who read it" placeholder="Who"><input type="text" id="ew-fb-note" aria-label="What they said" placeholder="What they said"><button type="submit" class="btn btn-secondary">Add</button></form>`;
}

// ---------- choosing ----------
function paintChoose(focus) {
  const f = findSet(V.key); if (!f) return home(); const { sc, plan, set } = f;
  $('ew-write').innerHTML = top(sc.name, dueOf(sc)) + `<div class="ew-desk"><article class="ew-doc">${steps(sc, plan, set.chosen.length < set.need ? set : set.chosen[0])}<h2 tabindex="-1" id="ew-h">${esc(set.name)}</h2>
    <p class="ew-opt">Choose ${set.need} of ${set.options.length}. You can change your mind later, and anything you've written is kept.</p>
    <ol class="ew-options">${set.options.map(o => { const on = set.chosen.includes(o), n = words(o.content), l = parseInt(o.wordLimit) || 0, t = Core.label(o, set).title, own = t !== set.name; return `<li class="${on ? 'on' : ''}">${own ? `<h3>${esc(t)}</h3>` : ''}<p>${esc(o.prompt || (own ? '' : o.title))}</p><div><span>${on ? '<b>Your pick</b>' : ''}${n ? `${n} words written` : l ? `${l} words` : ''}</span>${on ? `<button type="button" class="ew-link" data-act="drop" data-k="${esc(o.id)}">Drop it</button>` : ''}<button type="button" class="btn ${on ? 'btn-primary' : 'btn-secondary'}" data-act="pick" data-k="${esc(o.id)}">${on ? 'Keep writing' : 'Write this one'}</button></div></li>`; }).join('')}</ol>
    <button type="button" class="ew-link" data-act="option">Add another option</button></article></div>`;
  V.sig = ''; if (focus) { $('ew-h').focus({ preventScroll: true }); page().scrollTop = 0; }
}

// ---------- moving about ----------
function flush() { if (V.timer) { clearTimeout(V.timer); V.timer = null; save(); } }
function layout() { page().classList.toggle('ew-writing', V.name !== 'home'); page().classList.remove('ew-quiet'); $('ew-home').hidden = V.name !== 'home'; if (V.name === 'home') $('ew-write').innerHTML = ''; }
function paint(focus) { if (V.name === 'write') paintWrite(focus); else if (V.name === 'choose') paintChoose(focus); if (V.name === 'home') paintHome(); layout(); }
function go(name, key) { flush(); if (V.name === 'home') V.y = window.scrollY; V.name = name; V.key = key; paint(true); }
function home() {
  flush(); const key = V.key; V.name = 'home'; if (key.startsWith('s:')) V.open.add('s' + key.split(':')[1]); // keep your place in the list
  paintHome(); layout(); window.scrollTo(0, V.y);
  const b = key && [...document.querySelectorAll('#ew-list .ew-row')].reverse().find(x => x.dataset.k === key) || document.querySelector(`#ew-list [data-k="s${CSS.escape(key.split(':')[1] || '')}"]`);
  if (b) { b.focus({ preventScroll: true }); b.scrollIntoView({ block: 'nearest' }); }
}
function openKey(key) { const it = items().find(i => i.key === key); if (!it) return V.name === 'home' ? paintHome() : home(); go(it.set && !it.chosen && !words(it.content) ? 'choose' : 'write', key); }
// Runs when you come to the page. From the menu it starts with every college closed.
function ewLand() { flush(); V.name = 'home'; V.key = ''; V.open.clear(); V.q = ''; V.y = 0; $('ew-search').value = ''; const k = V.go; V.go = null; if (k) { if (k.school) V.open.add('s' + k.school); else { const it = items().find(i => i.key === k.key); if (it) { V.key = k.key; V.name = it.set && !it.chosen && !words(it.content) ? 'choose' : 'write'; } } } V.fresh = true; }
// Also runs when the cloud syncs, so it must never touch what you're typing.
function renderEssays() {
  if (!page()) return; const t = $('ew-text'), it = V.name === 'write' && t && t.dataset.key === V.key ? cur() : null, fresh = V.fresh; V.fresh = false;
  if (it) {
    const b = $('ew-brain');
    if (V.timer) { setField(it, 'content', t.value); if (b) setField(it, 'brainstorm', b.value); }
    else if (t.value !== it.content) { const at = t.selectionStart; t.value = it.content; t.setSelectionRange(at, at); count(it); grow(); }
    if (sig(cur()) === V.sig) return;
    const a = document.activeElement === t, s = [t.selectionStart, t.selectionEnd], y = page().scrollTop; paintWrite(); if (a) { $('ew-text').focus({ preventScroll: true }); $('ew-text').setSelectionRange(...s); } page().scrollTop = y; return;
  }
  paint(fresh && V.name !== 'home');
}
function ewOpen(key) { V.go = { key }; showPage('c-essays'); }
function jumpToEssaysSchool(id) { V.go = { school: id }; showPage('c-essays'); const b = document.querySelector(`#ew-list [data-k="s${CSS.escape(id)}"]`); if (b) { b.scrollIntoView({ block: 'center' }); b.focus({ preventScroll: true }); } }

// ---------- actions ----------
function typed() {
  const it = cur(); if (!it) return; const t = $('ew-text'); setField(it, 'content', t.value); count(it); grow(); page().classList.add('ew-quiet');
  if (it.status === 'not_started' && t.value.trim()) { setField(it, 'status', 'drafting'); $('ew-status').value = 'drafting'; V.sig = sig(cur()); }
  later();
}
function later() { $('ew-saved').textContent = ''; clearTimeout(V.timer); V.timer = setTimeout(() => { V.timer = null; save(); const s = $('ew-saved'); if (s) s.textContent = 'Saved'; }, 600); }
function setStatus(v) { const it = cur(); if (!it) return; setField(it, 'status', v); V.timer ? flush() : save(); }
function nextAfter(key) {
  const L = Core.list(DB, today()), jobs = L.dates.flatMap(d => d.colleges).flatMap(x => Core.jobs(x.plan).filter(j => !j.essay || j.essay.status !== 'done').map(j => ({ sid: x.sc.id, key: `s:${x.sc.id}:${j.essay ? j.essay.id : j.set.options[0].id}`, name: j.essay ? Core.label(j.essay, j.set).title : j.set.name, college: x.sc.name })));
  const sid = key.split(':')[1]; return jobs.find(j => j.sid === sid && j.key !== key) || jobs.find(j => j.key !== key) || null;
}
function toggleDone() {
  const it = cur(), was = it.status, key = it.key; setStatus(was === 'done' ? 'reviewing' : 'done'); paintWrite(); const b = document.querySelector('#ew-write [data-act=done]'); if (b) b.focus({ preventScroll: true });
  if (was === 'done') return; const nx = nextAfter(key);
  showToast(`${it.title} is done`, [['Undo', () => { const i = items().find(x => x.key === key); if (i) { setField(i, 'status', was); save(); if (currentPageId === 'c-essays') paint(); } }]].concat(nx ? [[`Next: ${nx.name}`, () => ewOpen(nx.key)]] : []));
}
function pick(id) {
  const f = findSet(V.key); if (!f) return; const e = f.set.options.find(o => o.id === id);
  if (!Core.pick(f.set, e)) return showToast(`You've already picked ${f.set.need}. Drop one first.`);
  save(); go('write', `s:${f.sc.id}:${id}`);
}
function drop(id) { const f = findSet(V.key), e = f && f.set.options.find(o => o.id === id); if (!e) return; e.pick = false; save(); paintChoose(); $('ew-h').focus({ preventScroll: true }); }
function remove() {
  const it = cur(); if (!it || it.kind === 'common' || !confirm(`Delete “${it.ref.title || it.title}” for ${it.group}? Its text goes too.`)) return;
  if (it.kind === 'school') it.sc.essays = it.sc.essays.filter(x => x !== it.ref); else DB.essays = DB.essays.filter(x => x !== it.ref);
  save(); home(); showToast('Essay deleted');
}
function copy() { const t = $('ew-text'), ok = () => showToast('Copied'), old = () => { t.select(); document.execCommand('copy'); ok(); }; if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t.value).then(ok, old); else old(); }
function editPrompt() { const it = cur(); flush(); if (it.kind === 'school') openCaEssayModal(it.sc.id, it.ref.id); else if (it.kind === 'flat') editEssay(it.ref.id); }
function exportAll() {
  const list = items().filter(i => i.content.trim()); if (!list.length) return showToast('There\'s no essay text to download yet');
  const txt = list.map(i => `${i.group}: ${i.title}${i.opt ? ` (${i.opt.toLowerCase()})` : ''}\n${i.prompt ? 'Question: ' + i.prompt + '\n' : ''}${words(i.content)}${i.limit ? ' of ' + i.limit : ''} words, ${STATUS[i.status].toLowerCase()}\n\n${i.content.trim()}\n`).join('\n' + '='.repeat(60) + '\n\n');
  const url = URL.createObjectURL(new Blob([txt], { type: 'text/plain;charset=utf-8' })), a = document.createElement('a'); a.href = url; a.download = `essays-${today()}.txt`; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url); showToast(`Downloaded ${N(list.length, 'essay')}`);
}
function openAll() { const ids = Core.list(DB, today()).dates.flatMap(d => d.colleges.map(x => 's' + x.sc.id)); if (ids.some(k => V.open.has(k))) V.open.clear(); else ids.forEach(k => V.open.add(k)); paintHome(); }
function toggle(k) { V.open.has(k) ? V.open.delete(k) : V.open.add(k); paintHome(); const b = document.querySelector(`#ew-list [data-act=toggle][data-k="${CSS.escape(k)}"]`); if (b) b.focus({ preventScroll: true }); }
const ACT = {
  open: openKey, choose: k => go('choose', k), home, toggle, pick, drop, copy, all: openAll, export: exportAll, done: toggleDone, edit: editPrompt, delete: remove,
  college: k => openCaSchoolModal(k), prompt: k => openCaEssayModal(k), option: () => { const f = findSet(V.key); openCaEssayModal(f.sc.id, '', f.set.name); },
  notes: () => { V.notes = !V.notes; flush(); paintWrite(); const el = V.notes ? $('ew-brain') : document.querySelector('#ew-write [data-act=notes]'); el.focus(); },
  reuse: () => { $('ew-reuse-q').value = ''; renderEwReuse(); $('ew-reuse-modal').classList.add('open'); $('ew-reuse-q').focus(); },
  fbdel: id => { const it = cur(), l = feedback(it); l.splice(l.findIndex(f => f.id === id), 1); V.timer ? flush() : save(); V.sig = sig(cur()); paintNotes(); },
};
(function wire() {
  const p = page(); if (!p) return;
  p.addEventListener('click', e => { const b = e.target.closest('[data-act]'); document.querySelectorAll('.ew-more[open]').forEach(d => { if (!d.contains(e.target) || b) d.open = false; }); if (b) ACT[b.dataset.act](b.dataset.k); });
  p.addEventListener('input', e => { if (e.target.id === 'ew-text') typed(); else if (e.target.id === 'ew-brain') { const it = cur(); if (it) { setField(it, 'brainstorm', e.target.value); later(); } } else if (e.target.id === 'ew-search') { V.q = e.target.value; paintHome(); } });
  p.addEventListener('change', e => {
    const t = e.target; if (t.id === 'ew-status') { setStatus(t.value); paintWrite(); $('ew-status').focus({ preventScroll: true }); }
    else if (t.id === 'ew-cp') { DB.caProfile.commonEssayPrompt = t.value; V.timer ? flush() : save(); paintWrite(); $('ew-cp').focus({ preventScroll: true }); }
    else if (t.dataset.fb) { const f = feedback(cur()).find(x => x.id === t.dataset.fb); if (f) { f.done = t.checked; V.timer ? flush() : save(); } }
  });
  p.addEventListener('submit', e => { if (e.target.id !== 'ew-fb') return; e.preventDefault(); const note = $('ew-fb-note').value.trim(); if (!note) return; feedback(cur()).push({ id: uid(), who: $('ew-fb-who').value.trim(), note, done: false }); V.timer ? flush() : save(); V.sig = sig(cur()); paintNotes(); $('ew-fb-note').focus(); });
  p.addEventListener('pointermove', () => p.classList.remove('ew-quiet'));
  p.addEventListener('keydown', e => { if (e.key === 'Escape') { const d = document.querySelector('.ew-more[open]'); if (d) { d.open = false; d.querySelector('summary').focus(); } } });
  window.addEventListener('pagehide', flush);
})();

// ---------- reuse something you've already written ----------
function renderEwReuse() {
  const c = cur(); if (!c) return; const q = low($('ew-reuse-q').value), tok = t => new Set(String(t || '').toLowerCase().match(/[a-z]{4,}/g) || []), mine = tok(c.title + ' ' + c.prompt);
  const list = items().filter(i => i.key !== c.key && i.content.trim().length > 40).filter(i => !q || low([i.title, i.group, i.prompt, i.content].join(' ')).includes(q))
    .map(i => ({ i, sc: [...tok(i.title + ' ' + i.prompt)].filter(w => mine.has(w)).length })).sort((a, b) => b.sc - a.sc || (b.i.status === 'done') - (a.i.status === 'done'));
  $('ew-reuse-list').innerHTML = list.length ? list.map(({ i, sc }) => `<div class="ew-reuse-item"><b>${esc(i.group)}: ${esc(i.title)}</b><small>${[sc ? 'Similar question' : '', words(i.content) + ' words', STATUS[i.status]].filter(Boolean).join(', ')}</small><p>${esc(i.content.trim().slice(0, 240))}${i.content.length > 240 ? '…' : ''}</p><button class="btn btn-secondary btn-sm" onclick="ewReuse('${esc(i.key)}','replace')">Use this text</button> <button class="btn btn-secondary btn-sm" onclick="ewReuse('${esc(i.key)}','append')">Add it below mine</button></div>`).join('') : '<p class="ew-none">Nothing to reuse yet. Essays you write show up here.</p>';
}
function ewReuse(key, mode) {
  const c = cur(), src = items().find(i => i.key === key), t = $('ew-text'); if (!c || !src || !t) return; const was = t.value;
  t.value = mode === 'append' && was.trim() ? was.trimEnd() + '\n\n' + src.content : src.content; typed(); closeModal('ew-reuse-modal'); t.focus();
  showToast(`Copied from ${src.group}. Change the details to fit ${c.group}.`, [['Undo', () => { if (V.key === c.key && $('ew-text')) { $('ew-text').value = was; typed(); } }]]);
}

// ---------- the "is this a choice" part of the question form ----------
let _touched = false;
function ewChoiceShow() { const v = $('ca-essay-choice').value; $('ca-essay-choice-more').hidden = !v; $('ca-essay-choice-name-g').hidden = v !== '+'; }
function ewChoiceForm(school, essay, preset) {
  const names = new Map(); (school.essays || []).forEach(e => { const c = Core.choiceOf(e); if (c && !names.has(low(c.name))) names.set(low(c.name), c.name); }); if (preset) names.set(low(preset), preset);
  const c = essay ? Core.choiceOf(essay) : preset ? { name: preset } : null, sel = $('ca-essay-choice');
  sel.innerHTML = `<option value="">Yes, I have to answer it</option>${[...names.values()].map(n => `<option value="=${esc(n)}">No, it's one of the options for ${esc(n)}</option>`).join('')}<option value="+">No, it's an option in a new choice</option>`;
  sel.value = c ? '=' + names.get(low(c.name)) : ''; _touched = !!preset; $('ca-essay-choice-name').value = '';
  const need = n => { const s = Core.plan(school).slots.find(x => x.options && low(x.name) === low(n)), own = (school.choose || []).find(x => low(x.name) === low(n)); return own ? own.need : s ? s.need : 1; };
  $('ca-essay-choice-need').value = c ? need(c.name) : 1; $('ca-essay-choice-need').oninput = () => { _touched = true; };
  sel.onchange = () => { _touched = true; if (sel.value.startsWith('=')) $('ca-essay-choice-need').value = need(sel.value.slice(1)); ewChoiceShow(); }; ewChoiceShow();
}
function ewChoiceSave(school, e) {
  if (!_touched) return; const v = $('ca-essay-choice').value; if (!v) { e.choice = ''; delete e.pick; return; }
  const name = v === '+' ? $('ca-essay-choice-name').value.trim() || 'Choice' : v.slice(1), need = Math.max(1, parseInt($('ca-essay-choice-need').value) || 1);
  e.choice = name; school.choose = (school.choose || []).filter(x => low(x.name) !== low(name)).concat({ name, need });
}

Object.assign(window, { renderEssays, renderEssaysCommonAndSchools: renderEssays, ewLand, ewOpen, jumpToEssaysSchool, renderEwReuse, ewReuse, ewChoiceForm, ewChoiceSave,
  openEssayWriter: id => ewOpen('f:' + id), openSchoolEssayWriter: (s, e) => ewOpen(`s:${s}:${e}`), openCommonEssayWriter: () => ewOpen('common'),
  ewAddOther: () => { openModal('essay-modal'); $('essay-modal-title').textContent = 'Add other writing'; } });
})();
