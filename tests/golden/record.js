// Re-records behaviour.json. Only run this when you *mean* to change how creatures behave:
//   node tests/golden/record.js            (everything)
//   node tests/golden/record.js huge-crowd (just the named entries; the rest are kept)
// Add SIM=path/to/sim.js to record from another version, e.g. the pre-optimisation one.
const fs = require('fs');
const path = require('path');
const { SCENARIOS, trace, botTrace } = require('./scenarios');

const file = path.join(__dirname, 'behaviour.json');
const only = process.argv.slice(2);
const out = only.length ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
for (const name of only.length ? only : [...Object.keys(SCENARIOS), 'bot']) {
  out[name] = name === 'bot' ? botTrace() : trace(name);
  console.log('recorded', name);
}
fs.writeFileSync(file, JSON.stringify(out, null, 1) + '\n');
