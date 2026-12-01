// Is progression satisfying? A bot plays 35 minutes on several seeds and we
// check pacing: quick first steps, no long dead zones, steady growth.
const test = require('node:test');
const assert = require('node:assert/strict');
const { playBot } = require('./helpers');

const SEEDS = [1, 2, 3, 4];
const runs = SEEDS.map(seed => ({ seed, ...playBot({ seed, minutes: 35 }) }));
const first = (r, item) => (r.buys.find(b => b.item === item) || { t: Infinity }).t;
const fmtT = s => (s === Infinity ? 'never' : `${Math.floor(s / 60)}m${String(Math.round(s % 60)).padStart(2, '0')}s`);

test('summary', t => {
  for (const r of runs) {
    t.diagnostic(`seed ${r.seed}: bunbun ${fmtT(first(r, 'bunny'))}, bee ${fmtT(first(r, 'bee'))}, mushroom ${fmtT(first(r, 'shroom'))}, ` +
      `fox ${fmtT(first(r, 'fox'))}, aquarium ${fmtT(first(r, 'aquarium'))} | income 3m ${r.rate[3].toFixed(0)}/s, ` +
      `10m ${r.rate[10].toFixed(0)}/s, 30m ${r.rate[30].toFixed(0)}/s | ${r.buys.length} purchases`);
  }
});

test('the first bunbun arrives within 75 seconds', () => {
  for (const r of runs) assert.ok(first(r, 'bunny') <= 75, `seed ${r.seed}: ${fmtT(first(r, 'bunny'))}`);
});

test('no dead zones: never more than 3 minutes between purchases (first 30 min)', () => {
  for (const r of runs) {
    const ts = [0, ...r.buys.map(b => b.t).filter(t => t <= 30 * 60)];
    let gap = 0, at = 0;
    for (let i = 1; i < ts.length; i++) if (ts[i] - ts[i - 1] > gap) { gap = ts[i] - ts[i - 1]; at = ts[i - 1]; }
    assert.ok(gap <= 180, `seed ${r.seed}: waited ${fmtT(gap)} after ${fmtT(at)}`);
  }
});

test('income keeps growing', () => {
  for (const r of runs) {
    assert.ok(r.rate[10] >= 2.5 * r.rate[3], `seed ${r.seed}: ${r.rate[3].toFixed(0)}/s at 3m → ${r.rate[10].toFixed(0)}/s at 10m`);
    assert.ok(r.rate[30] >= 1.8 * r.rate[10], `seed ${r.seed}: ${r.rate[10].toFixed(0)}/s at 10m → ${r.rate[30].toFixed(0)}/s at 30m`);
  }
});

test('income never collapses for long (no wipe-outs the player cannot recover from)', () => {
  for (const r of runs) {
    for (let m = 10; m <= 35; m++) {
      const best = Math.max(...Object.entries(r.rate).filter(([k]) => +k <= m).map(([, v]) => v));
      assert.ok(r.rate[m] >= best * 0.5, `seed ${r.seed}: income fell to ${r.rate[m].toFixed(0)}/s at ${m}m (best so far ${best.toFixed(0)}/s)`);
    }
  }
});

test('every creature and the aquarium show up within 35 minutes', () => {
  for (const r of runs) for (const item of ['bush', 'bunny', 'bee', 'shroom', 'fox', 'aquarium']) {
    assert.ok(first(r, item) < Infinity, `seed ${r.seed}: never got ${item}`);
  }
});

test('big things take a while: no fox before 5 minutes, no aquarium before 8', () => {
  for (const r of runs) {
    assert.ok(first(r, 'fox') >= 5 * 60, `seed ${r.seed}: fox at ${fmtT(first(r, 'fox'))}`);
    assert.ok(first(r, 'aquarium') >= 8 * 60, `seed ${r.seed}: aquarium at ${fmtT(first(r, 'aquarium'))}`);
  }
});

test('the bot keeps its meadow alive', () => {
  for (const r of runs) {
    const end = r.pop[35];
    assert.ok(end.bunny >= 5, `seed ${r.seed}: only ${end.bunny} bunbuns at the end`);
  }
});
