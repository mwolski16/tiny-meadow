// Bundles the game into one HTML file you can send to anyone: `npm run build`.
const fs = require('fs');
const path = require('path');

const root = __dirname;
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
let html = read('index.html');

for (const file of ['sim.js', 'sprites.js', 'game.js']) {
  const code = read(file);
  if (code.includes('</script')) throw new Error(`${file} contains "</script", which would break inlining`);
  const tag = `<script src="${file}"></script>`;
  if (!html.includes(tag)) throw new Error(`index.html has no ${tag}`);
  html = html.replace(tag, () => `<script>\n${code}\n</script>`);
}

const out = path.join(root, 'dist', 'tiny-meadow.html');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, html);
console.log(`wrote ${path.relative(root, out)} (${Math.round(html.length / 1024)} KB)`);
