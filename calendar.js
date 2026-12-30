// The rules behind the Calendar page: one entry for each thing, even when several sections know about it,
// and only the first and last day of anything longer than a day. No page code here, so it can all be tested.
(function () {
const SECTION = { 'c-colleges': 'Colleges', 'c-essays': 'Essays', 'c-homework': 'Homework and tests', 'c-sat': 'SAT', 'l-trips': 'Experiences', 'c-deadlines': 'Deadlines', 'l-timeline': 'Timeline', 'l-todo': 'To do', 'l-goals': 'Goals', gc: 'Google Calendar' };
// When the same thing is in several sections, the one earliest in this list is shown.
const ORDER = Object.keys(SECTION);
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const FILLER = new Set(['the', 'a', 'an', 'my', 'and', 'of', 'to', 'day', 'trip', 'holiday', 'goal', 'test', 'exam', 'homework', 'deadline', 'due', 'date']);
const SEASON = new Set(['spring', 'summer', 'autumn', 'winter']);
const ROUND = '(?:REA|SCEA|EA|ED ?(?:[12]|I{1,2})?|RD)';
const days = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 86400000);
const last = i => i.endDate && i.endDate > i.date ? i.endDate : i.date;
const rank = i => { const n = ORDER.indexOf(i.page); return n < 0 ? 2.5 : n; };

const Core = {
  SECTION,
  // The words that matter in a title: "October SAT" on 3 October and "SAT test day" are both just "sat".
  words(i) {
    const skip = new Set([i.date.slice(0, 4), MONTHS[+i.date.slice(5, 7) - 1]]);
    return [...new Set(String(i.title || '').toLowerCase().replace(/[^\p{L}\p{N} ]+/gu, ' ').split(/\s+/).filter(w => w && !FILLER.has(w) && !skip.has(w) && !(i.page === 'l-trips' && SEASON.has(w))))].sort().join(' ');
  },
  // "UK" is University of Kansas, and "University of Sample- North Campus" is University of Sample.
  college(a, b, exact) {
    const same = EssayCore.same, A = String(a || '').trim(), B = String(b || '').trim();
    if (!same(A) || !same(B)) return false;
    if (same(A) === same(B)) return true;
    if (exact) return false;
    const short = (x, y) => /^[A-Z]{2,6}$/.test(x) && /\b(university|college|institute)\b/i.test(y) && y.split(/[^A-Za-z]+/).filter(w => w && !/^(of|the|and|at|in)$/i.test(w)).map(w => w[0].toUpperCase()).join('') === x;
    if (short(A, B) || short(B, A)) return true;
    const base = x => x.split(/\s*[-–,(]\s*/)[0], qa = base(A) !== A, qb = base(B) !== B;
    return qa !== qb && !!same(base(A)) && same(base(A)) === same(base(B));
  },
  // The college in "Example REA Decision", or ''.
  decision(title) { const m = String(title || '').trim().match(new RegExp(`^(.+?)(?:\\s+${ROUND})?\\s+decision(?:\\s+day)?$`, 'i')); return m ? m[1] : ''; },

  // Are these two entries the same thing? Never two from one section: you added those separately on purpose.
  same(a, b, exact) {
    if (a.page === b.page || (a.also || []).some(x => x.page === b.page) || (a.group === 'business' && b.group === 'business')) return false;
    if (a.college && b.college) return Math.abs(days(a.date, b.date)) <= 60 && Core.college(a.college, b.college, exact);
    const da = Core.decision(a.title), db = Core.decision(b.title);
    if (da && db) return a.date === b.date && Core.college(da, db, exact);
    // "Goal: Example" around the day of its decision is that decision
    if (da && b.page === 'l-goals') return Math.abs(days(a.date, b.date)) <= 3 && Core.college(da, String(b.title).replace(/^Goal:\s*/, ''), exact);
    if ((a.college && b.page === 'l-goals') || (a.time && b.time && a.time !== b.time)) return false;
    // a trip and a timeline event that leave and come back on the same days are one trip, whatever they're called
    if ([a.page, b.page].sort().join() === 'l-timeline,l-trips' && last(a) !== a.date && a.date === b.date && last(a) === last(b)) return true;
    const w = Core.words(a); if (!w || w !== Core.words(b)) return false;
    return a.page === 'l-trips' || b.page === 'l-trips' ? a.date <= last(b) && b.date <= last(a) : a.date === b.date;
  },
  // Put b into a. Says where else it is, and the other date if they disagree.
  join(a, b) {
    const also = (a.also || []).concat({ page: b.page, date: b.date, title: b.title }, b.also || []), o = Object.assign({}, a, { also });
    if (a.college && b.college) {
      // the earlier date is the safe one, as on the Essays and Review pages
      if (b.date < a.date) { o.date = b.date; o.also = (a.also || []).concat({ page: a.page, date: a.date, title: a.title }); }
      if (!a.done) { o.page = b.page; o.sub = b.sub || a.sub; } // still to send, so open the essays
      return o;
    }
    o.done = !!(a.done || b.done); o.time = a.time || b.time;
    if (a.page !== 'l-trips' && last(b) > last(a)) o.endDate = b.endDate;
    return o;
  },
  merge(items) {
    const out = [];
    (items || []).map((i, n) => ({ i, n })).sort((x, y) => rank(x.i) - rank(y.i) || x.n - y.n).forEach(({ i, n }) => {
      // one line listing several deadlines, like "Example REA, Sample EA", when each has its own entry
      const parts = i.college ? [] : String(i.title || '').split(/\s*(?:,|&|\+|\band\b)\s*/i), piece = new RegExp(`^(.+?)\\s+${ROUND}$`, 'i');
      if (parts.length > 1 && parts.every(p => piece.test(p))) {
        const hit = parts.map(p => out.find(o => o.i.college && Math.abs(days(o.i.date, i.date)) <= 1 && [o.i.college].concat(o.i.names || []).some(c => Core.college(p.match(piece)[1], c))));
        if (hit.every(Boolean)) { hit.forEach(o => { o.i = Object.assign({}, o.i, { also: (o.i.also || []).concat({ page: i.page, date: i.date, title: i.title }) }); }); return; }
      }
      const o = out.find(x => Core.same(x.i, i, true)) || out.find(x => Core.same(x.i, i));
      if (!o) return out.push({ i, n });
      const names = (o.i.names || []).concat(i.college || []); o.i = Core.join(o.i, i); if (i.college) o.i.names = names;
    });
    return out.sort((x, y) => x.n - y.n).map(x => x.i);
  },
  // "Also in Timeline and Goals (21 Jan)"
  alsoText(i, fmt) {
    const seen = [...new Set((i.also || []).map(x => (SECTION[x.page] || 'another section') + (x.date !== i.date ? ` (${fmt(x.date)})` : '')))];
    return seen.length ? 'Also in ' + (seen.length > 1 ? seen.slice(0, -1).join(', ') + ' and ' + seen[seen.length - 1] : seen[0]) : '';
  },
  // What each day shows. Anything longer than a day is on its first and last day only.
  byDate(items) {
    const map = {}, put = (d, i) => (map[d] = map[d] || []).push(i);
    (items || []).forEach(i => {
      if (last(i) === i.date) return put(i.date, i);
      put(i.date, Object.assign({}, i, { name: i.title, title: i.title + ' starts', edge: 'start' }));
      put(i.endDate, Object.assign({}, i, { name: i.title, title: i.title + ' ends', edge: 'end', time: '' }));
    });
    Object.values(map).forEach(l => l.sort((a, b) => !!a.done - !!b.done || (a.pri || 0) - (b.pri || 0) || (a.time || '').localeCompare(b.time || '')));
    return map;
  },
};
window.CalCore = Core;
})();
