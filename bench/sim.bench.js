// Times one simulation tick at different population sizes.
// Usage: node bench/sim.bench.js [sizes...]
//   SIM=path/to/sim.js compares versions, FOXES=0.02 sets the fox share (default 0.05),
//   DT=0.0167 times one 60 fps frame instead of a 0.1s tick.
const Meadow = require(process.env.SIM ? require('path').resolve(process.env.SIM) : '../sim.js');
const FOX_SHARE = +(process.env.FOXES || 0.05), DT = +(process.env.DT || 0.1);
function world(n, W = 1600, H = 1000) {
  const w = Meadow.create({ seed: 1, W, H, fixedSeason: 'summer' });
  w.S.up.aquarium = true; w.S.coins = 1e12;
  const bushes = Math.round(n * 0.3), bunnies = Math.round(n * 0.5), bees = Math.round(n * 0.1), foxes = Math.round(n * FOX_SHARE), shrooms = n - bushes - bunnies - bees - foxes;
  let seed = n * 7919; const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < bushes; i++) w.make('bush', 40 + r() * (W - 80), 60 + r() * (H - 100));
  for (const [t, k] of [['bunny', bunnies], ['bee', bees], ['fox', foxes], ['shroom', shrooms]]) for (let i = 0; i < k; i++) w.make(t, 40 + r() * (W - 80), 60 + r() * (H - 100));
  for (let i = 0; i < 40; i++) w.buyTank(['grass', 'guppy', 'shrimp', 'snail'][i % 4]);
  return w;
}
const sizes = process.argv.slice(2).map(Number);
for (const n of sizes.length ? sizes : [100, 400, 1000, 2000]) {
  const w = world(n);
  w.step(5);
  const ticks = 100, t0 = process.hrtime.bigint();
  for (let i = 0; i < ticks; i++) w.update(DT);
  const ms = Number(process.hrtime.bigint() - t0) / 1e6 / ticks;
  console.log(`${String(n).padStart(5)} creatures (alive ${w.S.ents.length}): ${ms.toFixed(2)} ms per tick`);
}
