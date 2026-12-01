// Runs the game in a real (headless) Chrome and evaluates benchmark code in the page.
// No dependencies: talks to Chrome over the DevTools protocol with Node's built-in WebSocket.
//   node bench/chrome.js 'await fpsBench(10000)'        (game must be served on :8642)
//   URL=http://localhost:8642/ CHROME=/path/to/chrome W=1600 H=1000 DPR=2
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const URL = process.env.URL || 'http://localhost:8642/';
const W = +(process.env.W || 1600), H = +(process.env.H || 1000), DPR = +(process.env.DPR || 2);

/** Open the game in headless Chrome, inject the bench helpers, and hand `run(code)` to fn. */
async function withChrome(fn, url = URL) {
  const ok = await fetch(url).then(r => r.ok, () => false);
  if (!ok) throw new Error(`${url} is not being served; start a server first (python3 -m http.server 8642)`);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'meadow-chrome-'));
  const port = 9300 + ((Math.random() * 500) | 0);
  const chrome = spawn(CHROME, [
    '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${dir}`,
    `--window-size=${W},${H}`, `--force-device-scale-factor=${DPR}`, '--no-first-run', '--no-default-browser-check',
    '--enable-gpu-rasterization', '--ignore-gpu-blocklist', 'about:blank',
  ], { stdio: 'ignore' });
  const quit = async () => { chrome.kill(); await new Promise(r => chrome.once('exit', r)); fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); };
  try {
    let target;
    for (let i = 0; i < 50 && !target; i++) {
      await new Promise(r => setTimeout(r, 100));
      try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page'); } catch {}
    }
    if (!target) throw new Error('Chrome did not start');
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const pending = new Map(), waiters = [];
    ws.onmessage = m => {
      const msg = JSON.parse(m.data);
      if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
      else for (const w of waiters) if (w.method === msg.method) { waiters.splice(waiters.indexOf(w), 1); w.res(msg); break; }
    };
    const send = (method, params = {}) => new Promise(res => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
    const once = method => new Promise(res => waiters.push({ method, res }));
    await send('Page.enable'); await send('Runtime.enable');
    const loaded = once('Page.loadEventFired');
    await send('Page.navigate', { url });
    if (!(await Promise.race([loaded.then(() => true), new Promise(r => setTimeout(r, 15000, false))]))) throw new Error(`${url} did not load (is the game served?)`);
    const run = async code => {
      const r = await send('Runtime.evaluate', { expression: `(async () => (${code}))()`, awaitPromise: true, returnByValue: true, timeout: 600000 });
      if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || JSON.stringify(r.result.exceptionDetails));
      return r.result.result.value;
    };
    await run(`(async () => { const s = document.createElement('script'); s.src = 'bench/render-bench.js?' + Date.now(); document.head.append(s); await new Promise(r => s.onload = r); })()`);
    try { return await fn(run); } finally { ws.close(); }
  } finally { await quit(); }
}
module.exports = { withChrome };

if (require.main === module) {
  withChrome(run => run(process.argv[2] || 'gpuInfo()'))
    .then(out => console.log(JSON.stringify(out, null, 1)))
    .catch(e => { console.error(e.message); process.exit(1); });
}
