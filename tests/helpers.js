// Shared helpers for the balance tests: scripted scenarios and a bot player.
// SIM=path/to/sim.js runs everything against another version (used to record goldens).
const Meadow = require(process.env.SIM ? require('path').resolve(process.env.SIM) : '../sim.js');

const W = 900, H = 650;

// Deterministic positions for test setups (independent of the sim's own rng).
function positions(seed) {
  let s = seed * 9301 + 49297;
  return () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
}

/**
 * Build a meadow with a fixed cast. `season` pins the season (e.g. 'summer'),
 * `time` starts the clock somewhere specific (e.g. the first day of winter).
 */
function scenario({ seed = 1, season, time, bushes = 0, bunnies = 0, bees = 0, foxes = 0, shrooms = 0, ups = [] } = {}) {
  const w = Meadow.create({ seed, W, H, fixedSeason: season });
  if (time != null) { w.S.time = time; w.S.seasonSeen = Math.floor(time / Meadow.SEASON_LEN); }
  for (const u of ups) w.S.up[u] = true;
  const cols = Math.max(1, Math.ceil(Math.sqrt(bushes)));
  const rows = Math.max(1, Math.ceil(bushes / cols));
  for (let i = 0; i < bushes; i++) {
    const cx = i % cols, cy = Math.floor(i / cols);
    w.make('bush', cols === 1 ? W / 2 : 120 + (cx * (W - 240)) / (cols - 1), rows === 1 ? H / 2 : 110 + (cy * (H - 220)) / (rows - 1));
  }
  const r = positions(seed);
  const place = (t, n) => { for (let i = 0; i < n; i++) w.make(t, 60 + r() * (W - 120), 70 + r() * (H - 120)); };
  place('bunny', bunnies); place('bee', bees); place('fox', foxes); place('shroom', shrooms);
  return w;
}

/** Run `seconds`, calling fn(w, t) every `every` seconds. */
function sample(w, seconds, every, fn) {
  for (let t = every; t <= seconds; t += every) { w.step(every); fn(w, t); }
}
const avg = a => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);

// ---------- bot player ----------
// A sensible but not optimal player: clicks a lot early, then idles,
// keeps bunbuns fed, adds bees/foxes/mushrooms when it makes sense.
function decide(w) {
  const S = w.S, c = w.counts(), fb = w.foodBalance();
  for (const u of w.upgrades()) if (S.coins >= u.cost) return { up: u.id };
  if (S.up.aquarium) {
    const crit = w.tankCritters(), pl = w.tankPlants();
    const t = pl * 3 < crit + 2 ? 'grass' : ['guppy', 'shrimp', 'snail'][crit % 3];
    if (t && S.coins >= w.tankCost(t) && w.tankCost(t) < w.incomeRate() * 90) return { tank: t };
  }
  let want = fb.need > 0.8 * fb.grow || c.bunny >= 2.2 * c.bush ? 'bush' : 'bunny';
  if (c.bee < Math.floor(c.bush / 4) && S.coins >= w.cost('bee')) want = 'bee';
  if (S.deaths >= 5 && c.shroom < 2 && S.coins >= w.cost('shroom')) want = 'shroom';
  if (c.bunny >= 10 && c.fox < Math.floor(c.bunny / 8) && S.coins >= w.cost('fox')) want = 'fox';
  return S.coins >= w.cost(want) ? { meadow: want } : null;
}
function playBot({ seed = 1, minutes = 30, cps = 2, busyMinutes = 3, idleCps = 0.5 } = {}) {
  const w = Meadow.create({ seed, W, H });
  w.start();
  const buys = [], rate = {}, pop = {};
  let clickAcc = 0;
  for (let sec = 0; sec < minutes * 60; sec++) {
    clickAcc += sec < busyMinutes * 60 ? cps : idleCps;
    while (clickAcc >= 1) {
      clickAcc--;
      w.click(w.S.ents.find(e => e.type === 'bush' && e.berries < w.bushMax()) || null);
    }
    for (let k = 0; k < 5; k++) {
      const d = decide(w);
      if (!d) break;
      const ok = d.up ? w.buyUp(d.up) : d.tank ? w.buyTank(d.tank) : w.buy(d.meadow);
      if (!ok) break;
      buys.push({ t: sec, item: d.up || d.tank || d.meadow });
    }
    w.step(1);
    if ((sec + 1) % 60 === 0) { rate[(sec + 1) / 60] = w.incomeRate(); pop[(sec + 1) / 60] = { ...w.counts() }; }
  }
  return { w, buys, rate, pop };
}

module.exports = { Meadow, scenario, sample, avg, playBot, W, H };
