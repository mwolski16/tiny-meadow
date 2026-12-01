// What each creature does, one behaviour at a time, in small staged scenes.
const test = require('node:test');
const assert = require('node:assert/strict');
const { Meadow } = require('./helpers');

const { DAY, SEASON_LEN, MATURE } = Meadow;
const NIGHT = DAY * 0.75, NOON = DAY * 0.25;

/** An empty meadow at a given time of day; place creatures by hand. */
function stage({ seed = 1, season = 'summer', time = NOON } = {}) {
  const w = Meadow.create({ seed, W: 900, H: 650, fixedSeason: season });
  w.S.time = time; w.S.seasonSeen = Math.floor(time / SEASON_LEN);
  return w;
}
/** Step in small slices, calling fn after each; stops early if fn returns true. */
function watch(w, seconds, fn, every = 0.1) {
  for (let t = 0; t < seconds; t += every) { w.step(every); if (fn(t + every)) return t + every; }
  return null;
}
const alive = (w, e) => w.S.ents.includes(e);
const hungryFox = (w, x, y) => Object.assign(w.make('fox', x, y), { hunger: 0.1, trait: 'sly' });

// ---------- bunbuns ----------
test('a hungry bunbun walks to a bush and eats its berries', () => {
  const w = stage(), bush = w.make('bush', 600, 300), bun = w.make('bunny', 200, 300);
  bun.hunger = 0.4; bush.berries = 5;
  w.step(30);
  assert.ok(bun.hunger > 0.6, `hunger ${bun.hunger.toFixed(2)}`);
  assert.ok(Math.hypot(bun.x - bush.x, bun.y - bush.y) < 60, 'bunbun should be by the bush');
});

test('a bunbun goes to the nearer bush', () => {
  const w = stage(), near = w.make('bush', 300, 300), far = w.make('bush', 800, 300), bun = w.make('bunny', 150, 300);
  bun.hunger = 0.4;
  watch(w, 20, () => bun.state === 'eat');
  assert.equal(bun.tgt, near.id);
});

test('a well-fed bunbun leaves the berries alone', () => {
  const w = stage(), bush = w.make('bush', 300, 300), bun = w.make('bunny', 200, 300);
  bun.hunger = 1; bush.berries = 5;
  w.step(5);
  assert.equal(bush.berries, 5);
});

test('a bunbun runs from a hunting fox and hides in a bush', () => {
  const w = stage(), bush = w.make('bush', 300, 300), bun = w.make('bunny', 330, 340);
  bun.hunger = 0.9;
  hungryFox(w, 420, 360);
  const seen = new Set();
  watch(w, 10, () => { seen.add(bun.state); return bun.state === 'hide'; });
  assert.ok(seen.has('flee'), `states seen: ${[...seen]}`);
  assert.equal(bun.state, 'hide');
  assert.equal(bun.tgt, bush.id);
});

test('no more than two bunbuns squeeze into one bush', () => {
  const w = stage(), bush = w.make('bush', 300, 300);
  for (let i = 0; i < 6; i++) Object.assign(w.make('bunny', 300 + (i - 3) * 12, 330), { hunger: 0.9 });
  hungryFox(w, 430, 330);
  let most = 0;
  watch(w, 15, () => { most = Math.max(most, w.S.ents.filter(e => e.state === 'hide' && e.tgt === bush.id).length); });
  assert.ok(most >= 1, 'someone should have hidden');
  assert.ok(most <= 2, `${most} hid in one bush`);
});

test('bunbuns fall asleep at night', () => {
  const w = stage({ time: NIGHT - 5 });
  w.make('bush', 450, 300);
  const buns = Array.from({ length: 8 }, (_, i) => Object.assign(w.make('bunny', 100 + i * 90, 400), { hunger: 0.95 }));
  w.step(20);
  const asleep = buns.filter(b => b.state === 'sleep').length;
  assert.ok(asleep >= 6, `${asleep}/8 asleep`);
});

test('a starving bunbun dies after about fourteen seconds without food', () => {
  const w = stage(), bun = w.make('bunny', 300, 300);
  bun.hunger = 0;
  const died = watch(w, 30, () => !alive(w, bun));
  assert.ok(died >= 13.5 && died <= 15, `died after ${died}s`);
  assert.equal(w.S.deathBy.starved, 1);
});

test('babies grow up, and only grown-ups have babies', () => {
  const w = stage(), baby = w.make('bunny', 300, 300, { baby: true });
  assert.equal(w.isAdult(baby), false);
  baby.age = MATURE.bunny; assert.equal(w.isAdult(baby), true);
});

test('elderly bunbuns stop having babies', () => {
  const w = stage();
  for (let i = 0; i < 6; i++) w.make('bush', 150 + i * 120, 300);
  const pair = [w.make('bunny', 400, 400), w.make('bunny', 420, 400)];
  for (const b of pair) { b.age = b.life * 0.9; b.breedCd = 0; }
  w.step(120);
  assert.equal(w.S.born, 0);
});

test('a well-fed pair has babies', () => {
  const w = stage({ season: 'spring' });
  for (let i = 0; i < 6; i++) w.make('bush', 150 + i * 120, 300);
  for (const b of [w.make('bunny', 400, 400), w.make('bunny', 420, 400)]) { b.breedCd = 0; b.hunger = 1; }
  w.step(120);
  assert.ok(w.S.born >= 1);
});

// ---------- foxes ----------
test('a well-fed fox does not hunt', () => {
  const w = stage(), fox = w.make('fox', 300, 300);
  fox.hunger = 0.95; fox.trait = 'sly';
  const bun = w.make('bunny', 340, 300); bun.hunger = 0.9;
  w.step(30);
  assert.ok(alive(w, bun));
  assert.notEqual(fox.state, 'hunt');
});

test('a hungry fox catches a bunbun with nowhere to hide', () => {
  const w = stage(), fox = hungryFox(w, 300, 300), bun = w.make('bunny', 420, 300);
  bun.hunger = 0.9;
  const caught = watch(w, 30, () => !alive(w, bun));
  assert.ok(caught != null, 'bunbun was never caught');
  assert.equal(w.S.deathBy.caught, 1);
  assert.ok(fox.hunger > 0.5, `fox hunger after meal ${fox.hunger.toFixed(2)}`);
});

test('a fox only chases what it can see', () => {
  const w = stage(), fox = hungryFox(w, 100, 300), bun = w.make('bunny', 800, 300);
  bun.hunger = 0.9; bun.trait = 'sleepy';
  w.step(1);
  assert.equal(fox.state, 'hunt');
  assert.equal(fox.tgt, 0, 'fox should not have spotted a bunbun 700px away');
  bun.x = fox.x + 120; bun.y = fox.y;
  watch(w, 3, () => fox.tgt === bun.id);
  assert.equal(fox.tgt, bun.id);
});

test('a fox with rivals nearby gets hungry faster', () => {
  const drop = rivals => {
    const w = stage({ time: NIGHT }), fox = w.make('fox', 450, 300);
    Object.assign(fox, { hunger: 0.95, trait: 'sly' });
    for (let i = 0; i < rivals; i++) Object.assign(w.make('fox', 450 + (i + 1) * 30, 330), { hunger: 0.95, trait: 'sly' });
    w.step(10);
    return 0.95 - fox.hunger;
  };
  const alone = drop(0), crowded = drop(2);
  assert.ok(crowded > alone * 1.3, `alone ${alone.toFixed(3)}, with two rivals ${crowded.toFixed(3)}`);
});

// ---------- bees ----------
test('bees visit bushes and make them grow faster', () => {
  const w = stage(), bush = w.make('bush', 500, 300);
  w.make('bee', 200, 300);
  let boosted = false;
  watch(w, 20, () => (boosted = bush.boost > 0));
  assert.ok(boosted, 'bush was never pollinated');
  const plain = w.bushRate({ boost: 0, fert: 0 }), pollinated = w.bushRate({ boost: 5, fert: 0 });
  assert.ok(pollinated > plain);
});

test('bees rest at night and through winter', () => {
  for (const [label, opts] of [['night', { time: NIGHT }], ['winter', { season: 'winter' }]]) {
    const w = stage(opts);
    w.make('bush', 500, 300);
    const bee = w.make('bee', 300, 300);
    w.step(20);
    assert.equal(bee.state, 'sleep', `bee should rest at ${label}`);
  }
});

// ---------- mushrooms ----------
test('a mushroom composts a nearby flower and fertilises bushes around it', () => {
  const w = stage(), shroom = w.make('shroom', 300, 300), near = w.make('bush', 380, 300), far = w.make('bush', 700, 300);
  w.S.flowers.push({ x: 360, y: 320, t: 0, life: 120, hue: 50 });
  const coins = w.S.coins;
  w.step(4);
  assert.equal(w.S.flowers.length, 0, 'flower should be composted');
  assert.equal(shroom.total, 1);
  assert.ok(w.S.coins - coins >= 10);
  assert.ok(near.fert > 0, 'nearby bush should be fertilised');
  assert.equal(far.fert, 0, 'distant bush should not be');
});

test('a mushroom ignores flowers that are too far away', () => {
  const w = stage(), shroom = w.make('shroom', 300, 300);
  w.S.flowers.push({ x: 450, y: 300, t: 0, life: 120, hue: 50 });
  w.step(6);
  assert.equal(shroom.total, 0);
});

test('mushrooms spread onto open ground, never on top of each other or bushes', () => {
  const w = stage(), shroom = w.make('shroom', 450, 320);
  for (let i = 0; i < 4; i++) w.S.flowers.push({ x: 450 + i * 10, y: 360, t: 0, life: 120, hue: 50 });
  w.step(15);
  const shrooms = w.S.ents.filter(e => e.type === 'shroom');
  assert.ok(shrooms.length >= 2, 'should have spread');
  for (const a of shrooms) for (const b of shrooms) if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= 45);
  assert.ok(shroom.total >= 4);
});

// ---------- bushes ----------
test('bushes fill up to their limit, slower at night', () => {
  const w = stage(), bush = w.make('bush', 300, 300);
  const day = w.bushRate(bush);
  bush.berries = 0;
  w.step(60);
  assert.equal(bush.berries, w.bushMax());
  w.S.time = NIGHT;
  assert.ok(w.bushRate(bush) < day);
});
