// Business calculations for My Hub, kept free of any page code so tests.html can check them.
// Everything here is a pure function of the data passed in. Dates are 'YYYY-MM-DD' strings.
// This file holds no business data: settings and records live in your logged-in Firestore document.
(function (root) {
'use strict';

// ---------- money ----------
// Euros (number or text) -> whole cents. toFixed first so 1.005 becomes 101, not 100 (1.005*100 = 100.49999…).
function toCents(v) {
  const n = Number(v);
  if (!isFinite(n)) return 0;
  return Math.round(Number((n * 100).toFixed(6)));
}
function fromCents(c) { return (Number(c) || 0) / 100; }

// ---------- business periods ----------
const DEFAULT_SETTINGS = () => ({
  partnership: { start: '2026-02-01', end: '2026-09-26', partner: '', mySharePct: 50 },
  soleTraderStart: '2026-09-27',
});

// Fills in anything missing from saved settings, without touching what's there.
function withDefaults(saved) {
  const d = DEFAULT_SETTINGS(), s = saved || {};
  const out = Object.assign({}, d, s);
  out.partnership = Object.assign({}, d.partnership, s.partnership || {});
  return out;
}

// Which period a date falls in:
//  'partnership' (start..end inclusive), 'sole' (on/after the sole trader start),
//  'before' (before the partnership), 'gap' (after the partnership but before sole trading), 'none' (no date).
function periodOf(date, settings) {
  if (!date) return 'none';
  const st = withDefaults(settings), p = st.partnership;
  if (p.start && date < p.start) return 'before';
  if (p.start && p.end && date >= p.start && date <= p.end) return 'partnership';
  if (st.soleTraderStart && date >= st.soleTraderStart) return 'sole';
  return 'gap';
}

// Your share of profit (0..1) for a sale on this date.
function myShareFor(date, settings) {
  const st = withDefaults(settings);
  if (periodOf(date, st) === 'partnership') return clampPct(st.partnership.mySharePct) / 100;
  return 1;
}
function clampPct(v) { const n = Number(v); return isFinite(n) ? Math.min(100, Math.max(0, n)) : 50; }

function addDays(date, n) {
  const d = new Date(date + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// Problems with the periods themselves. Each: { level: 'error'|'warn', msg }.
function checkPeriods(settings) {
  const st = withDefaults(settings), p = st.partnership, out = [];
  if (!p.start || !p.end) out.push({ level: 'error', msg: 'Set both the partnership start and end dates.' });
  if (p.start && p.end && p.end < p.start) out.push({ level: 'error', msg: 'The partnership ends before it starts.' });
  if (!st.soleTraderStart) out.push({ level: 'error', msg: 'Set your sole trader start date.' });
  const pct = Number(p.mySharePct);
  if (!(pct >= 0 && pct <= 100)) out.push({ level: 'error', msg: 'Your profit share must be between 0% and 100%.' });
  if (p.end && st.soleTraderStart) {
    if (st.soleTraderStart <= p.end) out.push({ level: 'error', msg: 'The sole trader start overlaps the partnership. It should be the day after the partnership ends or later.' });
    else if (st.soleTraderStart > addDays(p.end, 1)) out.push({ level: 'warn', msg: `There's a gap between the partnership ending and sole trading starting (${addDays(p.end, 1)} to ${addDays(st.soleTraderStart, -1)}). Sales in that gap count as 100% yours.` });
  }
  return out;
}

// Sales whose stored profit share doesn't match the share their date's period gives.
// Sales you've marked "keep as is" (shareReviewed) are left out.
function shareMismatches(sales, settings) {
  const st = withDefaults(settings);
  return (sales || []).filter(s => {
    if (s.shareReviewed) return false;
    const stored = s.profitShare != null ? Number(s.profitShare) : 1;
    return Math.abs(stored - myShareFor(s.date, st)) > 1e-9;
  });
}

const BzCalc = { toCents, fromCents, DEFAULT_SETTINGS, withDefaults, periodOf, myShareFor, checkPeriods, shareMismatches, addDays };
root.BzCalc = BzCalc;
if (typeof module !== 'undefined' && module.exports) module.exports = BzCalc;
})(typeof window !== 'undefined' ? window : globalThis);
