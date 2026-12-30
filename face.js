// Face: a 3D head you can turn, with what you're doing for each part of it. Everything shown comes from your
// routine, products and check-ins. The head is sculpted here in code: no model, photo or library is loaded.
(function () {
const PARTS = [
  { id: 'hair', name: 'Hair', tag: 'hair', at: [.34, .98, .22], side: 1, view: [.5, .26, 1.22, .34] },
  { id: 'eyes', name: 'Eye area', tag: 'eyes', at: [-.34, .06, .70], side: -1, view: [.22, .02, 1.8, -.07] },
  { id: 'bones', name: 'Bones', tag: 'face', at: [.50, -.52, .14], side: 1, view: [-.62, .04, 1.08, -.08], note: 'Cardio and training change the fat and muscle over the bone, not the bone itself.' },
  { id: 'skin', name: 'Skin', tag: 'skin', at: [-.42, -.36, .50], side: -1, view: [.34, .02, 1.22, -.1] },
];

// ---------- the sculpture: smooth shapes blended together, then turned into a mesh ----------
const { sqrt, abs, max, min, sin, cos, atan2, exp } = Math, hyp = (a, b, c) => sqrt(a * a + b * b + (c === undefined ? 0 : c * c)); // Math.hypot is many times slower
const ell = (x, y, z, a, b, c) => { const k0 = hyp(x / a, y / b, z / c), k1 = hyp(x / (a * a), y / (b * b), z / (c * c)); return k1 < 1e-9 ? -min(a, b, c) : k0 * (k0 - 1) / k1; };
const cap = (x, y, z, ax, ay, az, bx, by, bz, r1, r2) => { const X = x - ax, Y = y - ay, Z = z - az, bX = bx - ax, bY = by - ay, bZ = bz - az, t = max(0, min(1, (X * bX + Y * bY + Z * bZ) / (bX * bX + bY * bY + bZ * bZ))); return hyp(X - bX * t, Y - bY * t, Z - bZ * t) - (r1 + ((r2 === undefined ? r1 : r2) - r1) * t); };
const add = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * .25; };
const sub = (a, b, k) => { const h = max(k - abs(-b - a), 0) / k; return max(a, -b) + h * h * k * .25; };
const step = (a, b, x) => { const t = max(0, min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const EYE = [.248, .015, .575], ER = .128;

// The face you see. `o` is your own settings.
function skinSdf(X, y, z, o) {
  const x = abs(X) / o.wide;
  let d = ell(x, y - .34, z + .13, .685, .715, .855);
  d = add(d, ell(x, y + .20, z - .20, .545, .74, .545), .22);
  d = add(d, cap(x, y, z, .440, -.50, -.02, .11, -.865, .47, .108 + o.jaw * .5, .115), .22);
  d = add(d, ell(x - .33, y + .33, z - .24, .17, .27, .26), .16);
  d = add(d, ell(x, y + .885, z - .535, .165, .115, .125), .13);
  d = add(d, ell(x, y + .50, z - .50, .27, .26, .255), .14);
  d = add(d, ell(x - .385, y + .16, z - .43, .150, .105, .165), .19);
  d = add(d, cap(x, y, z, .07, .185, .725, .40, .215, .555, .062, .05), .13);
  d = sub(d, ell(x - .63, y - .15, z - .50, .10, .16, .15), .18);
  d = sub(d, ell(x - .245, y - .005, z - .765, .155, .088, .115), .11);
  d = sub(d, ell(x - .34, y + .42, z - .74, .08, .13, .08), .18);
  // eyelids around the eye, with the almond opening cut out
  const ex = x - EYE[0], ey = y - EYE[1], ez = z - EYE[2]; d = add(d, hyp(ex, ey, ez) - (ER + .026), .045);
  d = add(d, cap(x, y, z, .155, .075, .665, .345, .070, .635, .020, .016), .04);
  d = sub(d, ell(ex - .002, ey + .010 + ex * .06, ez - .13, .112, .038 + max(0, -ex - .02) * .06, .155), .020);
  // nose
  let n = cap(x, y, z, 0, .13, .705, 0, -.245, .885, .050, .066); n = add(n, ell(x, y + .285, z - .905, .078, .066, .075), .06); n = add(n, ell(x - .083, y + .318, z - .805, .052, .050, .075), .05);
  d = add(d, n, .085); d = sub(d, ell(x - .045, y + .372, z - .855, .026, .020, .042), .022);
  // lips
  d = add(d, cap(x, y, z, .040, -.520, .762, .165, -.560, .672, .032, .014), .045); d = add(d, cap(x, y, z, 0, -.618, .752, .125, -.598, .690, .045, .018), .045);
  d = sub(d, cap(x, y, z, 0, -.566, .826, .185, -.572, .694, .017, .010), .032); d = sub(d, ell(x, y + .715, z - .785, .13, .034, .055), .07); d = sub(d, cap(x, y, z, 0, -.41, .822, 0, -.48, .818, .016), .035);
  // ears
  const c = cos(.32), s = sin(.32), rx = (x - .715) * c + (z + .10) * s, rz = -(x - .715) * s + (z + .10) * c;
  let ear = ell(rx, y + .045 - rz * .15, rz, .046, .205, .125); ear = add(ear, ell(rx + .02, y + .215, rz - .03, .04, .06, .05), .05); ear = sub(ear, ell(rx - .040, y + .035, rz - .012, .036, .125, .068), .03); d = add(d, ear, .05);
  // neck
  let nk = cap(x, y, z, 0, -.62, -.22, 0, -1.9, -.32, .385, .43); nk = add(nk, cap(x, y, z, .38, -.42, -.24, .07, -1.55, .10, .06, .08), .12); nk = add(nk, ell(x, y + 1.12, z - .13, .05, .10, .06), .14); nk = add(nk, ell(x, y + 1.86, z + .24, 1.05, .42, .40), .45);
  return add(d, nk, .13);
}
// Where hair grows: high at the forehead, down past the ears, low at the back.
const hairline = (x, z, st) => { const f = .665 - .10 * max(0, abs(x) - .25) * 4 * step(.1, .5, z), side = .10, back = -.42; const a = step(-.02, .34, z), b = step(-.52, -.16, z); return (f * a + side * (1 - a)) * b + back * (1 - b) - (st === 'long' ? .30 * (1 - a) : 0); };
function hairSdf(X, y, z, o) {
  const x = X / o.wide, st = o.hair; let d = ell(x, y - .34, z + .13, .685, .715, .855); const top = step(.42, .86, y), a = atan2(X - .06, z + .28), r = hyp(X - .06, z + .28);
  const grow = st === 'buzz' ? .022 : st === 'long' ? .085 + .10 * top : (.012 + .020 * step(-.3, .3, y) + .175 * top), tuft = st === 'buzz' ? 0 : (.034 * sin(a * 13 + 5 * r) + .022 * sin(a * 29 - 9 * r + 1.7) + .012 * sin(a * 53 + 14 * r)) * (.10 + 1.0 * top);
  d -= grow + tuft; if (st !== 'buzz') d = add(d, cap(X, y, z, -.34, .80, .46, .36, .90, .50, .10, .12) - tuft * .8, .16);
  const h = hairline(x, z, st) + (st === 'buzz' ? 0 : (.020 * sin(X * 27 + 1.3) + .016 * sin(X * 47 - .6) + .010 * sin(X * 83)) * step(.2, .5, z)); return max(d, (h - y) * .8);
}
function browSdf(X, y, z, o) { const x = abs(X) / o.wide; let d = cap(x, y, z, .090, .186, .775, .245, .222, .735, .024, .022); d = add(d, cap(x, y, z, .245, .222, .735, .420, .176, .585, .022, .008), .02); return max(d, -skinSdf(X, y, z, o) - .014) - .003; }
function skullSdf(X, y, z, o) {
  const x = abs(X) / o.wide;
  let d = ell(x, y - .34, z + .13, .625, .655, .795); d = add(d, ell(x, y - .10, z - .34, .43, .34, .30), .16); d = add(d, ell(x, y + .33, z - .50, .235, .24, .20), .10);
  d = add(d, cap(x, y, z, .07, .165, .68, .43, .185, .50, .045, .045), .06);
  let ck = cap(x, y, z, .33, -.17, .555, .50, -.10, .36, .070, .045); ck = add(ck, cap(x, y, z, .50, -.10, .36, .605, -.03, -.04, .036, .030), .04); ck = add(ck, cap(x, y, z, .46, -.10, .42, .445, .16, .47, .036), .05); d = add(d, ck, .05);
  d = sub(d, ell(x - .245, y + .005, z - .66, .150, .128, .24), .035); d = sub(d, ell(x - .015, y + .235, z - .76, .068 - max(0, y + .20) * .22, .115, .20), .03); d = sub(d, ell(x - .47, y + .30, z - .30, .14, .19, .30), .06);
  // jaw, with the bone running up in front of the ear
  let j = cap(x, y, z, .450, -.51, -.02, .10, -.85, .475, .080 + o.jaw * .5, .082); j = add(j, cap(x, y, z, .450, -.44, .04, .150, -.755, .50, .050, .060), .06); j = add(j, cap(x, y, z, .452, -.48, -.05, .520, -.08, -.03, .062, .036), .05); j = add(j, cap(x, y, z, .452, -.44, .06, .500, -.09, .13, .050, .026), .09); j = add(j, ell(x, y + .865, z - .52, .14, .085, .085), .08); j = add(j, cap(x, y, z, 0, -.735, .60, .25, -.70, .43, .050, .045), .06);
  d = min(d, j);
  // two rows of teeth on an arc
  const ta = atan2(x, z - .36), tr = hyp(x, z - .36), g = .010 * abs(sin(ta * 11)) ** 6, row = (cy, R) => max(abs(tr - R) - .030 + g, abs(y - cy) - .052, ta - 1.25) - .012; d = min(d, row(-.530, .285), row(-.655, .270));
  return d;
}

// Surface nets: one point in every cell the surface passes through.
function mesh(sdf, o, b, h) {
  const n = b.map(([lo, hi]) => Math.ceil((hi - lo) / h) + 1), [nx, ny, nz] = n, ny1 = nx * ny, V = new Float32Array(nx * ny * nz), id = (i, j, k) => i + nx * (j + ny * k), B = 4, live = [];
  const x0 = -(nx - 1) / 2 * h, y0 = b[1][0], z0 = b[2][0], half = sdf === hairSdf ? 0 : (nx - 1) >> 1;
  // look coarsely first and only work out the detail near the surface. Hair is the only part that isn't the same on both sides
  for (let k = 0; k < nz; k += B) for (let j = 0; j < ny; j += B) for (let i = half - half % B; i < nx; i += B) {
    const c = sdf(x0 + (i + 1.5) * h, y0 + (j + 1.5) * h, z0 + (k + 1.5) * h, o), far = abs(c) > h * B * 1.7;
    for (let c3 = k, k1 = min(k + B, nz); c3 < k1; c3++) for (let c2 = j, j1 = min(j + B, ny); c2 < j1; c2++) for (let c1 = i, i1 = min(i + B, nx); c1 < i1; c1++) { const v = far ? c : sdf(x0 + c1 * h, y0 + c2 * h, z0 + c3 * h, o); V[id(c1, c2, c3)] = v; if (half) V[id(nx - 1 - c1, c2, c3)] = v; }
  }
  const at = new Int32Array(nx * ny * nz).fill(-1), pos = [], idx = [], ea = [0, 2, 4, 6, 0, 1, 4, 5, 0, 1, 2, 3], eb = [1, 3, 5, 7, 2, 3, 6, 7, 4, 5, 6, 7], v = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0, a = id(0, j, k); i < nx - 1; i++, a++) {
    const s = V[a] < 0; if (V[a + 1] < 0 === s && V[a + nx] < 0 === s && V[a + nx + 1] < 0 === s && V[a + ny1] < 0 === s && V[a + ny1 + 1] < 0 === s && V[a + ny1 + nx] < 0 === s && V[a + ny1 + nx + 1] < 0 === s) continue;
    v[0] = V[a]; v[1] = V[a + 1]; v[2] = V[a + nx]; v[3] = V[a + nx + 1]; v[4] = V[a + ny1]; v[5] = V[a + ny1 + 1]; v[6] = V[a + ny1 + nx]; v[7] = V[a + ny1 + nx + 1]; let sx = 0, sy = 0, sz = 0, c = 0;
    for (let q = 0; q < 12; q++) { const p = ea[q], r = eb[q]; if (v[p] < 0 === v[r] < 0) continue; const u = v[p] / (v[p] - v[r]); sx += (p & 1) + ((r & 1) - (p & 1)) * u; sy += (p >> 1 & 1) + ((r >> 1 & 1) - (p >> 1 & 1)) * u; sz += (p >> 2) + ((r >> 2) - (p >> 2)) * u; c++; }
    at[a] = pos.length / 3; pos.push(x0 + (i + sx / c) * h, y0 + (j + sy / c) * h, z0 + (k + sz / c) * h); live.push(i, j, k);
  }
  const quad = (a, b2, c, d, flip) => { if (a < 0 || b2 < 0 || c < 0 || d < 0) return; flip ? idx.push(a, c, b2, a, d, c) : idx.push(a, b2, c, a, c, d); };
  for (let q = 0; q < live.length; q += 3) { // an edge that crosses the surface starts at a corner of a cell the surface passes through
    const i = live[q], j = live[q + 1], k = live[q + 2]; if (!i || !j || !k) continue; const a = id(i, j, k), s = V[a] < 0;
    if (s !== V[a + 1] < 0) quad(at[a - nx - ny1], at[a - ny1], at[a], at[a - nx], !s);
    if (s !== V[a + nx] < 0) quad(at[a - 1 - ny1], at[a - 1], at[a], at[a - ny1], !s);
    if (s !== V[a + ny1] < 0) quad(at[a - 1 - nx], at[a - nx], at[a], at[a - 1], !s);
  }
  // 9 numbers a point: place, direction, how open it is to the light, and how much it belongs to the eyes or bones
  const N = pos.length / 3, out = new Float32Array(N * 9), E = .006, bump = (x, y, z, cx, cy, cz, a, b3, c) => exp(-(((x - cx) / a) ** 2 + ((y - cy) / b3) ** 2 + ((z - cz) / c) ** 2));
  for (let q = 0; q < N; q++) {
    const x = pos[q * 3], y = pos[q * 3 + 1], z = pos[q * 3 + 2], d = sdf(x, y, z, o); let gx = sdf(x + E, y, z, o) - d, gy = sdf(x, y + E, z, o) - d, gz = sdf(x, y, z + E, o) - d; const l = hyp(gx, gy, gz) || 1; gx /= l; gy /= l; gz /= l;
    const open = max(0, min(1, .5 * sdf(x + gx * .06, y + gy * .06, z + gz * .06, o) / .06 + .5 * sdf(x + gx * .18, y + gy * .18, z + gz * .18, o) / .18)), ax = abs(x) / o.wide;
    out.set([x, y, z, gx, gy, gz, open, min(1, 1.25 * bump(ax, y, z, .25, .045, .68, .225, .155, .35)), 0], q * 9);
  }
  return { data: out, index: new Uint32Array(idx), count: idx.length };
}
function ball(o) { // the eyes
  const d = [], ix = []; [-1, 1].forEach(s => { const base = d.length / 9; for (let i = 0; i <= 28; i++) for (let j = 0; j <= 28; j++) { const u = i / 28 * Math.PI, v = j / 28 * 2 * Math.PI, nx = sin(u) * cos(v), ny = sin(u) * sin(v), nz = cos(u); d.push(s * EYE[0] * o.wide + nx * ER, EYE[1] + ny * ER, EYE[2] + nz * ER, nx, ny, nz, 1, 1, 0); if (i < 28 && j < 28) { const a = base + i * 29 + j; ix.push(a, a + 29, a + 1, a + 1, a + 29, a + 30); } } });
  return { data: new Float32Array(d), index: new Uint32Array(ix), count: ix.length };
}
const BOX = { skin: [[-1.02, 1.02], [-1.62, 1.16], [-1.10, 1.06]], hair: [[-.96, .96], [-.86, 1.40], [-1.22, 1.02]], brow: [[-.50, .50], [.08, .32], [.48, .88]], skull: [[-.74, .74], [-1.02, 1.08], [-1.0, .92]] };
const own = f => ({ hair: (f || {}).hair || 'short', wide: { slim: .955, wide: 1.045 }[(f || {}).shape] || 1, jaw: { soft: .06, sharp: -.05 }[(f || {}).jaw] || 0 });
function build(f, h) { const o = own(f); return { skin: mesh(skinSdf, o, BOX.skin, h), hair: mesh(hairSdf, o, BOX.hair, h), brow: mesh(browSdf, o, BOX.brow, h * .5), skull: mesh(skullSdf, o, BOX.skull, h), eye: ball(o) }; }

// ---------- what you're doing, read from the rest of Looksmaxxing ----------
const Core = {
  PARTS, build, own,
  part: id => PARTS.find(p => p.id === id),
  // Your routine for a part on one day, and what's done.
  items(looks, part, day) {
    const dow = new Date(day + 'T12:00:00').getDay(), log = (looks.log || {})[day] || {};
    return (looks.items || []).filter(i => (i.improves || []).includes(part.tag) && (i.created || '') <= day && (!i.removed || day < i.removed)).map(i => ({ id: i.id, name: i.name, detail: i.detail || '', slot: i.slot, days: i.days || [], today: !(i.days || []).length || i.days.includes(dow), done: !!log[i.id] }));
  },
  score(looks, part, day) { const l = Core.items(looks, part, day).filter(i => i.today); return { done: l.filter(i => i.done).length, total: l.length }; },
  // Which part a product is for. Nootropics aren't for your face, so they're left out.
  productPart(p, group) { return group === 'hair' ? 'hair' : group === 'noot' ? '' : /\beye|lash|brow|mascara|lumify/i.test((p.name || '') + ' ' + (p.cat || '')) ? 'eyes' : 'skin'; },
};
// Sculpting takes a second or two, so it runs in the background, in a copy of this file.
if (typeof window === 'undefined') { onmessage = e => { const m = build(e.data.f, e.data.h); postMessage({ key: e.data.key, m }, Object.values(m).flatMap(x => [x.data.buffer, x.index.buffer])); }; return; }
window.FaceCore = Core;
if (/tests\.html/.test(location.pathname)) return;

// ---------- drawing ----------
const VS = `#version 300 es
layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=2) in vec3 w; uniform mat4 M, P; out vec3 vp, vn, vv, vw;
void main(){ vec4 q = M * vec4(p, 1.); vp = p; vn = mat3(M) * n; vv = q.xyz; vw = w; gl_Position = P * q; }`;
const FS = `#version 300 es
precision highp float; in vec3 vp, vn, vv, vw; out vec4 c;
uniform int kind, sel; uniform float amt, ghost, scan, pick; uniform vec3 acc, bg, hairC, iris; uniform float wide;
float line(float v, float w){ float f = abs(fract(v - .5) - .5) / fwidth(v); return 1. - smoothstep(w - .5, w + .5, f); }
void main(){
  vec3 N = normalize(vn), E = normalize(-vv); if (dot(N, E) < 0.) N = -N; float ndv = max(dot(N, E), 0.), open = clamp(vw.x, 0., 1.);
  float eyes = kind == 0 ? vw.y : kind == 1 ? 0. : 1.;
  if (pick > .5) { c = vec4(kind == 1 ? .2 : kind == 3 ? .6 : eyes > .45 ? .4 : .8, 0., 0., 1.); return; }
  vec3 L = normalize(vec3(-.55, .62, .72)), L2 = normalize(vec3(.9, .05, .25)); float k = max(dot(N, L), 0.), f = max(dot(N, L2), 0.), rim = pow(1. - ndv, 3.2), spec = pow(max(dot(reflect(-L, N), E), 0.), 28.);
  vec3 base = vec3(.70, .755, .78); float gloss = .10;
  if (kind == 1 || kind == 4) { vec2 q = vp.xz - vec2(.06, -.28); float a = atan(q.x, q.y), r = length(q), s = .5 + .5 * sin(a * 150. + 9. * sin(r * 7. + a * 3.)), s2 = .5 + .5 * sin(a * 61. - r * 21.); base = hairC * (.55 + .5 * s * s2 + .25 * s2); gloss = .30 * s; }
  if (kind == 2) { vec3 d = normalize(vp - vec3(sign(vp.x) * .248 * wide, .015, .575)); float r = acos(clamp(dot(d, normalize(vec3(0., -.01, 1.))), -1., 1.)); base = mix(vec3(.86, .89, .90), vec3(.05), smoothstep(.46, .43, r)); if (r < .43) { float t = atan(d.x, d.y); base = iris * (.55 + .55 * smoothstep(.18, .40, r) + .12 * sin(t * 40.)); base = mix(base, vec3(.02, .03, .035), smoothstep(.195, .175, r)); } gloss = 1.4; }
  if (kind == 3) base = vec3(.86, .88, .86);
  float ao = kind == 2 ? 1. : mix(.30, 1., open);
  vec3 col = base * (.17 + .84 * k + .24 * f) * ao + gloss * spec * ao + vec3(.62, .80, .84) * rim * (kind == 1 ? .16 : .42) * ao;
  float ln = kind == 0 ? line(vp.y * 24., .7) * smoothstep(.10, .45, ndv) : 0.; col *= 1. - .13 * ln;
  // the part you picked is lit; the rest steps back
  float on = sel == 1 ? (kind == 1 ? 1. : 0.) : sel == 2 ? (kind == 4 ? 1. : kind == 2 ? .0 : eyes) : sel == 3 ? (kind == 3 ? 1. : 0.) : sel == 4 ? (kind == 0 ? 1. : 0.) : 0.;
  float quiet = (sel == 2 || sel == 4) && kind == 2 ? 0. : 1.;
  col *= 1. - amt * .72 * (1. - on) * quiet * (sel == 3 ? 0. : 1.); col = mix(col, col * mix(vec3(1.), acc, .30) * 1.16 + acc * (rim * (kind == 1 ? .20 : .55) + ln * .16) * ao, on * amt);
  // a line of light passes down the head once, when you open or change part
  float sc = exp(-pow((vp.y - scan) * 26., 2.)); col += acc * sc * .75;
  float fade = smoothstep(-1.52, -1.02, vp.y); col = mix(bg, col, fade);
  if (ghost > 0. && kind != 3) { float g = pow(1. - ndv, 1.7); float a = mix(1., clamp(.05 + .55 * g + sc * .3, 0., 1.) * fade, ghost); if (kind == 1) a *= 1. - ghost; if (kind == 0) a += ghost * .10 * line(vp.y * 30., .5) * fade; c = vec4(mix(col, acc * .85, ghost * .5) * a, a); return; }
  c = vec4(col, 1.);
}`;
const G = { cv: null, gl: null, ok: true, m: null, key: '', cam: [.38, .06, 1, -.12], to: [.38, .06, 1, -.12], amt: 0, amtTo: 0, ghost: 0, sel: 0, scan: 9, t: 0, raf: 0, spin: 0, drag: null, idle: 0 };
const still = matchMedia('(prefers-reduced-motion:reduce)'), HAIR = { black: [.13, .14, .16], brown: [.33, .22, .15], light: [.52, .37, .24], blond: [.80, .66, .42], red: [.58, .27, .14] }, IRIS = { brown: [.42, .25, .13], blue: [.30, .52, .72], green: [.33, .52, .36], hazel: [.50, .40, .20], grey: [.52, .58, .62] };
const BG = [.043, .063, .071], ACC = [.60, .93, .74];
function start() {
  const cv = G.cv = document.createElement('canvas'); cv.className = 'fx-cv'; cv.setAttribute('aria-hidden', 'true'); const gl = G.gl = cv.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'low-power' }); if (!gl) { G.ok = false; return; }
  const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) { console.error('Face shader', gl.getShaderInfoLog(x)); G.ok = false; } return x; };
  const p = G.p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(p); if (!G.ok) return; gl.useProgram(p);
  G.u = Object.fromEntries(['M', 'P', 'kind', 'sel', 'amt', 'ghost', 'scan', 'pick', 'acc', 'bg', 'hairC', 'iris', 'wide'].map(k => [k, gl.getUniformLocation(p, k)])); gl.enable(gl.DEPTH_TEST); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  cv.addEventListener('webglcontextlost', e => { e.preventDefault(); G.m = null; G.key = ''; }); cv.addEventListener('webglcontextrestored', () => { G.cv.remove(); G.cv = null; if (window.renderFace) renderFace(); });
}
let worker = null;
function load(f) {
  const key = JSON.stringify([(f || {}).hair, (f || {}).shape, (f || {}).jaw]); if (key === G.key) return; G.key = key; const h = innerWidth < 700 ? .025 : .020, src = (document.querySelector('script[src^="face.js"]') || {}).src;
  try {
    worker = worker || new Worker(src); worker.onmessage = e => { if (e.data.key === G.key) upload(e.data.m); }; worker.onerror = () => { worker = null; upload(build(f, .03)); }; worker.postMessage({ key, f, h });
  } catch (e) { setTimeout(() => upload(build(f, .03)), 30); }
}
function upload(b) {
  const gl = G.gl; if (G.m) Object.values(G.m).forEach(x => { gl.deleteVertexArray(x.v); x.b.forEach(q => gl.deleteBuffer(q)); });
  G.m = Object.fromEntries(Object.entries(b).map(([k, x]) => { const v = gl.createVertexArray(), a = gl.createBuffer(), i = gl.createBuffer(); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, a); gl.bufferData(gl.ARRAY_BUFFER, x.data, gl.STATIC_DRAW); [0, 1, 2].forEach(q => { gl.enableVertexAttribArray(q); gl.vertexAttribPointer(q, 3, gl.FLOAT, false, 36, q * 12); }); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, i); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, x.index, gl.STATIC_DRAW); return [k, { v, b: [a, i], n: x.count }]; }));
  const root = $('fx-root'); if (root) root.classList.add('ready'); sweep(); go();
}
function mats() {
  const [yaw, pitch, zoom, cy] = G.cam, y = yaw + G.spin, a = cos(y), b = sin(y), c = cos(pitch), d = sin(pitch), D = (innerWidth > 820 ? 8.1 : 7.5) / zoom, w = G.cv.width / G.cv.height, f = 1 / Math.tan(.21 * max(1, .92 / w));
  // turn, tilt, then step back
  const M = [a, d * b, -c * b, 0, 0, c, d, 0, b, -d * a, c * a, 0, 0, -c * cy, -d * cy - D, 1]; return { M, P: [f / w, 0, 0, 0, 0, f, 0, 0, 0, 0, -1.2, -1, 0, 0, -2.2, 0] };
}
function draw(pick) {
  const gl = G.gl, u = G.u, { M, P } = mats(), face = (DB.looks || {}).face || {}, put = (k, kind) => { const x = G.m[k]; gl.uniform1i(u.kind, kind); gl.bindVertexArray(x.v); gl.drawElements(gl.TRIANGLES, x.n, gl.UNSIGNED_INT, 0); };
  gl.viewport(0, 0, G.cv.width, G.cv.height); gl.clearColor(...(pick ? [0, 0, 0] : BG), 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.uniformMatrix4fv(u.M, false, M); gl.uniformMatrix4fv(u.P, false, P); gl.uniform1i(u.sel, G.sel); gl.uniform1f(u.amt, G.amt); gl.uniform1f(u.scan, G.scan); gl.uniform1f(u.pick, pick ? 1 : 0); gl.uniform3fv(u.acc, ACC); gl.uniform3fv(u.bg, BG); gl.uniform3fv(u.hairC, HAIR[face.hairColour] || HAIR.brown); gl.uniform3fv(u.iris, IRIS[face.eyes] || IRIS.brown); gl.uniform1f(u.wide, own(face).wide);
  const gh = pick ? 0 : G.ghost; gl.uniform1f(u.ghost, 0); gl.disable(gl.BLEND); gl.depthMask(true); if (gh > .01) put('skull', 3); if (gh > .01) { gl.enable(gl.BLEND); gl.uniform1f(u.ghost, gh); gl.enable(gl.CULL_FACE); }
  if (gh < .6) put('eye', 2); if (gh > .01) gl.depthMask(gh < .5); put('skin', 0); put('brow', 4); put('hair', 1); gl.disable(gl.CULL_FACE); gl.depthMask(true);
}

// ---------- moving it ----------
const $ = id => document.getElementById(id), V = { part: '', days: 14 };
const sweep = () => { G.scan = still.matches ? 9 : 1.35; };
function go() { if (!G.raf && G.ok) { G.t = performance.now(); G.raf = requestAnimationFrame(tick); } }
function tick(now) {
  G.raf = 0; const cv = G.cv, box = cv && cv.parentElement; if (!cv || !cv.isConnected || !G.m || document.hidden || !box.clientWidth || !G.seen) return;
  const dt = min(.05, (now - G.t) / 1000), quick = still.matches ? 1 : 1 - exp(-dt * 5.5); G.t = now; let busy = false;
  const near = (a, b) => abs(a - b) < .0008 ? b : (busy = true, a + (b - a) * quick);
  G.cam = G.cam.map((v, i) => near(v, G.to[i])); G.amt = near(G.amt, G.amtTo); G.ghost = near(G.ghost, G.sel === 3 && G.amtTo ? 1 : 0); if (G.scan > -1.7 && G.scan < 5) { G.scan -= dt * 2.6; busy = true; }
  // it turns a little by itself while you're just looking
  const sway = !still.matches && !V.part && !G.drag; G.idle = sway ? G.idle + dt : G.idle; G.spin = near(G.spin, sway ? sin(G.idle * .45) * .32 : 0); if (sway) busy = true;
  draw(); lines(); if (busy || G.drag) G.raf = requestAnimationFrame(tick);
}
function size() { const cv = G.cv, b = cv && cv.parentElement; if (!b || !b.clientWidth) return; const d = min(devicePixelRatio || 1, 2), w = Math.round(cv.clientWidth * d), h = Math.round(cv.clientHeight * d); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } if (G.m) { draw(); lines(); } go(); }
// A thin line from each name to its place on the head.
function lines() {
  const svg = $('fx-lines'); if (!svg || !svg.clientWidth) return; const { M, P } = mats(), W = svg.clientWidth, H = svg.clientHeight, sb = svg.getBoundingClientRect();
  svg.innerHTML = PARTS.map(p => { const b = document.querySelector(`#fx-names [data-part="${p.id}"]`); if (!b || getComputedStyle(svg).display === 'none') return ''; // most parts are on both sides, so point at the one you can see that's nearest its name
    const see = [p.at, [-p.at[0], p.at[1], p.at[2]]].map(([x, y, z]) => ({ z: M[2] * x + M[10] * z + (p.id === 'hair' ? 1 : 0), q: [0, 1, 2].map(i => M[i] * x + M[4 + i] * y + M[8 + i] * z + M[12 + i]) })).filter(c => c.z > .12).sort((a, b) => (b.q[0] - a.q[0]) * p.side)[0]; if (!see) return ''; const q = see.q, X = (P[0] * q[0] / -q[2] * .5 + .5) * W, Y = (.5 - P[5] * q[1] / -q[2] * .5) * H, r = b.getBoundingClientRect(), left = p.side < 0, bx = (left ? r.right : r.left) - sb.left, by = r.top - sb.top + r.height / 2, on = V.part === p.id, dim = V.part && !on;
    // once you're close up, only the part you're on keeps its line
    if (dim || X < 0 || X > W || Y < 0 || Y > H) return ''; const mx = left ? max(bx + 14, min(X - 20, bx + 60)) : min(bx - 14, max(X + 20, bx - 60)); return `<path d="M${bx.toFixed(1)} ${by.toFixed(1)}H${mx.toFixed(1)}L${X.toFixed(1)} ${Y.toFixed(1)}"/><circle cx="${X.toFixed(1)}" cy="${Y.toFixed(1)}" r="${on ? 4 : 3}"/>`; }).join('');
}
function pick(id) {
  V.part = V.part === id ? '' : id; const p = Core.part(V.part); G.to = p ? p.view.slice() : [.38, .06, 1, -.12]; if (p) { G.sel = PARTS.indexOf(p) + 1; G.amt = 0; G.amtTo = 1; } else G.amtTo = 0; sweep(); panel(); go();
}
function pressHead(e) { const b = G.cv.getBoundingClientRect(), d = G.cv.width / b.width, gl = G.gl, px = new Uint8Array(4); if (!G.m) return; draw(true); gl.readPixels(Math.round((e.clientX - b.left) * d), G.cv.height - Math.round((e.clientY - b.top) * d), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); draw(); const k = Math.round(px[0] / 51), id = ['', 'hair', 'eyes', 'bones', 'skin'][k]; if (id && id !== V.part) pick(id); else if (!id && V.part) pick(V.part); }

// ---------- the page around it ----------
const esc = s => escapeHtml(String(s == null ? '' : s)), icon = n => `<svg class="ic" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const N = (n, one) => n + ' ' + one + (n === 1 ? '' : 's'), SLOT = { morning: 'Morning', day: 'During the day', evening: 'Evening' }, DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const shift = (ds, n) => { const d = new Date(ds + 'T12:00:00'); d.setDate(d.getDate() + n); return dateStr(d); };
function products(id) {
  return ['skincare', 'supps'].flatMap(tab => ((DB.products || {})[tab] || []).filter(p => Core.productPart(p, lkGroupOf(p, tab)) === id).map(p => ({ tab, id: p.id, name: p.name, pct: max(0, min(100, Math.round(lkProdLeft(p).pct))), warn: (LK_WARNINGS.find(([re]) => re.test(p.name)) || [])[1] || '' })));
}
function overview(day) {
  const d = lkData(), ids = new Map(); PARTS.forEach(p => Core.items(d, p, day).filter(i => i.today).forEach(i => ids.set(i.id, i.done))); const done = [...ids.values()].filter(Boolean).length;
  return `<p class="fx-big"><b>${done}</b><span>of ${ids.size} done today<br>for your face and hair</span></p><ul class="fx-rows">${PARTS.map(p => { const s = Core.score(d, p, day); return `<li><button type="button" data-part="${p.id}"><span>${p.name}</span><i aria-hidden="true"><u style="width:${s.total ? s.done / s.total * 100 : 0}%"></u></i><small>${s.total ? `${s.done} of ${s.total}` : 'Nothing yet'}</small></button></li>`; }).join('')}</ul><p class="fx-note">Press a part, or press the head. It's filled in from your routine and products.</p>`;
}
function detail(p, day) {
  const d = lkData(), all = Core.items(d, p, day), now = all.filter(i => i.today).sort((a, b) => ['morning', 'day', 'evening'].indexOf(a.slot) - ['morning', 'day', 'evening'].indexOf(b.slot)), later = all.filter(i => !i.today), s = Core.score(d, p, day), pr = products(p.id), start = _lkStart();
  const bars = [...Array(V.days)].map((_, k) => { const ds = shift(day, k - V.days + 1), x = ds < start ? { done: 0, total: 0 } : Core.score(d, p, ds), v = x.total ? x.done / x.total : 0; return `<i style="--v:${v}" title="${new Date(ds + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}, ${x.done} of ${x.total}"></i>`; }).join('');
  const week = [...Array(7)].reduce((a, _, k) => { const x = Core.score(d, p, shift(day, -k)); return [a[0] + x.done, a[1] + x.total]; }, [0, 0]), checks = p.id === 'skin' ? [...(d.checkins || [])].filter(c => c.skin).sort((a, b) => b.date.localeCompare(a.date)) : [];
  const rate = checks.length ? `<p class="fx-rate"><b>${esc(checks[0].skin)}</b><span>of 5, your own rating on ${new Date(checks[0].date + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}${checks[1] ? (checks[0].skin > checks[1].skin ? `, up from ${checks[1].skin}` : checks[0].skin < checks[1].skin ? `, down from ${checks[1].skin}` : ', same as before') : ''}</span></p>` : '';
  return `<div class="fx-ph"><h3 tabindex="-1" id="fx-h">${p.name}</h3><button type="button" class="fx-x" data-part="${p.id}">${icon('chevron-left')}All parts</button></div><p class="fx-big"><b>${s.done}</b><span>of ${s.total} done today${week[1] ? `<br>${Math.round(week[0] / week[1] * 100)}% over the last 7 days` : ''}</span></p>
    <div class="fx-days" role="img" aria-label="The last ${V.days} days">${bars}</div>
    <h4>What you're doing</h4>${now.length ? `<ul class="fx-list">${now.map(i => `<li><label><input type="checkbox" data-tick="${esc(i.id)}" ${i.done ? 'checked' : ''}><span>${esc(i.name)}<small>${esc([SLOT[i.slot], i.detail].filter(Boolean).join('. '))}</small></span></label></li>`).join('')}</ul>` : '<p class="fx-note">Nothing for today.</p>'}${later.length ? `<p class="fx-note">On other days: ${later.map(i => `${esc(i.name)} (${i.days.map(x => DOW[x]).join(', ')})`).join(', ')}</p>` : ''}${p.note ? `<p class="fx-note">${p.note}</p>` : ''}
    ${rate ? `<h4>How it's going</h4>${rate}` : ''}
    ${pr.length ? `<h4>What you use</h4><ul class="fx-prod">${pr.map(x => `<li><button type="button" data-prod="${x.tab}:${esc(x.id)}"><span>${esc(x.name)}</span><i aria-hidden="true"><u class="${x.pct <= 25 ? 'low' : ''}" style="width:${x.pct}%"></u></i><small class="${x.pct <= 25 ? 'low' : ''}">${x.pct <= 0 ? 'Empty' : `${x.pct}% left`}</small></button>${x.warn ? `<p class="fx-note warn">${esc(x.warn)}</p>` : ''}</li>`).join('')}</ul>` : ''}
    <button type="button" class="fx-add" data-new="${p.id}">Add something for ${p.id === 'eyes' ? 'your eye area' : 'your ' + p.name.toLowerCase()}</button>`;
}
function panel() {
  const el = $('fx-panel'); if (!el) return; const day = today(), d = lkData(), p = Core.part(V.part), a = document.activeElement, key = a && el.contains(a) && (a.dataset.tick ? `[data-tick="${CSS.escape(a.dataset.tick)}"]` : a.dataset.part ? '#fx-h,[data-part]' : ''), top = el.scrollTop, same = el.dataset.part === V.part;
  el.innerHTML = p ? detail(p, day) : overview(day); el.dataset.part = V.part; el.scrollTop = same ? top : 0; if (key) { const f = el.querySelector(key); if (f) f.focus({ preventScroll: true }); }
  $('fx-names').innerHTML = PARTS.map(x => { const s = Core.score(d, x, day); return `<button type="button" class="n-${x.id}" data-part="${x.id}" aria-pressed="${V.part === x.id}"><b>${x.name}</b><small>${s.total ? `${s.done} of ${s.total}` : 'Nothing yet'}</small></button>`; }).join(''); $('fx-root').classList.toggle('close', !!p); if (G.m) lines();
}
function likeness() {
  const F = HubForm, f = lkData().face || {}, sel = (k, o, d) => F.sel(k, o, f[k] || d);
  F.open('Make it more like me', [{ row: [{ k: 'hair', l: 'Hair', html: sel('hair', { buzz: 'Buzz cut', short: 'Short on the sides', long: 'Longer all over' }, 'short') }, { k: 'hairColour', l: 'Hair colour', html: sel('hairColour', { black: 'Black', brown: 'Brown', light: 'Light brown', blond: 'Blond', red: 'Red' }, 'brown') }] },
    { row: [{ k: 'shape', l: 'Face', html: sel('shape', { slim: 'Slim', medium: 'Medium', wide: 'Wide' }, 'medium') }, { k: 'jaw', l: 'Jaw', html: sel('jaw', { soft: 'Rounder', medium: 'Medium', sharp: 'Slimmer' }, 'medium') }] }, { k: 'eyes', l: 'Eye colour', html: sel('eyes', { brown: 'Brown', hazel: 'Hazel', green: 'Green', blue: 'Blue', grey: 'Grey' }, 'brown') }],
    () => { lkData().face = Object.fromEntries(['hair', 'hairColour', 'shape', 'jaw', 'eyes'].map(k => [k, F.val(k)])); }, null, () => { renderLooks(); load(lkData().face); go(); });
}
function press(e) {
  const b = e.target.closest('button'); if (!b) return; if (b.dataset.part) { const was = V.part; pick(b.dataset.part); if (b.closest('#fx-panel')) { const f = V.part ? $('fx-h') : document.querySelector(`#fx-panel [data-part="${was}"]`); if (f) f.focus({ preventScroll: true }); } else { const f = document.querySelector(`#fx-names [data-part="${b.dataset.part}"]`); if (f) f.focus({ preventScroll: true }); } }
  else if (b.dataset.prod) { const [tab, id] = b.dataset.prod.split(':'); lkProdOpen(tab, id); } else if (b.dataset.new) { const p = Core.part(b.dataset.new); lkOpenItem('', 'morning'); LK_IMP_TOUCHED = true; _lkImpButtons([p.tag]); } else if (b.id === 'fx-like') likeness();
}
function tickItem(e) { const id = e.target.dataset.tick; if (!id) return; const d = lkData(), day = today(), log = d.log[day] = d.log[day] || {}; if (e.target.checked) log[id] = true; else { delete log[id]; if (!Object.keys(log).length) delete d.log[day]; } save(); renderLooks(); }
function hands(stage) {
  stage.addEventListener('pointerdown', e => { if (e.target.closest('button') || e.button > 0) return; G.drag = { x: e.clientX, y: e.clientY, a: G.cam.slice(), moved: false, id: e.pointerId }; });
  stage.addEventListener('pointermove', e => { const g = G.drag; if (!g || e.pointerId !== g.id) return; const dx = e.clientX - g.x, dy = e.clientY - g.y; if (!g.moved && hyp(dx, dy) < 6) return; if (!g.moved) { g.moved = true; g.a[0] += G.spin; G.cam[0] += G.spin; G.spin = 0; G.idle = 0; stage.classList.add('turning'); try { stage.setPointerCapture(e.pointerId); } catch (x) {} } const s = .0085 / sqrt(G.to[2]); G.to[0] = g.a[0] + dx * s; G.to[1] = max(-.55, min(.75, g.a[1] + dy * s * .7)); go(); });
  const up = e => { const g = G.drag; if (!g) return; G.drag = null; stage.classList.remove('turning'); if (!g.moved && e.type === 'pointerup') pressHead(e); go(); }; stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', up);
}
let see = null;
function renderFace() {
  const body = $('lk-body'); if (!$('fx-root')) {
    body.innerHTML = `<section class="fx" id="fx-root" aria-label="Your face, part by part"><div class="fx-stage" id="fx-stage"><svg class="fx-lines" id="fx-lines" aria-hidden="true"></svg><div class="fx-names" id="fx-names" role="group" aria-label="Parts of the face"></div><p class="fx-wait">Building your model</p><div class="fx-foot"><span>Drag to turn it</span><button type="button" id="fx-like">Make it more like me</button></div></div><div class="fx-panel" id="fx-panel"></div></section>`;
    if (!G.cv) start(); const root = $('fx-root'), stage = $('fx-stage'); root.addEventListener('click', press); root.addEventListener('change', tickItem);
    if (!G.ok) root.classList.add('flat'); else { stage.prepend(G.cv); hands(stage); if (see) see.forEach(o => o.disconnect()); const ro = new ResizeObserver(size), io = new IntersectionObserver(l => { G.seen = l[l.length - 1].isIntersecting; if (G.seen) go(); }); ro.observe(stage); io.observe(stage); see = [ro, io]; if (G.m) { root.classList.add('ready'); sweep(); } load(lkData().face); }
    if (!G.ok) stage.querySelector('.fx-wait').textContent = 'This browser can\'t show the 3D model. Everything else still works.';
  }
  panel();
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) go(); });
Object.assign(window, { renderFace });
})();
