// Review: one page to check the day at its end. It reads every part of the hub and only changes what you tick here.
(function () {
const pad = n => String(n).padStart(2, '0');
const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const addDays = (ds, n) => { const d = new Date(ds + 'T12:00:00'); d.setDate(d.getDate() + n); return iso(d); };
const daysBetween = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 86400000);
const late = n => n === 1 ? '1 day overdue' : n + ' days overdue';
const mins = s => { const m = Math.round((s || 0) / 60), h = Math.floor(m / 60); return h ? (m % 60 ? `${h}h ${m % 60}m` : `${h}h`) : `${m}m`; };

// The parts that only read data, kept apart so they can be tested.
const Core = {
  addDays, daysBetween, mins,
  // Days in a row the review was closed. Today counts once it's closed; until then the run ends yesterday.
  streak(closed, day) {
    const has = d => !!(closed && closed[d]); let d = has(day) ? day : addDays(day, -1), n = 0;
    while (has(d)) { n++; d = addDays(d, -1); }
    return n;
  },
  // What's still open on a day, from everything in the hub that can be ticked.
  open(db, day) {
    const out = [], next = addDays(day, 1);
    (db.habits || []).forEach(h => { if (!(db.habitLog || {})[h.id + '_' + day]) out.push({ kind: 'habit', id: h.id, area: 'life', text: h.name, sub: 'Habit', rank: 4 }); });
    (db.todoTasks || []).forEach(t => {
      if (t.completed) return; const due = !!t.dueDate && t.dueDate <= day;
      if (!due && t.myDay !== day) return;
      const over = due && t.dueDate < day;
      out.push({ kind: 'todo', id: t.id, area: 'life', text: t.title, sub: over ? 'To do, ' + late(daysBetween(t.dueDate, day)) : 'To do', late: over, rank: 3 });
    });
    (db.homework || []).forEach(h => {
      if (h.done || !h.dueDate || h.dueDate > next) return; const over = h.dueDate < day;
      out.push({ kind: 'homework', id: h.id, area: 'school', text: h.title, sub: [h.subject, over ? late(daysBetween(h.dueDate, day)) : h.dueDate === day ? 'Due today' : 'Due tomorrow'].filter(Boolean).join(', '), late: over, rank: 2 });
    });
    (db.tests || []).forEach(t => {
      if (!t.date || t.date < day) return;
      (t.studyPlan || []).forEach(s => {
        if (s.done || !s.date || s.date > day) return; const over = s.date < day;
        out.push({ kind: 'study', id: s.id, test: t.id, area: 'school', text: 'Study for ' + t.title, sub: [s.minutes ? mins(s.minutes * 60) : '', over ? late(daysBetween(s.date, day)) : 'Planned today'].filter(Boolean).join(', '), late: over, rank: 2 });
      });
    });
    return out;
  },
  // What was ticked on that day, for the same parts.
  done(db, day) {
    const out = [], next = addDays(day, 1);
    (db.habits || []).forEach(h => { if ((db.habitLog || {})[h.id + '_' + day]) out.push({ kind: 'habit', id: h.id, area: 'life', text: h.name, sub: 'Habit' }); });
    (db.todoTasks || []).forEach(t => { if (t.completed && (t.dueDate === day || t.myDay === day)) out.push({ kind: 'todo', id: t.id, area: 'life', text: t.title, sub: 'To do' }); });
    (db.homework || []).forEach(h => { if (h.done && (h.dueDate === day || h.dueDate === next)) out.push({ kind: 'homework', id: h.id, area: 'school', text: h.title, sub: h.subject || 'Homework' }); });
    (db.tests || []).forEach(t => (t.studyPlan || []).forEach(s => { if (s.done && s.date === day) out.push({ kind: 'study', id: s.id, test: t.id, area: 'school', text: 'Study for ' + t.title, sub: s.minutes ? mins(s.minutes * 60) : 'Study' }); }));
    return out;
  },
  // Focus time on a day, biggest first.
  focus(sessions, day) {
    const by = {};
    (sessions || []).forEach(s => { if (s.date === day && s.duration > 0) { const k = s.activityName || 'Other'; by[k] = (by[k] || 0) + s.duration; } });
    return Object.entries(by).sort((a, b) => b[1] - a[1]);
  },
};
window.ReviewCore = Core;
if (/tests\.html/.test(location.pathname)) return;

// ---------- the page ----------
const $ = id => document.getElementById(id);
const esc = s => escapeHtml(String(s == null ? '' : s));
const icon = n => `<svg class="ic" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const AREA = { life: ['Life', '#d97706'], school: ['School', '#2563eb'], college: ['College', '#7c5cd6'], business: ['Business', '#16a34a'], money: ['Money', '#2f6fd6'] };
const tag = (area, text) => `<span class="rv-m"><i style="background:${AREA[area][1]}"></i>${esc(text || AREA[area][0])}</span>`;
const dayName = (ds, o) => new Date(ds + 'T12:00:00').toLocaleDateString('en-GB', o || { weekday: 'long', day: 'numeric', month: 'long' });
const eur = n => (n < 0 ? '−' : '') + '€' + Math.round(Math.abs(n || 0)).toLocaleString('en-IE');
const eurC = c => eur((c || 0) / 100);
const q = s => String(s).replace(/[^\w-]/g, ''); // ids in onclick handlers
const N = (n, one, many) => n + ' ' + (n === 1 ? one : many || one + 's');
let _day = '', _focusAt = -1;
const _ticked = {}; // ticked on this page this session, by day, so they show under Done even without a date

function go(mode, page) { if (mode && currentMode !== mode) setMode(mode); showPage(page); }
function rvStore() { if (!DB.review || typeof DB.review !== 'object') DB.review = {}; if (!DB.review.closed) DB.review.closed = {}; return DB.review; }
const safe = (f, d) => { try { return f(); } catch (e) { console.warn('Review: part not available', e); return d; } };

function looks(day) {
  return safe(() => {
    if (!DB.looks || !window.lkData) return null;
    const d = lkData(), list = _lkScheduled(day), log = d.log[day] || {};
    if (!list.length) return null;
    return { total: list.length, left: list.filter(i => !log[i.id]), done: list.filter(i => log[i.id]) };
  }, null);
}

// Business things to tick today: deliveries and collections that are due.
function bizOpen(day) {
  return safe(() => (window.bzFulfilments ? bzFulfilments(false) : []).filter(f => f.date <= day).map(f => ({
    kind: 'fulfil', id: f.ids[0], group: f.grouped ? f.key : '', area: 'business', rank: 1, late: f.date < day,
    text: `${f.type === 'deliver' ? 'Deliver' : 'Collection'}: ${f.items}`, sub: [f.time, f.buyer, f.date < day ? late(daysBetween(f.date, day)) : 'Today'].filter(Boolean).join(', '),
  })), []);
}

// Things that need a look, whatever the day: money waiting, unpaid sales, orders missing proof.
function attention(day, M, B) {
  const out = [], t = today();
  if (B) {
    if (B.pending.n) out.push({ area: 'business', text: `${eur(B.pending.amount)} from ${N(B.pending.n, 'sale')} not paid yet`, sub: 'Mark each one paid when the money lands', fn: "rvGo('business','b-sales')" });
    B.late.slice(0, 3).forEach(o => out.push({ area: 'business', text: `${o.name} is ${N(o.days, 'day')} late`, sub: 'Ask your supplier where it is', fn: `bzOpenRef('order','${q(o.id)}')` }));
    B.proof.slice(0, 3).forEach(o => out.push({ area: 'business', text: `${o.name}: add ${o.missing.join(' and ').toLowerCase()}`, sub: 'Proof for this order', fn: `bzOpenRef('order','${q(o.id)}')` }));
    if (B.proof.length > 3) out.push({ area: 'business', text: `${N(B.proof.length - 3, 'more order')} missing proof`, sub: 'Supplier orders', fn: "rvGo('business','b-calendar')" });
    if (B.listings) out.push({ area: 'business', text: `${N(B.listings, 'listing')} showing more than you have`, sub: 'Selling channels', fn: "rvGo('business','b-channels')" });
    if (B.low) out.push({ area: 'business', text: `${N(B.low, 'item')} running low`, sub: 'Inventory', fn: "rvGo('business','b-inventory')" });
  }
  if (M) M.jobs.forEach(j => out.push({ area: 'money', text: j.text, sub: 'Money, this month', fn: `rvGo('','money');${j.fn}` }));
  else if (window.mnReview) out.push({ area: 'money', text: 'Set up Money to see your balances here', sub: 'Takes a minute', fn: "rvGo('','money')" });
  safe(() => {
    const buy = countNeedToBuy(); if (buy) out.push({ area: 'life', text: `${N(buy, 'product')} to buy`, sub: 'Products', fn: "rvGo('life','l-products')" });
    (DB.goals || []).filter(g => !g.completed && g.targetDate && g.targetDate < t).slice(0, 2).forEach(g => out.push({ area: 'life', text: `Goal past its date: ${g.title}`, sub: 'Finish it or move the date', fn: "rvGo('life','l-goals')" }));
    const dow = new Date(day + 'T12:00:00').getDay(), mon = addDays(day, -((dow + 6) % 7));
    if ((dow === 0 || dow === 6) && day === t && !(DB.weeklyReviews || []).some(r => r.weekStart === mon)) out.push({ area: 'life', text: 'Write this week\'s review', sub: 'Journal, weekly review', fn: 'rvWeekly()' });
  });
  return out;
}

// The next 7 days, from the calendar feed, without what's already in the open list.
function ahead(day) {
  const end = addDays(day, 7), next = addDays(day, 1);
  return safe(() => gcalItems().filter(i => !i.done && i.date > day && i.date <= end && i.pri < 3 && !/^Study: /.test(i.title) && !(i.date === next && /^Homework: /.test(i.title)))
    .sort((a, b) => a.date.localeCompare(b.date) || a.pri - b.pri), []);
}

function numbers(day, lk, B) {
  const rows = [], hab = DB.habits || [];
  if (hab.length) { const n = hab.filter(h => DB.habitLog[h.id + '_' + day]).length; rows.push(['Habits', `${n} of ${hab.length}`, "rvGo('life','l-habits')", n === hab.length]); }
  if (lk) rows.push(['Looks routine', `${lk.done.length} of ${lk.total}`, `rvLooks()`, !lk.left.length]);
  const f = Core.focus(DB.timeSessions, day); if (f.length) rows.push(['Focus time', mins(f.reduce((a, x) => a + x[1], 0)), "rvGo('life','l-habits')", false, f.slice(0, 3).map(x => `${x[0]} ${mins(x[1])}`).join(', ')]);
  safe(() => { const d = (DB.gymDays || []).find(g => DB.gymLog[g.id + '_' + day]); if ((DB.gymDays || []).length) rows.push(['Training', d ? 'Done' : 'Not logged', 'lkOpenWorkouts()', !!d]); });
  safe(() => (DB.nutritionMetrics || []).forEach(m => { const v = ((DB.nutritionLog || {})[day] || {})[m.id]; if (v != null) rows.push([m.name, `${Number(v).toLocaleString('en-IE')}${m.goalEnabled && m.goal ? ' of ' + Number(m.goal).toLocaleString('en-IE') : ''}${m.unit ? ' ' + m.unit : ''}`, "rvGo('life','l-habits')"]); }));
  if (B && (B.sales.n || day === today())) rows.push(['Sales', B.sales.n ? `${N(B.sales.n, 'sale')}, ${eur(B.sales.in)}` : 'None', "rvGo('business','b-sales')", false, B.sales.n ? `${eur(B.sales.profit)} profit` : '']);
  return rows;
}

function row(x, i, checked) {
  const box = `<input type="checkbox"${checked ? ' checked' : ''} onchange="rvTick('${x.kind}','${q(x.id)}','${q(x.test || x.group || '')}',${i})">`;
  return `<li class="rv-item${x.late ? ' late' : ''}"><label>${box}<span class="rv-tx"><span class="rv-t">${esc(x.text)}</span>${tag(x.area, x.sub)}</span></label></li>`;
}
const link = x => `<li class="rv-item"><button type="button" onclick="${x.fn}"><span class="rv-tx"><span class="rv-t">${esc(x.text)}</span>${tag(x.area, x.sub)}</span>${icon('chevron-right')}</button></li>`;
const section = (title, count, body, o) => `<section class="card rv-card${o && o.cls ? ' ' + o.cls : ''}" aria-labelledby="rv-h-${o.id}"><div class="rv-ch"><h3 id="rv-h-${o.id}">${title}</h3>${count != null ? `<span class="rv-n">${count}</span>` : ''}${o.act || ''}</div>${body}</section>`;
const empty = t => `<p class="rv-empty">${icon('check')}${esc(t)}</p>`;

function renderReview() {
  const root = $('rv-root'); if (!root) return;
  const t = today(); if (!_day || _day > t) _day = t;
  const day = _day, isToday = day === t, R = rvStore(), closedAt = R.closed[day];
  const B = safe(() => window.bzReview ? bzReview(day) : null, null);
  const M = safe(() => window.mnReview ? mnReview(day) : null, null);
  const lk = looks(day);
  const open = Core.open(DB, day).concat(bizOpen(day)).sort((a, b) => (b.late ? 1 : 0) - (a.late ? 1 : 0) || a.rank - b.rank);
  const att = attention(day, M, B), soon = ahead(day), nums = numbers(day, lk, B);
  const seen = new Set(Core.done(DB, day).map(x => x.kind + x.id));
  const doneRows = Core.done(DB, day).concat((_ticked[day] || []).filter(x => !seen.has(x.kind + x.id) && stillDone(x))), streak = Core.streak(R.closed, t);
  const lkRow = lk && lk.left.length ? `<li class="rv-item rv-sub"><details${_lkOpen ? ' open' : ''} ontoggle="rvLkOpen(this.open)"><summary><span class="rv-tx"><span class="rv-t">Looks routine, ${lk.left.length} left</span>${tag('life', `${lk.done.length} of ${lk.total} done`)}</span>${icon('chevron-down')}</summary><ul>${lk.left.map(i => `<li class="rv-item"><label><input type="checkbox" onchange="rvTick('looks','${q(i.id)}','',-1)"><span class="rv-t">${esc(i.name)}</span></label></li>`).join('')}</ul></details></li>` : '';
  const openCount = open.length + (lk && lk.left.length ? 1 : 0); // the routine counts as one thing, however many steps

  // last 7 days, today on the right
  const week = [...Array(7)].map((_, k) => addDays(t, k - 6)).map(d => `<li><button type="button" class="${R.closed[d] ? 'on' : ''}${d === day ? ' sel' : ''}" onclick="rvSet('${d}')" aria-label="${dayName(d)}${R.closed[d] ? ', closed' : ''}"${d === day ? ' aria-current="date"' : ''}><span>${dayName(d, { weekday: 'narrow' })}</span><i></i></button></li>`).join('');

  const summary = [openCount ? `${openCount} still open` : 'Nothing left open', att.length ? `${att.length} to look at` : '', soon.filter(i => i.date === addDays(day, 1)).length ? `${soon.filter(i => i.date === addDays(day, 1)).length} tomorrow` : ''].filter(Boolean).join(', ');

  const byDay = {}; soon.slice(0, 12).forEach(i => (byDay[i.date] = byDay[i.date] || []).push(i));
  const aheadHtml = Object.keys(byDay).length ? `<div class="rv-days">${Object.entries(byDay).map(([d, list]) => `<div class="rv-day"><h4>${d === addDays(day, 1) ? 'Tomorrow' : dayName(d, { weekday: 'short', day: 'numeric', month: 'short' })}</h4><ul class="rv-list">${list.map(i => `<li class="rv-item"><button type="button" onclick="${i.page ? `gcalOpen('${q(i.group)}','${q(i.page)}')` : "rvGo('','calendar')"}"><span class="rv-tx"><span class="rv-t">${esc(i.title)}</span>${tag(i.group, i.sub || AREA[i.group][0])}</span>${icon('chevron-right')}</button></li>`).join('')}</ul></div>`).join('')}</div>${soon.length > 12 ? `<p class="rv-more">${N(soon.length - 12, 'more thing')} this week.</p>` : ''}` : empty('Nothing dated in the next 7 days');

  const logged = [];
  if (lk && lk.done.length) logged.push(['life', `Looks routine, ${lk.done.length} of ${lk.total} done`]);
  if (B && B.sales.n) logged.push(['business', `${N(B.sales.n, 'sale')} logged, ${eur(B.sales.in)} in`]);
  if (M) M.moves.forEach(x => logged.push(['money', `${x.text}, ${x.both ? '' : x.c < 0 ? '−' : '+'}${eurC(Math.abs(x.c))}`]));
  if (B) B.activity.slice(0, 6).forEach(a => logged.push(['business', a]));
  const doneCount = doneRows.length + logged.length;
  const doneHtml = doneCount ? `<ul class="rv-list">${doneRows.map(x => row(x, -1, true)).join('')}${logged.map(([a, txt]) => `<li class="rv-item rv-log">${icon('check')}<span class="rv-tx"><span class="rv-t">${esc(txt)}</span>${tag(a)}</span></li>`).join('')}</ul>${B && B.activity.length > 6 ? `<button type="button" class="rv-link" onclick="rvGo('business','b-dashboard');openActivityModal()">See all ${B.activity.length} business changes</button>` : ''}` : empty(isToday ? 'Nothing ticked or logged yet today' : 'Nothing ticked or logged that day');

  const j = (DB.journal || []).find(e => e.date === day);
  const moneyHtml = M ? `<dl class="rv-dl">${M.accs.map(a => `<div><dt>${esc(a.name)}</dt><dd>${a.c == null ? '<span class="rv-dim">No balance</span>' : eurC(a.c)}${a.date && a.date !== t ? `<small>${dayName(a.date, { day: 'numeric', month: 'short' })}</small>` : ''}</dd></div>`).join('')}</dl><button type="button" class="rv-link" onclick="rvGo('','money')">Open Money</button>` : `<p class="rv-dim">Not set up yet.</p><button type="button" class="rv-link" onclick="rvGo('','money')">Set up Money</button>`;

  root.innerHTML = `
  <div class="page-header rv-top">
    <div><h2>Review</h2><p>${isToday ? 'Today, ' : ''}${dayName(day)}</p></div>
    <div class="rv-nav"><button type="button" class="btn btn-secondary btn-sm rv-ib" aria-label="Day before" onclick="rvStep(-1)">${icon('chevron-left')}</button><button type="button" class="btn btn-secondary btn-sm" onclick="rvSet('')"${isToday ? ' disabled' : ''}>Today</button><button type="button" class="btn btn-secondary btn-sm rv-ib" aria-label="Day after" onclick="rvStep(1)"${isToday ? ' disabled' : ''}>${icon('chevron-right')}</button></div>
  </div>
  <section class="card rv-close" aria-label="Close the day">
    <div class="rv-close-l"><p class="rv-line">${esc(summary)}.</p><p class="rv-dim">${streak ? `${N(streak, 'day')} in a row reviewed.` : 'Close the day once you\'ve been through it.'}</p></div>
    <ol class="rv-week" aria-label="Last 7 days">${week}</ol>
    <div class="rv-close-r">${closedAt ? `<span class="rv-closed">${icon('check')}Closed at ${esc(closedAt)}</span><button type="button" class="rv-link" onclick="rvClose(false)">Reopen</button>` : `<button type="button" class="btn btn-primary" onclick="rvClose(true)">Close the day</button>`}</div>
  </section>
  <div class="rv-grid">
    <div class="rv-main">
      ${section('Still open', openCount, open.length || lkRow ? `<ul class="rv-list" id="rv-open">${open.map((x, i) => row(x, i)).join('')}${lkRow}</ul>` : empty('Everything for the day is ticked'), { id: 'open' })}
      ${section('To look at', att.length, att.length ? `<ul class="rv-list">${att.map(link).join('')}</ul>` : empty('Nothing needs a look'), { id: 'att' })}
      ${section('Coming up', null, aheadHtml, { id: 'ahead', act: `<button type="button" class="rv-link" onclick="rvGo('','calendar')">Calendar</button>` })}
      ${section('Done', doneCount, doneHtml, { id: 'done', cls: 'rv-donecard' })}
    </div>
    <aside class="rv-side">
      ${section('The day in numbers', null, nums.length ? `<dl class="rv-dl">${nums.map(([k, v, fn, ok, sub]) => `<div><dt><button type="button" onclick="${fn}">${esc(k)}</button>${sub ? `<small>${esc(sub)}</small>` : ''}</dt><dd${ok ? ' class="ok"' : ''}>${esc(v)}</dd></div>`).join('')}</dl>` : empty('Nothing tracked yet'), { id: 'nums' })}
      ${section('Balances', null, moneyHtml, { id: 'money' })}
      ${section('Note on the day', null, `<label class="rv-dim rv-lbl" for="rv-note">Saved to your journal.</label><textarea id="rv-note" rows="4" maxlength="2000" placeholder="What went well, what to change tomorrow" onchange="rvNote(this.value)">${esc(j ? j.notes || '' : '')}</textarea><p class="rv-dim" id="rv-note-s" aria-live="polite"></p>`, { id: 'note' })}
    </aside>
  </div>`;
  if (_focusAt >= 0) { const items = root.querySelectorAll('#rv-open input'), el = items[Math.min(_focusAt, items.length - 1)] || root.querySelector('#rv-h-open'); if (el) { if (el.tagName === 'H3') el.tabIndex = -1; el.focus({ preventScroll: true }); } _focusAt = -1; }
}
let _lkOpen = false;
function rvLkOpen(v) { _lkOpen = v; }

function stillDone(x) {
  if (x.kind === 'todo') { const t = (DB.todoTasks || []).find(y => y.id === x.id); return !!(t && t.completed); }
  if (x.kind === 'homework') { const h = (DB.homework || []).find(y => y.id === x.id); return !!(h && h.done); }
  if (x.kind === 'study') { const t = (DB.tests || []).find(y => y.id === x.test), s = t && (t.studyPlan || []).find(y => y.id === x.id); return !!(s && s.done); }
  return false;
}
function rvTick(kind, id, extra, at) {
  const day = _day || today(); let name = '';
  if (kind === 'habit') { const k = id + '_' + day; if (DB.habitLog[k]) delete DB.habitLog[k]; else DB.habitLog[k] = true; name = ((DB.habits || []).find(h => h.id === id) || {}).name; }
  else if (kind === 'todo') { const x = DB.todoTasks.find(t => t.id === id); if (!x) return; x.completed = !x.completed; name = x.title; }
  else if (kind === 'homework') { const x = DB.homework.find(h => h.id === id); if (!x) return; x.done = !x.done; name = x.title; }
  else if (kind === 'study') { const t = DB.tests.find(x => x.id === extra), s = t && (t.studyPlan || []).find(x => x.id === id); if (!s) return; s.done = !s.done; name = 'Study for ' + t.title; }
  else if (kind === 'looks') { const d = lkData(), log = d.log[day] = d.log[day] || {}; if (log[id]) delete log[id]; else log[id] = true; if (!Object.keys(log).length) delete d.log[day]; name = (d.items.find(i => i.id === id) || {}).name; }
  else if (kind === 'fulfil') { toggleFulfilDone(id, extra || undefined); name = 'Delivery or collection'; }
  else return;
  if (kind !== 'fulfil') save(); // the business saves its own records
  if (['todo', 'homework', 'study'].includes(kind)) {
    const x = { kind, id, test: kind === 'study' ? extra : '', area: kind === 'todo' ? 'life' : 'school', text: name, sub: kind === 'todo' ? 'To do' : kind === 'homework' ? 'Homework' : 'Study' };
    _ticked[day] = (_ticked[day] || []).filter(y => !(y.kind === kind && y.id === id)).concat(stillDone(x) ? [x] : []);
  }
  if (at >= 0) _focusAt = at;
  renderReview();
  if (name) showToast(`Updated: ${name}`, [['Undo', () => rvTick(kind, id, extra, -1)]]);
}
function rvClose(on) {
  const R = rvStore(), day = _day || today();
  if (on) { const n = new Date(); R.closed[day] = pad(n.getHours()) + ':' + pad(n.getMinutes()); } else delete R.closed[day];
  const keys = Object.keys(R.closed).sort(); keys.slice(0, Math.max(0, keys.length - 400)).forEach(k => delete R.closed[k]); // a bit over a year is plenty
  save(); renderReview();
}
function rvNote(text) {
  const day = _day || today(), v = String(text || '').trim(); let e = (DB.journal || []).find(x => x.date === day);
  if (!e && !v) return;
  if (!e) { e = { id: uid(), date: day, mood: '', energy: '', skin: '', notes: '' }; DB.journal.unshift(e); DB.journal.sort((a, b) => b.date.localeCompare(a.date)); }
  e.notes = v; save();
  const s = $('rv-note-s'); if (s) s.textContent = 'Saved.';
}
function rvSet(d) { _day = d && d <= today() ? d : today(); renderReview(); }
function rvStep(n) { const d = addDays(_day || today(), n); if (d <= today()) rvSet(d); }
function rvGo(mode, page) { go(mode, page); }
function rvLooks() { go('life', 'l-looks'); if (window.lkSetDate) lkSetDate(_day || today()); }
function rvWeekly() { go('life', 'l-journal'); const b = document.querySelector("#page-l-journal .tab-btn[onclick*=\"'weekly'\"]"); if (b) b.click(); }

Object.assign(window, { renderReview, rvTick, rvClose, rvNote, rvSet, rvStep, rvGo, rvLooks, rvWeekly, rvLkOpen });
})();
