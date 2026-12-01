// Tiny Meadow — simulation. No DOM; runs in the browser and in Node (tests).
(function (root) {
'use strict';
const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// ---------- tuning ----------
const DAY = 150;               // seconds per day
const SEASON_LEN = DAY * 2;    // two days per season
const YEAR = SEASON_LEN * 4;
const CAP = 10000;             // performance safety net only (holds 60 fps up to here); crowding does the real limiting
const M = 30;                  // world margin
const SZ = 1.5;                // draw scale (also used for reach distances)
const MATURE = { bunny: 35, fox: 60 };

const SEASONS = [
  { id: 'spring', name: 'Spring', ico: '🌸', grow: 1.0, breed: 1.5, drain: 1.0 },
  { id: 'summer', name: 'Summer', ico: '🌻', grow: 1.2, breed: 1.0, drain: 1.0 },
  { id: 'autumn', name: 'Autumn', ico: '🍂', grow: 1.4, breed: 0.5, drain: 1.0 },
  { id: 'winter', name: 'Winter', ico: '❄️', grow: 0.5, breed: 0, drain: 0.7 },
];

const DEF = {
  bush:   { label: 'Berry Bush', cost: 15,   inc: 0.3, growth: 1.2, blurb: 'Grows berries. Bunbuns hide in it.' },
  bunny:  { label: 'Bunbun',     cost: 30,   inc: 1,  blurb: 'Eats berries. Has babies when well fed.' },
  bee:    { label: 'Bumblebee',  cost: 200,  inc: 2,  blurb: 'Makes bushes grow faster.' },
  shroom: { label: 'Mushroom',   cost: 500,  inc: 2,  blurb: 'Turns fallen critters into fertilizer.' },
  fox:    { label: 'Fox',        cost: 1200, inc: 15, growth: 1.25, blurb: 'Hunts bunbuns. Likes a patch of meadow to itself.' },
};
const TYPES = Object.keys(DEF);
const PLACED = { bush: true, shroom: true }; // the player chooses where these go

const TRAITS = {
  bunny: {
    zoomy: { speed: 1.4, drain: 1.1, d: 'always in a hurry' },
    sleepy: { speed: 0.8, drain: 0.85, d: 'naps whenever possible' },
    greedy: { speed: 1, drain: 1.3, d: "eats like there's no tomorrow" },
    dainty: { speed: 1, drain: 0.8, d: 'nibbles politely' },
    curious: { speed: 1.1, drain: 1, d: 'wanders far and wide' },
    cuddly: { speed: 0.95, drain: 1, d: 'loves pets (2× pet coins)' },
  },
  fox: {
    sly: { speed: 1.1, drain: 1, d: 'quiet paws, quick pounce' },
    lazy: { speed: 0.85, drain: 0.8, d: 'would rather be napping' },
    bold: { speed: 1.15, drain: 1.2, d: 'hunts even in daylight' },
    gentle: { speed: 0.9, drain: 0.9, d: 'apologizes to every bunbun' },
  },
  bee: {
    busy: { speed: 1.25, drain: 1.1, d: 'never stops working' },
    dreamy: { speed: 0.85, drain: 0.9, d: 'stops to smell everything' },
    buzzy: { speed: 1, drain: 1, d: 'hums a little tune' },
  },
  shroom: {
    sleepy: { d: 'mostly dozes' },
    chatty: { d: 'whispers to the roots' },
    shy: { d: 'hides under its cap' },
  },
};
const NAMES = {
  a: ['Mo', 'Pip', 'Bun', 'To', 'Mi', 'Lu', 'Bea', 'No', 'Ki', 'Pu', 'Wa', 'Su', 'Ha', 'Clo', 'Dot', 'Fi', 'Ju', 'Bo', 'Ro', 'Tu'],
  b: ['chi', 'ple', 'ny', 'fu', 'mi', 'bo', 'sy', 'lo', 'ko', 'ber', 'bit', 'ps', 'zel', 'nut', 'ver', 'mble', 'do', 'sk'],
  fox: ['Rusty', 'Ember', 'Vix', 'Saffron', 'Maple', 'Cinder', 'Juniper', 'Basil', 'Paprika', 'Tod', 'Copper', 'Ginger', 'Sorrel', 'Hazel', 'Clove', 'Russet', 'Flick', 'Amber'],
  bee: ['Buzz', 'Honey', 'Bumble', 'Pollen', 'Nectar', 'Zuzu', 'Bizzy', 'Beatrix', 'Melly', 'Fuzz', 'Clover', 'Sunny', 'Bram', 'Dandy', 'Waggle'],
  shroom: ['Morel', 'Puff', 'Chanty', 'Porcini', 'Button', 'Truffle', 'Enoki', 'Toadie', 'Spore', 'Inky', 'Oyster', 'Cremini'],
  fish: ['Bubbles', 'Finn', 'Coral', 'Pebble', 'Splash', 'Minnow', 'Kelp', 'Ripple', 'Gill', 'Marina', 'Wiggle', 'Sprat', 'Lulu', 'Opal'],
};
const BUN_COLORS = ['#fbf6ee', '#efe2cf', '#d9c2a5', '#b89a7a', '#cfcfd6', '#9c8572', '#f3e9e0'];
const FOX_COLORS = ['#e8833a', '#e0702e', '#d9894a', '#c8642c'];
const SHROOM_CAPS = ['#d9473f', '#c9763a', '#b85c8a', '#d9a13f'];
const FISH_COLORS = ['#ff8a3d', '#5ab0ff', '#ff6fae', '#ffd23f', '#9b7bff', '#5fd3a8'];

const UPG = [
  { id: 'water', ico: '🚿', name: 'Watering Can', cost: 100, desc: 'Bushes grow 50% faster.', req: S => S.bought.bush >= 2 },
  { id: 'thumb', ico: '👍', name: 'Green Thumb', cost: 150, desc: 'Clicking a bush grows 2 berries.', req: S => S.bought.bush >= 3 },
  { id: 'soil', ico: '🪱', name: 'Rich Soil', cost: 400, desc: 'Bushes hold 4 more berries.', req: S => S.bought.bush >= 5 },
  { id: 'burrow', ico: '🕳️', name: 'Cozy Burrows', cost: 500, desc: 'Bunbuns get hungry 25% slower.', req: S => S.bought.bunny >= 2 },
  { id: 'frost', ico: '🧣', name: 'Frost Cloth', cost: 800, desc: 'Bushes grow twice as fast in winter.', req: S => S.time > SEASON_LEN * 2 },
  { id: 'dance', ico: '💃', name: 'Waggle Dance', cost: 2000, desc: 'Bee boosts are much stronger.', req: S => S.bought.bee >= 2 },
  { id: 'aquarium', ico: '🐠', name: 'Aquarium', cost: 6000, desc: 'Fed fish make the whole meadow earn more.', req: S => S.earned >= 10000 },
  { id: 'den', ico: '🛖', name: 'Snug Den', cost: 5000, desc: 'Foxes need 30% less food.', req: S => S.bought.fox >= 1 },
  { id: 'golden', ico: '✨', name: 'Golden Berries', cost: 150000, desc: 'Everything earns 2× coins.', req: S => S.earned >= 200000 },
];

// Repeatable per-species upgrades: each level doubles that species' coins.
const TIERS = {
  bush:   { name: 'Sweeter Berries', ico: '🍓', cost: 500 },
  bunny:  { name: 'Fluffier Tails',  ico: '🐰', cost: 1000 },
  bee:    { name: 'Honey Jars',      ico: '🍯', cost: 5000 },
  shroom: { name: 'Glowing Caps',    ico: '🍄', cost: 8000 },
  fox:    { name: 'Shiny Coats',     ico: '🦊', cost: 20000 },
};
const TIER_NEED = [3, 10, 25, 50, 100]; // how many of the species you need for each level
const ROMAN = ['I', 'II', 'III', 'IV', 'V'];

// ---------- aquarium tuning ----------
const TW = 300, TH = 180, TTOP = 16, SAND = TH - 24;
const TANK_DEF = {
  grass:  { label: 'Seagrass', cost: 150,  inc: 0.5,  plant: true, blurb: 'Drops food for the others.' },
  snail:  { label: 'Snail',    cost: 300,  inc: 1,  blurb: 'Keeps the glass clean.' },
  shrimp: { label: 'Shrimp',   cost: 600,  inc: 2,  blurb: 'Eats food that sinks to the bottom.' },
  guppy:  { label: 'Guppy',    cost: 1200, inc: 4, blurb: 'Eats food floating in the water.' },
};
const TANK_TYPES = Object.keys(TANK_DEF);

function freshState(seed) {
  return {
    v: 2, seed: seed | 0, coins: 0, earned: 0, time: DAY * 0.04, nextId: 1,
    bought: { bush: 0, bunny: 0, bee: 0, shroom: 0, fox: 0 }, up: {}, tier: {},
    ents: [], flowers: [], deaths: 0, born: 0, deathBy: {}, hist: [], histT: 0, seasonSeen: 0, warned: -1,
    tank: { bought: { grass: 0, snail: 0, shrimp: 0, guppy: 0 }, ents: [], specks: [], algae: 0 },
  };
}

function create(opts = {}) {
  const S = opts.state || freshState(opts.seed != null ? opts.seed : (Math.random() * 1e9) | 0);
  let W = opts.W || 900, H = opts.H || 650;
  const events = [];
  const logTimes = {};
  let byId = new Map(S.ents.map(e => [e.id, e]));
  let counts = {}, adults = {}, targeted = new Map(), hiders = new Map();
  let meadowRate = 0, tankRate = 0, calm = 0;
  // Per-tick spatial indexes, rebuilt by census(). Searches must give exactly the
  // answer a full pass over S.ents would. S.ents is always in ascending id order and
  // a full pass keeps the first strictly-closer match, so among equal distances the
  // lowest id wins; every grid search below applies that same tie-break.
  // Bushes and mushrooms never move, so their grids persist across ticks and are
  // rebuilt only when one dies, the meadow is resized, or the counts disagree.
  let gridPad = 16, deadThisTick = false, staticDirty = true, indexed = false;
  const bushList = [], shroomList = [];
  // Sparse types get bigger cells. 'hunter' holds every fox that is hunting or has
  // started to this tick: a fox only starts hunting during its own update, which
  // files it then, so this index holds every fox a full scan could find hunting.
  const CELLS = { bunny: 48, fox: 160, hunter: 160, bush: 64, shroom: 64 };
  const MOVES = { bunny: true, fox: true, hunter: true };
  const grids = { bunny: new Map(), fox: new Map(), hunter: new Map(), bush: new Map(), shroom: new Map() };
  const hunterFiled = new Set();
  // Fastest anything moves: a fleeing bunbun (2× speed) or a fox chasing at night.
  const MAX_SPEED = Math.max(...Object.values(TRAITS.bunny).map(t => 36 * t.speed * 2), ...Object.values(TRAITS.fox).map(t => 30 * t.speed * 2.3 * 1.1));
  const bushBox = { x0: 0, x1: 0, y0: 0, y1: 0 };
  const cellKey = (cx, cy) => (cx + 1024) * 8192 + (cy + 1024);
  function gridAdd(e, type = e.type) {
    const g = grids[type]; if (!g) return;
    const C = CELLS[type], cx = Math.floor(e.x / C), cy = Math.floor(e.y / C), k = cellKey(cx, cy), a = g.get(k);
    if (a) a.push(e); else g.set(k, [e]);
    if (type === 'fox' && e.state === 'hunt') fileHunter(e);
    if (type === 'bush') {
      if (cx < bushBox.x0) bushBox.x0 = cx; if (cx > bushBox.x1) bushBox.x1 = cx;
      if (cy < bushBox.y0) bushBox.y0 = cy; if (cy > bushBox.y1) bushBox.y1 = cy;
    }
  }
  // Cell range covering radius r around (x, y). Creatures that move may have left the
  // cell they were filed under at the start of the tick; gridPad covers that drift.
  function cellRange(type, x, y, r) {
    const R = r + (MOVES[type] ? gridPad : 0), C = CELLS[type];
    return [Math.floor((x - R) / C), Math.floor((x + R) / C), Math.floor((y - R) / C), Math.floor((y + R) / C)];
  }
  // True only when (dx, dy) is certainly farther than r. The margin dwarfs rounding
  // error, so anything it lets through still gets the exact Math.hypot comparison.
  const surelyBeyond = (dx, dy, r) => dx * dx + dy * dy > r * r * (1 + 1e-9);
  function fileHunter(e) { if (!hunterFiled.has(e)) { hunterFiled.add(e); gridAdd(e, 'hunter'); } }

  // ---------- rng & helpers ----------
  function rng() {
    let t = (S.seed = (S.seed + 0x6D2B79F5) | 0);
    t = Math.imul(t ^ (t >>> 15), 1 | t);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  const rand = (a, b) => a + rng() * (b - a);
  const pick = a => a[(rng() * a.length) | 0];
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  function emit(type, o) { events.push(Object.assign({ type }, o)); if (events.length > 400) events.splice(0, events.length - 400); }
  const log = msg => emit('log', { msg });
  const fx = (k, x, y, o) => emit('fx', Object.assign({ k, x, y }, o));
  function logT(key, msg, gap) { if ((logTimes[key] ?? -1e9) + gap < S.time) { logTimes[key] = S.time; log(msg); } }
  const addCoins = n => { S.coins += n; S.earned += n; };
  const makeName = t => (t === 'bunny' ? pick(NAMES.a) + pick(NAMES.b) : pick(NAMES[t]));
  const pickTrait = t => pick(Object.keys(TRAITS[t]));
  const trait = e => TRAITS[e.type][e.trait];
  const isAdult = e => e.age >= (MATURE[e.type] || 0);
  const isElder = e => e.life > 0 && e.age > e.life * 0.85;
  const inBounds = e => { e.x = clamp(e.x, M, W - M); e.y = clamp(e.y, M + 20, H - M); };

  // ---------- time ----------
  const seasonIdx = () => Math.floor(S.time / SEASON_LEN) % 4;
  const fixed = opts.fixedSeason ? SEASONS.find(x => x.id === opts.fixedSeason) : null; // test hook
  const season = () => fixed || SEASONS[seasonIdx()];
  const seasonProg = () => (S.time % SEASON_LEN) / SEASON_LEN;
  const phase = () => (S.time % DAY) / DAY;
  const light = () => clamp(0.55 + 0.6 * Math.sin(phase() * TAU), 0, 1);
  const isNight = () => light() < 0.3;
  const isWinter = () => season().id === 'winter';

  // ---------- rules ----------
  const bushMax = () => 5 + (S.up.soil ? 4 : 0);
  function bushRate(b) {
    let r = 0.2 * (S.up.water ? 1.5 : 1) * season().grow;
    if (isWinter() && S.up.frost) r *= 2;
    if (b.boost > 0) r *= S.up.dance ? 2.6 : 1.75;
    if (b.fert > 0) r *= 1.6;
    if (isNight()) r *= 0.5;
    return r;
  }
  function bunnyDrain(e) {
    return 0.032 * trait(e).drain * (S.up.burrow ? 0.75 : 1) * (e.state === 'sleep' ? (isWinter() ? 0.3 : 0.4) : 1) * season().drain;
  }
  const goldMult = () => (S.up.golden ? 2 : 1);
  function incomeOf(e) {
    let r = DEF[e.type].inc * Math.pow(2, (S.tier && S.tier[e.type]) || 0);
    if (e.hunger != null) { r *= clamp(e.hunger / 0.3, 0, 1); if (!isAdult(e)) r *= 0.35; }
    return r * goldMult() * (1 + calm);
  }
  const cost = t => Math.ceil(DEF[t].cost * Math.pow(DEF[t].growth || 1.15, S.bought[t]));
  const incomeRate = () => meadowRate + tankRate;
  const clickCoins = () => 1 + incomeRate() * 0.04;

  // ---------- entities ----------
  function make(type, x, y, o = {}) {
    const e = { id: S.nextId++, type, x, y, spawnT: 0, face: rng() < 0.5 ? -1 : 1, emote: null, emoteT: 0, emoteMax: 1, acc: 0, phase: rng() * 10 };
    if (type === 'bush') Object.assign(e, { berries: 2, prog: 0, boost: 0, fert: 0, shake: 0, r: rand(15, 19), hue: rand(95, 128) });
    else if (type === 'shroom') Object.assign(e, { name: makeName(type), trait: pickTrait(type), cd: rand(1, 3), eaten: 0, total: 0, cap: pick(SHROOM_CAPS), n: 1 + ((rng() * 3) | 0) });
    else {
      const life = type === 'bunny' ? rand(540, 780) : type === 'fox' ? rand(900, 1200) : 0;
      const mature = MATURE[type] || 0;
      Object.assign(e, {
        hunger: o.baby ? 0.6 : 0.85, starve: 0, state: 'idle', stateT: rand(0.5, 2), tx: x, ty: y, tgt: 0,
        age: o.baby ? 0 : mature + rand(0, life * 0.1), life, breedCd: rand(25, 50),
        name: makeName(type), trait: o.trait || pickTrait(type), hp: 0, hopH: 0, moving: false, petCd: 0,
      });
    }
    if (type === 'bunny') e.color = o.color || pick(BUN_COLORS);
    if (type === 'fox') e.color = pick(FOX_COLORS);
    if (type === 'bee') e.alt = 24;
    S.ents.push(e); byId.set(e.id, e);
    if (type === 'bush' || type === 'shroom') { if (!staticDirty) { (type === 'bush' ? bushList : shroomList).push(e); gridAdd(e); } }
    else if (indexed) gridAdd(e);
    return e;
  }
  function freeSpot() {
    let best = null, bd = -1;
    for (let i = 0; i < 30; i++) {
      const p = { x: rand(M + 20, W - M - 20), y: rand(M + 40, H - M - 10) };
      let d = 1e9;
      for (const e of S.ents) if (e.type === 'bush' || e.type === 'shroom') d = Math.min(d, dist(p, e));
      if (d > bd) { bd = d; best = p; }
    }
    return best;
  }
  /**
   * Nearest creature of `type` within maxD that passes pred (same answer as a full scan).
   * Searches rings of cells outward. A creature filed k rings out is at least
   * (k-1)*cell - pad away, so once that exceeds the best distance so far, stop.
   */
  function nearest(type, e, pred, maxD) {
    const g = grids[type], C = CELLS[type], pad = MOVES[type] ? gridPad : 0;
    const cx0 = Math.floor(e.x / C), cy0 = Math.floor(e.y / C), maxK = Math.ceil((maxD + pad) / C) + 1;
    let best = null, bd = maxD;
    const ex = e.x, ey = e.y;
    for (let k = 0; k <= maxK; k++) {
      if ((k - 1) * C - pad > bd) break;
      // The cells of ring k: whole top and bottom rows, then the left and right columns between them.
      const side = 2 * k + 1, cells = k === 0 ? 1 : side * 2 + (side - 2) * 2;
      for (let j = 0; j < cells; j++) {
        let cx, cy;
        if (k === 0) { cx = cx0; cy = cy0; }
        else if (j < side * 2) { cx = cx0 - k + (j >> 1); cy = j & 1 ? cy0 + k : cy0 - k; }
        else { const i = j - side * 2; cx = i & 1 ? cx0 + k : cx0 - k; cy = cy0 - k + 1 + (i >> 1); }
        const a = g.get(cellKey(cx, cy)); if (!a) continue;
        for (let n = 0; n < a.length; n++) {
          const o = a[n];
          if (o === e || o.dead) continue;
          const dx = o.x - ex, dy = o.y - ey;
          if (surelyBeyond(dx, dy, bd) || !pred(o)) continue;
          const d = Math.hypot(dx, dy);
          if (d < bd || (d === bd && best && o.id < best.id)) { bd = d; best = o; }
        }
      }
    }
    return best;
  }
  function bunnyNeighbours(e, r) {
    const g = grids.bunny, [x0, x1, y0, y1] = cellRange('bunny', e.x, e.y, r);
    let n = 0;
    for (let cx = x0; cx <= x1; cx++) for (let cy = y0; cy <= y1; cy++) {
      const a = g.get(cellKey(cx, cy));
      if (a) for (const o of a) if (o !== e && !o.dead && Math.abs(o.x - e.x) < r && Math.hypot(o.x - e.x, o.y - e.y) < r) n++;
    }
    return n;
  }
  /** Calls fn for each creature of a static type (bush, shroom) closer than r to p. */
  function eachNear(type, p, r, fn) {
    const g = grids[type], [x0, x1, y0, y1] = cellRange(type, p.x, p.y, r);
    for (let cx = x0; cx <= x1; cx++) for (let cy = y0; cy <= y1; cy++) {
      const a = g.get(cellKey(cx, cy));
      if (a) for (const o of a) if (Math.hypot(o.x - p.x, o.y - p.y) < r && fn(o) === true) return true;
    }
    return false;
  }
  function moveTo(e, tx, ty, sp, dt) {
    const dx = tx - e.x, dy = ty - e.y, d = Math.hypot(dx, dy);
    if (d < 1.5) { e.moving = false; return true; }
    const s = Math.min(d, sp * dt); e.x += (dx / d) * s; e.y += (dy / d) * s;
    if (Math.abs(dx) > 0.3) e.face = dx > 0 ? 1 : -1;
    e.moving = true;
    return d - s < 1.5;
  }
  function emote(e, em, dur = 1.6) { e.emote = em; e.emoteT = dur; e.emoteMax = dur; }
  function wanderTarget(e, rad) { e.tx = clamp(e.x + rand(-rad, rad), M, W - M); e.ty = clamp(e.y + rand(-rad, rad), M + 20, H - M); }

  function kill(e, why, killer) {
    if (e.dead) return;
    e.dead = true; deadThisTick = true; S.deaths++; S.deathBy[why] = (S.deathBy[why] || 0) + 1;
    fx('ghost', e.x, e.y - 10);
    if (S.flowers.length < 60) S.flowers.push({ x: e.x, y: e.y, t: 0, life: 120, hue: pick([330, 50, 280, 200, 0]) });
    const L = DEF[e.type].label;
    if (why === 'starved') logT('starve', `😢 ${e.name} the ${L} starved`, 4);
    if (why === 'caught') logT('caught', `🦊 ${killer.name} caught ${e.name}`, 4);
    if (why === 'old') logT('old', `🌼 ${e.name} lived a long, happy life`, 6);
  }

  // ---------- updates ----------
  function census() {
    counts = { bush: 0, bunny: 0, bee: 0, shroom: 0, fox: 0 }; adults = { bunny: 0, fox: 0 };
    targeted.clear(); hiders.clear();
    for (const t of ['bunny', 'fox', 'hunter']) for (const a of grids[t].values()) a.length = 0;
    hunterFiled.clear();
    indexed = true;
    for (const e of S.ents) {
      counts[e.type]++;
      if (MOVES[e.type]) gridAdd(e);
      if (e.age != null && isAdult(e) && !isElder(e)) adults[e.type] = (adults[e.type] || 0) + 1;
      if (e.tgt && e.state === 'seek') targeted.set(e.tgt, (targeted.get(e.tgt) || 0) + 1);
      if (e.tgt && e.state === 'hide') hiders.set(e.tgt, (hiders.get(e.tgt) || 0) + 1);
    }
    if (staticDirty || counts.bush !== bushList.length || counts.shroom !== shroomList.length) rebuildStatic();
  }
  function rebuildStatic() {
    for (const t of ['bush', 'shroom']) for (const a of grids[t].values()) a.length = 0;
    bushBox.x0 = bushBox.y0 = Infinity; bushBox.x1 = bushBox.y1 = -Infinity;
    bushList.length = shroomList.length = 0;
    for (const e of S.ents) if (e.type === 'bush' || e.type === 'shroom') { (e.type === 'bush' ? bushList : shroomList).push(e); gridAdd(e); }
    staticDirty = false;
  }
  function lifeTick(e, dt, drain, starveLimit) {
    e.age += dt;
    if (e.life > 0 && e.age >= e.life) { kill(e, 'old'); return false; }
    e.hunger -= drain * dt;
    if (e.hunger <= 0) {
      e.hunger = 0; e.starve += dt;
      if (rng() < dt * 0.4) emote(e, pick(['😢', '😩', '🥺']), 1.4);
      if (e.starve > starveLimit) { kill(e, 'starved'); return false; }
    } else e.starve = Math.max(0, e.starve - dt * 2);
    return true;
  }
  function findBush(e) {
    // Score = distance + a crowding penalty, so score >= distance. Bushes in ring k of
    // cells around the bunbun are at least (k-1)*CELL away; once that exceeds the best
    // score, nothing farther out can win. Bushes never move, so no drift padding.
    const g = grids.bush, CELL = CELLS.bush, cx0 = Math.floor(e.x / CELL), cy0 = Math.floor(e.y / CELL);
    const maxK = Math.max(cx0 - bushBox.x0, bushBox.x1 - cx0, cy0 - bushBox.y0, bushBox.y1 - cy0);
    let best = null, bs = 1e9;
    const visit = (cx, cy) => {
      const a = g.get(cellKey(cx, cy)); if (!a) return;
      for (const b of a) {
        if (b.berries < 1) continue;
        const s = Math.hypot(b.x - e.x, b.y - e.y) + 60 * ((targeted.get(b.id) || 0) / Math.max(1, b.berries));
        if (s < bs || (s === bs && best && b.id < best.id)) { bs = s; best = b; }
      }
    };
    for (let k = 0; k <= maxK; k++) {
      if ((k - 1) * CELL > bs) break;
      if (k === 0) { visit(cx0, cy0); continue; }
      for (let cx = cx0 - k; cx <= cx0 + k; cx++) { visit(cx, cy0 - k); visit(cx, cy0 + k); }
      for (let cy = cy0 - k + 1; cy <= cy0 + k - 1; cy++) { visit(cx0 - k, cy); visit(cx0 + k, cy); }
    }
    return best;
  }
  function trySleep(e, night, dt) {
    // night: sleep until morning. winter: long naps any time of day.
    if (night && e.hunger > 0.3 && rng() < dt * (e.trait === 'sleepy' ? 1.5 : 0.6)) { e.state = 'sleep'; e.stateT = 0; return true; }
    if (isWinter() && e.hunger > 0.3 && rng() < dt * 1.0) { e.state = 'sleep'; e.stateT = rand(15, 30); return true; }
    if (e.trait === 'sleepy' && rng() < dt * 0.04) { e.state = 'sleep'; e.stateT = 8; return true; }
    return false;
  }
  function updBunny(e, dt) {
    const T = trait(e), night = isNight();
    if (!lifeTick(e, dt, bunnyDrain(e), 14)) return;
    e.breedCd -= dt;
    const adult = isAdult(e), elder = isElder(e);
    const sp = 36 * T.speed * (adult ? 1 : 0.8) * (elder ? 0.75 : 1);
    const fox = nearest('hunter', e, f => f.state === 'hunt', e.state === 'hide' ? 160 : 110);
    if (fox && e.state !== 'flee' && e.state !== 'hide') { e.state = 'flee'; e.tgt = 0; emote(e, '❗', 1.2); }
    switch (e.state) {
      case 'flee': {
        let b = byId.get(e.tgt);
        if (!b || b.dead || (hiders.get(b.id) || 0) >= 2) { b = nearest('bush', e, o => (hiders.get(o.id) || 0) < 2, 130); e.tgt = b ? b.id : 0; }
        if (b) {
          const side = e.x < b.x ? -1 : 1;
          if (moveTo(e, b.x + side * b.r * 0.7, b.y - 2, sp * 2, dt)) {
            e.state = 'hide'; e.stateT = 3; hiders.set(b.id, (hiders.get(b.id) || 0) + 1); emote(e, '🙈', 1.2);
          }
        } else if (fox) {
          const dx = e.x - fox.x, dy = e.y - fox.y, d = Math.hypot(dx, dy) || 1;
          moveTo(e, e.x + (dx / d) * 40, e.y + (dy / d) * 40, sp * 2, dt);
        }
        if (fox) e.stateT = 1.5; else { e.stateT -= dt; if (e.stateT <= 0 && !b) e.state = 'idle'; }
        break;
      }
      case 'hide': {
        e.moving = false;
        const b = byId.get(e.tgt);
        if (fox) e.stateT = 3; else e.stateT -= dt;
        if (!b || b.dead || e.stateT <= 0 || e.hunger < 0.1) { e.state = 'idle'; e.stateT = rand(0.5, 1.5); e.tgt = 0; }
        break;
      }
      case 'idle':
        e.moving = false; e.stateT -= dt;
        if (e.hunger < (e.trait === 'greedy' ? 0.65 : 0.55)) { e.state = 'seek'; e.tgt = 0; break; }
        if (trySleep(e, night, dt)) break;
        if (adult && !elder && e.hunger > 0.7 && e.breedCd <= 0 && adults.bunny >= 2 && S.ents.length < CAP && rng() < dt * 0.2 * season().breed / (1 + 0.5 * bunnyNeighbours(e, 45))) {
          e.hunger -= 0.3; e.breedCd = rand(45, 75); emote(e, '💞', 2);
          const kid = make('bunny', clamp(e.x + rand(-12, 12), M, W - M), clamp(e.y + rand(-6, 10), M + 20, H - M),
            { baby: true, color: rng() < 0.7 ? e.color : undefined, trait: rng() < 0.6 ? e.trait : undefined });
          S.born++;
          logT('bunbirth', `🐣 ${kid.name} the bunbun was born!`, 6);
          break;
        }
        if (e.stateT <= 0) { wanderTarget(e, e.trait === 'curious' ? 180 : 90); e.state = 'walk'; }
        break;
      case 'walk':
        if (moveTo(e, e.tx, e.ty, sp, dt)) { e.state = 'idle'; e.stateT = rand(1, 3.5); }
        if (e.hunger < 0.5) { e.state = 'seek'; e.tgt = 0; }
        break;
      case 'seek': {
        let b = byId.get(e.tgt);
        if (!b || b.dead || b.berries < 1) {
          b = findBush(e);
          if (!b) { e.state = 'idle'; e.stateT = rand(2, 4); emote(e, pick(['😟', '🥺', '❓']), 1.5); break; }
          e.tgt = b.id; const a = rng() * TAU;
          e.tx = b.x + Math.cos(a) * (b.r * SZ + 8); e.ty = b.y + Math.abs(Math.sin(a)) * 6 + 2;
        }
        if (moveTo(e, e.tx, e.ty, sp * 1.1, dt)) { e.state = 'eat'; e.stateT = 1.1; e.face = b.x > e.x ? 1 : -1; }
        break;
      }
      case 'eat': {
        e.moving = false; e.stateT -= dt;
        if (e.stateT <= 0) {
          const b = byId.get(e.tgt);
          if (b && !b.dead && b.berries >= 1) {
            b.berries--; b.shake = 0.5; e.hunger = Math.min(1, e.hunger + 0.34);
            if (rng() < 0.25) emote(e, pick(['💕', '😋', '🍓']), 1.2);
            fx('crumbs', e.x + e.face * 8, e.y - 6);
          }
          e.state = e.hunger < 0.8 ? 'seek' : 'idle'; e.tgt = 0; e.stateT = rand(1, 2);
        }
        break;
      }
      case 'sleep':
        e.moving = false; e.stateT -= dt;
        if (e.hunger < 0.25 || (!night && e.stateT <= 0)) { e.state = 'idle'; e.stateT = rand(0.5, 1.5); }
        break;
    }
  }
  function updFox(e, dt) {
    const T = trait(e), night = isNight();
    // Territory: other grown foxes nearby mean competition for food.
    const adult = isAdult(e), elder = isElder(e);
    let rivals = 0, rival = null;
    if (adult) {
      const [x0, x1, y0, y1] = cellRange('fox', e.x, e.y, 170);
      for (let cx = x0; cx <= x1; cx++) for (let cy = y0; cy <= y1; cy++) {
        const a = grids.fox.get(cellKey(cx, cy)); if (!a) continue;
        for (const o of a) if (o !== e && !o.dead && !surelyBeyond(o.x - e.x, o.y - e.y, 170) && isAdult(o) && Math.hypot(o.x - e.x, o.y - e.y) < 170) { rivals++; if (!rival || o.id > rival.id) rival = o; }
      }
    }
    const drain = 0.009 * T.drain * (S.up.den ? 0.7 : 1) * (e.state === 'sleep' ? 0.5 : 1) * (1 + 0.35 * rivals);
    if (!lifeTick(e, dt, drain, 30)) return;
    e.breedCd -= dt;
    if (rivals > 1 && e.state !== 'sleep' && rng() < dt * 0.15) emote(e, '😾', 1.4);
    const vision = night ? 260 : 200;
    const huntAt = night ? 0.6 : e.trait === 'bold' ? 0.45 : 0.25;
    const sp = 30 * T.speed * (adult ? 1 : 0.8) * (elder ? 0.8 : 1);
    switch (e.state) {
      case 'idle':
        e.moving = false; e.stateT -= dt;
        if (e.hunger < huntAt && adult) { e.state = 'hunt'; e.stateT = rand(8, 11); e.tgt = 0; break; }
        if (!night && e.hunger > 0.4 && rng() < dt * 0.5) { e.state = 'sleep'; break; }
        if (adult && !elder && e.hunger > 0.75 && e.breedCd <= 0 && adults.fox >= 2 && rivals <= 1 && S.ents.length < CAP && rng() < dt * 0.03 * season().breed) {
          e.hunger -= 0.25; e.breedCd = rand(200, 300); emote(e, '💞', 2);
          const kid = make('fox', e.x + rand(-14, 14), e.y + rand(-6, 10), { baby: true, trait: rng() < 0.6 ? e.trait : undefined });
          S.born++;
          log(`🦊 A fox kit named ${kid.name} was born!`);
          break;
        }
        if (e.stateT <= 0) {
          wanderTarget(e, 140);
          if (rival && rivals > 1) { e.tx = clamp(e.x + (e.x - rival.x), M, W - M); e.ty = clamp(e.y + (e.y - rival.y), M + 20, H - M); } // move off a crowded patch
          e.state = 'walk';
        }
        break;
      case 'walk':
        if (moveTo(e, e.tx, e.ty, sp, dt)) { e.state = 'idle'; e.stateT = rand(2, 5); }
        break;
      case 'hunt': {
        // A fox can only chase what it can see, so sparse bunbuns are hard to find.
        e.stateT -= dt;
        let prey = byId.get(e.tgt);
        if (!prey || prey.dead || rng() < dt) { prey = nearest('bunny', e, o => o.state !== 'hide', vision); e.tgt = prey ? prey.id : 0; }
        if (prey && prey.state === 'hide') { prey = null; e.tgt = 0; }
        if (e.stateT <= 0) { e.state = 'idle'; e.stateT = rand(3, 6); emote(e, pick(['😮‍💨', '😤']), 1.4); break; }
        if (!prey) { if (moveTo(e, e.tx, e.ty, sp * 1.3, dt)) wanderTarget(e, 200); break; } // prowl
        moveTo(e, prey.x, prey.y, sp * 2.3 * (night ? 1.1 : 1), dt);
        if (dist(e, prey) < 14) { kill(prey, 'caught', e); e.hunger = Math.min(1, e.hunger + 0.5); e.state = 'eat'; e.stateT = 2.5; emote(e, '😋', 2); }
        break;
      }
      case 'eat': e.moving = false; e.stateT -= dt; if (e.stateT <= 0) { e.state = 'idle'; e.stateT = rand(2, 4); } break;
      case 'sleep':
        e.moving = false;
        if (night || e.hunger < 0.3) { e.state = 'idle'; e.stateT = rand(0.5, 2); }
        break;
    }
  }
  function updBee(e, dt) {
    const T = trait(e), night = isNight(), rest = night || isWinter();
    if (!lifeTick(e, dt, e.state === 'sleep' ? 0 : 0.025 * T.drain, 20)) return;
    const sp = 55 * T.speed;
    const altT = e.state === 'sleep' || e.state === 'sip' ? 12 : 24;
    e.alt += (altT - e.alt) * Math.min(1, dt * 3);
    switch (e.state) {
      case 'idle': case 'walk': {
        const bushes = bushList;
        if (!bushes.length) {
          if (e.state === 'idle') { wanderTarget(e, 150); e.state = 'walk'; }
          if (moveTo(e, e.tx, e.ty, sp * 0.6, dt)) e.state = 'idle';
          break;
        }
        const b = pick(bushes);
        e.tgt = b.id; e.tx = b.x + rand(-8, 8); e.ty = b.y - b.r * 0.6 + rand(-4, 4); e.state = 'fly';
        break;
      }
      case 'fly': {
        const b = byId.get(e.tgt);
        if (!b || b.dead) { e.state = 'idle'; break; }
        e.x += Math.sin(S.time * 4 + e.phase) * 0.6; e.y += Math.cos(S.time * 3.3 + e.phase) * 0.4;
        if (moveTo(e, e.tx, e.ty, sp, dt)) { if (rest) { e.state = 'sleep'; break; } e.state = 'sip'; e.stateT = rand(1.5, 2.5); }
        break;
      }
      case 'sip': {
        e.moving = false; e.stateT -= dt;
        if (e.stateT <= 0) {
          const b = byId.get(e.tgt);
          if (b && !b.dead) { b.boost = 10; e.hunger = Math.min(1, e.hunger + 0.4); fx('sparkle', b.x, b.y - b.r); }
          e.state = rest ? 'fly' : 'idle';
        }
        break;
      }
      case 'sleep': e.moving = false; if (!rest) e.state = 'idle'; break;
    }
  }
  function updBush(e, dt) {
    const max = bushMax();
    if (e.berries < max) { e.prog += bushRate(e) * dt; while (e.prog >= 1 && e.berries < max) { e.prog -= 1; e.berries++; } }
    else e.prog = 0;
    if (e.boost > 0) e.boost -= dt;
    if (e.fert > 0) e.fert -= dt;
    if (e.shake > 0) e.shake -= dt;
  }
  function updShroom(e, dt) {
    e.cd -= dt;
    if (e.cd > 0) return;
    e.cd = rand(2, 3);
    let best = null, bd = 130;
    for (const f of S.flowers) { const d = Math.hypot(f.x - e.x, f.y - e.y); if (!f.eaten && d < bd) { bd = d; best = f; } }
    if (!best) return;
    best.eaten = true;
    const gain = 10 * goldMult();
    addCoins(gain);
    fx('coin', e.x, e.y - 24, { text: '+' + gain });
    fx('compost', best.x, best.y, { tx: e.x, ty: e.y });
    eachNear('bush', e, 120, b => { b.fert = 60; });
    emote(e, pick(['😋', '✨', '🌱']), 1.2);
    e.total++; e.eaten++;
    if (e.eaten >= 4) {
      e.eaten = 0;
      for (let i = 0; i < 6 && S.ents.length < CAP; i++) {
        const a = rng() * TAU, r = rand(45, 75);
        const p = { x: clamp(e.x + Math.cos(a) * r, M, W - M), y: clamp(e.y + Math.sin(a) * r * 0.8, M + 20, H - M) };
        if (eachNear('shroom', p, 45, () => true) || eachNear('bush', p, 30, () => true)) continue;
        make('shroom', p.x, p.y);
        logT('spread', '🍄 The mushrooms are spreading', 20);
        break;
      }
    }
  }

  // ---------- aquarium ----------
  const tankPlants = () => S.tank.ents.filter(e => e.type === 'grass').length;
  const tankCritters = () => S.tank.ents.length - tankPlants();
  const tankCost = t => Math.ceil(TANK_DEF[t].cost * Math.pow(1.2, S.tank.bought[t]));
  function makeTank(type) {
    const e = { id: S.nextId++, type, spawnT: 0, phase: rng() * 10, face: rng() < 0.5 ? -1 : 1, acc: 0 };
    if (type === 'grass') Object.assign(e, { x: rand(18, TW - 18), y: SAND + 4, h: rand(40, 78), cd: rand(1, 3), hue: rand(110, 160) });
    else {
      Object.assign(e, { hunger: 0.8, name: pick(NAMES.fish), state: 'wander', stateT: 0 });
      if (type === 'guppy') Object.assign(e, { x: rand(30, TW - 30), y: rand(TTOP + 20, SAND - 30), color: pick(FISH_COLORS) });
      if (type === 'shrimp') Object.assign(e, { x: rand(20, TW - 20), y: SAND });
      if (type === 'snail') Object.assign(e, { x: rand(20, TW - 20), y: rand(TTOP + 20, SAND - 10) });
      e.tx = e.x; e.ty = e.y;
    }
    S.tank.ents.push(e);
    return e;
  }
  function tankMove(e, sp, dt) {
    const dx = e.tx - e.x, dy = e.ty - e.y, d = Math.hypot(dx, dy);
    if (d < 1) return true;
    const s = Math.min(d, sp * dt); e.x += (dx / d) * s; e.y += (dy / d) * s;
    if (Math.abs(dx) > 0.4) e.face = dx > 0 ? 1 : -1;
    return d - s < 1;
  }
  function updateTank(dt) {
    const T = S.tank;
    tankRate = 0; calm = 0;
    if (!S.up.aquarium) return;
    const night = isNight(), pace = night ? 0.6 : 1;
    let fedCritters = 0, cleaners = 0;
    for (const e of T.ents) {
      e.spawnT = Math.min(1, e.spawnT + dt * 2);
      if (e.type === 'grass') {
        e.cd -= dt;
        if (e.cd <= 0) {
          e.cd = rand(2.5, 4);
          if (T.specks.length < 60) T.specks.push({ x: e.x + rand(-6, 6), y: SAND - rand(10, e.h), vx: rand(-3, 3), vy: rand(-5, -2), settled: false, life: 50 });
        }
      } else if (e.type === 'guppy') {
        e.hunger = Math.max(0, e.hunger - 0.02 * dt);
        let food = null;
        if (e.hunger < 0.75) {
          let bd = 160;
          for (const s of T.specks) { if (s.settled) continue; const d = Math.hypot(s.x - e.x, s.y - e.y); if (d < bd) { bd = d; food = s; } }
        }
        if (food) {
          e.tx = food.x; e.ty = food.y; tankMove(e, 30 * pace, dt);
          if (Math.hypot(food.x - e.x, food.y - e.y) < 4) { food.eaten = true; e.hunger = Math.min(1, e.hunger + 0.25); }
        } else if (tankMove(e, 14 * pace, dt)) { e.tx = rand(20, TW - 20); e.ty = rand(TTOP + 14, SAND - 20); }
      } else if (e.type === 'shrimp') {
        e.hunger = Math.max(0, e.hunger - 0.015 * dt);
        let food = null;
        if (e.hunger < 0.8) {
          let bd = 200;
          for (const s of T.specks) { if (!s.settled) continue; const d = Math.abs(s.x - e.x); if (d < bd) { bd = d; food = s; } }
        }
        e.ty = SAND;
        if (food) {
          e.tx = food.x; tankMove(e, 11 * pace, dt);
          if (Math.abs(food.x - e.x) < 4) { food.eaten = true; e.hunger = Math.min(1, e.hunger + 0.25); }
        } else {
          e.stateT -= dt;
          if (e.stateT <= 0 && tankMove(e, 6 * pace, dt)) { e.tx = rand(16, TW - 16); e.stateT = rand(1, 4); }
        }
      } else if (e.type === 'snail') {
        e.hunger = Math.max(0, e.hunger - 0.008 * dt);
        if (T.algae > 0.03) { e.hunger = Math.min(1, e.hunger + 0.03 * dt); cleaners++; }
        if (tankMove(e, 3, dt)) { e.tx = rand(16, TW - 16); e.ty = rand(TTOP + 16, SAND - 6); }
      }
      if (e.hunger != null) {
        if (e.hunger > 0.3) fedCritters++;
        const inc = TANK_DEF[e.type].inc * clamp(e.hunger / 0.3, 0, 1) * goldMult();
        tankRate += inc;
      } else tankRate += TANK_DEF[e.type].inc * goldMult();
    }
    for (const s of T.specks) {
      if (s.settled) { s.life -= dt; continue; }
      s.vy = Math.min(6, s.vy + 2 * dt);
      s.x = clamp(s.x + s.vx * dt + Math.sin(S.time * 2 + s.y * 0.1) * 0.05, 6, TW - 6);
      s.y = Math.max(TTOP + 2, s.y + s.vy * dt);
      if (s.y >= SAND - 1) { s.y = SAND - 1; s.settled = true; }
    }
    T.specks = T.specks.filter(s => !s.eaten && s.life > 0);
    // More life means murkier water; snails clean it.
    T.algae = clamp(T.algae + dt * 0.0012 * (1 + tankPlants() * 0.15 + tankCritters() * 0.12) - cleaners * dt * 0.004, 0, 1);
    calm = 0.25 * (1 - Math.exp(-fedCritters / 6)) * (1 - T.algae * 0.5); // diminishing returns

    addCoins(tankRate * dt);
  }

  // ---------- main tick ----------
  function update(dt) {
    S.time += dt;
    gridPad = MAX_SPEED * dt + 16; // fastest move this tick, plus a fox kit nudged back inside the meadow
    census();
    const si = Math.floor(S.time / SEASON_LEN);
    if (si !== S.seasonSeen) { S.seasonSeen = si; log(`${season().ico} ${season().name} is here`); }
    if (season().id === 'autumn' && seasonProg() > 0.5 && S.warned !== si) { S.warned = si; log('❄️ Winter starts tomorrow. Bushes will barely grow.'); }
    updateTank(dt); // sets calm, used by meadow income below
    meadowRate = 0;
    for (const e of S.ents) {
      if (e.dead) continue;
      e.spawnT = Math.min(1, e.spawnT + dt * 2.5);
      if (e.emoteT > 0) e.emoteT -= dt;
      if (e.petCd > 0) e.petCd -= dt;
      if (e.type === 'bush') updBush(e, dt);
      else if (e.type === 'bunny') updBunny(e, dt);
      else if (e.type === 'fox') { updFox(e, dt); if (e.state === 'hunt') fileHunter(e); }
      else if (e.type === 'bee') updBee(e, dt);
      else updShroom(e, dt);
      if (e.dead) continue;
      if (e.hunger != null) {
        inBounds(e);
        if (e.moving && e.type !== 'bee') {
          e.hp += dt * (e.type === 'bunny' ? 11 : 9) * (e.state === 'flee' || e.state === 'hunt' ? 1.6 : 1);
          e.hopH = Math.abs(Math.sin(e.hp)) * (e.type === 'bunny' ? 5 : 1.5);
        } else e.hopH *= 0.7;
      }
      const inc = incomeOf(e);
      meadowRate += inc; addCoins(inc * dt); e.acc += inc * dt;
      if (e.acc >= Math.max(5, inc * 6)) { fx('coin', e.x, e.y - 26, { amount: e.acc }); e.acc = 0; }
    }
    if (deadThisTick) {
      deadThisTick = false;
      for (const e of S.ents) if (e.dead) { byId.delete(e.id); if (e.type === 'bush' || e.type === 'shroom') staticDirty = true; }
      S.ents = S.ents.filter(e => !e.dead);
    }
    for (const f of S.flowers) f.t += dt;
    S.flowers = S.flowers.filter(f => f.t < f.life && !f.eaten);
    S.histT += dt;
    if (S.histT >= 2) {
      S.histT = 0;
      S.hist.push([counts.bush, counts.bunny, counts.bee, counts.fox, counts.shroom]);
      if (S.hist.length > 180) S.hist.shift();
    }
  }
  function step(seconds, dt = 0.1) { for (let t = 0; t < seconds - 1e-9; t += dt) update(dt); }

  // ---------- player actions ----------
  function buy(t, x, y) {
    const c = cost(t);
    if (S.coins < c || S.ents.length >= CAP) return null;
    S.coins -= c; S.bought[t]++;
    if (x == null) { const p = PLACED[t] ? freeSpot() : { x: rand(M + 20, W - M - 20), y: rand(M + 40, H - M - 10) }; x = p.x; y = p.y; }
    const e = make(t, clamp(x, M, W - M), clamp(y, M + 20, H - M));
    fx('poof', e.x, e.y - 10);
    if (!PLACED[t]) emote(e, pick(['👋', '✨', '😊']), 1.8);
    if (S.bought[t] === 1) {
      const m = { bunny: `🐰 ${e.name} hopped into the meadow!`, bee: `🐝 ${e.name} buzzed in!`, fox: `🦊 ${e.name} slinks in from the woods…`, shroom: `🍄 ${e.name} popped up!` }[t];
      if (m) log(m);
    }
    census();
    return e;
  }
  // Everything the player could buy in the upgrades list right now.
  function upgrades() {
    const list = UPG.filter(u => !S.up[u.id] && u.req(S)).map(u => ({ id: u.id, ico: u.ico, name: u.name, desc: u.desc, cost: u.cost }));
    S.tier = S.tier || {};
    for (const t of TYPES) {
      const lvl = S.tier[t] || 0, T = TIERS[t];
      if (lvl >= TIER_NEED.length || counts[t] < TIER_NEED[lvl]) continue;
      const who = t === 'bush' ? 'Bushes' : DEF[t].label + (t === 'bunny' ? 's' : t === 'fox' ? 'es' : 's');
      list.push({ id: 'tier:' + t, ico: T.ico, name: `${T.name} ${ROMAN[lvl]}`, desc: `${who} earn 2× coins.`, cost: T.cost * Math.pow(12, lvl) });
    }
    return list.sort((a, b) => a.cost - b.cost);
  }
  function buyUp(id) {
    const u = upgrades().find(u => u.id === id);
    if (!u || S.coins < u.cost) return false;
    S.coins -= u.cost;
    if (id.startsWith('tier:')) { const t = id.slice(5); S.tier[t] = (S.tier[t] || 0) + 1; }
    else S.up[id] = true;
    log(`${u.ico} ${u.name}!`);
    return true;
  }
  function buyTank(t) {
    if (!S.up.aquarium) return null;
    const c = tankCost(t);
    if (S.coins < c) return null;
    S.coins -= c; S.tank.bought[t]++;
    return makeTank(t);
  }
  function click(e) {
    let gain = clickCoins();
    if (e && e.type === 'bush') { e.berries = Math.min(bushMax(), e.berries + (S.up.thumb ? 2 : 1)); e.shake = 0.5; }
    else if (e) { if (e.trait === 'cuddly') gain *= 2; if (e.petCd <= 0) { emote(e, pick(['🥰', '☺️', '💗', '😊']), 1.3); e.petCd = 1.5; } }
    addCoins(gain);
    return gain;
  }
  function clickTank(x) {
    for (let i = 0; i < 5; i++) if (S.tank.specks.length < 60) S.tank.specks.push({ x: clamp(x + rand(-10, 10), 8, TW - 8), y: TTOP + rand(2, 8), vx: rand(-3, 3), vy: rand(2, 5), settled: false, life: 50 });
    const gain = clickCoins();
    addCoins(gain);
    return gain;
  }
  function foodBalance() {
    let grow = 0, need = 0, stock = 0, starving = 0;
    for (const e of S.ents) {
      if (e.type === 'bush') { grow += bushRate(e); stock += e.berries; }
      else if (e.type === 'bunny') need += bunnyDrain(e) / 0.34;
      if (e.hunger === 0) starving++;
    }
    return { grow, need, stock, starving };
  }
  function start() {
    const b = make('bush', W * 0.5, H * 0.5); b.berries = 3;
    log('🌱 A tiny meadow. Click anywhere to forage!');
  }
  function setSize(w, h) { W = w; H = h; staticDirty = true; for (const e of S.ents) if (e.hunger != null || PLACED[e.type]) inBounds(e); }

  census();
  return {
    S, events, start, step, update, buy, buyUp, upgrades, buyTank, click, clickTank, setSize, make,
    cost, tankCost, tankPlants, tankCritters, bushMax, bushRate, incomeOf, incomeRate, clickCoins, foodBalance,
    season, seasonIdx, seasonProg, light, isNight, isAdult, isElder, trait,
    counts: () => counts, meadowRate: () => meadowRate, tankRate: () => tankRate, calm: () => calm,
    get W() { return W; }, get H() { return H; },
  };
}

const API = { create, freshState, TIERS, TIER_NEED, DEF, TYPES, PLACED, TRAITS, UPG, SEASONS, DAY, SEASON_LEN, YEAR, CAP, SZ, M, MATURE, TANK_DEF, TANK_TYPES, TW, TH, TTOP, SAND };
if (typeof module !== 'undefined' && module.exports) module.exports = API;
else root.Meadow = API;
})(typeof window !== 'undefined' ? window : globalThis);
