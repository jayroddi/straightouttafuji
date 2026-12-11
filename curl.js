/* straight outta fuji // page curl
   the b&w print is a sheet of photo paper drawn in webgl. grab it (corner, or anywhere on the photo) and it rolls back
   around a cylinder that follows the pointer: glossy front with a light highlight along the fold, matte white paper back,
   a soft shadow on the color print underneath. release before halfway and it springs back; past halfway it lifts off.
   tap (or drag) to put it back. the page background blends from black to pure white with the peel (text flips to black in step);
   ?bg=tint keeps the old per-day tint background for comparison.
   no webgl -> simple wipe reveal with the same gestures. */
(function () {
  const PI = Math.PI;
  const VS = `
attribute vec2 a_uv;
uniform vec4 u_rect; uniform vec2 u_view; uniform vec2 u_F; uniform vec2 u_n; uniform float u_R;
varying vec2 v_uv; varying vec3 v_nrm; varying float v_d;
void main(){
  vec2 p = u_rect.xy + a_uv * u_rect.zw;
  float d = dot(p - u_F, u_n);
  vec2 base = p - d * u_n;
  float along = d, z = 0.0; vec3 nrm = vec3(0.0, 0.0, 1.0);
  if (d > 0.0) {
    if (d < 3.14159265 * u_R) {
      float t = d / u_R;
      along = u_R * sin(t); z = u_R * (1.0 - cos(t));
      nrm = vec3(-sin(t) * u_n, cos(t));
    } else {
      along = -(d - 3.14159265 * u_R); z = 2.0 * u_R; nrm = vec3(0.0, 0.0, -1.0);
    }
  }
  vec2 q = base + along * u_n;
  v_uv = a_uv; v_nrm = nrm; v_d = d;
  gl_Position = vec4(q.x / u_view.x * 2.0 - 1.0, 1.0 - q.y / u_view.y * 2.0, 0.5 - 0.45 * z / (2.0 * u_R + 1.0), 1.0);
}`;
  const FS = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform sampler2D u_tex; uniform float u_R; uniform float u_lift;
varying vec2 v_uv; varying vec3 v_nrm; varying float v_d;
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main(){
  vec3 N = normalize(v_nrm);
  bool back = N.z < 0.0; if (back) N = -N;
  vec3 L = normalize(vec3(-0.35, -0.55, 1.0));
  float flatL = L.z;
  float diff = max(dot(N, L), 0.0) / flatL;             // 1.0 on flat paper
  vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));
  float sp = max(pow(max(dot(N, H), 0.0), 48.0) - pow(H.z, 48.0), 0.0);
  vec3 col;
  if (back) {
    vec3 paper = vec3(0.955, 0.948, 0.928);
    float grain = (hash(floor(v_uv * 1400.0)) - 0.5) * 0.035;
    vec3 ghost = texture2D(u_tex, v_uv).rgb;            // the faintest show-through of the print
    col = paper * mix(0.78, 1.04, clamp(diff, 0.0, 1.2)) + grain - (1.0 - ghost) * 0.035;
    col += sp * 0.05;                                   // matte: barely any sheen
  } else {
    col = texture2D(u_tex, v_uv).rgb * mix(1.0, diff, 0.9);
    col += sp * 0.32;                                   // glossy highlight along the fold
    if (v_d < 0.0) col *= 1.0 - 0.32 * u_lift * exp(v_d / (u_R * 1.1));  // shade under the curl
  }
  gl_FragColor = vec4(col, 1.0);
}`;
  const SVS = `attribute vec2 a_uv; uniform vec4 u_rect; uniform vec2 u_view; varying vec2 v_q;
void main(){ vec2 p = u_rect.xy + a_uv * u_rect.zw; v_q = p; gl_Position = vec4(p.x / u_view.x * 2.0 - 1.0, 1.0 - p.y / u_view.y * 2.0, 0.99, 1.0); }`;
  const SFS = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
 uniform vec2 u_F; uniform vec2 u_n; uniform float u_R; uniform float u_k; varying vec2 v_q;
void main(){ float d = dot(v_q - u_F, u_n); if (d < u_R) discard;
  float a = u_k * 0.55 * exp(-(d - u_R) / (u_R * 1.4 + 6.0)); gl_FragColor = vec4(0.0, 0.0, 0.0, a); }`;

  const TINT_MODE = new URLSearchParams(location.search).get('bg') === 'tint';

  function hexRGB(h) { h = h.replace('#', ''); return [0, 2, 4].map(i => parseInt(h.substr(i, 2), 16)); }

  // page colors for a blend amount e (0 = pure black page, 1 = pure white page / the day's tint in ?bg=tint mode):
  // background + browser-chrome tint, text, arrow icon and halo. shared by the peel and the live day swipes.
  function paintBlend(e, tint) {
    if (typeof tint === 'string') tint = hexRGB(tint);
    const themeMeta = document.querySelector('meta[name="theme-color"]:not([media])');
    const c = TINT_MODE ? tint.map(v => Math.round(v * e)) : [0, 1, 2].map(() => Math.round(255 * e));
    const s = `rgb(${c[0]},${c[1]},${c[2]})`;
    document.body.style.background = s; document.documentElement.style.background = s;
    // iOS 26 Safari tints its status-bar / toolbar areas from the page: keep the theme-color meta + the fixed edge bands
    // on the same blended color. (the fixed full-screen canvas stays transparent: a css background on it would paint
    // over the photo, which sits in the page underneath it)
    const hex = '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
    if (themeMeta && themeMeta.getAttribute('content') !== hex) themeMeta.setAttribute('content', hex);
    document.querySelectorAll('.band').forEach(b => { b.style.backgroundColor = s; });
    // text: white on black -> black on white (white default). in tint mode the background stays dark, so text stays light.
    const k = 9, sg = x => 1 / (1 + Math.exp(-k * (x - 0.5)));
    const t = (sg(e) - sg(0)) / (sg(1) - sg(0));          // s-curve, 0 at rest, 1 when peeled
    const lum = TINT_MODE ? 0.914 : 0.914 - t * 0.86;
    const v = Math.round(255 * lum);
    const root = document.documentElement.style;
    root.setProperty('--fg', `${v} ${v} ${v}`);
    // arrows: pure white on black -> pure black on white, same crossover curve as the text, steady 0.7 opacity.
    // (old tint mode keeps the faint off-white arrows)
    const av = TINT_MODE ? v : Math.round(255 * (1 - t));
    root.setProperty('--arrow-c', `${av} ${av} ${av}`);
    root.setProperty('--arrow-a', (TINT_MODE ? .26 : .7).toFixed(3));
    // white mode: text crosses the background around the middle of the peel, so give it a soft halo there
    let halo = 0, hc = '0 0 0';
    if (!TINT_MODE) {
      const mid = Math.max(0, 1 - Math.abs(e - .5) / .3);
      halo = 0.8 * mid;
      hc = e < .5 ? '0 0 0' : '255 255 255';
    }
    root.setProperty('--halo', `rgb(${hc} / ${halo.toFixed(3)})`);
  }
  // ease-out tween from `from` to `to` that starts at the release velocity v0 (units/ms, used only when it points
  // toward the target) and eases to a stop in 200-300ms (cubic hermite, end slope 0, start slope capped so it never overshoots).
  // step(value) every frame, done() at the end; returns a cancel function.
  function tween(from, to, v0, step, done) {
    const D = to - from, dist = Math.abs(D);
    let raf = 0, dead = false;
    if (dist < 1e-6) { step(to); done && done(); return () => {}; }
    const v = v0 * D > 0 ? Math.abs(v0) : 0;
    const T = v > 0 ? Math.max(200, Math.min(300, 1.5 * dist / v)) : 300;
    const m = v > 0 ? Math.min(3, v * T / dist) : 0;
    const v0T = m * D, t0 = performance.now();
    const frame = now => {
      if (dead) return;
      const u = Math.min(1, (Math.max(now, t0) - t0) / T);
      const h01 = -2 * u * u * u + 3 * u * u, h10 = u * u * u - 2 * u * u + u;
      step(from + D * h01 + v0T * h10);
      if (u < 1) raf = requestAnimationFrame(frame); else { raf = 0; step(to); done && done(); }
    };
    raf = requestAnimationFrame(frame);
    return () => { dead = true; if (raf) cancelAnimationFrame(raf); };
  }

  function init(o) {
    const photo = o.photo, bwImg = o.bwImg, tint = hexRGB(o.tint || '#000000');
    let canvas = document.getElementById('gl');
    let gl = null;
    let mode = 'wipe';
    let prog, sprog, buf, ibuf, nIdx, tex, sbuf, U = {}, SU = {};
    let texReady = false;
    let lost = false, lostTimer = null, listening = null;

    // build (or rebuild) every gl object: programs, buffers, the b&w texture
    function buildGL() {
      gl = null;
      try { gl = canvas.getContext('webgl', {antialias: true, alpha: true, premultipliedAlpha: false}) || canvas.getContext('experimental-webgl'); } catch (e) {}
      if (gl && gl.isContextLost()) gl = null;
      if (!gl) { mode = 'wipe'; return false; }
      const sh = (t, src) => { const x = gl.createShader(t); gl.shaderSource(x, src); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw gl.getShaderInfoLog(x); return x; };
      const mk = (v, f) => { const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, v)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, f)); gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw gl.getProgramInfoLog(pr); return pr; };
      try {
        prog = mk(VS, FS); sprog = mk(SVS, SFS);
      } catch (e) { console.warn('curl shader', e); gl = null; mode = 'wipe'; return false; }
      const S = 72, uv = [], idx = [];
      for (let j = 0; j <= S; j++) for (let i = 0; i <= S; i++) uv.push(i / S, j / S);
      for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const a = j * (S + 1) + i, b = a + 1, c = a + S + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
      nIdx = idx.length;
      U = {}; SU = {};
      buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(uv), gl.STATIC_DRAW);
      ibuf = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibuf); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
      sbuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, sbuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
      for (const k of ['a_uv']) U[k] = gl.getAttribLocation(prog, k);
      for (const k of ['u_rect', 'u_view', 'u_F', 'u_n', 'u_R', 'u_tex', 'u_lift']) U[k] = gl.getUniformLocation(prog, k);
      SU.a_uv = gl.getAttribLocation(sprog, 'a_uv');
      for (const k of ['u_rect', 'u_view', 'u_F', 'u_n', 'u_R', 'u_k']) SU[k] = gl.getUniformLocation(sprog, k);
      uploadTexture();
      mode = 'gl';
      return true;
    }
    function uploadTexture() {
      if (!gl || gl.isContextLost()) return;
      tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
      if (bwImg.naturalWidth > 0) { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, bwImg); texReady = true; }
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    const glOK = () => mode === 'gl' && gl && !lost && !gl.isContextLost();
    // the plain <img> layers are the fallback whenever the gl sheet is not being drawn
    function useFallback() { photo.classList.remove('gl'); }
    // only hand the b&w sheet over to gl once a gl frame with the b&w texture has actually been drawn,
    // so the plain b&w <img> keeps covering the color print until then
    function useGL() { if (held) return; if (glOK() && texReady) photo.classList.add('gl'); }
    let live = false, cancelLive = null;   // live = a finger-driven peel (vertical swipe) is in progress
    let held = false;   // the deck is moving under a finger: the plain <img> layers stand in for the gl sheet
    let drawn = false;
    function reportDrawn() {
      if (drawn) return;
      if (glOK()) { if (!texReady) return; }
      else if (!(bwImg.complete && bwImg.naturalWidth > 0)) return;
      drawn = true;
      o.onDrawn && o.onDrawn(glOK() ? 'gl' : 'img');
    }

    // a lost context: show the plain images right away. if the browser restores it, rebuild; if it never does,
    // swap in a fresh canvas (a lost canvas can't hand out a new context) once the page is visible.
    const onLost = e => {
      e.preventDefault();
      lost = true; useFallback(); draw();
      clearTimeout(lostTimer);
      lostTimer = setTimeout(() => { if (!dead && lost && !document.hidden) replaceCanvas(); }, 1200);
    };
    const onRestored = () => {
      if (dead) return;
      clearTimeout(lostTimer);
      lost = false;
      if (buildGL()) { useGL(); canvas.width = 0; draw(); }
      else useFallback();
    };
    function listen(cv) {
      if (listening === cv) return;
      if (listening) { listening.removeEventListener('webglcontextlost', onLost); listening.removeEventListener('webglcontextrestored', onRestored); }
      cv.addEventListener('webglcontextlost', onLost); cv.addEventListener('webglcontextrestored', onRestored);
      listening = cv;
    }
    let replacements = 0, glRetries = 0;
    function replaceCanvas() {
      if (replacements >= 3) return;
      replacements++;
      const fresh = canvas.cloneNode(false);
      canvas.parentNode.replaceChild(fresh, canvas);
      canvas = fresh; listen(canvas);
      lost = false;
      if (buildGL()) { useGL(); canvas.width = 0; draw(); } else useFallback();
    }
    listen(canvas);
    if (buildGL()) useGL(); else useFallback();

    // ---- state: o = corner offset from the bottom-right corner (css px, <= 0). spring toward target t.
    let rect = photo.getBoundingClientRect();
    const geo = () => { const w = rect.width, h = rect.height, diag = Math.hypot(w, h); return {w, h, diag, R: Math.max(12, diag * 0.05)}; };
    const restO = () => { const s = Math.min(rect.width, rect.height); return [-s * 0.11, -s * 0.08]; };
    const peelO = () => { const g = geo(); const k = (2.2 * g.diag + PI * g.R) / g.diag; return [-g.w * k, -g.h * k * 1.05]; };
    let ox = 0, oy = 0, vx = 0, vy = 0, tx = 0, ty = 0, stiff = 170, state = 'rest', dragging = false, running = false, lastPeel = null;
    const setT = (t, k) => { tx = t[0]; ty = t[1]; stiff = k || 170; kick(); };

    function fold() {
      const g = geo();
      const cx = rect.left + g.w, cy = rect.top + g.h;
      let px = Math.min(ox, -0.5), py = Math.min(oy, -0.5);
      const D = Math.hypot(px, py), nx = -px / D, ny = -py / D;
      const x = D >= PI * g.R ? (D + PI * g.R) / 2 : D;
      const maxProj = g.w * nx + g.h * ny;
      const progress = Math.max(0, Math.min(1, (x - g.R * 0.5) / maxProj));
      return {g, cx, cy, nx, ny, x, F: [cx - x * nx, cy - x * ny], progress, wipe: Math.max(0, Math.min(1, (-ox + restO()[0]) / (g.w + restO()[0])))};
    }

    // progress of the resting pose (a small resting curl), so the blend can start from pure black at rest
    function restProgress() {
      const g = geo(), r = restO();
      const px = Math.min(r[0], -0.5), py = Math.min(r[1], -0.5);
      const D = Math.hypot(px, py), nx = -px / D, ny = -py / D;
      const x = D >= PI * g.R ? (D + PI * g.R) / 2 : D;
      return Math.max(0, Math.min(1, (x - g.R * 0.5) / (g.w * nx + g.h * ny)));
    }
    let dead = false, lastE = -1;
    function paintBg(p) {
      // blend starts at the resting pose: at rest (and during the little intro wiggle) the background is pure black (#000)
      const p0 = restProgress();
      const pb = p <= p0 ? 0 : (p - p0) / (1 - p0);
      const e = pb * pb * (3 - 2 * pb);
      if (Math.abs(e - lastE) < 0.0005) return; lastE = e;
      paintBlend(e, tint);
      o.onBlend && o.onBlend(e);
    }

    function draw() {
      if (held) return;
      rect = photo.getBoundingClientRect();
      const f = fold();
      const p = glOK() ? f.progress : f.wipe;
      paintBg(p);
      const peeled = p > 0.5;
      if (peeled !== lastPeel) { lastPeel = peeled; o.onPeel && o.onPeel(peeled); }
      if (!glOK()) { bwImg.style.clipPath = bwImg.style.webkitClipPath = `inset(0 ${(p * 100).toFixed(2)}% 0 0)`; reportDrawn(); return; }
      const dpr = Math.min(devicePixelRatio || 1, 2), vw = canvas.clientWidth, vh = canvas.clientHeight;
      if (canvas.width !== Math.round(vw * dpr) || canvas.height !== Math.round(vh * dpr)) { canvas.width = Math.round(vw * dpr); canvas.height = Math.round(vh * dpr); }
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0); gl.clearDepth(1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const R = f.g.R, rectv = [rect.left, rect.top, f.g.w, f.g.h];
      // shadow on the color print
      gl.useProgram(sprog); gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.bindBuffer(gl.ARRAY_BUFFER, sbuf); gl.enableVertexAttribArray(SU.a_uv); gl.vertexAttribPointer(SU.a_uv, 2, gl.FLOAT, false, 0, 0);
      gl.uniform4fv(SU.u_rect, rectv); gl.uniform2f(SU.u_view, vw, vh); gl.uniform2fv(SU.u_F, f.F); gl.uniform2f(SU.u_n, f.nx, f.ny); gl.uniform1f(SU.u_R, R);
      gl.uniform1f(SU.u_k, Math.min(1, f.x / (R * 2)) * (1 - Math.max(0, f.progress - 0.75) * 4));
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      // the sheet
      gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
      gl.useProgram(prog);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.enableVertexAttribArray(U.a_uv); gl.vertexAttribPointer(U.a_uv, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibuf);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(U.u_tex, 0);
      gl.uniform4fv(U.u_rect, rectv); gl.uniform2f(U.u_view, vw, vh); gl.uniform2fv(U.u_F, f.F); gl.uniform2f(U.u_n, f.nx, f.ny); gl.uniform1f(U.u_R, R);
      gl.uniform1f(U.u_lift, Math.min(1, f.x / (R * 3)));
      gl.drawElements(gl.TRIANGLES, nIdx, gl.UNSIGNED_SHORT, 0);
      reportDrawn();
    }

    let tPrev = 0;
    function frame(t) {
      if (dead || live) { running = false; return; }
      const dt = Math.min(0.033, tPrev ? (t - tPrev) / 1000 : 0.016); tPrev = t;
      const c = 2 * Math.sqrt(stiff) * (dragging ? 1 : 0.92);
      for (let i = 0; i < 2; i++) {
        const h = dt / 2;
        vx += (stiff * (tx - ox) - c * vx) * h; vy += (stiff * (ty - oy) - c * vy) * h;
        ox += vx * h; oy += vy * h;
      }
      draw();
      const settled = !dragging && Math.abs(tx - ox) < 0.3 && Math.abs(ty - oy) < 0.3 && Math.hypot(vx, vy) < 2;
      if (settled) { ox = tx; oy = ty; vx = vy = 0; draw(); running = false; tPrev = 0; return; }
      requestAnimationFrame(frame);
    }
    function kick() { if (dead) return; if (!running) { running = true; requestAnimationFrame(frame); } }

    // ---- programmatic peel / fold (sequence navigation): same spring targets as a released manual peel
    function peelTo(wantPeeled) {
      if (dead) return;
      state = wantPeeled ? 'peeled' : 'rest';
      o.onState && o.onState(wantPeeled);
      setT(wantPeeled ? peelO() : restO(), wantPeeled ? 60 : 120);
    }
    // manual peel handle: the bottom-right corner area of the photo (and a little past its edges)
    function inCorner(x, y) {
      const r = photo.getBoundingClientRect();
      const reach = Math.min(110, Math.max(64, Math.min(r.width, r.height) * 0.3));
      if (x >= r.right - reach && y >= r.bottom - reach && x <= r.right + 28 && y <= r.bottom + 28) return true;
      // partly peeled: the curled flap (the sheet folded back past the fold line) is a manual peel handle too
      const f = fold();
      if (f.progress > 0.03 && f.progress < 0.97 && x >= r.left && x <= r.right + 28 && y >= r.top && y <= r.bottom + 28) {
        const d = (x - f.F[0]) * f.nx + (y - f.F[1]) * f.ny;
        if (d > 0) return true;
      }
      return false;
    }

    // ---- gestures on the photo. only the corner / curled flap is a manual peel. a tap anywhere on the photo toggles the peel.
    // any other drag is a sequence swipe: index.html owns it (vertical swipes drive the transition live through
    // live.begin / set / end below), so here a drag past the slop just cancels the tap.
    const TAP_SLOP = 9, CORNER_SLOP = 6;
    let sx = 0, sy = 0, st = 0, o0 = [0, 0], pid = null, moved = false, lastMoves = [], corner = false;
    const onDown = e => {
      if (pid !== null || held || live) return;
      pid = e.pointerId; try { photo.setPointerCapture(pid); } catch (_) {}
      sx = e.clientX; sy = e.clientY; st = performance.now(); moved = false; lastMoves = [[sx, sy, st]];
      corner = inCorner(sx, sy);
      if (corner) { o0 = [ox, oy]; dragging = true; photo.classList.add('dragging'); }
      e.preventDefault();
    };
    photo.addEventListener('pointerdown', onDown);
    const onMove = e => {
      if (e.pointerId !== pid) return;
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (Math.hypot(dx, dy) >= (corner ? CORNER_SLOP : TAP_SLOP)) moved = true;
      if (!corner || !moved) return;
      const now = performance.now(); lastMoves.push([e.clientX, e.clientY, now]); if (lastMoves.length > 6) lastMoves.shift();
      const k = state === 'peeled' ? 2.6 : 1;              // bringing it back from off-screen needs less travel
      const base = state === 'peeled' ? peelO() : o0;
      setT([Math.min(-0.5, base[0] + dx * k), Math.min(-0.5, base[1] + dy * k)], 900);
    };
    photo.addEventListener('pointermove', onMove);
    const blockTouch = e => { if (e.cancelable && pid !== null) e.preventDefault(); };
    photo.addEventListener('touchmove', blockTouch, {passive: false});
    const up = e => {
      if (e.pointerId !== pid) return;
      const wasCorner = corner;
      pid = null; corner = false; dragging = false; photo.classList.remove('dragging');
      if (!wasCorner) {
        // not the corner: a tap toggles the peel; a drag (past the slop, any direction) is a swipe handled elsewhere
        if (moved || e.type === 'pointercancel' || held || live) return;
        if (state === 'peeled') { state = 'rest'; setT(restO(), 120); } else { state = 'peeled'; setT(peelO(), 60); }
        o.onState && o.onState(state === 'peeled');
        return;
      }
      const f = fold(), p = glOK() ? f.progress : f.wipe;
      if (!moved) { // tap toggles (only a real release; a cancelled touch is not a tap)
        if (e.type === 'pointercancel') return;
        if (state === 'peeled') { state = 'rest'; setT(restO(), 120); } else { state = 'peeled'; setT(peelO(), 60); }
        o.onState && o.onState(state === 'peeled');
        return;
      }
      const a = lastMoves[0], b = lastMoves[lastMoves.length - 1], dtm = Math.max(1, b[2] - a[2]);
      const vxp = (b[0] - a[0]) / dtm, vyp = (b[1] - a[1]) / dtm;   // px/ms
      const flickOff = vxp + vyp < -1.1, flickBack = vxp + vyp > 1.1;
      if ((p > 0.5 && !flickBack) || flickOff) { state = 'peeled'; setT(peelO(), 60); }
      else { state = 'rest'; setT(restO(), 140); }
      o.onState && o.onState(state === 'peeled');
    };
    photo.addEventListener('pointerup', up); photo.addEventListener('pointercancel', up);
    const onResize = () => { if (!dead) setT(state === 'peeled' ? peelO() : restO(), 400); };
    addEventListener('resize', onResize);


    // arrive flat, then lift the corner a touch so it reads as grabbable, with one small breath
    if (o.startPeeled) { state = 'peeled'; const r = peelO(); ox = tx = r[0]; oy = ty = r[1]; draw(); }
    else if (o.intro === false) { const r = restO(); ox = tx = r[0]; oy = ty = r[1]; draw(); }
    else { ox = -0.6; oy = -0.6; setT(restO(), 90); }
    if (o.intro !== false) setTimeout(() => { if (!dead && !dragging && state === "rest") { const r = restO(); setT([r[0] * 1.9, r[1] * 1.9], 110); setTimeout(() => { if (!dead && !dragging && state === "rest") setT(restO(), 110); }, 520); } }, 1500);


    // ---- live peel: a vertical swipe drives the peel 1:1 (s = 0 flat .. 1 fully off, tied to the finger distance).
    // s maps to the fold position x linearly, so peel progress follows the finger; the path is the same diagonal the
    // corner peel uses (rest corner -> far corner).
    function livePose(s) {
      const g = geo(), r0 = restO(), p1 = peelO();
      if (!glOK()) {   // no-webgl wipe: the clip is tied to ox directly
        const w = r0[0] - s * (g.w + r0[0]);
        return [Math.min(-0.5, w), r0[1] + s * (p1[1] - r0[1]) * 0.4];
      }
      const D0 = Math.hypot(r0[0], r0[1]), D1 = Math.hypot(p1[0], p1[1]);
      const x0 = D0 >= PI * g.R ? (D0 + PI * g.R) / 2 : D0;
      const nx1 = -p1[0] / D1, ny1 = -p1[1] / D1;
      const xEnd = (g.w * nx1 + g.h * ny1) + 1.2 * g.R;            // the whole sheet, roll included, is off the photo
      const x = x0 + (xEnd - x0) * s;
      const D = x >= PI * g.R ? 2 * x - PI * g.R : x;
      const a0 = -r0[0] / D0, b0 = -r0[1] / D0;                    // path direction blends from the rest pose's to the peeled one's
      let dx = a0 + (nx1 - a0) * s, dy = b0 + (ny1 - b0) * s;
      const L = Math.hypot(dx, dy); dx /= L; dy /= L;
      return s <= 0 ? r0 : [-D * dx, -D * dy];
    }
    let sNow = 0;
    const setS = s => { sNow = Math.max(0, Math.min(1, s)); const q = livePose(sNow); ox = tx = q[0]; oy = ty = q[1]; vx = vy = 0; draw(); };
    const live_api = {
      // start following a finger from the current resting stage. false if it can't (held / being dragged by hand)
      begin() {
        if (dead || held || pid !== null && corner) return false;
        if (cancelLive) { cancelLive(); cancelLive = null; }
        live = true; dragging = false;
        setS(state === 'peeled' ? 1 : 0);
        return true;
      },
      set(s) { if (live && !dead) setS(s); },
      // let go: ease to the peeled (true) or flat (false) pose starting at the release velocity vs (s per ms)
      end(wantPeeled, vs, done) {
        if (!live || dead) { done && done(); return; }
        const changed = wantPeeled !== (state === 'peeled');
        if (changed) { state = wantPeeled ? 'peeled' : 'rest'; o.onState && o.onState(wantPeeled); }
        const cur = sNow;
        cancelLive = tween(cur, wantPeeled ? 1 : 0, vs, v => setS(v), () => {
          cancelLive = null;
          const r = wantPeeled ? peelO() : restO(); ox = tx = r[0]; oy = ty = r[1]; vx = vy = 0;
          live = false; draw(); done && done();
        });
      },
    };
    // hold: the deck is sliding under a finger, so the plain <img> layers stand in for the gl sheet (as in a day change).
    function hold(on) {
      if (dead || held === on) return;
      held = on;
      if (on) {
        useFallback();
        if (gl && !gl.isContextLost()) gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        bwImg.style.clipPath = bwImg.style.webkitClipPath = '';
      } else { lastE = -1; useGL(); draw(); }
    }

    window.__curl = { mode: () => (glOK() ? 'gl' : 'wipe'), state: () => state, progress: () => { const f = fold(); return glOK() ? f.progress : f.wipe; } };
    return {
      destroy() {
        dead = true; if (cancelLive) cancelLive(); removeEventListener('resize', onResize);
      clearTimeout(lostTimer);
      if (listening) { listening.removeEventListener('webglcontextlost', onLost); listening.removeEventListener('webglcontextrestored', onRestored); listening = null; }
        photo.removeEventListener('pointerdown', onDown); photo.removeEventListener('pointermove', onMove);
        photo.removeEventListener('pointerup', up); photo.removeEventListener('pointercancel', up);
        photo.removeEventListener('touchmove', blockTouch);
        photo.classList.remove('gl');
        if (gl) { gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); }
        bwImg.style.clipPath = bwImg.style.webkitClipPath = '';
      },
      redraw() { if (!dead) draw(); },
      live: live_api, hold,
      cornerGrab: () => pid !== null && corner,
      busy: () => live || held,
      // called when the page comes back (tab visible again, bfcache restore, orientation/resize)
      resume() {
        if (dead) return;
        const cv = document.getElementById('gl');
        if (cv && cv !== canvas) { canvas = cv; listen(canvas); }   // canvas was swapped elsewhere
        if (lost || (gl && gl.isContextLost())) {
          lost = true; useFallback();
          if (gl && !gl.isContextLost()) { onRestored(); return; }
          if (!document.hidden) replaceCanvas();
          else draw();
          return;
        }
        if (!gl && !document.hidden && glRetries < 2) {   // no context yet (e.g. creation failed while hidden): retry when visible
          glRetries++;
          if (buildGL()) { useGL(); canvas.width = 0; }
        }
        if (glOK()) { uploadTexture(); useGL(); }
        draw();
      },
      refreshTexture() { if (!dead && glOK()) { uploadTexture(); draw(); } },
      peelTo,
      peeled: () => state === 'peeled',
      mode: () => (glOK() ? 'gl' : 'wipe'),
    };
  }
  window.Curl = {init, paintBlend, tween};
})();
