// Does the meadow's population behave like a believable ecosystem?
const test = require('node:test');
const assert = require('node:assert/strict');
const { Meadow, scenario, sample, avg } = require('./helpers');

const SEEDS = [1, 2, 3, 4, 5];
const count = (w, t) => w.S.ents.filter(e => e.type === t).length;
const bunnies = w => count(w, 'bunny');

test('bunbuns settle near what the bushes can feed (≈2 per bush)', () => {
  for (const n of [3, 6]) {
    const settled = SEEDS.map(seed => {
      const w = scenario({ seed, season: 'summer', bushes: n, bunnies: 4 });
      w.step(8 * 60);
      const xs = []; sample(w, 4 * 60, 10, w => xs.push(bunnies(w)));
      return avg(xs);
    });
    const a = avg(settled);
    assert.ok(a >= 1.5 * n && a <= 4 * n, `${n} bushes → ${a.toFixed(1)} bunbuns on average (want ${1.5 * n}–${4 * n})`);
  }
});

test('more bushes support more bunbuns', () => {
  const at = n => avg(SEEDS.map(seed => { const w = scenario({ seed, season: 'summer', bushes: n, bunnies: 4 }); w.step(12 * 60); return bunnies(w); }));
  const three = at(3), eight = at(8);
  assert.ok(eight > three * 1.6, `3 bushes → ${three.toFixed(1)}, 8 bushes → ${eight.toFixed(1)}`);
});

test('overstocking one bush makes bunbuns starve', () => {
  for (const seed of SEEDS) {
    const w = scenario({ seed, season: 'summer', bushes: 1, bunnies: 10 });
    w.step(4 * 60);
    assert.ok((w.S.deathBy.starved || 0) >= 4, `seed ${seed}: only ${w.S.deathBy.starved || 0} starved`);
    assert.ok(bunnies(w) <= 5, `seed ${seed}: ${bunnies(w)} bunbuns still alive on one bush`);
  }
});

test('a well-fed pair grows into a family', () => {
  for (const seed of SEEDS) {
    const w = scenario({ seed, season: 'spring', bushes: 6, bunnies: 2 });
    w.step(8 * 60);
    assert.ok(bunnies(w) >= 7, `seed ${seed}: ${bunnies(w)} bunbuns after 8 min`);
  }
});

test('nobody has babies in winter', () => {
  const w = scenario({ seed: 1, season: 'winter', bushes: 6, bunnies: 8, foxes: 2 });
  w.step(5 * 60);
  assert.equal(w.S.born, 0);
});

test('a well-fed meadow gets through winter', () => {
  const winterStart = Meadow.SEASON_LEN * 3;
  for (const seed of SEEDS) {
    const w = scenario({ seed, time: winterStart - Meadow.SEASON_LEN, bushes: 8, bunnies: 12 });
    w.step(Meadow.SEASON_LEN); // live through autumn
    const before = bunnies(w);
    w.step(Meadow.SEASON_LEN); // winter
    const after = bunnies(w);
    assert.ok(after >= before * 0.45, `seed ${seed}: ${before} → ${after} bunbuns over winter`);
  }
});

test('bunbuns usually survive winter even with foxes around', () => {
  const winterStart = Meadow.SEASON_LEN * 3;
  const survived = SEEDS.filter(seed => {
    const w = scenario({ seed, time: winterStart - Meadow.SEASON_LEN, bushes: 8, bunnies: 14, foxes: 2 });
    w.step(Meadow.SEASON_LEN * 2);
    return bunnies(w) > 0;
  }).length;
  assert.ok(survived >= 4, `bunbuns survived winter in ${survived}/5 meadows`);
});

test('foxes and bunbuns can live together for a whole year', () => {
  const both = SEEDS.filter(seed => {
    const w = scenario({ seed, bushes: 10, bunnies: 14, foxes: 2 });
    w.step(Meadow.YEAR);
    return bunnies(w) > 0 && count(w, 'fox') > 0;
  }).length;
  assert.ok(both >= 3, `both species alive after a year in ${both}/5 meadows`);
});

test('foxes eat the surplus that would otherwise starve', () => {
  const starved = foxes => avg(SEEDS.map(seed => {
    const w = scenario({ seed, season: 'summer', bushes: 8, bunnies: 12, foxes });
    w.step(10 * 60);
    return w.S.deathBy.starved || 0;
  }));
  const without = starved(0), withFoxes = starved(2);
  assert.ok(withFoxes < without * 0.75, `starved: no foxes ${without.toFixed(1)}, 2 foxes ${withFoxes.toFixed(1)}`);
});

test('foxes without prey starve', () => {
  const w = scenario({ seed: 1, season: 'summer', bushes: 3, foxes: 2 });
  w.step(6 * 60);
  assert.equal(count(w, 'fox'), 0);
  assert.equal(w.S.deathBy.starved, 2);
});

test('bunbuns hide in bushes when chased', () => {
  const w = scenario({ seed: 2, season: 'summer', bushes: 8, bunnies: 12, foxes: 2, time: Meadow.DAY * 0.6 });
  let hid = 0;
  sample(w, 3 * 60, 0.5, w => { hid += w.S.ents.filter(e => e.state === 'hide').length; });
  assert.ok(hid > 0, 'no bunbun ever hid');
});

test('old age: a lone bunbun with plenty of food dies peacefully', () => {
  const w = scenario({ seed: 3, season: 'summer', bushes: 4, bunnies: 1 });
  const life = w.S.ents.find(e => e.type === 'bunny').life;
  w.step(14 * 60);
  assert.equal(w.S.deathBy.old, 1);
  assert.ok(life >= 540 && life <= 780);
});

test('mushrooms compost the fallen and fertilize nearby bushes', () => {
  const w = scenario({ seed: 1, season: 'summer', bushes: 1, bunnies: 10, shrooms: 1 });
  const shroom = w.S.ents.find(e => e.type === 'shroom');
  shroom.x = 480; shroom.y = 345; // next to the bush, where bunbuns starve
  w.step(5 * 60);
  assert.ok(shroom.total >= 3, `composted ${shroom.total}`);
  assert.ok(w.S.ents.filter(e => e.type === 'shroom').length >= 2, 'mushrooms never spread');
});

test('crowding levels off bunbun births on its own', () => {
  const w = scenario({ seed: 1, season: 'spring', bushes: 30, bunnies: 20, ups: ['water', 'soil'] });
  let max = 0;
  sample(w, 15 * 60, 5, w => { max = Math.max(max, w.S.ents.length); });
  assert.ok(max < 320, `peaked at ${max}`);
});

test('foxes spread out into territories', () => {
  const w = scenario({ seed: 2, season: 'summer', bushes: 12, bunnies: 30, foxes: 4 });
  for (const f of w.S.ents.filter(e => e.type === 'fox')) { f.x = 450 + Math.random() * 20; f.y = 325; } // start bunched up
  const spread = () => { const fs = w.S.ents.filter(e => e.type === 'fox'); let d = 0, n = 0; for (const a of fs) for (const b of fs) if (a !== b) { d += Math.hypot(a.x - b.x, a.y - b.y); n++; } return d / n; };
  const before = spread();
  w.step(4 * 60);
  assert.ok(spread() > before + 100, `average distance ${before.toFixed(0)} → ${spread().toFixed(0)}`);
});

test('a full meadow stops births and purchases at the safety net', () => {
  const w = Meadow.create({ seed: 1, W: 1600, H: 1000, fixedSeason: 'spring' });
  w.S.coins = 1e12;
  let s = 1; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  while (w.S.ents.length < Meadow.CAP) {
    const t = w.S.ents.length % 3 ? 'bunny' : 'bush', e = w.make(t, 40 + r() * 1520, 60 + r() * 900);
    if (t === 'bunny') Object.assign(e, { hunger: 1, breedCd: 0 });
  }
  w.step(20);
  assert.ok(w.S.ents.length <= Meadow.CAP, `${w.S.ents.length} creatures`);
  assert.equal(w.buy('bunny'), null);
});
