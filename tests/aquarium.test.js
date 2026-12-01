// The aquarium should be calm: nothing dies, it mostly runs itself,
// and it rewards a little care without demanding it.
const test = require('node:test');
const assert = require('node:assert/strict');
const { Meadow, scenario, sample, avg } = require('./helpers');

function tank(cast, seed = 1) {
  const w = scenario({ seed, season: 'summer', bushes: 2 });
  w.S.up.aquarium = true;
  w.S.coins = 1e9;
  for (const [t, n] of Object.entries(cast)) for (let i = 0; i < n; i++) assert.ok(w.buyTank(t), `could not add ${t}`);
  return w;
}
const fedRatio = w => {
  const c = w.S.tank.ents.filter(e => e.hunger != null);
  return c.filter(e => e.hunger > 0.3).length / c.length;
};

test('nothing in the tank ever dies, fed or not', () => {
  const w = tank({ guppy: 4, shrimp: 2, snail: 1 }); // no plants at all
  w.step(30 * 60);
  assert.equal(w.S.tank.ents.length, 7);
});

test('a planted tank looks after itself without any clicks', () => {
  const w = tank({ grass: 2, guppy: 3, shrimp: 2, snail: 1 });
  w.step(2 * 60);
  const xs = []; sample(w, 30 * 60, 10, w => xs.push(fedRatio(w)));
  assert.ok(avg(xs) > 0.8, `fed ${Math.round(avg(xs) * 100)}% of the time`);
});

test('one plant feeds about three fish', () => {
  const w = tank({ grass: 1, guppy: 3 });
  w.step(2 * 60);
  const xs = []; sample(w, 5 * 60, 5, w => xs.push(fedRatio(w)));
  assert.ok(avg(xs) > 0.75, `fed ${Math.round(avg(xs) * 100)}%`);
});

test('hungry fish earn nothing and give no calm bonus', () => {
  const w = tank({ guppy: 3 });
  w.step(3 * 60);
  assert.equal(w.tankRate(), 0);
  assert.equal(w.calm(), 0);
});

test('feeding by hand fills hungry fish up', () => {
  const w = tank({ guppy: 2 });
  w.step(3 * 60);
  for (let i = 0; i < 6; i++) { w.clickTank(Meadow.TW / 2); w.step(3); }
  w.step(20);
  assert.ok(fedRatio(w) > 0, 'no fish ate the flakes');
});

test('more fish give a bigger calm bonus, with diminishing returns', () => {
  const calmWith = n => { const w = tank({ grass: Math.ceil(n / 3) + 1, guppy: n, snail: 1 }); w.step(5 * 60); return w.calm(); };
  const few = calmWith(3), many = calmWith(9), lots = calmWith(18);
  assert.ok(many > few, `3 fish ${few.toFixed(3)}, 9 fish ${many.toFixed(3)}`);
  assert.ok(lots - many < many - few, `gains should shrink: ${few.toFixed(3)} → ${many.toFixed(3)} → ${lots.toFixed(3)}`);
  assert.ok(lots < 0.25);
});

test('a crowded tank gets murky faster', () => {
  const calm = tank({ grass: 1, guppy: 2 }), crowded = tank({ grass: 1, guppy: 12 });
  calm.step(5 * 60); crowded.step(5 * 60);
  assert.ok(crowded.S.tank.algae > calm.S.tank.algae * 1.5, `${calm.S.tank.algae.toFixed(2)} vs ${crowded.S.tank.algae.toFixed(2)}`);
});

test('snails keep algae down; without one the glass slowly goes green', () => {
  const clean = tank({ grass: 2, guppy: 2, snail: 1 });
  const dirty = tank({ grass: 2, guppy: 2 });
  clean.step(20 * 60); dirty.step(20 * 60);
  assert.ok(clean.S.tank.algae < 0.15, `with snail: ${clean.S.tank.algae.toFixed(2)}`);
  assert.ok(dirty.S.tank.algae > 0.5, `without: ${dirty.S.tank.algae.toFixed(2)}`);
});

test('the tank is a side dish: a full tank earns less than the meadow that paid for it', () => {
  const w = tank({ grass: 5, guppy: 4, shrimp: 3, snail: 3 });
  w.step(60);
  const spent = Object.entries(w.S.tank.bought).reduce((sum, [t, n]) => {
    for (let i = 0; i < n; i++) sum += Math.ceil(Meadow.TANK_DEF[t].cost * Math.pow(1.2, i));
    return sum;
  }, Meadow.UPG.find(u => u.id === 'aquarium').cost);
  const paybackMinutes = spent / w.tankRate() / 60;
  assert.ok(paybackMinutes > 8, `pays back in ${paybackMinutes.toFixed(1)} min`);
});
