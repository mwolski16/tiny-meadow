// GPU sprite stamping. Sprites are painted once with ordinary canvas code into an atlas
// texture; each frame, every placed sprite is drawn by one instanced WebGL2 call.
// createSpriteBatch() returns null when WebGL2 isn't available.
function createSpriteBatch() {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, antialias: false, alpha: true });
  if (!gl) return null;

  const VS = `#version 300 es
    in vec2 corner; in vec4 m; in vec2 tr; in vec4 quad; in vec4 uv; in float alpha;
    uniform vec2 view; out vec2 vuv; out float va;
    void main() {
      vec2 l = mix(quad.xy, quad.zw, corner);
      vec2 p = vec2(m.x * l.x + m.z * l.y, m.y * l.x + m.w * l.y) + tr;
      gl_Position = vec4(p.x / view.x * 2.0 - 1.0, 1.0 - p.y / view.y * 2.0, 0.0, 1.0);
      vuv = mix(uv.xy, uv.zw, corner); va = alpha;
    }`;
  const FS = `#version 300 es
    precision mediump float; uniform sampler2D tex; in vec2 vuv; in float va; out vec4 o;
    void main() { o = texture(tex, vuv) * va; }`;
  const shader = (type, src) => {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  };
  const prog = gl.createProgram();
  gl.attachShader(prog, shader(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);
  const uView = gl.getUniformLocation(prog, 'view');

  // ---- atlas: shelves of sprites, wiped and refilled on demand if it ever fills up ----
  const SIZE = Math.min(4096, gl.getParameter(gl.MAX_TEXTURE_SIZE)), PAD = 2;
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, SIZE, SIZE, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  const scratch = document.createElement('canvas'), sc = scratch.getContext('2d', { willReadFrequently: true });
  let sprites = new Map(), shelfX = 0, shelfY = 0, shelfH = 0, wipes = 0;
  function wipe() { sprites = new Map(); shelfX = shelfY = shelfH = 0; wipes++; }

  /**
   * The sprite for `key`, painting it first if needed. paint(c) draws in local units
   * inside the box (x0, y0)–(x1, y1); `res` is device pixels per local unit.
   */
  function sprite(key, x0, y0, x1, y1, res, paint) {
    let s = sprites.get(key);
    if (s) return s;
    const pw = Math.ceil((x1 - x0) * res) + PAD * 2, ph = Math.ceil((y1 - y0) * res) + PAD * 2;
    if (pw > SIZE || ph > SIZE) throw new Error('sprite too big');
    if (shelfX + pw > SIZE) { shelfX = 0; shelfY += shelfH; shelfH = 0; }
    if (shelfY + ph > SIZE) { wipe(); return sprite(key, x0, y0, x1, y1, res, paint); }
    if (scratch.width < pw || scratch.height < ph) { scratch.width = Math.max(scratch.width, pw); scratch.height = Math.max(scratch.height, ph); }
    sc.setTransform(1, 0, 0, 1, 0, 0); sc.clearRect(0, 0, pw, ph);
    sc.setTransform(res, 0, 0, res, PAD - x0 * res, PAD - y0 * res);
    sc.globalAlpha = 1; sc.textAlign = 'start'; sc.textBaseline = 'alphabetic';
    paint(sc);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, shelfX, shelfY, pw, ph, gl.RGBA, gl.UNSIGNED_BYTE, sc.getImageData(0, 0, pw, ph));
    // The quad covers the padding too, so edges fade out exactly as they were painted.
    const p = PAD / res;
    s = { q: [x0 - p, y0 - p, x0 - p + pw / res, y0 - p + ph / res], uv: [shelfX / SIZE, shelfY / SIZE, (shelfX + pw) / SIZE, (shelfY + ph) / SIZE] };
    shelfX += pw; shelfH = Math.max(shelfH, ph);
    sprites.set(key, s);
    return s;
  }

  // ---- instances ----
  const F = 15; // m(4) tr(2) quad(4) uv(4) alpha(1)
  let cap = 16384, data = new Float32Array(cap * F), n = 0;
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
  const corners = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, corners);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  const aCorner = gl.getAttribLocation(prog, 'corner'); gl.enableVertexAttribArray(aCorner); gl.vertexAttribPointer(aCorner, 2, gl.FLOAT, false, 0, 0);
  const inst = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, inst);
  let off = 0;
  for (const [name, k] of [['m', 4], ['tr', 2], ['quad', 4], ['uv', 4], ['alpha', 1]]) {
    const l = gl.getAttribLocation(prog, name);
    gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, k, gl.FLOAT, false, F * 4, off * 4); gl.vertexAttribDivisor(l, 1);
    off += k;
  }
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  let vw = 1, vh = 1, gpuCap = 0;

  /** Place sprite s with the 2D transform (a, b, c, d, e, f) in CSS pixels. */
  function put(s, a, b, c, d, e, f, alpha = 1) {
    if (n === cap) { const old = data; cap *= 2; data = new Float32Array(cap * F); data.set(old); }
    const o = n++ * F, q = s.q, uv = s.uv;
    data[o] = a; data[o + 1] = b; data[o + 2] = c; data[o + 3] = d; data[o + 4] = e; data[o + 5] = f;
    data[o + 6] = q[0]; data[o + 7] = q[1]; data[o + 8] = q[2]; data[o + 9] = q[3];
    data[o + 10] = uv[0]; data[o + 11] = uv[1]; data[o + 12] = uv[2]; data[o + 13] = uv[3]; data[o + 14] = alpha;
  }
  /** Start a frame of w×h CSS pixels at the given device pixel ratio. */
  function begin(w, h, dpr) {
    const pw = Math.round(w * dpr), ph = Math.round(h * dpr);
    if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
    vw = w; vh = h; n = 0;
  }
  /** Draw everything placed since begin() and return the canvas holding it. */
  function flush() {
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    if (n) {
      gl.useProgram(prog); gl.bindVertexArray(vao); gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform2f(uView, vw, vh);
      gl.bindBuffer(gl.ARRAY_BUFFER, inst);
      if (gpuCap !== cap) { gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW); gpuCap = cap; }
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, n * F);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
    }
    const drawn = n; n = 0; stats.instances = drawn;
    return canvas;
  }
  const stats = { instances: 0, get sprites() { return sprites.size; }, get wipes() { return wipes; } };
  return { canvas, sprite, put, begin, flush, wipe, stats, pending: () => n };
}
