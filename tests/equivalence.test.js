// Creatures must behave exactly as recorded in golden/behaviour.json: the full world
// state and every event are fingerprinted every 60 simulated seconds. Any change to
// behaviour, however small, changes a fingerprint. Performance work must keep these
// identical. If you change behaviour on purpose, re-record: node tests/golden/record.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { SCENARIOS, trace, botTrace } = require('./golden/scenarios');
const golden = require('./golden/behaviour.json');

for (const name of Object.keys(SCENARIOS)) {
  test(`behaves exactly as recorded: ${name}`, () => {
    const got = trace(name), want = golden[name];
    for (let i = 0; i < want.length; i++) {
      assert.deepEqual(got[i], want[i], `${name} first differs at t=${want[i].t}s`);
    }
  });
}
test('behaves exactly as recorded: bot playing 12 minutes', () => {
  assert.deepEqual(botTrace(), golden.bot);
});
