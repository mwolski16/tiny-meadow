// Engine basics: determinism, saving, costs.
const test = require('node:test');
const assert = require('node:assert/strict');
const { Meadow, scenario } = require('./helpers');

const busy = seed => {
  const w = scenario({ seed, bushes: 6, bunnies: 8, bees: 2, foxes: 1, shrooms: 1 });
  w.S.up.aquarium = true; w.S.coins = 1e6;
  for (const t of ['grass', 'guppy', 'shrimp', 'snail']) w.buyTank(t);
  return w;
};

test('same seed, same meadow', () => {
  const a = busy(7), b = busy(7);
  a.step(300); b.step(300);
  assert.equal(JSON.stringify(a.S), JSON.stringify(b.S));
});

test('a saved meadow continues exactly where it left off', () => {
  const a = busy(3);
  a.step(200);
  const b = Meadow.create({ state: JSON.parse(JSON.stringify(a.S)), W: 900, H: 650 });
  a.step(200); b.step(200);
  assert.equal(JSON.stringify(a.S), JSON.stringify(b.S));
});

test('prices rise 15% per purchase', () => {
  const w = Meadow.create({ seed: 1 });
  w.S.coins = 1e6;
  const c0 = w.cost('bunny'); w.buy('bunny');
  assert.equal(w.cost('bunny'), Math.ceil(c0 * 1.15));
});

test('a new meadow starts with one bush and no coins', () => {
  const w = Meadow.create({ seed: 1 });
  w.start();
  assert.equal(w.S.ents.length, 1);
  assert.equal(w.S.coins, 0);
});

test('seasons turn every two days', () => {
  const w = Meadow.create({ seed: 1 });
  const seen = [];
  for (let i = 0; i < 4; i++) { seen.push(w.season().id); w.step(Meadow.SEASON_LEN); }
  assert.deepEqual(seen, ['spring', 'summer', 'autumn', 'winter']);
});
