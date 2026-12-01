// Proves what the renderer change does to the picture. For several frozen scenes it draws:
//   ref     the committed renderer (git HEAD), loaded in a same-origin iframe
//   vector  this version's vector path       → must be byte-identical to ref
//   sprite  this version's GPU sprite path   → difference measured; crops saved to bench/out/
// Usage: node bench/visual-diff.js   (game served on :8642)
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { withChrome } = require('./chrome');

const root = path.join(__dirname, '..'), ref = path.join(__dirname, '.ref'), out = path.join(__dirname, 'out');
// [creatures, stage options as code]
const SCENES = {
  'noon-400': [400, '{ variety: true }'],
  'noon-2000': [2000, '{ variety: true }'],
  'night-2000': [2000, '{ variety: true, time: Meadow.DAY * 0.75 }'],
  'dusk-1000': [1000, '{ variety: true, time: Meadow.DAY * 0.55 }'],
  'autumn-fade-1000': [1000, '{ variety: true, time: Meadow.SEASON_LEN * 2.04 + Meadow.DAY * 0.2 }'],
  'winter-1000': [1000, '{ variety: true, time: Meadow.SEASON_LEN * 3 + Meadow.DAY * 0.3 }'],
};
const CROP = [600, 500, 900, 600]; // device pixels: x, y, w, h

fs.rmSync(ref, { recursive: true, force: true }); fs.mkdirSync(ref); fs.mkdirSync(out, { recursive: true });
for (const f of ['index.html', 'game.js', 'sim.js']) fs.writeFileSync(path.join(ref, f), execSync(`git show HEAD:${f}`, { cwd: root }));
const save = (name, url) => fs.writeFileSync(path.join(out, name), Buffer.from(url.split(',')[1], 'base64'));

withChrome(async run => {
  await run(`(async () => {
    const f = document.createElement('iframe'); f.src = 'bench/.ref/index.html';
    f.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;border:0';
    document.body.append(f); await new Promise(r => f.onload = r);
    const s = f.contentDocument.createElement('script'); s.src = '/bench/render-bench.js'; f.contentDocument.head.append(s); await new Promise(r => s.onload = r);
    window.refWin = f.contentWindow; freeze(); refWin.freeze();
  })()`);
  const results = {};
  for (const [name, [n, opts]] of Object.entries(SCENES)) {
    const r = await run(`(() => {
      const o = ${opts};
      const a = refWin.snapshot(${n}, o), v = snapshot(${n}, { ...o, sprites: false }), s = snapshot(${n}, { ...o, sprites: true });
      let bytes = 0; for (let i = 0; i < a.data.length; i++) if (a.data[i] !== v.data[i]) bytes++;
      const d = compareFrames(v, s), imgs = d.images(${JSON.stringify(CROP)}); delete d.images;
      return { creatures: w.S.ents.length, refVsVectorBytesDiffering: bytes, vectorVsSprite: d, imgs };
    })()`);
    for (const [k, url] of Object.entries(r.imgs)) save(`${name}-${{ a: 'vector', b: 'sprite', heat: 'diff' }[k]}.png`, url);
    delete r.imgs; results[name] = r;
    const v = r.vectorVsSprite;
    console.log(`${name.padEnd(17)} ${String(r.creatures).padStart(4)} creatures | ref vs vector: ${r.refVsVectorBytesDiffering === 0 ? 'identical' : r.refVsVectorBytesDiffering + ' bytes differ'} | vector vs sprite: PSNR ${v.psnr} dB, mean ${v.meanDiff}/255, pixels off by >8: ${v.pctDiffering['over 8']}%, >32: ${v.pctDiffering['over 32']}%, >64: ${v.pctDiffering['over 64']}%`);
  }
  fs.writeFileSync(path.join(out, 'visual-diff.json'), JSON.stringify(results, null, 1));
}).catch(e => { console.error(e.message); process.exitCode = 1; }).finally(() => fs.rmSync(ref, { recursive: true, force: true }));
