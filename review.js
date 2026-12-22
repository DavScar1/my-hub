// Review: how college, life and the business are going, on one page. It reads the rest of the hub and keeps no data of its own.
(function () {
const pad = n => String(n).padStart(2, '0');
const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const addDays = (ds, n) => { const d = new Date(ds + 'T12:00:00'); d.setDate(d.getDate() + n); return iso(d); };
const daysBetween = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 86400000);
const words = s => EssayCore.words(s);
const SENT = ['Submitted', 'Accepted', 'Rejected', 'Waitlisted', 'Deferred'];

// The parts that only read data, kept apart so they can be tested.
const Core = {
  addDays, daysBetween,
  same: s => EssayCore.same(s),
  when(ds, day) { const n = daysBetween(day, ds); return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n === -1 ? '1 day late' : n < 0 ? -n + ' days late' : 'In ' + n + ' days'; },

  // Applications still to send, the essays they need, and what's being written now.
  college(db, day) {
    const track = (db.colleges || []).concat(db.intlColleges || []), find = n => track.find(c => Core.same(c.name) === Core.same(n));
    const shut = s => s.archived === true || (s.archived !== false && !!s.deadline && s.deadline < day);
    const live = (db.caSchools || []).filter(s => !shut(s) && !SENT.includes((find(s.name) || {}).status));
    const schools = live.map(s => {
      // if the Colleges page has another date, go by the earlier one and say so
      const es = EssayCore.plan(s), t = find(s.name), other = t && t.deadline >= day && s.deadline && t.deadline !== s.deadline ? t.deadline : '', date = other && other < s.deadline ? other : s.deadline || '';
      return { id: s.id, name: s.name, date, days: date ? daysBetween(day, date) : null, total: es.total, left: es.left,
        checks: (s.requirements || []).filter(r => !r.done).length, clash: other ? { colleges: other, essays: s.deadline } : null };
    });
    // on the Colleges page with a date, but not in Essays yet
    track.filter(c => c.applying !== false && c.deadline >= day && !SENT.includes(c.status) && !(db.caSchools || []).some(s => Core.same(s.name) === Core.same(c.name)))
      .forEach(c => schools.push({ id: '', name: c.name, date: c.deadline, days: daysBetween(day, c.deadline), total: 0, left: 0, checks: 0, clash: null }));
    schools.sort((a, b) => (a.date || '9').localeCompare(b.date || '9') || b.left - a.left || a.name.localeCompare(b.name));
    // the fewest essays a day that still meets every deadline on the way
    let sum = 0, pace = 0; schools.filter(s => s.date).forEach(s => { sum += s.left; pace = Math.max(pace, sum / Math.max(1, s.days)); });
    const p = db.caProfile || {}, writing = [], next = [], at = { drafting: 'Drafting', reviewing: 'Reviewing' };
    if (at[p.commonEssayStatus]) writing.push({ key: 'common', title: 'Common App essay', group: 'Every college', words: words(p.commonEssayContent), limit: 650, status: at[p.commonEssayStatus] });
    schools.map(x => live.find(s => s.id === x.id)).filter(Boolean).forEach(s => EssayCore.jobs(EssayCore.plan(s)).forEach(j => {
      // a choice you haven't made yet is one thing to do, however many options it has
      if (!j.essay) return next.push({ key: 's:' + s.id + ':' + j.set.options[0].id, title: j.set.name, group: s.name, words: 0, limit: 0, status: 'Not started', pick: `Choose ${j.set.need} of ${j.set.options.length}` });
      const e = j.essay, x = { key: 's:' + s.id + ':' + e.id, title: EssayCore.label(e, j.set).title, group: s.name, words: words(e.content), limit: parseInt(e.wordLimit) || 0, status: at[e.status] || 'Not started' };
      if (at[e.status]) writing.push(x); else if (e.status !== 'done') next.push(x);
    }));
    (db.essays || []).filter(e => !['Complete', 'Not Started', '', undefined].includes(e.status)).forEach(e => writing.push({ key: 'f:' + e.id, title: e.type || 'Essay', group: e.college || 'Other', words: words(e.content), limit: parseInt(e.wordLimit) || 0, status: /Revis|Review/.test(e.status) ? 'Reviewing' : 'Drafting' }));
    const going = track.filter(c => c.applying !== false);
    return { schools, left: schools.reduce((a, s) => a + s.left, 0), pace: Math.ceil(pace - 1e-9), first: schools.find(s => s.date) || null, writing, next, sent: going.filter(c => SENT.includes(c.status)).length, going: going.length, accepted: track.filter(c => c.status === 'Accepted').length };
  },

  // Everything to do, most pressing first. `more` is anything the business has to deliver.
  todo(db, day, more) {
    const out = (more || []).slice(), sub = (a, b) => [a, b].filter(Boolean).join(', ');
    const rank = (d, imp) => d && d < day ? 0 : d === day ? 1 : imp ? 2 : d ? 3 : 5;
    (db.todoTasks || []).filter(t => !t.completed).forEach(t => { const d = t.dueDate || (t.myDay === day ? day : ''); out.push({ kind: 'todo', id: t.id, text: t.title, sub: sub(t.important ? 'Important' : '', d ? Core.when(d, day) : 'No date'), date: d, rank: rank(d, t.important) }); });
    (db.homework || []).filter(h => !h.done).forEach(h => out.push({ kind: 'homework', id: h.id, text: h.title, sub: sub(h.subject || 'Homework', h.dueDate ? Core.when(h.dueDate, day) : 'No date'), date: h.dueDate || '', rank: rank(h.dueDate) }));
    (db.tests || []).filter(t => t.date >= day).forEach(t => (t.studyPlan || []).filter(s => !s.done && s.date && s.date <= day).forEach(s => out.push({ kind: 'study', id: s.id, extra: t.id, text: 'Study for ' + t.title, sub: sub(s.minutes ? s.minutes + ' minutes' : '', Core.when(s.date, day)), date: s.date, rank: rank(s.date) })));
    (db.monthScenarios || []).filter(p => p.month === day.slice(0, 7) && p.archived !== true).forEach(p => (p.scenarios || []).filter(s => s.active).forEach(s => (s.tasks || []).filter(t => !t.done && t.text).forEach(t => out.push({ kind: 'plan', id: t.id, extra: p.id, text: t.text, sub: p.title || 'Plan', date: '', rank: 4 }))));
    return out.map(x => Object.assign(x, { late: !!x.date && x.date < day })).sort((a, b) => a.rank - b.rank || (a.date || '9').localeCompare(b.date || '9'));
  },

  // Low or empty products, anything marked to buy, and high-priority clothes. Ordered things are on their way.
  buy(products, day) {
    const need = [], way = [], P = products || {};
    ['skincare', 'supps', 'clothes'].forEach(tab => (P[tab] || []).forEach(p => {
      const out = p.stock === 'empty', low = p.stock === 'low', want = p.buying || (tab === 'clothes' ? p.priority === 'high' : out || low);
      if (!p.ordered && !want) return;
      const x = { tab, id: p.id, text: p.name, date: p.needBy || '', rank: p.needBy ? 0 : out ? 1 : low ? 2 : 3, sub: [out ? 'Empty' : low ? 'Running low' : '', p.needBy ? 'Needed ' + Core.when(p.needBy, day).toLowerCase() : '', p.budget ? (/^\d/.test(p.budget) ? '€' : '') + p.budget : ''].filter(Boolean).join(', ') };
      (p.ordered ? way : need).push(x);
    }));
    return { need: need.sort((a, b) => a.rank - b.rank || a.date.localeCompare(b.date)), way };
  },

  // Dated things that happen, rather than things to do: the to-do list and the college list already show those.
  events(items, day, days) {
    const end = addDays(day, days), seen = new Set();
    return (items || []).filter(i => !i.done && i.date <= end && (i.date >= day || (i.endDate && i.endDate >= day)) && !i.college && !['l-todo', 'l-goals', 'c-essays'].includes(i.page) && !/^(Homework|Study|Deliver|Collection|Order placed|Book:|Prep:)/.test(i.title))
      .sort((a, b) => a.date.localeCompare(b.date) || String(a.time || '').localeCompare(String(b.time || '')))
      .filter(i => { const k = i.date + Core.same(i.title); if (seen.has(k)) return false; seen.add(k); return true; });
  },
};
window.ReviewCore = Core;
if (/tests\.html/.test(location.pathname)) return;

// ---------- the page ----------
const $ = id => document.getElementById(id);
const esc = s => escapeHtml(String(s == null ? '' : s));
const icon = n => `<svg class="ic" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const eur = n => (Math.round(n || 0) < 0 ? '−' : '') + '€' + Math.abs(Math.round(n || 0)).toLocaleString('en-IE');
const N = (n, one, many) => n + ' ' + (n === 1 ? one : many || one + 's');
const q = s => String(s).replace(/[^\w.:-]/g, ''); // ids in onclick handlers
const date = (ds, o) => new Date(ds + 'T12:00:00').toLocaleDateString('en-GB', o || { day: 'numeric', month: 'short' });
const safe = (f, d) => { try { return f(); } catch (e) { console.warn('Review: part not available', e); return d; } };
const go = (mode, page) => { if (mode && currentMode !== mode) setMode(mode); if (page) showPage(page); };
const AREA = { college: '#2a55b8', school: '#2a55b8', life: '#44704f', business: '#b4441c', google: '#5f5f58' };
let _more = {}, _focus = null, _g = { at: 0, list: [], busy: false, error: '' };

const card = (id, area, ic, title, link, body) => `<section class="card rv-card" style="--a:${AREA[area]}" aria-labelledby="rv-h-${id}" data-card="${id}"><header class="rv-ch"><span class="rv-ic">${icon(ic)}</span><h3 id="rv-h-${id}" tabindex="-1">${title}</h3>${link ? `<button type="button" class="rv-link" onclick="${link[1]}">${link[0]}</button>` : ''}</header>${body}</section>`;
const stats = list => `<dl class="rv-stats">${list.filter(Boolean).map(([k, v, sub, bad]) => `<div><dt>${k}</dt><dd${bad ? ' class="bad"' : ''}>${v}</dd>${sub ? `<dd class="s">${sub}</dd>` : ''}</div>`).join('')}</dl>`;
const none = t => `<p class="rv-none">${esc(t)}</p>`;
const row = (x, i) => `<li class="rv-row${x.late ? ' late' : ''}"><label><input type="checkbox" onchange="rvTick(this,'${x.kind}','${q(x.id)}','${q(x.extra || '')}')"><span class="rv-t">${esc(x.text)}${x.sub ? `<small>${esc(x.sub)}</small>` : ''}</span></label>${x.act || ''}</li>`;
// A long list shows its first few, then a button for the rest.
function list(id, rows, show, html, cls) {
  const all = _more[id] || rows.length <= show + 1;
  return `<ul class="rv-list ${cls || ''}">${(all ? rows : rows.slice(0, show)).map(html).join('')}</ul>${all ? '' : `<button type="button" class="rv-link" onclick="rvMore(this,'${id}',${show})">Show ${rows.length - show} more</button>`}`;
}

function collegeHtml(day) {
  const c = Core.college(DB, day), f = c.first;
  const essay = e => `<li class="rv-row"><button type="button" onclick="rvEssay('${q(e.key)}')"><span class="rv-t">${esc(e.title)}<small>${esc(e.group)}</small></span><span class="rv-r">${e.pick ? e.pick : e.status === 'Not started' ? (e.limit ? `${e.limit} words` : 'No limit') : `${e.status}<small${e.limit && e.words > e.limit ? ' class="bad"' : ''}>${e.words}${e.limit ? ' of ' + e.limit : ''} words</small>`}</span></button></li>`;
  const school = s => `<li class="rv-row rv-school"><button type="button" onclick="rvSchool('${q(s.id)}')"><span class="rv-t">${esc(s.name)}<small>${s.total ? (s.left ? `${s.total - s.left} of ${N(s.total, 'essay')} done` : 'Essays done') : 'No essays added'}${s.checks ? `, ${N(s.checks, 'other step')} left` : ''}</small></span><span class="rv-r${s.days != null && s.days <= 7 ? ' bad' : ''}">${s.date ? date(s.date) : 'No date'}<small>${s.date ? Core.when(s.date, day) : ''}</small></span><span class="rv-bar" aria-hidden="true"><i style="width:${s.total ? (s.total - s.left) / s.total * 100 : 0}%"></i></span></button>${s.clash ? `<p class="rv-warn">${icon('triangle-alert')}<span>Colleges says ${date(s.clash.colleges)}, Essays says ${date(s.clash.essays)}. Check which is right.</span><button type="button" class="rv-link" onclick="rvGo('college','c-colleges')">Fix</button></p>` : ''}</li>`;
  const body = stats([
    ['Essays left', c.left, c.schools.length ? `for ${N(c.schools.length, 'college')}` : ''],
    c.left && c.pace ? ['To finish on time', c.pace + ' a day', 'to meet every deadline'] : null,
    f ? ['Next deadline', date(f.date), Core.when(f.date, day).toLowerCase(), f.days <= 7] : null,
    ['Applied', `${c.sent} of ${c.going}`, c.accepted ? N(c.accepted, 'offer') + ' so far' : ''],
  ]) + `<div class="rv-two"><div><h4>Writing now</h4>${c.writing.length ? list('writing', c.writing, 5, essay) : none('No essay is being drafted or reviewed')}${c.next.length ? `<h4>Start next</h4><ul class="rv-list">${c.next.slice(0, 5).map(essay).join('')}</ul>` : ''}</div>
    <div><h4>Due dates</h4>${c.schools.length ? list('schools', c.schools, 6, school) : none('No applications left to send')}</div></div>`;
  return card('college', 'college', 'graduation-cap', 'College', ['Open essays', "rvGo('college','c-essays')"], body);
}

function todoHtml(day) {
  const biz = safe(() => (window.bzFulfilments ? bzFulfilments(false) : []).filter(f => f.date <= addDays(day, 7)).map(f => ({ kind: 'fulfil', id: f.ids[0], extra: f.grouped ? f.key : '', text: `${f.type === 'deliver' ? 'Deliver' : 'Collection'}: ${f.items}`, sub: [Core.when(f.date, day), f.time, f.buyer].filter(Boolean).join(', '), date: f.date, rank: f.date < day ? 0 : f.date === day ? 1 : 3 })), []);
  const rows = Core.todo(DB, day, biz.concat(safe(() => window.xpReviewTodo ? xpReviewTodo(day) : [], [])));
  return card('todo', 'life', 'square-check', 'To do', ['Open list', "rvGo('life','l-todo')"], (rows.length ? list('todo', rows, 7, row) : none('Nothing to do')) + `<form class="rv-add" onsubmit="return rvAddTodo(event)"><input type="text" id="rv-add-todo" maxlength="200" aria-label="New to-do" placeholder="Add something to do"><button type="submit" class="btn btn-secondary btn-sm">Add</button></form>`);
}

function eventsHtml(day) {
  const google = _g.list.map(e => ({ group: 'google', date: e.date, endDate: e.end, time: e.time, title: e.title, sub: 'Google Calendar', page: 'gc' }));
  const rows = Core.events(CalCore.merge(safe(() => gcalItems(), []).concat(google)), day, 42);
  const tok = safe(() => ggReady(), false), need = tok && !safe(() => ggHasToken(), false) && !_g.at;
  const ev = i => { const on = i.date < day, span = i.endDate && i.endDate > i.date; return `<li class="rv-row rv-ev"><button type="button" onclick="rvEvent('${i.group}','${q(i.page || '')}')"><span class="rv-d"><b>${new Date(i.date + 'T12:00:00').getDate()}</b>${date(i.date, { month: 'short' })}</span><span class="rv-t">${esc(i.title)}<small>${esc([i.time, ['l-timeline', 'c-deadlines'].includes(i.page) ? '' : i.sub, span ? 'until ' + date(i.endDate) : ''].filter(Boolean).join(', '))}</small></span><span class="rv-r">${on ? 'Now' : Core.when(i.date, day)}</span></button></li>`; };
  return card('events', 'school', 'calendar-days', 'Coming up', ['Open calendar', "rvGo('','calendar')"], (rows.length ? list('events', rows, 6, ev) : none('Nothing in the next 6 weeks')) + (need || _g.error ? `<button type="button" class="rv-link" onclick="rvGoogle(true)">${_g.error ? 'Google Calendar didn\'t load. Try again' : 'Add my Google Calendar events'}</button>` : ''));
}

function looksHtml(day) {
  const d = safe(() => DB.looks ? lkData() : null, null);
  if (!d) return card('looks', 'life', 'scan-face', 'Looksmaxxing', null, none('Not set up yet') + `<button type="button" class="rv-link" onclick="rvLooks()">Set it up</button>`);
  const sc = _lkScore(day), pct = s => s.pct == null ? 0 : Math.round(s.pct * 100), avg = _lkAverage(7), streak = _lkStreak(), log = d.log[day] || {};
  const order = { morning: 0, day: 1, evening: 2 }, name = { morning: 'Morning', day: 'During the day', evening: 'Evening' };
  const left = _lkScheduled(day).filter(i => !log[i.id]).sort((a, b) => order[a.slot] - order[b.slot]).map(i => ({ kind: 'looks', id: i.id, text: i.name, sub: name[i.slot] || '' }));
  const bars = [...Array(14)].map((_, k) => { const x = addDays(day, k - 13), p = x < _lkStart() ? 0 : pct(_lkScore(x)); return `<li title="${date(x)}, ${p}%"><i style="height:${Math.max(4, p)}%" class="${p ? '' : 'z'}"></i><span class="rv-vh">${date(x)}, ${p}%</span></li>`; }).join('');
  const hab = DB.habits || [], hd = hab.filter(h => (DB.habitLog || {})[h.id + '_' + day]).length, gym = safe(() => gymTodayName(), '');
  return card('looks', 'life', 'scan-face', 'Looksmaxxing', ['Open routine', 'rvLooks()'], stats([['Today', pct(sc) + '%', `${sc.done} of ${sc.total} done`], ['Last 7 days', avg == null ? '–' : avg + '%', 'average'], ['Streak', N(streak, 'day'), '']]) +
    `<ol class="rv-days" aria-label="Last 14 days">${bars}</ol><p class="rv-cap"><span>${date(addDays(day, -13))}</span><span>Today</span></p>` +
    (left.length ? `<h4>Left today</h4>${list('looks', left, 4, row)}` : none('Routine done for today')) +
    `<p class="rv-foot">${gym ? `<button type="button" class="rv-link" onclick="lkOpenWorkouts()">Training today: ${esc(gym)}</button>` : ''}${hab.length ? `<button type="button" class="rv-link" onclick="rvGo('life','l-habits')">Habits: ${hd} of ${hab.length} done</button>` : ''}</p>`);
}

function buyHtml(day) {
  const b = Core.buy(DB.products, day), warn = t => safe(() => (LK_WARNINGS.find(([re]) => re.test(t)) || [])[1], '');
  const item = x => `<li class="rv-row"><label><input type="checkbox" onchange="rvBought(this,'${x.tab}','${q(x.id)}')"><span class="rv-t">${esc(x.text)}${x.sub ? `<small>${esc(x.sub)}</small>` : ''}${warn(x.text) ? `<small class="warn">${esc(warn(x.text))}</small>` : ''}</span></label>${x.way ? '' : `<button type="button" class="rv-link" onclick="rvOrdered('${x.tab}','${q(x.id)}')" aria-label="Mark ${esc(x.text)} as ordered">Ordered</button>`}</li>`;
  return card('buy', 'life', 'shopping-cart', 'To buy', ['Open products', "rvGo('life','l-products')"], (b.need.length ? list('buy', b.need, 8, item) : none('Nothing to buy')) + (b.way.length ? `<h4>On the way</h4>${list('way', b.way.map(x => Object.assign(x, { way: 1 })), 4, item)}` : '') + (b.need.length + b.way.length ? '<p class="rv-foot">Tick something once you have it.</p>' : ''));
}

function bizHtml(day) {
  const B = safe(() => bzReview(), null); if (!B) return '';
  const cur = B.months[5], prev = B.months[4], max = Math.max(1, ...B.months.map(m => m.sales)), w = n => Math.max(0, Math.min(100, n / max * 100));
  const chart = `<table class="rv-chart"><caption class="rv-vh">Sales and profit for the last 6 months</caption><thead><tr><th scope="col">Month</th><td></td><th scope="col"><i class="a"></i>Sales</th><th scope="col"><i class="b"></i>Profit</th></tr></thead><tbody>${B.months.map(m => `<tr><th scope="row">${m.label}</th><td aria-hidden="true"><span class="rv-mb" style="width:${w(m.sales)}%"><i style="width:${m.sales > 0 ? Math.max(0, Math.min(100, m.profit / m.sales * 100)) : 0}%"></i></span></td><td>${eur(m.sales)}</td><td>${eur(m.profit)}</td></tr>`).join('')}</tbody></table>`;
  const order = o => `<li class="rv-row${o.late ? ' late' : ''}"><button type="button" onclick="bzOpenRef('order','${q(o.id)}')"><span class="rv-t">${esc(o.name)}<small>${[o.boxes ? N(o.boxes, 'box', 'boxes') : '', eur(o.cost), o.toPay > 0 ? eur(o.toPay) + ' still to pay' : ''].filter(Boolean).join(', ')}</small></span><span class="rv-r">${o.stage === 'notyet' ? 'Not placed' : o.arrival ? (o.late ? `${N(o.late, 'day')} late` : date(o.arrival)) : 'No date'}${o.arrival && !o.late && o.stage !== 'notyet' ? `<small>${Core.when(o.arrival, day)}</small>` : ''}</span></button></li>`;
  const imp = safe(() => bmImportant(), []).map(c => ({ kind: 'biz', id: c.id, text: c.text, sub: { week: 'Every week', month: 'Every month', year: 'Every year' }[c.every] || '', act: `<button type="button" class="rv-star" onclick="rvUnstar('${q(c.id)}')" aria-label="Not important any more: ${esc(c.text)}" title="Remove the star">${icon('star')}</button>` }));
  const alert = B.listings ? `<p class="rv-warn">${icon('triangle-alert')}<span>${N(B.listings, 'listing')} ${B.listings === 1 ? 'shows' : 'show'} more boxes than you have.</span><button type="button" class="rv-link" onclick="rvGo('business','b-channels')">Fix</button></p>` : '';
  return card('biz', 'business', 'briefcase', 'Business', ['Open dashboard', "rvGo('business','b-dashboard')"], stats([
    ['Sales this month', eur(cur.sales), `${eur(prev.sales)} in ${prev.label}`], ['Profit this month', eur(cur.profit), `${eur(prev.profit)} in ${prev.label}`, cur.profit < 0],
    [`Profit in ${B.year}`, eur(B.yearProfit), `on ${eur(B.yearSales)} of sales`], ['Waiting to be paid', eur(B.pending.amount), B.pending.n ? N(B.pending.n, 'sale') : 'All paid'], ['Stock', eur(B.stock), N(B.boxes, 'box', 'boxes') + ' at cost'],
  ]) + alert + `<div class="rv-two"><div><h4>Important</h4>${imp.length ? list('biz', imp, 6, row) : none('Nothing starred. Press the star beside any job on the checklist and it shows here.')}
      <form class="rv-add" onsubmit="return rvAddBiz(event)"><input type="text" id="rv-add-biz" maxlength="120" aria-label="New important job" placeholder="Add an important job"><button type="submit" class="btn btn-secondary btn-sm">Add</button></form><button type="button" class="rv-link" onclick="rvChecklist()">Open the checklist</button>
      <h4>Orders</h4>${B.orders.length ? list('orders', B.orders, 4, order) : none(B.lastArrived ? `Nothing on the way. The last order arrived on ${date(B.lastArrived)}.` : 'No supplier orders yet')}</div>
    <div><h4>Last 6 months</h4>${chart}<p class="rv-foot">Profit is your share, ${B.note}.</p>${B.top.length ? `<h4>Best sellers, last 90 days</h4><ol class="rv-top3">${B.top.map(t => `<li><span>${esc(t.name)}</span><span>${N(t.boxes, 'box', 'boxes')}</span><span>${eur(t.profit)} profit</span></li>`).join('')}</ol>` : ''}</div></div>`);
}

function paint() {
  const root = $('rv-root'), day = today(); if (!root) return;
  root.innerHTML = `<div class="page-header"><h2>Review</h2><p>${date(day, { weekday: 'long', day: 'numeric', month: 'long' })}</p></div><div class="rv-grid">${[collegeHtml, todoHtml, eventsHtml, looksHtml, buyHtml, bizHtml].map(f => safe(() => f(day), '')).join('')}</div>`;
  if (_focus) { const c = root.querySelector(`[data-card="${_focus[0]}"]`), b = c && c.querySelectorAll('.rv-row input'), el = b && b.length ? b[Math.min(_focus[1], b.length - 1)] : c && c.querySelector('h3'); if (el) el.focus({ preventScroll: true }); _focus = null; }
}
function renderReview() {
  const a = document.activeElement; if (a && a.value && a.matches('.rv-add input') && $('rv-root').contains(a)) return; // a sync shouldn't wipe what's being typed
  paint(); rvGoogle(false);
}

// Google events for the next 6 weeks. Loads by itself only if you're already signed in to Google.
async function rvGoogle(ask) {
  if (_g.busy || !safe(() => ggReady(), false) || (!ask && (!ggHasToken() || Date.now() - _g.at < 600000))) return;
  _g.busy = true; _g.error = '';
  try {
    if (!ggHasToken()) await ggAuth(true);
    if (!_gg.cals.length) await ggLoadCalendars();
    const t = today(), ev = await gcFetch(new Date(t + 'T00:00:00').toISOString(), new Date(addDays(t, 43) + 'T00:00:00').toISOString());
    _g.list = ev.map(e => ({ title: e.title, date: gcFirst(e), end: gcLast(e), time: e.allDay ? '' : gcHM(e.start) }));
  } catch (e) { _g.error = e.message || 'Not loaded'; }
  _g.at = Date.now(); _g.busy = false;
  if (currentPageId === 'review' && !(document.activeElement && document.activeElement.value && document.activeElement.matches('.rv-add input'))) paint();
}

// ---------- actions ----------
function keepPlace(el) { const c = el && el.closest('[data-card]'); if (c) _focus = [c.dataset.card, [...c.querySelectorAll('.rv-row input')].indexOf(el)]; }
function flip(kind, id, extra) {
  const in_ = (a, i) => (a || []).find(x => x.id === i); let x;
  if (kind === 'todo') { if ((x = in_(DB.todoTasks, id))) x.completed = !x.completed; return x && x.title; }
  if (kind === 'homework') { if ((x = in_(DB.homework, id))) x.done = !x.done; return x && x.title; }
  if (kind === 'study') { const t = in_(DB.tests, extra); if (t && (x = in_(t.studyPlan, id))) x.done = !x.done; return x && 'Study for ' + t.title; }
  if (kind === 'plan') { const p = in_(DB.monthScenarios, extra); (p ? p.scenarios : []).forEach(s => { x = x || in_(s.tasks, id); }); if (x) x.done = !x.done; return x && x.text; }
  if (kind === 'looks') { const d = lkData(), day = today(), log = d.log[day] = d.log[day] || {}; x = in_(d.items, id); if (log[id]) delete log[id]; else log[id] = true; if (!Object.keys(log).length) delete d.log[day]; return x && x.name; }
}
function rvTick(el, kind, id, extra) {
  keepPlace(el); let name;
  if (kind === 'booking') { name = xpToggleBooked(extra, id); if (!name) return; }
  else if (kind === 'fulfil') { toggleFulfilDone(id, extra || undefined); name = 'Delivery or collection'; } // the business saves its own records
  else if (kind === 'biz') { const c = bmImportant(true).find(x => x.id === id); if (!c) return; name = c.text; bmTick(id, !c.done); }
  else { name = flip(kind, id, extra); if (!name) return; save(); }
  paint(); showToast(`Updated: ${name}`, [['Undo', () => rvTick(null, kind, id, extra)]]);
}
function rvBought(el, tab, id) {
  const all = DB.products[tab], at = all.findIndex(p => p.id === id), p = all[at]; if (!p) return; keepPlace(el);
  const was = JSON.stringify(p), cap = JSON.stringify(DB.capsule || null);
  if (tab === 'clothes') { capOwnedFromProduct(id); all.splice(at, 1); } // the same as "bought" on the Products page
  else { if (p.count) { p.count.left = p.count.total; p.count.set = today(); } else p.left = 100; p.stock = 'full'; p.buying = false; p.ordered = false; p.opened = today(); }
  save(); updateNavBuyBadge(countNeedToBuy()); paint();
  showToast(`${p.name} bought`, [['Undo', () => { const l = DB.products[tab], i = l.findIndex(x => x.id === id); if (i >= 0) l[i] = JSON.parse(was); else l.splice(at, 0, JSON.parse(was)); if (tab === 'clothes' && cap !== 'null') DB.capsule = JSON.parse(cap); save(); updateNavBuyBadge(countNeedToBuy()); paint(); }]]);
}
function rvOrdered(tab, id) {
  const p = DB.products[tab].find(x => x.id === id); if (!p) return; const was = !!p.buying; p.ordered = true; p.buying = false; save(); paint();
  showToast(`${p.name} ordered`, [['Undo', () => { const x = DB.products[tab].find(y => y.id === id); if (x) { x.ordered = false; x.buying = was; save(); paint(); } }]]);
}
function rvAddTodo(ev) {
  ev.preventDefault(); const title = $('rv-add-todo').value.trim(); if (!title) return false;
  DB.todoTasks.push({ id: uid(), listId: todoDefaultListId(), title, completed: false, important: false, dueDate: '', myDay: today(), repeat: 'none', notes: '', steps: [] });
  save(); paint(); $('rv-add-todo').focus({ preventScroll: true }); return false;
}
function rvAddBiz(ev) { ev.preventDefault(); const t = $('rv-add-biz').value.trim(); if (t) { bmAddImportant(t); paint(); $('rv-add-biz').focus({ preventScroll: true }); } return false; }
function rvUnstar(id) { bmStar(id); paint(); showToast('Star removed. It\'s still on the checklist.', [['Undo', () => { bmStar(id); paint(); }]]); }
function rvMore(b, id, at) { _more[id] = true; const c = b.closest('[data-card]'), n = [...c.querySelectorAll('.rv-list')].indexOf(b.previousElementSibling); paint(); const u = document.querySelectorAll(`[data-card="${c.dataset.card}"] .rv-list`)[n], el = u && u.children[at] && u.children[at].querySelector('input,button'); if (el) el.focus({ preventScroll: true }); }
function rvEssay(key) { go('college'); ewOpen(key); }
function rvSchool(id) { go('college'); if (id) jumpToEssaysSchool(id); else showPage('c-colleges'); }
function rvEvent(group, page) { if (group === 'google') showPage('gc'); else if (page) gcalOpen(group, page); else showPage('calendar'); }
function rvLooks() { go('life', 'l-looks'); lkSetDate(today()); }
function rvChecklist() { go('business', 'b-map'); bmView('list'); }

Object.assign(window, { renderReview, rvTick, rvBought, rvOrdered, rvAddTodo, rvAddBiz, rvUnstar, rvMore, rvEssay, rvSchool, rvEvent, rvLooks, rvChecklist, rvGoogle, rvGo: go });
})();
