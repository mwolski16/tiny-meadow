// Tiny Meadow — rendering, input and UI. All rules live in sim.js.
'use strict';
const { DEF, TYPES, PLACED, TANK_DEF, TANK_TYPES, SEASONS, SEASON_LEN, DAY, SZ, TW, TH, TTOP, SAND } = Meadow;
const KEY = 'tinymeadow.v2';
const TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);
const pick = a => a[(Math.random() * a.length) | 0];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
function ell(c, x, y, rx, ry, rot = 0) { c.beginPath(); c.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), rot, 0, TAU); c.fill(); }
function hexRgb(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
function mix(a, b, k) { const A = hexRgb(a), B = hexRgb(b); return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * k)).join(',')})`; }
function fmt(n) {
  if (n < 10 && n % 1) return n.toFixed(1);
  if (n < 1e3) return Math.floor(n).toString();
  const u = ['K', 'M', 'B', 'T']; let i = -1;
  while (n >= 1e3 && i < u.length - 1) { n /= 1e3; i++; }
  return n.toFixed(n < 10 ? 2 : n < 100 ? 1 : 0) + u[i];
}
function seeded(s) { return () => { s |= 0; s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// ---------- world ----------
const cvs = document.getElementById('world'), ctx = cvs.getContext('2d');
let W = 900, H = 650, DPR = 1, bg = null, w = null;
let particles = [], fireflies = [], ambient = [], bubbles = [], speed = 1;
let hover = null, tankHover = null, mouse = { x: -1, y: -1, in: false, shift: false };
let placing = null, tankBig = false;

function resize() {
  const r = cvs.getBoundingClientRect();
  if (r.width < 10 || r.height < 10) return;
  const dpr = Math.min(2, devicePixelRatio || 1);
  if (dpr !== DPR && SB && w) SB.wipe(); // sprites are painted at the screen's resolution
  DPR = dpr;
  W = r.width; H = r.height; cvs.width = W * DPR; cvs.height = H * DPR;
  buildBg();
  if (w) w.setSize(W, H);
}
function buildBg() {
  bg = document.createElement('canvas'); bg.width = W * DPR; bg.height = H * DPR;
  const g = bg.getContext('2d'); g.scale(DPR, DPR); const r = seeded(7);
  g.fillStyle = '#a8d08b'; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 60; i++) {
    const x = r() * W, y = r() * H, rad = 40 + r() * 120, light = r() < 0.5;
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, light ? 'rgba(200,230,150,.35)' : 'rgba(110,160,80,.22)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  g.lineCap = 'round';
  for (let i = 0; i < (W * H) / 1400; i++) {
    const x = r() * W, y = r() * H; g.strokeStyle = r() < 0.5 ? 'rgba(80,130,60,.45)' : 'rgba(140,190,100,.6)'; g.lineWidth = 1.4;
    g.beginPath(); g.moveTo(x - 2, y - 5); g.lineTo(x, y); g.lineTo(x + 2.5, y - 6); g.moveTo(x, y); g.lineTo(x + 0.5, y - 7); g.stroke();
  }
  for (let i = 0; i < (W * H) / 9000; i++) {
    const x = r() * W, y = r() * H, c = ['#fff', '#fff6b0', '#ffd1dc', '#d8d0ff'][(r() * 4) | 0];
    g.fillStyle = c; for (let k = 0; k < 5; k++) { const a = (k / 5) * TAU; ell(g, x + Math.cos(a) * 1.8, y + Math.sin(a) * 1.8, 1.4, 1.4); }
    g.fillStyle = '#f2c14e'; ell(g, x, y, 1, 1);
  }
  for (let i = 0; i < (W * H) / 30000; i++) { g.fillStyle = 'rgba(150,140,120,.5)'; ell(g, r() * W, r() * H, 2 + r() * 3, 1.5 + r() * 2); }
}

// ---------- seasons ----------
// How strongly each season's look applies right now (cross-fades at the start of a season).
function seasonWeights() {
  const i = Math.floor(w.S.time / SEASON_LEN) % 4, k = w.S.time < SEASON_LEN ? 1 : clamp(w.seasonProg() / 0.08, 0, 1);
  const out = { spring: 0, summer: 0, autumn: 0, winter: 0 };
  out[SEASONS[i].id] += k; out[SEASONS[(i + 3) % 4].id] += 1 - k;
  return out;
}
const GROUND = { summer: 'rgba(255,230,120,.07)', autumn: 'rgba(214,140,60,.2)', winter: 'rgba(245,248,255,.62)' };

// ---------- drawing: meadow ----------
// Each creature is painted from a few parts (a body, ears, a tail, a shadow...). The
// vector path below paints the parts straight onto the canvas. The sprite path paints
// each distinct part once into a GPU atlas and then only places it, which is what lets
// thousands of creatures draw in a frame. Both use the same painters and transforms.
const blinking = (t, e) => ((t * 0.9 + e.phase * 7) % 4.2) < 0.12;
function pop(e) { const t = e.spawnT; return t >= 1 ? 1 : 1 + Math.sin(t * Math.PI) * 0.35 - (1 - t) * 0.6; }
function shadow(c, x, y, rx, ry) { c.fillStyle = 'rgba(50,40,20,.16)'; ell(c, x, y, rx, ry); }
function eye(c, x, y, closed, r = 1.6) {
  if (closed) { c.strokeStyle = '#2b2018'; c.lineWidth = 1.1; c.beginPath(); c.arc(x, y - 0.5, r, 0.15 * Math.PI, 0.85 * Math.PI); c.stroke(); return; }
  c.fillStyle = '#2b2018'; ell(c, x, y, r, r * 1.1); c.fillStyle = '#fff'; ell(c, x + r * 0.35, y - r * 0.4, r * 0.38, r * 0.38);
}
function sickK(e) { return e.hunger <= 0 ? Math.min(1, 0.4 + (e.starve / 14) * 0.6) : e.hunger < 0.25 ? 0.3 * (1 - e.hunger / 0.25) : 0; }
const grownK = (e, secs) => Math.min(1, e.age / secs);

// ---- painters: draw one part in its own local units ----
const BUNNY_EARS = [[1.5, -0.3, 0.12], [4.5, 0.05, 0]];
const bunnyEarFill = (col, body, k, dk) => (dk ? mix(col, '#000000', dk * 0.5 + k * 0.3) : body);
function paintBunnyEar(c, fill) { c.fillStyle = fill; ell(c, 0, -6, 2.5, 6.5); c.fillStyle = 'rgba(255,160,175,.65)'; ell(c, 0, -6, 1.1, 4.3); }
function paintBunnyBody(c, col, body, closed, elder, eating) {
  c.fillStyle = body; ell(c, 0, -6, 10, 7.5); ell(c, 5, -10, 6.2, 5.6);
  c.fillStyle = mix(col, '#ffffff', 0.6); ell(c, -9.5, -6, 3.2, 3.2);
  eye(c, 7.2, -11, closed);
  c.fillStyle = 'rgba(255,130,150,.45)'; ell(c, 7.5, -8, 1.9, 1.1);
  c.fillStyle = '#e88a9a'; ell(c, 10.9, -9.6, 1, 0.85);
  if (elder) { c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = 0.7; c.beginPath(); c.moveTo(10, -9); c.lineTo(14, -10); c.moveTo(10, -8.5); c.lineTo(14, -8); c.stroke(); }
  if (eating) { c.fillStyle = '#d6334a'; ell(c, 11.5, -7.5, 1.5, 1.5); }
}
function paintFoxAsleep(c, col, cream) {
  c.fillStyle = col; ell(c, 0, -6, 12, 7); c.save(); c.translate(-6, -4); c.rotate(0.3); ell(c, 8, 0, 10, 4); c.fillStyle = cream; ell(c, 16, 0, 3.5, 3); c.restore();
  c.fillStyle = col; ell(c, 6, -9, 5.5, 4.5); c.beginPath(); c.moveTo(4, -12); c.lineTo(5, -17); c.lineTo(8, -12.5); c.fill();
  eye(c, 7.5, -9, true);
}
function paintFoxTail(c, col, cream) { c.fillStyle = col; ell(c, -7, 0, 9, 4.5); c.fillStyle = cream; ell(c, -13.5, 0, 3.5, 3); }
function paintFoxLeg(c, legCol, x = 0, y = 0) { c.fillStyle = legCol; c.fillRect(x, y, 2.6, 4); }
function paintFoxBody(c, col, cream, closed) {
  c.fillStyle = col; ell(c, 0, -8, 12, 6.5); c.fillStyle = cream; ell(c, 3, -5.5, 7, 3);
  c.fillStyle = col; ell(c, 11, -13, 6.5, 6);
  for (const ex of [8, 12.5]) { c.beginPath(); c.moveTo(ex - 2.4, -17); c.lineTo(ex, -24); c.lineTo(ex + 2.4, -17.5); c.fill(); }
  c.fillStyle = '#4a2c1d'; for (const ex of [8, 12.5]) { c.beginPath(); c.moveTo(ex - 1.1, -17.5); c.lineTo(ex, -21.5); c.lineTo(ex + 1.1, -17.8); c.fill(); }
  c.fillStyle = cream; c.beginPath(); c.moveTo(12, -14.5); c.lineTo(20, -11.5); c.lineTo(12, -9); c.fill();
  c.fillStyle = '#2b2018'; ell(c, 19.8, -11.6, 1.3, 1.1);
  eye(c, 13, -14.5, closed, 1.5);
}
const BEE_WING = 'rgba(255,255,255,.75)';
function paintBeeBody(c, stripe, closed) {
  c.save(); c.beginPath(); c.ellipse(0, 0, 5.5, 4.2, 0, 0, TAU); c.clip();
  c.fillStyle = stripe; c.fillRect(-6, -5, 12, 10);
  c.fillStyle = '#3b2a1a'; c.fillRect(-2.6, -5, 1.7, 10); c.fillRect(0.6, -5, 1.7, 10); c.restore();
  c.fillStyle = '#3b2a1a'; ell(c, -6, 0, 1.2, 0.8);
  eye(c, 3.4, -0.8, closed, 1);
}
const bushColors = (hue, sat) => [`hsl(${hue},${sat - 3}%,36%)`, `hsl(${hue},${sat}%,44%)`, `hsl(${hue},${sat + 5}%,55%)`];
function paintBushBody(c, r, hue, sat) {
  const [dark, mid, lite] = bushColors(hue, sat);
  c.fillStyle = dark; ell(c, -r * 0.55, -r * 0.6, r * 0.7, r * 0.62); ell(c, r * 0.55, -r * 0.6, r * 0.7, r * 0.62);
  c.fillStyle = mid; ell(c, 0, -r * 1.05, r * 0.85, r * 0.75); ell(c, -r * 0.45, -r * 0.72, r * 0.55, r * 0.5); ell(c, r * 0.45, -r * 0.72, r * 0.55, r * 0.5);
  c.fillStyle = lite; ell(c, -r * 0.2, -r * 1.35, r * 0.38, r * 0.25);
}
const BUSH_SNOW = r => [[0, -r * 1.55, r * 0.6, r * 0.22], [-r * 0.6, -r * 1.05, r * 0.35, r * 0.14], [r * 0.62, -r * 1.0, r * 0.32, r * 0.13]];
function paintBerry(c, x = 0, y = 0) { c.fillStyle = '#d6334a'; ell(c, x, y, 2.8, 2.8); c.fillStyle = 'rgba(255,255,255,.7)'; ell(c, x - 0.9, y - 0.9, 0.8, 0.8); }
const SHROOM_SPOTS = [[0, 0, 1], [-9, 2, 0.65], [8, 3, 0.55]];
function paintShroom(c, cap, face, closed) {
  c.fillStyle = '#f4ead8'; c.beginPath(); c.roundRect(-3.5, -12, 7, 12, 3); c.fill();
  c.fillStyle = cap; c.beginPath(); c.ellipse(0, -12, 10, 8, 0, Math.PI, 0); c.closePath(); c.fill();
  c.fillStyle = 'rgba(255,255,255,.85)'; ell(c, -4.5, -15, 1.6, 1.3); ell(c, 3, -17, 1.9, 1.5); ell(c, 5.5, -13.5, 1.2, 1);
  if (face) {
    eye(c, -1.8, -6, closed, 1); eye(c, 1.8, -6, closed, 1);
    c.fillStyle = 'rgba(255,130,150,.5)'; ell(c, -3, -4, 1.2, 0.7); ell(c, 3, -4, 1.2, 0.7);
  }
}
const Z_FONT = 'bold 10px ui-rounded,system-ui', EMOTE_FONT = '12px "Apple Color Emoji",system-ui';
function paintZ(c, ch) { c.fillStyle = 'rgba(255,255,255,.9)'; c.font = Z_FONT; c.fillText(ch, 0, 0); }
function paintBubble(c, emote) {
  c.fillStyle = 'rgba(255,255,255,.95)'; c.beginPath(); c.roundRect(-11, -10, 22, 18, 8); c.fill();
  c.beginPath(); c.moveTo(-3, 7); c.lineTo(0, 12); c.lineTo(3, 7); c.fill();
  c.font = EMOTE_FONT; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(emote, 0, -0.5);
}

// ---- per-creature state shared by both paths ----
function bunnyLook(e, t) {
  const s = (0.55 + 0.45 * grownK(e, 35)) * pop(e), col = e.color, k = sickK(e);
  const hop = e.hopH || 0, sleeping = e.state === 'sleep', sq = e.moving ? 1 + (hop < 1 ? 0.12 : -0.06) : 1 + Math.sin(t * 2.2 + e.phase) * 0.025;
  const droop = e.hunger < 0.25 || sleeping ? 1.1 : 0.15 + Math.sin(t * 2 + e.phase) * 0.06 + (e.state === 'flee' ? -0.15 : 0);
  return { s, col, k, hop, sq, droop, closed: sleeping || blinking(t, e) || e.state === 'eat', elder: w.isElder(e), eating: e.state === 'eat' };
}
function foxLook(e, t) {
  const s = (0.55 + 0.45 * grownK(e, 60)) * pop(e), k = sickK(e);
  return { s, k, hop: e.hopH || 0, sleeping: e.state === 'sleep', leg: e.moving ? Math.sin(e.hp) * 2.5 : 0, tail: -0.45 + Math.sin(t * 3 + e.phase) * 0.18, closed: blinking(t, e) || e.state === 'eat' };
}
const foxCol = (e, k) => (k ? mix(e.color, '#8f8f8f', k) : e.color), foxCream = k => (k ? mix('#fbf1e3', '#9a9a9a', k) : '#fbf1e3');
const foxLegCol = e => mix(e.color, '#3a2418', 0.5);
const beeStripe = k => (k ? mix('#f7c843', '#9a9a9a', k) : '#f7c843');
function beeLook(e, t) {
  const s = pop(e);
  return { s, k: sickK(e), y: e.y - e.alt + Math.sin(t * 5 + e.phase) * 1.5, flap: e.state === 'sleep' ? 0.3 : Math.abs(Math.sin(t * 38 + e.phase)), closed: e.state === 'sleep' || blinking(t, e) };
}
function berrySlot(e, i) {
  const a = i * 2.39996 + e.id, rr = e.r * (0.3 + 0.5 * (((i * 37 + e.id) % 10) / 10));
  return [Math.cos(a) * rr, -e.r * 0.95 + Math.sin(a) * rr * 0.75];
}
let SW = { spring: 1, summer: 0, autumn: 0, winter: 0 };
const bushSway = (e, t) => Math.sin(t * 1.2 + e.phase) * 0.025 + (e.shake > 0 ? Math.sin(t * 45) * 0.08 * e.shake : 0);
const bushHue = e => e.hue - 60 * SW.autumn - 25 * SW.winter, bushSat = () => 45 - 18 * SW.winter;

// ---- vector path ----
function drawBunny(c, e, t) {
  const L = bunnyLook(e, t), body = L.k ? mix(L.col, '#8f8f8f', L.k) : L.col;
  c.save(); c.translate(e.x, e.y);
  shadow(c, 0, 1, 11 * L.s * (1 - L.hop / 18), 3.5 * L.s);
  c.translate(0, -L.hop); c.scale(e.face * L.s * L.sq, L.s / L.sq);
  for (const [bx, ro, dk] of BUNNY_EARS) { c.save(); c.translate(bx, -12); c.rotate(ro - L.droop); paintBunnyEar(c, bunnyEarFill(L.col, body, L.k, dk)); c.restore(); }
  paintBunnyBody(c, L.col, body, L.closed, L.elder, L.eating);
  c.restore();
}
function drawFox(c, e, t) {
  const L = foxLook(e, t), col = foxCol(e, L.k), cream = foxCream(L.k), s = L.s;
  c.save(); c.translate(e.x, e.y); shadow(c, 0, 1, 15 * s, 4 * s); c.translate(0, -L.hop); c.scale(e.face * s, s);
  if (L.sleeping) { paintFoxAsleep(c, col, cream); c.restore(); return; }
  c.save(); c.translate(-10, -8); c.rotate(L.tail); paintFoxTail(c, col, cream); c.restore();
  for (const lx of [-7 + L.leg, 5 - L.leg]) paintFoxLeg(c, foxLegCol(e), lx, -3);
  paintFoxBody(c, col, cream, L.closed);
  c.restore();
}
function drawBee(c, e, t) {
  const L = beeLook(e, t), s = L.s;
  shadow(c, e.x, e.y, 4 * s, 1.5 * s);
  c.save(); c.translate(e.x, L.y); c.scale(e.face * s, s);
  c.fillStyle = BEE_WING; ell(c, -1, -4, 3.2, 4.5 * L.flap + 0.5, -0.3); ell(c, 1.5, -4, 2.6, 4 * L.flap + 0.5, 0.3);
  paintBeeBody(c, beeStripe(L.k), L.closed);
  c.restore();
}
function drawBush(c, e, t) {
  const s = pop(e), r = e.r;
  c.save(); c.translate(e.x, e.y); shadow(c, 0, 1, r * 1.15 * s, r * 0.35 * s); c.scale(s, s);
  if (e.fert > 0) { c.fillStyle = `rgba(110,70,40,${Math.min(0.25, e.fert * 0.01)})`; ell(c, 0, 1, r * 1.3, r * 0.42); }
  c.rotate(bushSway(e, t));
  paintBushBody(c, r, bushHue(e), bushSat());
  if (SW.winter > 0.05) { c.fillStyle = `rgba(255,255,255,${0.9 * SW.winter})`; for (const [x, y, rx, ry] of BUSH_SNOW(r)) ell(c, x, y, rx, ry); }
  if (e.boost > 0) { c.fillStyle = `rgba(255,240,140,${Math.min(0.35, e.boost * 0.05)})`; ell(c, 0, -r * 0.9, r * 1.15, r * 0.95); }
  for (let i = 0; i < e.berries; i++) { const [bx, by] = berrySlot(e, i); paintBerry(c, bx, by); }
  c.restore();
}
function drawShroom(c, e, t) {
  const s = pop(e);
  c.save(); c.translate(e.x, e.y); shadow(c, 0, 1, 12 * s, 3.5 * s); c.scale(s, s);
  for (let i = e.n - 1; i >= 0; i--) {
    const [ox, oy, k] = SHROOM_SPOTS[i], bob = Math.sin(t * 1.6 + e.phase + i) * 0.6;
    c.save(); c.translate(ox, oy + bob); c.scale(k, k);
    paintShroom(c, e.cap, i === 0, e.trait === 'sleepy' || blinking(t, e));
    c.restore();
  }
  c.restore();
}
function drawFlower(c, f, t) {
  const a = Math.min(1, f.t / 1.5, (f.life - f.t) / 6), s = Math.min(1, f.t / 1.5);
  c.save(); c.globalAlpha = a; c.translate(f.x, f.y);
  c.strokeStyle = '#5d8f3e'; c.lineWidth = 1.3; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -8 * s); c.stroke();
  c.fillStyle = `hsl(${f.hue},75%,78%)`; for (let k = 0; k < 5; k++) { const an = (k / 5) * TAU + t * 0.3; ell(c, Math.cos(an) * 2.6 * s, -8 * s + Math.sin(an) * 2.6 * s, 2 * s, 2 * s); }
  c.fillStyle = '#f6c945'; ell(c, 0, -8 * s, 1.4 * s, 1.4 * s); c.restore();
}
const DRAW = { bunny: drawBunny, fox: drawFox, bee: drawBee, bush: drawBush, shroom: drawShroom };
function topOf(e) {
  const s = e.age != null && !w.isAdult(e) ? 0.7 : 1;
  return SZ * (e.type === 'bush' ? e.r * 1.9 : e.type === 'bee' ? e.alt + 12 : e.type === 'fox' ? 30 * s : e.type === 'shroom' ? 22 : 26 * s);
}
const zPos = (e, t, i) => { const p = (t * 0.5 + i * 0.5 + e.phase) % 1; return [e.x + 6 + p * 8, e.y - topOf(e) - p * 14, Math.sin(p * Math.PI)]; };
const emoteLook = e => [Math.min(1, e.emoteT * 4, (e.emoteMax - e.emoteT) * 10), 0.6 + 0.4 * Math.min(1, (e.emoteMax - e.emoteT) * 8)];
function drawEmote(c, e, t) {
  if (e.state === 'sleep') {
    c.fillStyle = 'rgba(255,255,255,.9)'; c.font = Z_FONT;
    for (let i = 0; i < 2; i++) { const [x, y, a] = zPos(e, t, i); c.globalAlpha = a; c.fillText(i ? 'Z' : 'z', x, y); }
    c.globalAlpha = 1;
  }
  if (!e.emote || e.emoteT <= 0) return;
  const [a, sc] = emoteLook(e);
  c.save(); c.globalAlpha = a; c.translate(e.x, e.y - topOf(e) - 12); c.scale(sc, sc);
  paintBubble(c, e.emote);
  c.restore();
}

// ---- sprite path ----
let SB = null;
try { SB = createSpriteBatch(); } catch (err) { SB = null; }
let useSprites = !!SB;
if (SB) SB.canvas.addEventListener('webglcontextlost', () => { useSprites = false; });
// A transform that mirrors the canvas API, for placing sprites instead of painting.
const X = (() => {
  const st = new Float64Array(6 * 16); let p = 0, a = 1, b = 0, c = 0, d = 1, e = 0, f = 0;
  return {
    set(A, B, C, D, E, F) { a = A; b = B; c = C; d = D; e = E; f = F; },
    translate(x, y) { e += a * x + c * y; f += b * x + d * y; },
    scale(x, y) { a *= x; b *= x; c *= y; d *= y; },
    rotate(r) { const cs = Math.cos(r), sn = Math.sin(r), na = a * cs + c * sn, nb = b * cs + d * sn; c = c * cs - a * sn; d = d * cs - b * sn; a = na; b = nb; },
    save() { st[p] = a; st[p + 1] = b; st[p + 2] = c; st[p + 3] = d; st[p + 4] = e; st[p + 5] = f; p += 6; },
    restore() { p -= 6; a = st[p]; b = st[p + 1]; c = st[p + 2]; d = st[p + 3]; e = st[p + 4]; f = st[p + 5]; },
    put(s, alpha = 1) { SB.put(s, a, b, c, d, e, f, alpha); },
    size() { return Math.sqrt(Math.abs(a * d - b * c)); },
  };
})();
const ids = new Map(), idOf = s => { let i = ids.get(s); if (i === undefined) ids.set(s, (i = ids.size)); return i; };
const K = (kind, a = 0, b = 0, c = 0) => kind + 16 * (a + 1024 * (b + 1024 * c));
const qK = k => Math.round(k * 32); // sickness tint, in 1/32 steps
const BUSH_R = 19, SHADOW = 'rgb(50,40,20)', WHITE = '#fff', FERT = 'rgb(110,70,40)', GLOW = 'rgb(255,240,140)';
let RES = SZ; // device pixels per local unit at full size; set per frame
const bigX = e => X.set(SZ, 0, 0, SZ, e.x * (1 - SZ), e.y * (1 - SZ)); // same as big() in draw()
/** A filled ellipse: one shared circle sprite per colour and size class, stretched into place. */
function xell(color, alpha, x, y, rx, ry, rot = 0) {
  X.save(); X.translate(x, y); if (rot) X.rotate(rot);
  const px = Math.max(Math.abs(rx), Math.abs(ry)) * X.size() * DPR, lg = Math.min(8, Math.max(2, Math.ceil(Math.log2(px)))), R = 2 ** lg;
  X.scale(Math.max(0.1, rx), Math.max(0.1, ry));
  X.put(SB.sprite(K(13, idOf(color), lg), -1, -1, 1, 1, R, c => { c.fillStyle = color; ell(c, 0, 0, 1, 1); }), alpha);
  X.restore();
}
const xshadow = (x, y, rx, ry) => xell(SHADOW, 0.16, x, y, rx, ry);

function putBunny(e, t) {
  const L = bunnyLook(e, t), kq = qK(L.k), k = kq / 32, col = L.col, ci = idOf(col), body = () => (k ? mix(col, '#8f8f8f', k) : col);
  bigX(e); X.translate(e.x, e.y);
  xshadow(0, 1, 11 * L.s * (1 - L.hop / 18), 3.5 * L.s);
  X.translate(0, -L.hop); X.scale(e.face * L.s * L.sq, L.s / L.sq);
  for (let j = 0; j < 2; j++) {
    const [bx, ro, dk] = BUNNY_EARS[j];
    X.save(); X.translate(bx, -12); X.rotate(ro - L.droop);
    X.put(SB.sprite(K(1, ci, kq, j), -3, -13, 3, 1, RES, c => paintBunnyEar(c, bunnyEarFill(col, body(), k, dk))));
    X.restore();
  }
  const fl = L.closed + 2 * L.elder + 4 * L.eating;
  X.put(SB.sprite(K(2, ci, kq, fl), -13.5, -16.5, 14.5, 2.5, RES, c => paintBunnyBody(c, col, body(), L.closed, L.elder, L.eating)));
}
function putFox(e, t) {
  const L = foxLook(e, t), kq = qK(L.k), k = kq / 32, ci = idOf(e.color), s = L.s, color = e.color, fake = { color };
  bigX(e); X.translate(e.x, e.y); xshadow(0, 1, 15 * s, 4 * s); X.translate(0, -L.hop); X.scale(e.face * s, s);
  if (L.sleeping) { X.put(SB.sprite(K(3, ci, kq), -12.5, -18, 14, 4.5, RES, c => paintFoxAsleep(c, foxCol(fake, k), foxCream(k)))); return; }
  X.save(); X.translate(-10, -8); X.rotate(L.tail); X.put(SB.sprite(K(4, ci, kq), -17.5, -5, 2.5, 5, RES, c => paintFoxTail(c, foxCol(fake, k), foxCream(k)))); X.restore();
  const leg = SB.sprite(K(5, ci), -0.5, -0.5, 3.1, 4.5, RES, c => paintFoxLeg(c, foxLegCol(fake)));
  X.save(); X.translate(-7 + L.leg, -3); X.put(leg); X.restore();
  X.save(); X.translate(5 - L.leg, -3); X.put(leg); X.restore();
  X.put(SB.sprite(K(11, ci, kq, +L.closed), -12.5, -24.5, 21.5, -1, RES, c => paintFoxBody(c, foxCol(fake, k), foxCream(k), L.closed)));
}
function putBee(e, t) {
  const L = beeLook(e, t), s = L.s, kq = qK(L.k), k = kq / 32;
  bigX(e); xshadow(e.x, e.y, 4 * s, 1.5 * s);
  X.translate(e.x, L.y); X.scale(e.face * s, s);
  xell(WHITE, 0.75, -1, -4, 3.2, 4.5 * L.flap + 0.5, -0.3); xell(WHITE, 0.75, 1.5, -4, 2.6, 4 * L.flap + 0.5, 0.3);
  X.put(SB.sprite(K(6, kq, +L.closed), -7.5, -5, 6, 4.7, RES, c => paintBeeBody(c, beeStripe(k), L.closed)));
}
const slots = new WeakMap();
function berrySlots(e) {
  let a = slots.get(e);
  if (!a || a.r !== e.r) { a = { r: e.r, xy: [] }; for (let i = 0; i < 12; i++) a.xy.push(berrySlot(e, i)); slots.set(e, a); }
  return a.xy;
}
function putBush(e, t) {
  const s = pop(e), r = e.r;
  bigX(e); X.translate(e.x, e.y); xshadow(0, 1, r * 1.15 * s, r * 0.35 * s); X.scale(s, s);
  if (e.fert > 0) xell(FERT, Math.min(0.25, e.fert * 0.01), 0, 1, r * 1.3, r * 0.42);
  X.rotate(bushSway(e, t));
  const hq = Math.round(bushHue(e) * 2), sq = Math.round(bushSat() * 2), R = BUSH_R;
  X.save(); X.scale(r / R, r / R);
  X.put(SB.sprite(K(7, hq, sq), -1.3 * R, -1.85 * R, 1.3 * R, 0.1 * R, RES, c => paintBushBody(c, R, hq / 2, sq / 2)));
  X.restore();
  if (SW.winter > 0.05) for (const [x, y, rx, ry] of BUSH_SNOW(r)) xell(WHITE, 0.9 * SW.winter, x, y, rx, ry);
  if (e.boost > 0) xell(GLOW, Math.min(0.35, e.boost * 0.05), 0, -r * 0.9, r * 1.15, r * 0.95);
  if (e.berries > 0) {
    const berry = SB.sprite(K(12), -3.2, -3.2, 3.2, 3.2, RES, c => paintBerry(c)), xy = berrySlots(e);
    for (let i = 0; i < e.berries; i++) { X.save(); X.translate(xy[i][0], xy[i][1]); X.put(berry); X.restore(); }
  }
}
function putShroom(e, t) {
  const s = pop(e), closed = e.trait === 'sleepy' || blinking(t, e), ci = idOf(e.cap), cap = e.cap;
  bigX(e); X.translate(e.x, e.y); xshadow(0, 1, 12 * s, 3.5 * s); X.scale(s, s);
  for (let i = e.n - 1; i >= 0; i--) {
    const [ox, oy, k] = SHROOM_SPOTS[i], bob = Math.sin(t * 1.6 + e.phase + i) * 0.6, face = i === 0;
    X.save(); X.translate(ox, oy + bob); X.scale(k, k);
    X.put(SB.sprite(K(8, ci, face ? 1 + closed : 0), -10.5, -20.5, 10.5, 0.5, RES, c => paintShroom(c, cap, face, closed)));
    X.restore();
  }
}
const PUT = { bunny: putBunny, fox: putFox, bee: putBee, bush: putBush, shroom: putShroom };
function putEmote(e, t) {
  if (e.state === 'sleep') {
    for (let i = 0; i < 2; i++) {
      const [x, y, a] = zPos(e, t, i), ch = i ? 'Z' : 'z';
      X.set(1, 0, 0, 1, x, y); X.put(SB.sprite(K(9, i), -1, -10, 9, 3, DPR, c => paintZ(c, ch)), a);
    }
  }
  if (!e.emote || e.emoteT <= 0) return;
  const [a, sc] = emoteLook(e), em = e.emote;
  X.set(1, 0, 0, 1, e.x, e.y - topOf(e) - 12); X.scale(sc, sc);
  X.put(SB.sprite(K(10, idOf(em)), -11.5, -10.5, 11.5, 12.5, DPR, c => paintBubble(c, em)), a);
}

// Ground creatures in back-to-front order (by y, then id). Kept between frames, so the
// sort only has to fix up the few that moved past each other.
let order = [], orderOf = null, orderMax = -1;
const byDepth = (a, b) => a.y - b.y || a.id - b.id;
function groundOrder() {
  const ents = w.S.ents;
  if (orderOf !== w) { orderOf = w; order = []; orderMax = -1; }
  if (order.some(e => e.dead)) order = order.filter(e => !e.dead);
  let i = ents.length; while (i > 0 && ents[i - 1].id > orderMax) i--;
  for (; i < ents.length; i++) if (ents[i].type !== 'bee') order.push(ents[i]);
  if (ents.length) orderMax = ents[ents.length - 1].id;
  let bees = 0; for (const e of ents) if (e.type === 'bee') bees++;
  if (order.length !== ents.length - bees) order = ents.filter(e => e.type !== 'bee');
  return order.sort(byDepth);
}

// ---------- particles ----------
function spawnFx(ev) {
  if (particles.length > 160) return;
  const P = (o) => particles.push(Object.assign({ vx: 0, vy: 0, life: 1, max: 1 }, o));
  switch (ev.k) {
    case 'coin': if (particles.length < 90) P({ k: 'coin', text: ev.text || '+' + fmt(ev.amount), x: ev.x, y: ev.y, vy: -22, life: 1.3, max: 1.3 }); break;
    case 'ghost': P({ k: 'ghost', x: ev.x, y: ev.y, vy: -18, life: 2.4, max: 2.4 }); break;
    case 'crumbs': for (let i = 0; i < 3; i++) P({ k: 'crumb', x: ev.x, y: ev.y, vx: rand(-20, 20), vy: rand(-40, -15), life: 0.6, max: 0.6 }); break;
    case 'sparkle': P({ k: 'sparkle', x: ev.x, y: ev.y, vy: -12 }); break;
    case 'poof': for (let i = 0; i < 2; i++) P({ k: 'poof', x: ev.x, y: ev.y, vx: rand(-10, 10), vy: -10, life: 0.7, max: 0.7 }); break;
    case 'compost': for (let i = 0; i < 6; i++) P({ k: 'spore', x: ev.x + rand(-4, 4), y: ev.y - rand(0, 6), tx: ev.tx, ty: ev.ty - 10, life: 1.2 + i * 0.08, max: 1.2 + i * 0.08 }); break;
  }
}
function drawParticle(c, p) {
  const a = p.life / p.max; c.save(); c.globalAlpha = Math.min(1, a * 2);
  if (p.k === 'coin') { c.font = 'bold 12px ui-rounded,system-ui'; c.textAlign = 'center'; c.lineWidth = 3; c.strokeStyle = 'rgba(90,60,10,.6)'; c.strokeText(p.text, p.x, p.y); c.fillStyle = '#ffd34d'; c.fillText(p.text, p.x, p.y); }
  else if (p.k === 'heart') { c.font = '14px system-ui'; c.textAlign = 'center'; c.fillStyle = '#ff6f91'; c.fillText('♥', p.x, p.y); }
  else if (p.k === 'crumb') { c.fillStyle = '#c4384c'; ell(c, p.x, p.y, 1.3, 1.3); }
  else if (p.k === 'spore') { c.fillStyle = '#9b6b3f'; ell(c, p.x, p.y, 1.6, 1.6); }
  else if (p.k === 'sparkle' || p.k === 'poof') {
    c.fillStyle = p.k === 'poof' ? '#fff' : '#fff3a0'; const r = (p.k === 'poof' ? 4 : 2.5) * (1 + (1 - a));
    for (let i = 0; i < 4; i++) { const an = (i / 4) * TAU + (1 - a) * 2; ell(c, p.x + Math.cos(an) * r * 2, p.y + Math.sin(an) * r * 2, 1.4 * a + 0.3, 1.4 * a + 0.3); }
  } else if (p.k === 'ghost') {
    c.globalAlpha = a * 0.8; c.translate(p.x + Math.sin(p.life * 5) * 3, p.y); c.fillStyle = '#fff';
    c.beginPath(); c.arc(0, -4, 6, Math.PI, 0); c.lineTo(6, 4); for (let i = 0; i < 3; i++) c.quadraticCurveTo(4 - i * 4, 7 - (i % 2) * 3, 2 - i * 4, 4); c.lineTo(-6, 4); c.fill();
    c.fillStyle = '#4b3a2a'; ell(c, -2, -4, 0.9, 1.2); ell(c, 2, -4, 0.9, 1.2);
  }
  c.restore();
}
function tickParticles(dt) {
  for (const p of particles) {
    p.life -= dt;
    if (p.k === 'spore') { const k = Math.min(1, dt * 3); p.x += (p.tx - p.x) * k; p.y += (p.ty - p.y) * k - 6 * dt; continue; }
    p.x += p.vx * dt; p.y += p.vy * dt; if (p.k === 'crumb') p.vy += 120 * dt;
  }
  particles = particles.filter(p => p.life > 0);
  // seasonal ambience: petals, leaves, snow; fireflies at night
  const sw = SW, want = Math.floor((W * H) / 14000);
  const kind = sw.winter > 0.5 ? 'snow' : sw.autumn > 0.5 ? 'leaf' : sw.spring > 0.5 ? 'petal' : null;
  const target = kind === 'snow' ? want * 2 : kind ? Math.floor(want * 0.35) : 0;
  if (ambient.length < target && Math.random() < dt * 12) ambient.push({ k: kind, x: rand(-20, W), y: -10, vx: kind === 'snow' ? rand(-6, 6) : rand(10, 25), vy: kind === 'snow' ? rand(14, 26) : rand(12, 22), r: rand(0, TAU), s: rand(0.7, 1.3) });
  for (const a of ambient) { a.x += (a.vx + Math.sin(a.y * 0.03 + a.r) * 8) * dt; a.y += a.vy * dt; a.r += dt; }
  ambient = ambient.filter(a => a.y < H + 10 && (a.k === kind || Math.random() > dt));
  const fly = w.isNight() && sw.winter < 0.5 ? Math.min(26, Math.floor((W * H) / 30000)) : 0;
  while (fireflies.length < fly) fireflies.push({ x: rand(0, W), y: rand(0, H), a: rand(0, TAU), p: rand(0, TAU) });
  if (fireflies.length > fly && Math.random() < dt * 4) fireflies.pop();
  for (const f of fireflies) { f.a += rand(-2, 2) * dt; f.x = (f.x + Math.cos(f.a) * 14 * dt + W) % W; f.y = (f.y + Math.sin(f.a) * 14 * dt + H) % H; f.p += dt * 3; }
}
function drawAmbient(c) {
  for (const a of ambient) {
    c.save(); c.translate(a.x, a.y); c.rotate(a.r); c.scale(a.s, a.s);
    if (a.k === 'snow') { c.fillStyle = 'rgba(255,255,255,.9)'; ell(c, 0, 0, 1.8, 1.8); }
    else if (a.k === 'leaf') { c.fillStyle = ['#d9822b', '#c4561f', '#e3a72f'][Math.floor(a.s * 10) % 3]; ell(c, 0, 0, 4, 2); }
    else { c.fillStyle = 'rgba(255,190,210,.9)'; ell(c, 0, 0, 2.6, 1.6); }
    c.restore();
  }
}

// ---------- drawing: aquarium ----------
function tankRect() {
  if (tankBig) { const ww = Math.min(W * 0.8, (H * 0.78 * TW) / TH), hh = (ww * TH) / TW; return { x: (W - ww) / 2, y: (H - hh) / 2, w: ww, h: hh, s: ww / TW }; }
  const ww = clamp(W * 0.3, Math.min(220, W * 0.42), 320), hh = (ww * TH) / TW, pad = W < 600 ? 10 : 18;
  return { x: W - ww - pad, y: H - hh - 34, w: ww, h: hh, s: ww / TW };
}
function drawGuppy(c, e, t) {
  const hu = e.hunger, slow = hu < 0.3, wag = Math.sin(t * (slow ? 4 : 9) + e.phase) * 0.35;
  c.save(); c.translate(e.x, e.y + Math.sin(t * 1.5 + e.phase) * 1.2); c.scale(e.face * pop(e) * 1.35, pop(e) * 1.35);
  c.fillStyle = e.color; c.globalAlpha = 0.85;
  c.save(); c.translate(-5, 0); c.rotate(wag); c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(-7, -7, -9, -4); c.quadraticCurveTo(-6, 0, -9, 4); c.quadraticCurveTo(-7, 7, 0, 0); c.fill(); c.restore();
  c.globalAlpha = 1; c.fillStyle = mix(e.color, '#ffffff', 0.25); ell(c, 0, 0, 6.5, 3.6);
  c.fillStyle = mix(e.color, '#ffffff', 0.55); ell(c, 1, 1.2, 4, 1.6);
  eye(c, 3.4, -0.6, blinking(t, e), 1);
  c.restore();
}
function drawShrimp(c, e, t) {
  c.save(); c.translate(e.x, e.y - 3); c.scale(e.face * pop(e) * 1.25, pop(e) * 1.25);
  c.strokeStyle = '#f08a7a'; c.lineWidth = 0.6;
  c.beginPath(); c.moveTo(5, -2); c.quadraticCurveTo(12, -8, 16, -5 + Math.sin(t * 3 + e.phase)); c.moveTo(5, -2); c.quadraticCurveTo(11, -5, 15, -2 + Math.sin(t * 2.5 + e.phase)); c.stroke();
  for (let i = 0; i < 5; i++) { c.fillStyle = mix('#ff9f8a', '#ffd2c4', i / 6); ell(c, 3 - i * 2.2, -1 - Math.sin(i * 0.5) * 1.5, 2.6 - i * 0.25, 2.2 - i * 0.2); }
  c.fillStyle = '#ff9f8a'; c.beginPath(); c.moveTo(-8, -2); c.lineTo(-11, -4); c.lineTo(-11, 0); c.fill();
  eye(c, 4.5, -2.2, false, 0.7);
  c.restore();
}
function drawSnail(c, e, t) {
  c.save(); c.translate(e.x, e.y); c.scale(e.face * pop(e) * 1.3, pop(e) * 1.3);
  c.fillStyle = '#d8c79a'; ell(c, 1, 2, 7, 2.2);
  c.strokeStyle = '#d8c79a'; c.lineWidth = 0.8; c.beginPath(); c.moveTo(6, 1); c.lineTo(8, -3); c.moveTo(5, 1); c.lineTo(6, -3.5); c.stroke();
  c.fillStyle = '#2b2018'; ell(c, 8, -3, 0.6, 0.6); ell(c, 6, -3.5, 0.6, 0.6);
  c.fillStyle = '#c98b4e'; ell(c, -1, -2, 5, 5);
  c.strokeStyle = '#8a5a2e'; c.lineWidth = 0.8; c.beginPath();
  for (let a = 0; a < TAU * 2; a += 0.3) { const r = 4.2 - a * 0.3; c.lineTo(-1 + Math.cos(a) * r, -2 + Math.sin(a) * r); }
  c.stroke(); c.restore();
}
function drawSeagrass(c, e, t) {
  const blades = 4, s = pop(e);
  for (let i = 0; i < blades; i++) {
    const off = (i - 1.5) * 3, hh = e.h * (0.6 + 0.4 * ((i * 7 + e.id) % 5) / 5) * s, sway = Math.sin(t * 0.9 + e.phase + i) * 6;
    c.strokeStyle = `hsl(${e.hue},${45 + i * 4}%,${34 + i * 4}%)`; c.lineWidth = 3; c.lineCap = 'round';
    c.beginPath(); c.moveTo(e.x + off, e.y); c.quadraticCurveTo(e.x + off + sway * 0.4, e.y - hh * 0.5, e.x + off + sway, e.y - hh); c.stroke();
  }
}
function drawTank(c, t) {
  if (!w.S.up.aquarium) return;
  const R = tankRect(), T = w.S.tank;
  if (tankBig) { c.fillStyle = 'rgba(30,40,60,.45)'; c.fillRect(0, 0, W, H); }
  c.save();
  if (!tankBig) { // wooden stand
    c.fillStyle = 'rgba(50,40,20,.18)'; ell(c, R.x + R.w / 2, R.y + R.h + 26, R.w * 0.55, 6);
    c.fillStyle = '#9b6b43'; c.beginPath(); c.roundRect(R.x - 6, R.y + R.h - 2, R.w + 12, 12, 4); c.fill();
    c.fillStyle = '#7c5233'; c.fillRect(R.x + 8, R.y + R.h + 9, 7, 16); c.fillRect(R.x + R.w - 15, R.y + R.h + 9, 7, 16);
  }
  c.beginPath(); c.roundRect(R.x, R.y, R.w, R.h, 10); c.save(); c.clip();
  c.translate(R.x, R.y); c.scale(R.s, R.s);
  const gr = c.createLinearGradient(0, 0, 0, TH); gr.addColorStop(0, '#c9eef4'); gr.addColorStop(1, '#5aa9c2');
  c.fillStyle = gr; c.fillRect(0, 0, TW, TH);
  c.fillStyle = 'rgba(255,255,255,.35)'; c.fillRect(0, 0, TW, TTOP); // air gap
  for (let i = 0; i < 3; i++) { // light rays
    const x = 50 + i * 95 + Math.sin(t * 0.3 + i) * 15;
    c.fillStyle = 'rgba(255,255,255,.09)'; c.beginPath(); c.moveTo(x, TTOP); c.lineTo(x + 26, TTOP); c.lineTo(x - 10, SAND); c.lineTo(x - 46, SAND); c.fill();
  }
  c.fillStyle = '#e9d6a5'; c.beginPath(); c.moveTo(0, SAND); for (let x = 0; x <= TW; x += 20) c.lineTo(x, SAND - 2 + Math.sin(x * 0.07) * 2); c.lineTo(TW, TH); c.lineTo(0, TH); c.fill();
  const pr = seeded(3); for (let i = 0; i < 26; i++) { c.fillStyle = ['#c9b386', '#a9967a', '#d9c7a0', '#8fa3a8'][(pr() * 4) | 0]; ell(c, pr() * TW, SAND + 4 + pr() * 18, 2 + pr() * 2.5, 1.5 + pr() * 1.5); }
  c.fillStyle = '#b0b8bc'; c.beginPath(); c.roundRect(18, SAND - 8, 12, 10, 3); c.fill(); // bubbler
  for (const e of T.ents) if (e.type === 'grass') drawSeagrass(c, e, t);
  c.fillStyle = '#b5743c'; for (const s of T.specks) ell(c, s.x, s.y, 1.3, 1.1);
  for (const e of T.ents) if (e.type === 'snail') drawSnail(c, e, t);
  for (const e of T.ents) if (e.type === 'shrimp') drawShrimp(c, e, t);
  for (const e of T.ents) if (e.type === 'guppy') drawGuppy(c, e, t);
  c.strokeStyle = 'rgba(255,255,255,.7)'; c.lineWidth = 0.8;
  for (const b of bubbles) { c.beginPath(); c.arc(b.x, b.y, b.r, 0, TAU); c.stroke(); }
  if (T.algae > 0.02) { c.fillStyle = `rgba(80,140,60,${T.algae * 0.45})`; c.fillRect(0, 0, TW, TH); }
  if (w.isNight()) { c.fillStyle = 'rgba(20,30,70,.18)'; c.fillRect(0, 0, TW, TH); }
  c.restore();
  // glass + frame
  c.strokeStyle = 'rgba(255,255,255,.65)'; c.lineWidth = 3; c.beginPath(); c.roundRect(R.x, R.y, R.w, R.h, 10); c.stroke();
  c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 6; c.beginPath(); c.moveTo(R.x + 14, R.y + 18); c.lineTo(R.x + 14, R.y + R.h * 0.45); c.stroke();
  c.fillStyle = '#6c8a96'; c.beginPath(); c.roundRect(R.x - 3, R.y - 4, R.w + 6, 8, 4); c.fill(); // lid
  // calm badge + expand button
  const calm = w.calm();
  c.font = 'bold 12px ui-rounded,system-ui'; c.textBaseline = 'middle';
  if (calm > 0.005) { const txt = `🫧 +${Math.round(calm * 100)}%`; const tw = c.measureText(txt).width; c.fillStyle = 'rgba(255,250,240,.9)'; c.beginPath(); c.roundRect(R.x + 8, R.y + 10, tw + 12, 20, 10); c.fill(); c.fillStyle = '#3d6b78'; c.fillText(txt, R.x + 14, R.y + 20.5); }
  c.fillStyle = 'rgba(255,250,240,.9)'; c.beginPath(); c.roundRect(R.x + R.w - 30, R.y + 10, 22, 20, 8); c.fill();
  c.fillStyle = '#3d6b78'; c.textAlign = 'center'; c.fillText(tankBig ? '✕' : '⤢', R.x + R.w - 19, R.y + 20.5); c.textAlign = 'left';
  c.restore();
}
function tickBubbles(dt) {
  if (!w.S.up.aquarium) return;
  if (Math.random() < dt * 5) bubbles.push({ x: 24 + rand(-2, 2), y: SAND - 9, r: rand(1, 2.6), p: rand(0, TAU) });
  for (const b of bubbles) { b.y -= (14 + b.r * 6) * dt; b.x += Math.sin(b.y * 0.12 + b.p) * 0.25; }
  bubbles = bubbles.filter(b => b.y > TTOP + 1);
}
function inTank(x, y) { if (!w.S.up.aquarium) return null; const R = tankRect(); if (x < R.x || x > R.x + R.w || y < R.y - 4 || y > R.y + R.h) return null; return { R, lx: (x - R.x) / R.s, ly: (y - R.y) / R.s }; }

// ---------- main draw ----------
function draw() {
  const c = ctx, t = w.S.time;
  if (!bg || !bg.width) return;
  SW = seasonWeights();
  c.setTransform(DPR, 0, 0, DPR, 0, 0);
  c.drawImage(bg, 0, 0, W, H);
  for (const k of ['summer', 'autumn', 'winter']) if (SW[k] > 0.01) { c.globalAlpha = SW[k]; c.fillStyle = GROUND[k]; c.fillRect(0, 0, W, H); c.globalAlpha = 1; }
  const big = (e, fn) => { c.save(); c.translate(e.x, e.y); c.scale(SZ, SZ); c.translate(-e.x, -e.y); fn(c, e, t); c.restore(); };
  for (const f of w.S.flowers) big(f, drawFlower);
  const ground = groundOrder();
  if (useSprites) {
    RES = SZ * DPR; SB.begin(W, H, DPR);
    for (const e of ground) PUT[e.type](e, t);
    for (const e of w.S.ents) if (e.type === 'bee') putBee(e, t);
    c.drawImage(SB.flush(), 0, 0, W, H);
  } else {
    for (const e of ground) big(e, DRAW[e.type]);
    for (const e of w.S.ents) if (e.type === 'bee') big(e, drawBee);
  }
  if (hover) { c.strokeStyle = 'rgba(255,255,255,.8)'; c.lineWidth = 2; c.setLineDash([4, 4]); c.beginPath(); const br = hover.type === 'bush'; c.ellipse(hover.x, hover.y + 1, (br ? hover.r * 1.3 : 14) * SZ, (br ? hover.r * 0.45 : 5) * SZ, 0, 0, TAU); c.stroke(); c.setLineDash([]); }
  if (placing && mouse.in && !inTank(mouse.x, mouse.y)) {
    const ghost = placing === 'bush' ? { id: 1, x: mouse.x, y: mouse.y, r: 17, hue: 112, berries: 0, spawnT: 1, phase: 0, boost: 0, fert: 0, shake: 0 }
      : { id: 1, x: mouse.x, y: mouse.y, spawnT: 1, phase: 0, n: 2, cap: '#d9473f', trait: 'shy' };
    c.globalAlpha = 0.55; big(ghost, DRAW[placing]); c.globalAlpha = 1;
  }
  drawAmbient(c);
  // light: dusk warmth and night
  const L = w.light(), ph = (t % DAY) / DAY, dusk = Math.max(0, 1 - Math.abs(L - 0.45) / 0.3) * (ph > 0.35 && ph < 0.65 ? 1 : 0.5);
  if (dusk > 0) { c.fillStyle = `rgba(255,140,60,${dusk * 0.12})`; c.fillRect(0, 0, W, H); }
  if (L < 1) { c.fillStyle = `rgba(28,32,78,${(1 - L) * 0.5})`; c.fillRect(0, 0, W, H); }
  const nightA = clamp((0.45 - L) / 0.3, 0, 1);
  for (const f of fireflies) {
    const g = (0.5 + 0.5 * Math.sin(f.p)) * nightA; if (g < 0.05) continue;
    const gr = c.createRadialGradient(f.x, f.y, 0, f.x, f.y, 8); gr.addColorStop(0, `rgba(255,250,170,${g})`); gr.addColorStop(1, 'rgba(255,250,170,0)');
    c.fillStyle = gr; c.fillRect(f.x - 8, f.y - 8, 16, 16);
  }
  for (const p of particles) drawParticle(c, p);
  if (useSprites) {
    SB.begin(W, H, DPR);
    for (const e of w.S.ents) putEmote(e, t);
    if (SB.pending()) c.drawImage(SB.flush(), 0, 0, W, H);
  } else for (const e of w.S.ents) drawEmote(c, e, t);
  drawTank(c, t);
}

// ---------- input ----------
function pickAt(x, y) {
  let best = null, bd = 1e9;
  for (const e of w.S.ents) {
    const cy = e.y - SZ * (e.type === 'bush' ? e.r * 0.9 : e.type === 'bee' ? e.alt : e.type === 'shroom' ? 8 : 8);
    const rad = SZ * (e.type === 'bush' ? e.r * 1.2 : e.type === 'bee' ? 11 : 15);
    const d = Math.hypot(x - e.x, y - cy), pr = e.type === 'bush' ? d + 6 : d;
    if (d < rad && pr < bd) { bd = pr; best = e; }
  }
  return best;
}
function pickTank(lx, ly) {
  let best = null, bd = 14;
  for (const e of w.S.tank.ents) { if (e.type === 'grass') continue; const d = Math.hypot(lx - e.x, ly - e.y); if (d < bd) { bd = d; best = e; } }
  return best;
}
function stopPlacing() { placing = null; hint.style.display = 'none'; cvs.style.cursor = ''; refreshUI(); }
cvs.addEventListener('mousemove', ev => { const r = cvs.getBoundingClientRect(); mouse.x = ev.clientX - r.left; mouse.y = ev.clientY - r.top; mouse.in = true; moveHint(); });
cvs.addEventListener('mouseleave', () => { mouse.in = false; hover = null; tip.style.display = 'none'; hint.style.display = 'none'; });
cvs.addEventListener('mousedown', ev => {
  if (ev.button !== 0) return;
  const r = cvs.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top;
  const tk = inTank(x, y);
  if (tk) {
    const R = tk.R;
    if (x > R.x + R.w - 32 && y < R.y + 32) { tankBig = !tankBig; return; }
    const gain = w.clickTank(tk.lx);
    particles.push({ k: 'coin', text: '+' + fmt(gain), x, y: y - 14, vx: 0, vy: -30, life: 1, max: 1 });
    return;
  }
  if (tankBig) { tankBig = false; return; }
  const e = pickAt(x, y);
  const gain = w.click(e);
  if (e && e.type === 'bush') particles.push({ k: 'sparkle', x: e.x, y: e.y - e.r, vx: 0, vy: -10, life: 0.8, max: 0.8 });
  else if (e) particles.push({ k: 'heart', x, y: y - 6, vx: rand(-8, 8), vy: -30, life: 1, max: 1 });
  else particles.push({ k: 'sparkle', x, y, vx: 0, vy: -8, life: 0.6, max: 0.6 });
  particles.push({ k: 'coin', text: '+' + fmt(gain), x, y: y - 14, vx: rand(-6, 6), vy: -30, life: 1, max: 1 });
});
addEventListener('mouseup', () => {
  if (!placing) return;
  if (mouse.in && !inTank(mouse.x, mouse.y)) w.buy(placing, mouse.x, mouse.y);
  stopPlacing();
});
addEventListener('keydown', ev => { if (ev.key === 'Escape') { if (placing) stopPlacing(); tankBig = false; } });

const tip = document.getElementById('tip'), hint = document.getElementById('hint');
function moveHint() {
  if (!placing || !mouse.in) { hint.style.display = 'none'; return; }
  hint.style.display = 'block'; hint.style.left = mouse.x + 16 + 'px'; hint.style.top = mouse.y + 18 + 'px';
}
const STATE_TXT = {
  hide: 'hiding in a bush!', idle: 'hanging out', walk: 'out for a stroll', seek: 'looking for berries', eat: 'munching',
  sleep: 'fast asleep', flee: 'RUNNING AWAY!', hunt: 'on the hunt', fly: 'buzzing about', sip: 'sipping nectar',
};
function belly(e, word) {
  const hu = e.hunger, col = hu > 0.5 ? 'var(--good)' : hu > 0.25 ? 'var(--warn)' : 'var(--bad)';
  return `<div class="bar"><i style="width:${hu * 100}%;background:${col}"></i></div>${word} ${Math.round(hu * 100)}%`;
}
function updateTip() {
  hover = null; tankHover = null;
  if (!mouse.in || placing) { tip.style.display = 'none'; return; }
  const tk = inTank(mouse.x, mouse.y);
  let h = null;
  if (tk) {
    const e = pickTank(tk.lx, tk.ly);
    if (e) h = `<b>${e.name}</b> · ${TANK_DEF[e.type].label}${belly(e, 'belly')}${e.hunger < 0.3 ? ' · hungry' : ''}`;
  } else if (!tankBig) {
    hover = pickAt(mouse.x, mouse.y);
    const e = hover;
    if (e && e.type === 'bush') {
      const max = w.bushMax(), full = e.berries >= max;
      h = `<b>Berry Bush</b><br>🍓 ${e.berries} / ${max}<div class="bar"><i style="width:${(full ? 1 : e.prog) * 100}%;background:#d6334a"></i></div>` +
        `<span class="trait">${full ? 'full' : w.isNight() ? 'growing slowly (night)' : 'growing'}${e.boost > 0 ? ' · 🐝 pollinated' : ''}${e.fert > 0 ? ' · 🍄 fertilized' : ''}</span>`;
    } else if (e && e.type === 'shroom') {
      h = `<b>${e.name}</b> · Mushroom<br><span class="trait">${e.trait} — ${w.trait(e).d}</span><br>composted ${e.total}`;
    } else if (e) {
      const st = e.hunger <= 0 ? 'STARVING!' : STATE_TXT[e.state] || e.state;
      const tag = !w.isAdult(e) ? ' (baby)' : w.isElder(e) ? ' (elder)' : '';
      h = `<b>${e.name}</b> · ${DEF[e.type].label}${tag}<br><span class="trait">${e.trait} — ${w.trait(e).d}</span>` +
        `${belly(e, e.type === 'bee' ? 'nectar' : 'belly')} · <b style="font-size:12.5px">${st}</b><br>earning ${fmt(w.incomeOf(e))}/s`;
    }
  }
  if (!h) { tip.style.display = 'none'; return; }
  tip.innerHTML = h; tip.style.display = 'block';
  tip.style.left = Math.min(mouse.x + 16, W - tip.offsetWidth - 8) + 'px';
  tip.style.top = Math.min(mouse.y + 16, H - tip.offsetHeight - 8) + 'px';
}

// ---------- panel ----------
const shopEl = document.getElementById('shop'), tankShopEl = document.getElementById('tankShop'), upsEl = document.getElementById('ups');
const rows = {}, tankRows = {};
function iconFor(t, cv) {
  const c = cv.getContext('2d'); cv.width = 104; cv.height = 104; c.scale(2, 2);
  const fake = { id: 3, type: t, x: 26, y: 38, spawnT: 1, face: 1, phase: 0, hunger: 1, starve: 0, age: 999, life: 0, state: 'idle', moving: false, hopH: 0, hp: 0,
    berries: 4, r: 14, hue: 112, boost: 0, fert: 0, shake: 0, color: t === 'fox' ? '#e8833a' : '#efe2cf', alt: 12, n: 2, cap: '#d9473f', trait: 'shy', h: 34 };
  if (t === 'bee') { c.scale(1.6, 1.6); fake.x = 16; fake.y = 30; }
  if (t === 'bunny') { c.translate(-26 * 0.4, -38 * 0.4); c.scale(1.4, 1.4); }
  if (t === 'shroom') { c.translate(-10, -8); c.scale(1.4, 1.4); fake.y = 40; }
  if (TANK_DEF[t]) {
    const g = c.createLinearGradient(0, 0, 0, 52); g.addColorStop(0, '#c9eef4'); g.addColorStop(1, '#6db8cc'); c.fillStyle = g; c.fillRect(0, 0, 52, 52);
    const f = Object.assign(fake, { x: 26, y: t === 'grass' ? 46 : t === 'shrimp' ? 32 : 28, color: '#ff8a3d' });
    c.save(); if (t !== 'grass') { c.translate(26, 28); c.scale(2.2, 2.2); c.translate(-26, -28); }
    ({ grass: drawSeagrass, guppy: drawGuppy, shrimp: drawShrimp, snail: drawSnail })[t](c, f, 0); c.restore();
    return;
  }
  DRAW[t](c, fake, 0);
}
function row(parent, onclick, cls = '') {
  const b = document.createElement('button'); b.className = 'item ' + cls;
  b.innerHTML = `<canvas></canvas><div class="info"><div class="name"><span class="nm"></span><span class="count"></span></div><div class="desc"></div><div class="meta"><span class="cost"></span><span class="inc"></span></div></div>`;
  b.onclick = onclick; parent.appendChild(b); return b;
}
function buildShop() {
  shopEl.innerHTML = ''; tankShopEl.innerHTML = '';
  for (const t of TYPES) {
    rows[t] = row(shopEl, () => shopClick(t)); iconFor(t, rows[t].querySelector('canvas'));
    if (PLACED[t]) {
      rows[t].title = 'Drag onto the meadow to choose the spot';
      rows[t].addEventListener('mousedown', ev => { if (ev.button === 0 && w.S.coins >= w.cost(t)) placing = t; });
    }
  }
  for (const t of TANK_TYPES) { tankRows[t] = row(tankShopEl, () => { if (w.buyTank(t)) refreshUI(); }, 'tank-item'); iconFor(t, tankRows[t].querySelector('canvas')); }
}
function shopClick(t) {
  if (w.S.coins < w.cost(t)) return;
  w.buy(t); refreshUI();
}
let upKey = '';
function refreshUI() {
  const S = w.S;
  document.getElementById('coins').textContent = '🪙 ' + fmt(S.coins);
  document.getElementById('rate').textContent = `+${fmt(w.incomeRate())} /s  ·  click +${fmt(w.clickCoins())}`;
  const counts = w.counts();
  for (const t of TYPES) {
    const b = rows[t], c = w.cost(t), seen = t === 'bush' || S.bought[t] > 0 || S.earned >= DEF[t].cost * 0.4;
    b.querySelector('.nm').textContent = seen ? DEF[t].label : '???';
    b.querySelector('.count').textContent = counts[t] || '';
    b.querySelector('.desc').textContent = seen ? DEF[t].blurb : '';
    b.querySelector('.cost').textContent = '🪙 ' + fmt(c);
    b.querySelector('.inc').textContent = seen ? `+${fmt(DEF[t].inc * Math.pow(2, S.tier[t] || 0))}/s each` : '';
    b.querySelector('canvas').style.filter = seen ? '' : 'brightness(0) opacity(.25)';
    b.classList.toggle('off', S.coins < c || !seen);
    b.classList.toggle('active', placing === t);
  }
  document.getElementById('tankSection').style.display = S.up.aquarium ? '' : 'none';
  if (S.up.aquarium) for (const t of TANK_TYPES) {
    const b = tankRows[t], c = w.tankCost(t), n = S.tank.ents.filter(e => e.type === t).length;
    b.querySelector('.nm').textContent = TANK_DEF[t].label;
    b.querySelector('.count').textContent = n || '';
    b.querySelector('.desc').textContent = TANK_DEF[t].blurb;
    b.querySelector('.cost').textContent = '🪙 ' + fmt(c);
    b.querySelector('.inc').textContent = `+${fmt(TANK_DEF[t].inc)}/s each`;
    b.classList.toggle('off', S.coins < c);
  }
  // upgrades: rebuild only when the set changes
  const ups = w.upgrades(), key = ups.map(u => u.id + u.cost).join('|');
  if (key !== upKey) {
    upKey = key; upsEl.innerHTML = '';
    for (const u of ups) {
      const b = document.createElement('button'); b.className = 'item up'; b.dataset.cost = u.cost;
      b.innerHTML = `<div class="ico">${u.ico}</div><div class="info"><div class="name">${u.name}</div><div class="desc">${u.desc}</div><div class="meta"><span class="cost">🪙 ${fmt(u.cost)}</span></div></div>`;
      b.onclick = () => { if (w.buyUp(u.id)) refreshUI(); };
      upsEl.appendChild(b);
    }
  }
  document.getElementById('upsTitle').style.display = ups.length ? '' : 'none';
  for (const b of upsEl.children) b.classList.toggle('off', S.coins < +b.dataset.cost);
  // berry supply
  const fb = w.foodBalance(), ratio = fb.need ? fb.grow / fb.need : 9, bar = document.getElementById('foodBar');
  bar.style.width = clamp(ratio / 2, 0, 1) * 100 + '%';
  bar.style.background = ratio > 1.3 ? 'var(--good)' : ratio > 0.9 ? 'var(--warn)' : 'var(--bad)';
  const mood = !counts.bunny ? 'Nobody to feed yet' : ratio > 1.6 ? 'Plenty to go around 🌞' : ratio > 1.05 ? 'Comfortable 🙂' : ratio > 0.8 ? 'Getting tight 😬' : 'Not enough food! 😱';
  document.getElementById('foodText').innerHTML = `<span id="foodMood">${mood}</span><br>🍓 ${fb.grow.toFixed(2)}/s grown · ${fb.need.toFixed(2)}/s eaten · ${fb.stock} on bushes` +
    (fb.starving ? `<br><span style="color:var(--bad);font-weight:800">${fb.starving} starving!</span>` : '');
  const sn = w.season(), day = Math.floor(S.time / DAY) + 1;
  document.getElementById('clock').textContent = `${sn.ico} ${sn.name} · Day ${day} ${w.isNight() ? '🌙' : ''}`;
  drawChart();
}
const chart = document.getElementById('chart'), cc = chart.getContext('2d');
const SERIES = ['#5c9c3e', '#c9a27e', '#e8b23a', '#e0702e', '#b85c8a'];
function drawChart() {
  const cw = chart.clientWidth, ch = chart.clientHeight; if (!cw) return;
  if (chart.width !== cw * 2) { chart.width = cw * 2; chart.height = ch * 2; }
  cc.setTransform(2, 0, 0, 2, 0, 0); cc.clearRect(0, 0, cw, ch);
  const hs = w.S.hist; if (hs.length < 2) return;
  const mx = Math.max(4, ...hs.flat());
  cc.strokeStyle = '#f1e6d2'; cc.lineWidth = 1; for (let i = 1; i < 4; i++) { cc.beginPath(); cc.moveTo(0, (ch * i) / 4); cc.lineTo(cw, (ch * i) / 4); cc.stroke(); }
  for (let k = 0; k < SERIES.length; k++) {
    cc.strokeStyle = SERIES[k]; cc.lineWidth = 2; cc.lineJoin = 'round'; cc.beginPath();
    hs.forEach((r, i) => { const x = (i / 179) * cw, y = ch - 3 - ((r[k] || 0) / mx) * (ch - 8); i ? cc.lineTo(x, y) : cc.moveTo(x, y); }); cc.stroke();
  }
  cc.fillStyle = '#b9a68c'; cc.font = '10px ui-rounded,system-ui'; cc.fillText(mx, cw - cc.measureText(mx).width - 2, 10);
}

// ---------- log ----------
function log(msg) {
  const el = document.getElementById('log'), d = document.createElement('div'); d.textContent = msg; el.prepend(d);
  while (el.children.length > 5) el.lastChild.remove();
  setTimeout(() => { d.style.opacity = 0; setTimeout(() => d.remove(), 1000); }, 12000);
}
function drainEvents() {
  for (const ev of w.events) { if (ev.type === 'log') log(ev.msg); else spawnFx(ev); }
  w.events.length = 0;
}

// ---------- save / boot ----------
function save() { try { localStorage.setItem(KEY, JSON.stringify(w.S)); } catch (e) {} }
function boot(fresh) {
  let state = null;
  if (!fresh) try { state = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
  w = Meadow.create({ state: state && state.v === 2 ? state : undefined, W, H });
  if (!state || state.v !== 2) w.start();
  particles = []; ambient = []; bubbles = []; upKey = '';
  document.getElementById('log').innerHTML = '';
  drainEvents();
}
document.getElementById('resetBtn').onclick = () => {
  if (confirm('Start over? This meadow will be gone for good.')) { localStorage.removeItem(KEY); boot(true); refreshUI(); }
};
document.getElementById('speedBtn').onclick = e => { speed = speed === 1 ? 3 : speed === 3 ? 10 : 1; e.target.textContent = `Speed ${speed}×`; };
addEventListener('beforeunload', save);
new ResizeObserver(resize).observe(cvs);

resize();
boot(false);
buildShop(); refreshUI();
const SIM_BUDGET_MS = 7;
let last = performance.now(), uiT = 0, saveT = 0, tipT = 0;
function frame(now) {
  const raw = Math.min(0.1, (now - last) / 1000); last = now;
  // Fast-forward takes several sim steps per frame. On a huge meadow, stop once the
  // frame's sim budget is spent, so the picture stays smooth and time runs a bit slower.
  const simStart = performance.now();
  for (let i = 0, t = simStart; i < speed; i++) {
    w.update(raw);
    const now = performance.now(), step = now - t; t = now;
    if (now - simStart + step > SIM_BUDGET_MS) break; // another step like that one wouldn't fit
  }
  drainEvents();
  tickParticles(raw); tickBubbles(raw);
  draw();
  uiT += raw; if (uiT > 0.25) { uiT = 0; refreshUI(); }
  tipT += raw; if (tipT > 0.08) { tipT = 0; updateTip(); }
  saveT += raw; if (saveT > 10) { saveT = 0; save(); }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
window.__meadow = { get w() { return w; } };
