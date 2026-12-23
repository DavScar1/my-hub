// Other achievements: things you're proud of that don't belong in Honours. Kept in DB.wins.
(function () {
const FIRST = /^(1st|first|winner|won|champions?|gold|world record|best|most)\b/i, SECOND = /^(second|silver|runner.?up)\b/i, THIRD = /^(third|bronze)\b/i;

// The parts that only read data, kept apart so they can be tested.
const Core = {
  // Where you came, as a number: "3rd", "#3", "No. 3" and "3 of 400" are all 3. "Top 10" and "Top 1%" aren't a place.
  rank(place) {
    const s = String(place || '').trim(), m = s.match(/^(?:#|no\.?\s*)?(\d[\d,]*)\s*(?:st|nd|rd|th)?(?:\s*(?:\/|of|out of)\s*[\d,]+.*|\s+place|\s+in\b.*)?$/i);
    return m ? parseInt(m[1].replace(/,/g, '')) || null : FIRST.test(s) ? 1 : SECOND.test(s) ? 2 : THIRD.test(s) ? 3 : null;
  },
  metal: w => ({ 1: 'gold', 2: 'silver', 3: 'bronze' })[Core.rank(w.place)] || 'plain',
  // Best place first, then the ones without a place, newest first when they're level.
  sorted: db => (db.wins || []).slice().sort((a, b) => (Core.rank(a.place) || 1e9) - (Core.rank(b.place) || 1e9) || (b.added || 0) - (a.added || 0)),
  // How many side by side, so a row is never left looking half empty.
  across: n => n === 3 || n > 4 ? 3 : 2,
};
window.WinCore = Core;
if (/tests\.html/.test(location.pathname)) return;

const root = () => document.getElementById('wn-root');
const esc = s => escapeHtml(String(s == null ? '' : s));
const icon = n => `<svg class="ic" aria-hidden="true"><use href="#i-${n}"/></svg>`;

// A laurel wreath, drawn here leaf by leaf.
const WREATH = (() => {
  let o = ''; [1, -1].forEach(side => { for (let k = 0; k < 9; k++) { const t = (16 + k * 16.5) * Math.PI / 180, x = side * 78 * Math.sin(t), y = 78 * Math.cos(t), a = Math.atan2(-Math.sin(t), side * Math.cos(t)) * 180 / Math.PI, r = 15 - k * .55;
    [[-1, 32], [1, 30]].forEach(([d, tilt]) => { o += `<ellipse cx="${r * .82}" rx="${r.toFixed(1)}" ry="${(r * .36).toFixed(1)}" transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${(a + d * tilt).toFixed(1)})"/>`; }); }
    o += `<path d="M${side * 6} 82Q${side * 84} 72 ${side * 78} -4T${side * 38} -72" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/>`; });
  return `<svg class="wn-wreath" viewBox="-104 -104 208 208" fill="currentColor" aria-hidden="true" focusable="false">${o}</svg>`;
})();
const medal = w => { const p = String(w.place || '').trim(); return `<span class="wn-medal">${WREATH}<span class="${p.length > 9 ? 'xs' : p.length > 5 ? 'sm' : p.length > 3 ? 'md' : ''}">${p ? esc(p) : icon('trophy')}</span></span>`; };
const card = (w, big) => `<li class="wn-card ${Core.metal(w)}${big ? ' big' : ''}"><button type="button" data-win="${esc(w.id)}">${medal(w)}<span class="wn-t"><b>${esc(w.title)}</b>${w.event || w.when ? `<small>${esc([w.event, w.when].filter(Boolean).join(', '))}</small>` : ''}${w.notes ? `<em>${esc(w.notes)}</em>` : ''}</span></button>${w.link ? `<a href="${esc(/^https?:\/\//i.test(w.link) ? w.link : 'https://' + w.link)}" target="_blank" rel="noopener" aria-label="See the proof for ${esc(w.title)}">${icon('link')}Proof</a>` : ''}</li>`;

function renderWins() {
  if (!root()) return; const l = Core.sorted(DB), rest = l.slice(1);
  root().innerHTML = `<div class="page-header wn-head"><div><h2>Other achievements</h2><p>Things you're proud of that don't fit anywhere else</p></div><button type="button" class="btn btn-primary" data-win="">Add an achievement</button></div>
    ${l.length ? `<ul class="wn-list">${card(l[0], true)}</ul>${rest.length ? `<ul class="wn-list" style="--n:${Core.across(rest.length)}">${rest.map(w => card(w)).join('')}</ul>` : ''}` : `<div class="wn-empty plain">${medal({})}<p>A tournament you placed in, a record, a score nobody believed. Your best one goes at the top.</p></div>`}`;
}
function edit(id) {
  const F = HubForm, w = (DB.wins || []).find(x => x.id === id) || { id: uid(), added: Date.now() }, isNew = !id;
  F.open(isNew ? 'Add an achievement' : 'Edit achievement', [
    { k: 'title', l: 'What did you do?', html: F.inp('title', w.title, 'text', 'maxlength="120" placeholder="e.g. Reached the regional final"') },
    { row: [{ k: 'place', l: 'Where you came', html: F.inp('place', w.place, 'text', 'maxlength="16" placeholder="e.g. 2nd, or Top 10"') }, { k: 'event', l: 'Game, sport or event', html: F.inp('event', w.event, 'text', 'maxlength="60" placeholder="e.g. Chess"') }] },
    { row: [{ k: 'when', l: 'When', html: F.inp('when', w.when, 'text', 'maxlength="30" placeholder="e.g. Summer 2024"') }, { k: 'link', l: 'Proof', html: F.inp('link', w.link, 'url', 'placeholder="A link to a clip, photo or leaderboard"') }] },
    { k: 'notes', l: 'The story', html: `<textarea id="xp-f-notes" rows="3" placeholder="How many people entered, who you played with, what it took">${esc(w.notes || '')}</textarea>` },
  ], () => {
    if (!F.need('title', 'Say what you did')) return false;
    ['title', 'place', 'event', 'when', 'link', 'notes'].forEach(k => { w[k] = F.val(k).trim(); }); if (isNew) (DB.wins = DB.wins || []).push(w);
  }, isNew ? null : () => { const i = DB.wins.indexOf(w); DB.wins.splice(i, 1); showToast(`${w.title} deleted`, [['Undo', () => { DB.wins.splice(i, 0, w); save(); renderWins(); }]]); },
  () => { renderWins(); const b = root().querySelector(`[data-win="${CSS.escape(w.id)}"]`) || root().querySelector('[data-win=""]'); if (b) b.focus(); });
}
if (root()) root().addEventListener('click', e => { const b = e.target.closest('[data-win]'); if (b) edit(b.dataset.win); });
Object.assign(window, { renderWins });
})();
