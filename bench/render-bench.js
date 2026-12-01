// In-browser frame benchmarks. Injected by bench/chrome.js, or load it on the game page by hand.
// They replace the running meadow with a generated one (saving is switched off first).
/* global w, draw, Meadow, ctx, cvs, particles, ambient, fireflies, useSprites */

window.gpuInfo = function () {
  const gl = document.createElement('canvas').getContext('webgl');
  const ext = gl && gl.getExtension('WEBGL_debug_renderer_info');
  return { renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'no webgl', dpr: devicePixelRatio, w: innerWidth, h: innerHeight };
};

/** Swap in a seeded meadow with n creatures: 30% bushes, 50% bunbuns, 10% bees, `foxes` foxes, the rest mushrooms. */
window.stageMeadow = function (n, { time = Meadow.DAY * 0.25, foxes = 0.02, season, variety = false } = {}) {
  Storage.prototype.setItem = function () {};
  const W = w.W, H = w.H;
  w = Meadow.create({ seed: 1, W, H, fixedSeason: season });
  w.S.time = time; w.S.seasonSeen = Math.floor(time / Meadow.SEASON_LEN); w.S.up.aquarium = true; w.S.coins = 1e12;
  let s = n * 7919; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const put = (t, k) => { for (let i = 0; i < k; i++) w.make(t, 40 + r() * (W - 80), 60 + r() * (H - 100)); };
  const nb = Math.round(n * 0.3), nu = Math.round(n * 0.5), ne = Math.round(n * 0.1), nf = Math.round(n * foxes);
  put('bush', nb); put('bunny', nu); put('bee', ne); put('fox', nf); put('shroom', n - nb - nu - ne - nf);
  for (let i = 0; i < 40; i++) w.buyTank(['grass', 'guppy', 'shrimp', 'snail'][i % 4]);
  w.step(3); w.events.length = 0;
  if (variety) { // a bit of everything: babies, hungry and starving ones, emotes, elders, fertilised and pollinated bushes
    w.S.ents.forEach((e, i) => {
      if (e.hunger != null && i % 5 === 0) e.age = (i % 3) * 10;
      if (e.hunger != null && i % 7 === 0) { e.hunger = i % 2 ? 0.1 : 0; e.starve = 6; }
      if (e.hunger != null && i % 13 === 0) e.age = e.life * 0.9;
      if (i % 11 === 0) { e.emote = ['😋', '💤', '❤️', '😱'][i % 4]; e.emoteT = 0.8; e.emoteMax = 1.6; }
      if (e.type === 'bush' && i % 3 === 0) { e.fert = 10 + (i % 50); e.boost = i % 6; e.shake = 0.5; }
      if (i % 17 === 0) e.spawnT = 0.5;
    });
  }
  return w.S.ents.length;
};

/**
 * Let the real game loop run for `seconds` and measure it: frame-to-frame intervals
 * (what you see) and main-thread time spent in the sim and in draw().
 */
window.fpsBench = async function (n, { seconds = 5, warm = 1, ...stageOpts } = {}) {
  const creatures = stageMeadow(n, stageOpts);
  const sim = [], drw = [], ts = []; let simTime = 0;
  const update = w.update; w.update = dt => { const t0 = performance.now(); update(dt); sim.push(performance.now() - t0); simTime += dt; };
  const origDraw = window.draw; window.draw = () => { const t0 = performance.now(); origDraw(); drw.push(performance.now() - t0); };
  await new Promise(r => setTimeout(r, warm * 1000));
  sim.length = drw.length = 0; simTime = 0;
  await new Promise(res => { const f = t => { ts.push(t); if (t - ts[0] < seconds * 1000) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); });
  window.draw = origDraw; w.update = update;
  const gaps = ts.slice(1).map((t, i) => t - ts[i]).sort((a, b) => a - b);
  const q = (a, p) => +(a.slice().sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))] || 0).toFixed(2);
  return {
    creatures, fps: +((ts.length - 1) / ((ts[ts.length - 1] - ts[0]) / 1000)).toFixed(1),
    frameMs: { median: q(gaps, 0.5), p95: q(gaps, 0.95) },
    simMs: { median: q(sim, 0.5), p95: q(sim, 0.95) }, drawMs: { median: q(drw, 0.5), p95: q(drw, 0.95) },
    gameSecondsPerSecond: +(simTime / ((ts[ts.length - 1] - ts[0]) / 1000)).toFixed(2),
  };
};

/** Stop the game loop: frames are then drawn only when asked. */
window.freeze = () => { window.requestAnimationFrame = () => 0; };
/** Stage a meadow, clear the random ambience, draw one frame and return its pixels. */
window.snapshot = function (n, opts = {}) {
  stageMeadow(n, opts);
  particles = []; ambient = []; fireflies = [];
  if (opts.sprites != null) useSprites = opts.sprites;
  draw();
  return ctx.getImageData(0, 0, cvs.width, cvs.height);
};
/** Pixel difference between two frames: how many differ, by how much, and a heat map. */
window.compareFrames = function (a, b) {
  const n = a.data.length / 4, hist = [0, 0, 0, 0, 0], cuts = [0, 8, 32, 64, 128];
  const heat = new ImageData(a.width, a.height); let sum = 0, sq = 0, max = 0;
  for (let i = 0; i < n; i++) {
    let d = 0; for (let k = 0; k < 3; k++) { const v = Math.abs(a.data[i * 4 + k] - b.data[i * 4 + k]); if (v > d) d = v; sq += v * v; }
    sum += d; if (d > max) max = d;
    for (let j = cuts.length - 1; j >= 0; j--) if (d > cuts[j]) { hist[j]++; break; }
    const o = i * 4, g = (a.data[o] + a.data[o + 1] + a.data[o + 2]) / 3;
    heat.data[o] = d ? Math.min(255, 80 + d * 4) : g * 0.35; heat.data[o + 1] = d ? 0 : g * 0.35; heat.data[o + 2] = d ? 0 : g * 0.35; heat.data[o + 3] = 255;
  }
  const pct = k => +((100 * k) / n).toFixed(3), mse = sq / (n * 3);
  const toUrl = (img, [x, y, cw, ch] = [0, 0, img.width, img.height]) => {
    const c = document.createElement('canvas'); c.width = cw; c.height = ch; c.getContext('2d').putImageData(img, -x, -y); return c.toDataURL('image/png');
  };
  return {
    pixels: n, identical: hist.every(x => x === 0), maxDiff: max, meanDiff: +(sum / n).toFixed(3), psnr: mse ? +(10 * Math.log10((255 * 255) / mse)).toFixed(1) : Infinity,
    pctDiffering: { 'over 0': pct(hist.reduce((x, y) => x + y, 0)), 'over 8': pct(hist[1] + hist[2] + hist[3] + hist[4]), 'over 32': pct(hist[2] + hist[3] + hist[4]), 'over 64': pct(hist[3] + hist[4]), 'over 128': pct(hist[4]) },
    images: crop => ({ a: toUrl(a, crop), b: toUrl(b, crop), heat: toUrl(heat, crop) }),
  };
};
