// Seeded scenarios whose exact outcome is recorded in behaviour.json.
// Together they exercise every creature behaviour: foraging, fleeing and hiding,
// hunting, territories, breeding, starvation, old age, sleep, winter, bees,
// mushrooms composting and spreading, the aquarium, and a bot playing the game.
const crypto = require('crypto');
const { Meadow, scenario, playBot } = require('../helpers');

const hash = v => crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0, 16);

function withTank(w) {
  w.S.up.aquarium = true; w.S.coins = 1e9;
  for (const t of ['grass', 'grass', 'guppy', 'guppy', 'guppy', 'shrimp', 'snail']) w.buyTank(t);
  return w;
}
function crowd(seed, k = 1) {
  // A big, busy meadow on a large screen: the case the optimisation is for.
  const W = 1600, H = 1000, w = Meadow.create({ seed, W, H });
  let s = seed * 7919;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const put = (t, n) => { for (let i = 0; i < n; i++) w.make(t, 40 + r() * (W - 80), 60 + r() * (H - 100)); };
  put('bush', 60 * k); put('bunny', 150 * k); put('bee', 15 * k); put('fox', 12 * k); put('shroom', 10 * k);
  return withTank(w);
}

// name → { build, seconds }. Checkpoints every 60s of simulated time.
const SCENARIOS = {
  'summer-foraging':      { seconds: 300, build: () => scenario({ seed: 1, season: 'summer', bushes: 6, bunnies: 10 }) },
  'overstocked-starving': { seconds: 300, build: () => scenario({ seed: 2, season: 'summer', bushes: 2, bunnies: 14 }) },
  'foxes-hunting':        { seconds: 420, build: () => scenario({ seed: 3, season: 'summer', bushes: 8, bunnies: 16, foxes: 3 }) },
  'fox-territories':      { seconds: 300, build: () => scenario({ seed: 4, season: 'summer', bushes: 10, bunnies: 20, foxes: 7 }) },
  'bees-and-shrooms':     { seconds: 300, build: () => scenario({ seed: 5, season: 'spring', bushes: 8, bunnies: 12, bees: 4, shrooms: 3 }) },
  'winter':               { seconds: 300, build: () => scenario({ seed: 6, time: Meadow.SEASON_LEN * 3, bushes: 6, bunnies: 12, bees: 2, foxes: 1 }) },
  'full-year-old-age':    { seconds: 1200, build: () => withTank(scenario({ seed: 7, bushes: 8, bunnies: 10, bees: 2, foxes: 2, shrooms: 2 })) },
  'big-crowd':            { seconds: 240, build: () => crowd(8) },
  'big-crowd-2':          { seconds: 240, build: () => crowd(9) },
  // ~2500 creatures, then the window shrinks mid-run so everything gets pushed inside.
  'huge-crowd':           { seconds: 180, build: () => crowd(10, 10) },
  'crowd-resized':        { seconds: 240, build: () => crowd(11, 2), at: { 120: w => w.setSize(1100, 700) } },
};

/** Run one scenario; returns a fingerprint of the full state + events at each checkpoint. */
function trace(name) {
  const { build, seconds, at = {} } = SCENARIOS[name];
  const w = build(), out = [];
  for (let t = 60; t <= seconds; t += 60) {
    if (at[t - 60]) at[t - 60](w);
    w.step(60);
    out.push({ t, state: hash(w.S), events: hash(w.events), counts: w.counts() });
    w.events.length = 0;
  }
  return out;
}
/** The bot plays a fresh game for 12 minutes: buying, clicking, upgrades, tank. */
function botTrace() {
  const { w, buys } = playBot({ seed: 11, minutes: 12 });
  return [{ t: 720, state: hash(w.S), buys: hash(buys), counts: w.counts() }];
}

module.exports = { SCENARIOS, trace, botTrace };
