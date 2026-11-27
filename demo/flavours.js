/* Flavours: "the bowl swap". Live pipe (docked right) + typographic flavour list.
   data/menu.json drives everything. Compliance dial: full | menu | venue (menu.json "compliance", ?compliance= override).
   Hover / focus / tap re-packs the bowl: tobacco tint (WebGL, texture luminance kept), base arrangements, vase (per family), note, meters, --accent,
   and a window 'flavour:change' CustomEvent. */
const $ = (s, r = document) => r.querySelector(s);
const ROOT = document.documentElement;
const params = new URLSearchParams(location.search);
const RM = ROOT.classList.contains('rm') || matchMedia('(prefers-reduced-motion: reduce)').matches;
const mobile = () => innerWidth <= 700;                       // 'stack' layout: pipe band on top, text below
const slotMode = () => mobile() || innerHeight < 560 || innerWidth <= 1100;         // toggles live under the carousel / list instead of under the pipe
const smallScreen = () => innerWidth <= 820;                  // ~50% size art
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const SH = '../shared/', FL = SH + 'flavours/', AS = 'assets/fl/';
const webp = (name, half) => AS + name.replace(/\.\w+$/, '') + (half ? '-h' : '') + '.webp';
const PAD = 720, MW = 1024, MH = 1536;          // world = master pipe (1024x1536) + PAD px of headroom for bowl, garnish and smoke
const cl = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const lerpC = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const eo = (t) => 1 - Math.pow(1 - t, 3);
const css = (c) => `rgb(${c.map(Math.round).join(',')})`;
const el = (tag, cls, attrs) => { const e = document.createElement(tag); if (cls) e.className = cls; if (attrs) for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };
const loadImg = (src) => new Promise((res) => { const i = new Image(); i.decoding = 'async'; i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
const getJSON = (u) => fetch(u).then((r) => (r.ok ? r.json() : null)).catch(() => null);

(async function boot() {
  const inner = $('#fl-inner');
  if (!inner) return;
  const [data, ritM, flM, arrM, trayM] = await Promise.all([getJSON('data/menu.json'), getJSON(SH + 'ritual/manifest.json'), getJSON(FL + 'manifest.json'), getJSON(AS + 'arr/manifest.json'), getJSON(AS + 'tray/manifest.json')]);
  if (!data) { console.warn('flavours: menu.json missing'); return; }

  /* ---------- compliance ---------- */
  let mode = (params.get('compliance') || data.compliance || 'full').toLowerCase();
  if (!['full', 'menu', 'venue'].includes(mode)) mode = 'full';
  inner.dataset.mode = mode; ROOT.dataset.compliance = mode;
  const showPrice = mode === 'full';
  const tiers = Object.fromEntries(data.tiers.map((t) => [t.id, t]));
  const fams = data.families, famById = Object.fromEntries(fams.map((f) => [f.id, f]));
  const flav = data.flavours, byId = Object.fromEntries(flav.map((f) => [f.id, f]));
  const extrasDef = Object.fromEntries(data.extras.map((x) => [x.id, x]));
  const money = (n) => '£' + n;

  /* ---------- asset geometry (anchors from ritual/manifest.json) ---------- */
  const P = (ritM && ritM.parts) || {};
  const part = (k, d) => Object.assign({}, d, P[k] || {});
  const bowlP = part('bowl-packed', { file: 'bowl-packed.png', w: 914, h: 1011, scale: .255, pivot: [.5, 1], anchor: [511, 36] });
  const place = (p, scale) => { const s = p.scale * (scale || 1), w = p.w * s, h = p.h * s; return { w, h, x: p.anchor[0] - p.pivot[0] * w, y: PAD + p.anchor[1] - p.pivot[1] * h }; };
  const bowlR = place(bowlP);

  /* ---------- optional flavour assets (bowl mask, garnish sprites, pineapple head) ---------- */
  const fm = flM || {};
  const spriteTable = fm.sprites || {};
  const SPR = { apple: 'apple-slice', watermelon: 'watermelon-wedge', melon: 'melon-slice', pomegranate: 'pomegranate-half', strawberry: 'strawberry', lemon: 'lemon-wheel', lime: 'lemon-wheel', orange: 'orange-wheel',
    grapes: 'grape-cluster', mint: 'mint-sprig', kiwi: 'kiwi-slice', peach: 'peach-slice', cherry: 'cherry-pair', guava: 'guava-half', coconut: 'coconut-piece', raspberry: 'raspberries', berries: 'raspberries',
    blueberry: 'blueberries', blackcurrant: 'blueberries', mango: 'mango-cubes', lychee: 'lychee', ice: 'ice-cubes', paan: 'paan-leaf', rose: 'rose-petals' };
  const spriteInfo = (id) => spriteTable[SPR[id] || id] || null;
  const garnImgs = {};                                     // id -> {img,info}
  let activate = () => {}, activated = new Promise((r) => { activate = r; });      // resolves when the section is within ~1.5 viewports
  async function garnish(id) {
    if (garnImgs[id] !== undefined) return garnImgs[id];
    const info = spriteInfo(id);
    if (!info) return (garnImgs[id] = null);
    await activated;
    const img = await loadImg(webp(info.file, smallScreen()));
    return (garnImgs[id] = img ? { img, info } : null);
  }
  const pineInfo = fm['pineapple-head'] || { file: 'pineapple-head.png', w: 852, h: 1033, scale: .3, pivot: [.5, 1], anchor: [511, 36], foil: [.5, .3], fallback: true };

  /* ---------- state ---------- */
  const S = { id: null, fam: null, ice: false, pine: false, interacted: false };
  const dflt = byId[data.default] || flav[0];
  S.fam = dflt.family;

  /* ---------- build pipe world ---------- */
  const world = $('#fl-world'), pipeBox = $('#fl-pipe');
  world.style.width = MW + 'px'; world.style.height = PAD + MH + 'px';
  const abs = (e, x, y, w, h) => { e.style.left = x + 'px'; e.style.top = y + 'px'; if (w) e.style.width = w + 'px'; if (h) e.style.height = h + 'px'; return e; };
  const pipeImg = abs(el('img', 'fl-p', { alt: '', draggable: 'false' }), 0, PAD, MW, MH);   // src set on activation (lazy)
  const pipeImg2 = abs(el('img', 'fl-p fl-p2', { alt: '', draggable: 'false' }), 0, PAD, MW, MH);   // incoming vase variant: fades in on top, then becomes the base
  // frost + ice cubes over the vase (masked by the pipe cut-out itself)
  const VX = 240, VY = 880, VW = 540, VH = 640;
  const frost = abs(el('div', 'fl-frost'), VX, PAD + VY, VW, VH);
  frost.style.webkitMaskPosition = frost.style.maskPosition = `${-VX}px ${-VY}px`;
  frost.style.webkitMaskSize = frost.style.maskSize = `${MW}px ${MH}px`;
  const rime = el('div', 'rime'); frost.appendChild(rime);
  [[265, 365, 84, -14], [200, 425, 76, 18], [330, 410, 80, 8], [262, 300, 66, 26], [150, 372, 62, -22]].forEach(([x, y, s, r]) => {
    const c = el('div', 'cube'); c.style.cssText = `left:${x - s / 2}px;top:${y - s / 2}px;width:${s}px;height:${s}px;--r:${r}deg`; frost.appendChild(c);
  });
  (function frostTex() {
    const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
    let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 900; i++) { const x = rnd() * 256, y = rnd() * 256, a = rnd() * 6.28, l = 3 + rnd() * 14; g.strokeStyle = `rgba(${200 + rnd() * 55},${230 + rnd() * 25},255,${.1 + rnd() * .3})`; g.lineWidth = .6 + rnd() * .8; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
    for (let i = 0; i < 500; i++) { g.fillStyle = `rgba(235,248,255,${.15 + rnd() * .45})`; g.fillRect(rnd() * 256, rnd() * 256, 1 + rnd() * 1.6, 1 + rnd() * 1.6); }
    rime.style.backgroundImage = 'radial-gradient(ellipse 52% 56% at 50% 46%,rgba(160,205,245,.04) 20%,rgba(205,232,255,.55) 92%),url(' + c.toDataURL() + ')';
    rime.style.backgroundSize = '100% 100%,256px 256px';
  })();

  const bowlBox = abs(el('div', 'fl-bowl'), bowlR.x, bowlR.y, bowlR.w, bowlR.h);
  bowlBox.style.transformOrigin = '50% 100%';
  const bowlCanvas = el('canvas'); bowlCanvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%';
  bowlBox.appendChild(bowlCanvas);
  const bowlImg = el('img', null, { alt: '', draggable: 'false' }); bowlImg.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:none';
  const tintDiv = el('div', 'fl-tint'); tintDiv.style.cssText = 'position:absolute;inset:0;display:none';
  bowlBox.append(bowlImg, tintDiv);
  const pineImg = abs(el('img', null, { alt: '', draggable: 'false' }), 0, 0); pineImg.style.display = 'none';
  /* base layers: fruit arrangements sit BEHIND the pipe (lower z, partly occluded by the vase); tray coals + the ice tuck sit in front */
  const arrBack = abs(el('div', 'fl-arrlayer'), 0, 0, MW, PAD + MH), arrFront = abs(el('div', 'fl-arrlayer'), 0, 0, MW, PAD + MH);
  const trayGlow = abs(el('div', 'fl-trayglow'), 0, PAD, MW, MH);          // warm brass reflection under the lit tray coals (masked to the pipe's own alpha)
  const trayLayer = abs(el('div', 'fl-arrlayer fl-traylayer'), 0, 0, MW, PAD + MH);
  world.append(arrBack, pipeImg, pipeImg2, trayGlow, trayLayer, frost, arrFront, bowlBox, pineImg);

  /* ---------- bowl tint: WebGL (luminance-preserving), CSS blend fallback ---------- */
  const TINT_STR = .32;                                      // flavour strength on the tobacco mound (25-35%)
  const tint = { from: [160, 130, 100], to: [160, 130, 100], t0: -1e9, dur: RM ? 0 : 350, amt: 0, amtTo: 0, amtFrom: 0, dirty: true, gl: null };
  const maskUrl = AS + 'mound-mask.webp';
  let bowlTex = null, maskTex = null;
  function initGL() {
    if (!bowlTex) return null;
    const gl = bowlCanvas.getContext('webgl2', { premultipliedAlpha: true, alpha: true, antialias: false }) || bowlCanvas.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: false });
    if (!gl) return null;
    const v2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
    try {
      const pr = gl.createProgram();
      gl.attachShader(pr, sh(gl.VERTEX_SHADER, 'attribute vec2 p;varying vec2 uv;void main(){uv=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}'));
      gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, `precision highp float;varying vec2 uv;uniform sampler2D tx,mk;uniform vec3 leaf;uniform float amt,disp,bright,hasMask,str;
        void main(){
          float m0=texture2D(mk,uv).r; if(hasMask<.5){ vec2 d=(uv-vec2(.5,.27))/vec2(.46,.25); m0=1.-smoothstep(.8,1.,length(d)); }
          vec2 u2=uv+vec2(0.,disp*m0);
          vec4 p=texture2D(tx,u2); float a=p.a; vec3 c=a>.001?p.rgb/a:vec3(0.);
          float gr=c.g/max(c.r,.001); float gate=smoothstep(.42,.58,gr);          // tobacco only: not the burgundy ring or gold rim
          float m=m0*gate*amt;
          // tobacco stays brown: the flavour is a ~30% luminance-preserving hue cast, a touch more saturated only in the highlights
          float L=dot(c,vec3(.299,.587,.114));
          vec3 hue=leaf/max(dot(leaf,vec3(.299,.587,.114)),.06);
          vec3 rc=hue*L;
          float hl=smoothstep(.5,.9,L);
          rc=mix(vec3(L),rc,1.+.45*hl);
          vec3 res=mix(c,clamp(rc,0.,1.),str)*bright;
          c=mix(c,res,m);
          gl_FragColor=vec4(c*a,a);}`));
      gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error('link');
      gl.useProgram(pr);
      const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      const tex = (img, unit, premul) => {
        const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premul ? 1 : 0);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        if (v2) { gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); } else gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      };
      tex(bowlTex, 0, true);
      tex(maskTex || bowlTex, 1, false);
      const U = Object.fromEntries(['tx', 'mk', 'leaf', 'amt', 'disp', 'bright', 'hasMask', 'str'].map((n) => [n, gl.getUniformLocation(pr, n)]));
      gl.uniform1i(U.tx, 0); gl.uniform1i(U.mk, 1); gl.uniform1f(U.hasMask, maskTex ? 1 : 0); gl.uniform1f(U.str, TINT_STR);
      gl.clearColor(0, 0, 0, 0);
      return { gl, U };
    } catch (e) { console.warn('flavours: tint shader fallback', e && e.message); return null; }
  }
    let bowlPx = 0;
  function sizeBowlCanvas(k) {
    if (!tint.gl) return;
    const px = Math.round(cl(bowlR.w * k * Math.min(devicePixelRatio || 1, 2) * 1.5, 160, 914));
    if (px === bowlPx) return; bowlPx = px;
    bowlCanvas.width = px; bowlCanvas.height = Math.round(px * bowlP.h / bowlP.w); tint.dirty = true;
  }
  const SET = { t: 1, st: 0 };                             // repack settle: st = start time
  function drawBowl(now) {
    const e = tint.t0 < 0 ? 1 : cl((now - tint.t0) / Math.max(1, tint.dur)); const k = RM || tint.dur === 0 ? 1 : eo(e);
    const col = lerpC(tint.from, tint.to, k), amt = tint.amtFrom + (tint.amtTo - tint.amtFrom) * k;
    const st = RM ? 1 : cl((now - SET.st) / 520);          // damped settle: the mound sinks a hair, springs back, tobacco dips a touch darker
    const disp = st >= 1 ? 0 : -.014 * Math.sin(st * 17) * Math.pow(1 - st, 2) * 1.6;
    const br = st >= 1 ? 1 : 1 - .12 * Math.pow(1 - st, 3);
    if (tint.gl) {
      const { gl, U } = tint.gl; gl.viewport(0, 0, bowlCanvas.width, bowlCanvas.height); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform3f(U.leaf, col[0] / 255, col[1] / 255, col[2] / 255); gl.uniform1f(U.amt, amt); gl.uniform1f(U.disp, disp); gl.uniform1f(U.bright, br);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    } else { tintDiv.style.backgroundColor = css(col); tintDiv.style.opacity = (amt * TINT_STR).toFixed(3); }
    bowlBox.style.transform = st >= 1 ? '' : `scaleY(${(1 - .012 * Math.sin(st * 14) * Math.pow(1 - st, 2)).toFixed(4)})`;
    tint.dirty = e < 1 || st < 1;
  }

  /* ---------- layout + scroll sync ----------
     The pipe lives in ONE fixed layer (#fl-fix). From the ritual's last ~4% it is the only pipe on screen:
       dock view  = ritual.dockRect() (viewport px of the docked pipe image; falls back to the final view when absent)
       final view = right column (desktop / tablet / landscape) or a cropped band on top (phones)
     and the world transform eases dock -> final while the section scrolls in (identical on desktop, so nothing moves). */
  const fix = $('#fl-fix');
  let K = .35, dockR = null, dockTried = 0, hcPx = 300, sizedK = 0;
  const lerp = (a, b, t) => a + (b - a) * t;
  const SPAN = 1790;                                        // world px from the coals' top (-250) to the vase foot / image bottom (1536)
  function finalView() {
    const W = innerWidth, H = innerHeight;
    if (mobile()) {                                          // whole pipe in the top band (arrangements included); toggles live in the slot below
      const hc = Math.round(H * .5), foot = hc - 28, top = 104, k = (foot - top) / SPAN;
      const ty = foot - (PAD + MH) * k;
      return { k, tx: W / 2 - 511 * k, ty, hh: hc, cx: W / 2, cy: ty + PAD * k };
    }
    const colL = (W <= 1100 ? .06 : .07) * W + (W <= 1100 ? .46 : .43) * W, colW = W - colL - (W <= 1100 ? .05 : .06) * W;
    const cx = W <= 1100 ? colL + colW / 2 + .01 * W : .735 * W;
    const reserve = slotMode() ? H * .05 : Math.min(34, Math.max(14, H * .034)) + 44 + 24;      // toggles (44px) + their bottom offset + breathing room
    const foot = H - reserve, topMin = 104;
    const k = Math.min((foot - topMin) / SPAN, .37 * H / 900, Math.max(colW, .3 * W) / 860);
    const ty = foot - (PAD + MH) * k;
    return { k, tx: cx - 511 * k, ty, hh: H, cx, cy: ty + PAD * k };
  }
  function readDock() {
    const d = window.__demo, r = d && d.ritual && typeof d.ritual.dockRect === 'function' ? d.ritual.dockRect() : null;
    if (!r) return null;
    const x = r.x ?? r.left, y = r.y ?? r.top, w = r.w ?? r.width, h = r.h ?? r.height;
    if (![x, y, w, h].every(Number.isFinite) || w < 20 || h < 20) return null;
    const asp = w / h, k = Math.abs(asp / (MW / MH) - 1) < .12 ? w / MW : h / MH;           // master pipe image rect; tolerate a slightly different box
    return { k, tx: x, ty: y - PAD * k };
  }
  const pan = { t0: -1e9, dur: 1500 };                      // phones: brief dip down to the frosted vase when Ice Pipe goes on
  const panAmt = (now) => { const t = (now - pan.t0) / pan.dur; if (t < 0 || t >= 1) return 0; return t < .2 ? eo(t / .2) : t < .8 ? 1 : eo((1 - t) / .2); };
  let lastE = -1, lastKey = '', lastEntry = 1, rit0 = false;
  function apply(now) {
    const V = innerHeight, sec = section.getBoundingClientRect(), top = sec.top, bot = sec.bottom;
    const d = window.__demo, rit = d && d.ritual && d.heroLen && d.ritLen ? d : null;
    if (rit && !dockR && dockTried < 400) { dockTried++; dockR = readDock(); }
    const fin = finalView(); rit0 = !!rit;
    let a, ht = 0;
    const e = lastEntry = cl(1 - top / V);                  // entry progress: 0 = section top at viewport bottom, 1 = at viewport top
    if (rit) { const H = d.heroLen(), RL = d.ritLen(); a = ss(.955, .975, (scrollY - H) / RL); }
    else { a = top < V && bot > 0 ? 1 : 0; ht = Math.max(0, top); }
    if (mode === 'venue' && mobile()) a *= 1 - ss(.04, .4, -top / V);       // short venue copy scrolls up through the stacked pipe band: fade the pipe out instead of overlapping it
    if (bot <= 0 || top > V * 3) a = 0;
    const f = rit && dockR ? ss(0, 1, e) : 1;
    const dk = rit && dockR ? dockR : fin;
    let k = lerp(dk.k, fin.k, f), tx = lerp(dk.tx, fin.tx, f), ty = lerp(dk.ty, fin.ty, f);
    let hh = rit && mobile() ? lerp(V, fin.hh, ss(0, 1, e)) : fin.hh;
    const pn = 0;                                            // whole pipe is visible on phones now: no pan needed
    if (pn) { const kv = fin.hh / 600, txv = innerWidth / 2 - 511 * kv, tyv = fin.hh / 2 - (PAD + 1160) * kv; k = lerp(k, kv, pn); tx = lerp(tx, txv, pn); ty = lerp(ty, tyv, pn); }
    hh = Math.min(hh, Math.max(0, bot));
    const cx = tx + 511 * k, cy = ty + PAD * k;
    const key = [a.toFixed(3), hh.toFixed(1), ht.toFixed(1), k.toFixed(4), tx.toFixed(1), ty.toFixed(1), e.toFixed(3)].join();
    if (rit && dockR && !FORCED && VS.ready) { const w = wantVase(); if (w !== VS.want) setVase(w, e < .02 && !VS.busy); }
    if (key === lastKey) return; lastKey = key;
    K = k;
    fix.style.opacity = a.toFixed(3); fix.style.visibility = a < .002 ? 'hidden' : 'visible';
    fix.style.height = Math.round(hh) + 'px';
    fix.style.setProperty('--ht', ht.toFixed(1) + 'px'); fix.style.setProperty('--fd', (mobile() && hh < V - 1 ? Math.min(18 * ss(0, .5, e), V - hh) : 0).toFixed(1) + 'px');
    fix.style.setProperty('--fe', ss(0, 1, e).toFixed(3));
    fix.style.setProperty('--px', cx.toFixed(1) + 'px'); fix.style.setProperty('--py', cy.toFixed(1) + 'px'); fix.style.setProperty('--gk', k.toFixed(4));
    if (a > .98 && e > .85) fix.dataset.live = '1'; else delete fix.dataset.live;
    world.style.transform = `translate(${tx.toFixed(1)}px,${ty.toFixed(1)}px) scale(${k.toFixed(4)})`;
  }
  /* scrolling back up into the ritual: the Flavours pipe reverts to the default family's vase (== the ritual's) before the reverse handoff, so no vase pops at the seam */
  const wantVase = () => (rit0 && lastEntry < .5 ? vaseOf(dflt.family) : vaseOf(S.fam));
  function placeToggles() {
    const slot = $('#fl-tog-slot'), want = slotMode() ? slot : fix;
    if (togEl.parentNode !== want) want.appendChild(togEl);
    fix.toggleAttribute('data-stack', mobile()); inner.toggleAttribute('data-slot', slotMode()); section.toggleAttribute('data-slot', slotMode());
  }
  function layout() {
    const fin = finalView(); hcPx = Math.round(innerHeight * .42);
    fix.style.setProperty('--fl-hc', hcPx + 'px'); section.style.setProperty('--fl-hc', hcPx + 'px');
    dockR = null; dockTried = 0; lastKey = ''; placeToggles();
    const kmax = Math.max(fin.k, (readDock() || fin).k);
    sizeBowlCanvas(kmax);
    apply(performance.now());
    tint.dirty = true; if (RM) drawBowl(performance.now());
  }

  /* ---------- UI build ---------- */
  const tabsEl = $('#fl-tabs'), listEl = $('#fl-list'), carEl = $('#fl-carousel'), noteEl = $('#fl-note'), metEl = $('#fl-meters'), liveEl = $('#fl-live'), togEl = $('#fl-toggles');
  const section = $('#flavours');
  const tierLabel = (f) => tiers[f.tier].label;
  const dots = (n) => Array.from({ length: 5 }, (_, i) => `<b class="${i < n ? 'on' : ''}"></b>`).join('');
  const meterDefs = [['intensity', 'Intensity'], ['sweetness', 'Sweetness'], ['cooling', 'Cooling']];
  metEl.innerHTML = meterDefs.map(([k, l]) => `<div><dt>${l}</dt><dd data-m="${k}" role="img" aria-label="${l}">${dots(0)}</dd></div>`).join('');

  if (mode === 'venue') { $('#fl-kicker').textContent = 'Shisha'; $('#fl-h').innerHTML = 'Shisha,<br><em>served outdoors.</em>'; $('#fl-venue').hidden = false; }
  else {
    fams.forEach((f) => {
      const b = el('button', 'fl-tab', { type: 'button', role: 'tab', id: 'fl-tab-' + f.id, 'aria-controls': 'fl-list', 'data-fam': f.id });
      b.style.setProperty('--c', f.color); b.innerHTML = `<i></i>${f.name}`; tabsEl.appendChild(b);
    });
    const ex = data.extras;
    ex.forEach((x) => {
      const b = el('button', 'fl-sw', { type: 'button', role: 'switch', 'aria-checked': 'false', 'data-x': x.id });
      b.innerHTML = `<i></i>${x.label}${showPrice ? ` <em>${x.kind === 'addon' ? '+' : ''}${money(x.price)}</em>` : ''}`; togEl.appendChild(b);
    });
  }

  const icon = (f) => `<img src="${AS}icons/${f.id}.webp" alt="" width="24" height="24" draggable="false" loading="lazy" onload="this.parentNode.classList.add('ic')" onerror="this.remove()">`;
  function renderFamily(fid, animate) {
    S.fam = fid; syncVase();
    tabsEl.querySelectorAll('.fl-tab').forEach((b) => { const on = b.dataset.fam === fid; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; });
    const list = flav.filter((f) => f.family === fid);
    listEl.innerHTML = ''; carEl.innerHTML = '';
    list.forEach((f) => {
      const c = famById[f.family].color, t = tiers[f.tier];
      const li = el('li'); const b = el('button', 'fl-row', { type: 'button', 'data-id': f.id }); b.style.setProperty('--c', c);
      if (f.available === false) b.dataset.off = '1';
      b.innerHTML = `<span class="fl-dot">${icon(f)}</span><span class="fl-name">${f.name}</span><span class="fl-badge ${f.tier === 'premium' ? 'pr' : ''}">${t.label}</span>${showPrice ? `<span class="fl-price">${money(t.price)}</span>` : ''}`;
      li.appendChild(b); listEl.appendChild(li);
      const ch = el('button', 'fl-chip', { type: 'button', 'data-id': f.id });
      ch.innerHTML = `<span class="fl-name">${f.name}</span><span class="meta"><span class="fl-dot" style="--c:${c}">${icon(f)}</span><span class="fl-badge ${f.tier === 'premium' ? 'pr' : ''}">${t.label}</span>${showPrice ? `<span class="fl-price">${money(t.price)}</span>` : ''}</span>`;
      carEl.appendChild(ch);
    });
    observeChips();
    if (animate && !RM) { listEl.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 300, easing: 'ease-out' }); }
    markActive();
  }
  function markActive() {
    const rows = [...listEl.querySelectorAll('.fl-row')], has = rows.some((b) => b.dataset.id === S.id);
    rows.forEach((b, i) => { const on = b.dataset.id === S.id; if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); b.tabIndex = on || (!has && i === 0) ? 0 : -1; });
    carEl.querySelectorAll('.fl-chip').forEach((b) => { if (b.dataset.id === S.id) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
  }

  /* ---------- the swap ---------- */
  let syncVase = () => {};
  /* ---- base arrangements (L + R behind the vase), tray coals, ice tuck ---- */
  const ARRKEYS = new Set('apple peach cherry pomegranate grapes kiwi strawberry raspberry blueberry blackcurrant berries mint lemon lime orange watermelon melon guava coconut mango lychee paan rose sweets'.split(' '));
  const AR = { FW: 345, HMAX: 250, EDGE: 168, TUCK: .2, GY: PAD + 1502, IN: 150, UP: -30, IN: RM ? 180 : 420, OUT: RM ? 120 : 250 };       // heap width (~0.93x the vase foot), max height, vase-foot half width at the floor, share of the heap tucked behind the vase, ground line, slide-in distance / rise (world px), tween ms
  const arrItems = []; let arrSig = '', arrTok = 0;
  const hasArr = (k) => !!(arrM && arrM.ready && arrM.ready.includes(k) && arrM[k]);
  function shadowEl(cx, cy, w, h) { const e = el('i', 'fl-arr-sh'); e.style.cssText = `left:${cx - w / 2}px;top:${cy - h / 2}px;width:${w}px;height:${h}px`; return e; }
  async function buildArr(side, key) {                     // side: -1 left, +1 right; key: arrangement key
    const info = hasArr(key) ? arrM[key][side < 0 ? 'L' : 'R'] : null;
    const place = (w) => 511 + side * (AR.EDGE + w * (.5 - AR.TUCK));    // inner edge tucks TUCK*w behind the vase foot; feet on the vase floor line
    if (info) {
      const img = await loadImg(AS + 'arr/' + (smallScreen() ? 'm/' : '') + info.file);
      if (img) {
        const iw = info.w || 720, ih = info.h || 480, sc = Math.min(AR.FW / iw, AR.HMAX / ih), w = iw * sc, h = ih * sc, ft = info.foot || [.5, .88];
        const cx = place(w), wrap = abs(el('div', 'fl-arr'), cx - ft[0] * w, AR.GY - ft[1] * h, w, h);
        wrap.appendChild(shadowEl(ft[0] * w, ft[1] * h, w * 1.02, w * .17));
        img.className = 'fl-arr-i'; img.alt = ''; img.draggable = false; img.style.cssText = 'position:absolute;inset:0;width:100%;height:100%'; wrap.appendChild(img);
        return wrap;
      }
    }
    const g = await garnish(key); if (!g) return null;     // fallback: a small heap composed from the single garnish sprites
    const aw = 330, ah = 190, cx = place(aw), wrap = abs(el('div', 'fl-arr'), cx - aw / 2, AR.GY - ah + 14, aw, ah);
    wrap.appendChild(shadowEl(aw / 2, ah - 14, aw * .86, 30));
    const asp = g.info.h / g.info.w;
    [[.2, .36, -14, 4, 1], [.8, .34, 12, 0, 1], [.5, .5, -3, -2, 2]].forEach(([x, wf, rot, dy, z]) => {
      const i = el('img', 'fl-arr-i', { alt: '', draggable: 'false' }), w = aw * wf, h = w * asp; i.src = g.img.src;
      i.style.cssText = `position:absolute;width:${w}px;height:${h}px;left:${(x * aw - w / 2) * 1}px;top:${ah - 14 - h + dy}px;z-index:${z};transform:rotate(${rot * side}deg)${side > 0 && z === 2 ? ' scaleX(-1)' : ''}`;
      wrap.appendChild(i);
    });
    return wrap;
  }
  async function buildIce() {
    const g = await garnish('ice'); if (!g) return null;
    const w = 214, h = w * g.info.h / g.info.w, wrap = abs(el('div', 'fl-arr fl-arr-ice'), 511 + 64 - w / 2, AR.GY + 10 - h, w, h);
    const i = el('img', 'fl-arr-i', { alt: '', draggable: 'false', src: g.img.src }); i.style.cssText = 'position:absolute;inset:0;width:100%;height:100%'; wrap.appendChild(i);
    return wrap;
  }
  const easeS = (v) => v * v * (3 - 2 * v);
  const bez = (x1, y1, x2, y2) => (x) => {                  // cubic-bezier easing (Newton + bisection)
    if (x <= 0) return 0; if (x >= 1) return 1;
    const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx, cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
    let t = x; for (let i = 0; i < 6; i++) { const e = ((ax * t + bx) * t + cx) * t - x, d = (3 * ax * t + 2 * bx) * t + cx; if (Math.abs(e) < 1e-4 || Math.abs(d) < 1e-6) break; t -= e / d; }
    t = cl(t); return ((ay * t + by) * t + cy) * t;
  };
  const easePop = bez(.34, 1.45, .64, 1), easeIn = bez(.5, 0, 1, .8);   // incoming: ~4% overshoot; outgoing: ease-in
  function paintArr(o) {                                   // o.d: 0 = tucked behind the vase (hidden), 1 = at rest (may overshoot a hair while popping in)
    const e = o.d, k = 1 - e, op = o.out ? o.d : easeS(cl(o.d * 1.6));
    o.el.style.opacity = cl(op).toFixed(3);
    o.el.style.transform = RM ? 'none' : o.side === 0 ? `translateY(${(16 * k).toFixed(2)}px) scale(${(.96 + .04 * e).toFixed(4)})` : `translate(${(-o.side * AR.IN * k).toFixed(2)}px,${(AR.UP * k).toFixed(2)}px) scale(${(.93 + .07 * e).toFixed(4)})`;
  }
  function stepArr(now) {
    if (!arrItems.length) return;
    for (let i = arrItems.length - 1; i >= 0; i--) {
      const o = arrItems[i];
      if (o.out) {                                          // retreat from wherever it was (interrupt-safe: rebased on the displayed value)
        const t = cl((now - o.t0) / AR.OUT); o.d = o.from * (1 - easeIn(t)); paintArr(o);
        if (t >= 1) { o.el.remove(); arrItems.splice(i, 1); }
      } else if (o.d !== 1 || o.t0 > 0) {
        const t = cl((now - o.t0) / AR.IN); o.d = RM ? t : easePop(t); paintArr(o); if (t >= 1) { o.d = 1; o.t0 = 0; paintArr(o); }
      }
    }
  }
  function dropArr(instant) { const now = performance.now(); arrItems.forEach((o) => { if (o.out) return; o.out = true; o.from = o.d; o.t0 = instant ? now - AR.OUT : now; }); if (instant) stepArr(now); }
  async function setGarnish(f) {
    const tok = ++arrTok;
    const keys = mode === 'venue' || !f ? [] : f.garnish.filter((k) => ARRKEYS.has(k));
    const L = keys[0] || null, R = keys.length ? (keys[1] || keys[0]) : null, ice = !!f && mode !== 'venue' && f.garnish.includes('ice');
    const sig = [L, R, ice].join('|'); if (sig === arrSig) return;
    arrSig = sig;
    dropArr(false);                                         // outgoing set slides back in behind the vase (interruptible: reverses from wherever it is)
    const [l, r, ic] = await Promise.all([L ? buildArr(-1, L) : null, R ? buildArr(1, R) : null, ice ? buildIce() : null]);
    if (tok !== arrTok) return;                             // a newer flavour took over while loading
    [[l, -1, arrBack], [r, 1, arrBack], [ic, 0, arrFront]].forEach(([e, side, layer]) => {
      if (!e) return; layer.appendChild(e);
      const o = { el: e, side, d: 0, out: false, from: 0, t0: performance.now() }; arrItems.push(o); paintArr(o);
    });
    while (arrItems.length > 8) { const i = arrItems.findIndex((o) => o.out); if (i < 0) break; arrItems[i].el.remove(); arrItems.splice(i, 1); }
  }
  (function trayCoals() {                                  // mixed lit + unlit cubes on the tray, each side different; warm brass reflection under the lit ones
    const half = smallScreen();
    const spec = (sd) => (trayM && (trayM[sd] || trayM['coals-tray-' + sd] || (trayM.items && trayM.items[sd]))) || null;
    ['L', 'R'].forEach((sd) => {
      const t = spec(sd), sg = sd === 'L' ? -1 : 1;
      if (t && t.w && t.anchor) {
        const sc = t.scale || .4, w = t.w * sc, h = t.h * sc, ft = t.foot || [.5, .82], x0 = t.anchor[0] - ft[0] * w, y0 = PAD + t.anchor[1] - ft[1] * h;
        (t.lit || []).forEach(([lx, ly, lw], n) => {          // glow: flat ellipse on the tray plane at each lit cube's base
          const gw = lw * sc * 2.5, gh = gw * .3, g = el('i', 'fl-tg'); g.style.cssText = `left:${x0 + lx * sc - gw / 2}px;top:${y0 + ly * sc - gh * .62}px;width:${gw}px;height:${gh}px;animation-delay:${(-(n * 2.1 + (sg > 0 ? 1.3 : 0))).toFixed(1)}s`;
          trayGlow.appendChild(g);
        });
        const i = abs(el('img', 'fl-tray', { alt: '', draggable: 'false' }), x0, y0, w, h);
        i.src = AS + 'tray/' + (half ? 'm/' : '') + (t.file || 'coals-tray-' + sd + '.webp'); i.onerror = () => { i.style.display = 'none'; css3(); }; trayLayer.appendChild(i); return;
      }
      css3();
      function css3() {                                    // fallback: three unlit coal cubes drawn in CSS
        if (trayLayer.querySelector('.fl-coal[data-s="' + sd + '"]')) return;
        [[112, 178, 13], [162, 172, -9], [136, 154, 4]].forEach(([dx, y, rot]) => {
          const c = el('i', 'fl-coal', { 'data-s': sd }); c.style.cssText = `left:${511 + sg * dx - 25}px;top:${PAD + y - 19}px;transform:rotate(${rot}deg)`; trayLayer.appendChild(c);
        });
      }
    });
  })();

  /* ---------- vase per family: orchard=bidri (== the ritual's), berry=midnight, cool=emerald, tropical=amber, signature=original; ?vase= locks one ---------- */
  const FAMVASE = { orchard: 'bidri', berry: 'midnight', cool: 'emerald', tropical: 'amber', signature: 'original' };
  const DEFVASE = window.__vase || 'bidri', FORCED = !!window.__vaseForced;
  const vaseOf = (fam) => (FORCED ? DEFVASE : FAMVASE[fam] || DEFVASE);
  const vaseUrl = (id) => { const vn = 'fl/pipe-cutout' + (smallScreen() ? '-h' : '') + '.webp'; return id === 'original' ? 'assets/' + vn : 'assets/vase/' + id + '/' + vn; };
  const vaseCache = {}; const vaseLoad = (id) => vaseCache[id] || (vaseCache[id] = loadImg(vaseUrl(id)).then((im) => im || loadImg('assets/fl/pipe-cutout' + (smallScreen() ? '-h' : '') + '.webp')));
  const VS = { cur: null, want: null, busy: false, ready: false };
  function preloadVases() { if (FORCED) return; Object.values(FAMVASE).forEach((id) => { if (id !== VS.cur) vaseLoad(id); }); }
  async function vaseSwap() {                              // crossfade to VS.want (incoming fades in ON TOP of the opaque outgoing: no blank/dim frame)
    if (!VS.ready || VS.busy || VS.want === VS.cur) return;
    VS.busy = true; const id = VS.want, im = await vaseLoad(id);
    if (!im || id !== VS.want) { VS.busy = false; if (VS.want !== VS.cur) vaseSwap(); return; }
    pipeImg2.src = im.src; await Promise.race([pipeImg2.decode().catch(() => {}), new Promise((r) => setTimeout(r, 220))]);   // bounded: never let a slow decode stall the swap
    const done = () => { pipeImg.src = im.src; pipeImg2.style.transition = 'none'; pipeImg2.style.opacity = '0'; VS.cur = id; VS.busy = false; if (VS.want !== VS.cur) vaseSwap(); };
    if (RM || !(fix.style.visibility !== 'hidden')) { pipeImg2.style.transition = 'none'; pipeImg2.style.opacity = '0'; done(); return; }
    pipeImg2.style.transition = ''; void pipeImg2.offsetWidth; pipeImg2.style.opacity = '1';
    setTimeout(() => { if (pipeImg.src !== im.src) pipeImg.src = im.src; requestAnimationFrame(() => requestAnimationFrame(done)); }, 470);
  }
  const setVase = (id, snap) => { VS.want = id; if (snap && !VS.busy && VS.ready) { /* instant */ const im = vaseCache[id]; if (im) im.then((m) => { if (m && VS.want === id && !VS.busy) { pipeImg.src = m.src; VS.cur = id; } }); return; } vaseSwap(); };

  syncVase = () => { if (!VS.ready) return; setVase(wantVase()); };
  const NEUTRAL = { leaf: [150, 118, 84], smoke: [236, 232, 220], glow: '#D4AF6A' };
  function setFlavour(id, src) {
    const f = byId[id]; if (!f || mode === 'venue') return;
    const first = S.id == null, same = S.id === id;
    S.id = id;
    if (S.fam !== f.family) renderFamily(f.family, src !== 'init'); else markActive();
    if (same && !first) return;
    const now = performance.now(), prevCol = lerpC(tint.from, tint.to, tint.t0 < 0 ? 1 : eo(cl((now - tint.t0) / Math.max(1, tint.dur))));
    const e = tint.t0 < 0 ? 1 : eo(cl((now - tint.t0) / Math.max(1, tint.dur)));
    tint.from = prevCol; tint.amtFrom = tint.amtFrom + (tint.amtTo - tint.amtFrom) * e; tint.to = hex(f.colors.leaf); tint.amtTo = 1; tint.t0 = now; tint.dirty = true; SET.st = now;
    setGarnish(f);
    // glow + accent
    section.style.setProperty('--fl-glow', f.colors.glow); section.style.setProperty('--fl-ink', f.colors.glow);
    if (src !== 'init' || S.interacted) { S.interacted = true; ROOT.style.setProperty('--accent', f.colors.glow); }
    // text
    swapText(f);
    announce(f);
    emit(f);
    if (src && src !== 'carousel') centerChip(id);
  }
  function swapText(f) {
    const apply = () => { noteEl.textContent = f.note; meterDefs.forEach(([k]) => { metEl.querySelector(`[data-m="${k}"]`).innerHTML = dots(f.meters[k]); metEl.querySelector(`[data-m="${k}"]`).setAttribute('aria-label', `${k} ${f.meters[k]} of 5`); }); };
    if (RM || !noteEl.textContent) return apply();
    noteEl.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 110, fill: 'forwards' }).onfinish = () => { apply(); noteEl.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, fill: 'forwards' }); };
  }
  function announce(f) { clearTimeout(announce.t); announce.t = setTimeout(() => { liveEl.textContent = `${f.name}. ${f.note}`; }, 250); }
  function detail() {
    const base = { mode, extras: { icePipe: S.ice, pineappleHead: S.pine } };
    const ex = (S.ice ? extrasDef['ice-pipe'].price : 0) + (S.pine ? extrasDef['pineapple-head'].price : 0);
    if (mode === 'venue' || !byId[S.id]) return Object.assign(base, { id: null, name: null, tier: null, tierLabel: null, price: null, color: null, extras: { icePipe: false, pineappleHead: false } });
    const f = byId[S.id], t = tiers[f.tier];
    return Object.assign(base, { id: f.id, name: f.name, tier: f.tier, tierLabel: t.label, price: showPrice ? t.price : null, color: f.colors.glow, extrasPrice: showPrice ? ex : null });
  }
  function emit() { const d = detail(); window.__flavour = d; window.dispatchEvent(new CustomEvent('flavour:change', { detail: d })); }

  /* ---------- extras ---------- */
  function setExtra(id, on) {
    if (mode === 'venue') return;
    const sw = togEl.querySelector(`[data-x="${id}"]`); if (sw) sw.setAttribute('aria-checked', on);
    if (id === 'ice-pipe') {
      S.ice = on; pipeBox.classList.toggle('is-ice', on); const now = performance.now();
      if (on && mobile()) { pan.t0 = RM ? -1e9 : now; lastKey = ''; }          // phones: the vase is cropped, so dip down to it for ~1.2s
    } else if (id === 'pineapple-head') {
      S.pine = on;
      const info = pineInfo;
      if (on && info) {
        const pr = place({ scale: info.scale || bowlP.scale, w: info.w || 900, h: info.h || 900, pivot: info.pivot || [.5, 1], anchor: info.anchor || bowlP.anchor });
        pineImg.src = FL + (info.file || 'pineapple-head.png'); abs(pineImg, pr.x, pr.y, pr.w, pr.h); pineImg.style.display = 'block'; bowlBox.style.visibility = 'hidden';
        if (!RM) pineImg.animate([{ transform: 'translateY(-14px) scale(.94)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 380, easing: 'cubic-bezier(.2,.8,.3,1)' });
      } else { pineImg.style.display = 'none'; bowlBox.style.visibility = 'visible'; SET.st = performance.now(); tint.dirty = true; }
    }
    emit();
  }

  /* ---------- interactions ---------- */
  let lastHover = 0;
  listEl.addEventListener('pointerover', (e) => { const b = e.target.closest('.fl-row'); if (b && e.pointerType === 'mouse') { setFlavour(b.dataset.id, 'hover'); } });
  listEl.addEventListener('focusin', (e) => { const b = e.target.closest('.fl-row'); if (b) setFlavour(b.dataset.id, 'focus'); });
  listEl.addEventListener('click', (e) => { const b = e.target.closest('.fl-row'); if (b) setFlavour(b.dataset.id, 'click'); });
  listEl.addEventListener('keydown', (e) => {
    const rows = [...listEl.querySelectorAll('.fl-row')], i = rows.indexOf(document.activeElement); if (i < 0) return;
    let n = null; if (e.key === 'ArrowDown') n = (i + 1) % rows.length; else if (e.key === 'ArrowUp') n = (i - 1 + rows.length) % rows.length; else if (e.key === 'Home') n = 0; else if (e.key === 'End') n = rows.length - 1;
    if (n != null) { e.preventDefault(); rows[n].focus(); }
  });
  const pickFamily = (fid, focus) => { renderFamily(fid, true); const f = flav.find((x) => x.family === fid); setFlavour(f.id, 'tab'); if (focus) tabsEl.querySelector(`[data-fam="${fid}"]`).focus(); };
  tabsEl.addEventListener('click', (e) => { const b = e.target.closest('.fl-tab'); if (b) pickFamily(b.dataset.fam); });
  tabsEl.addEventListener('keydown', (e) => {
    const t = [...tabsEl.querySelectorAll('.fl-tab')], i = t.indexOf(document.activeElement); if (i < 0) return;
    let n = null; if (e.key === 'ArrowRight') n = (i + 1) % t.length; else if (e.key === 'ArrowLeft') n = (i - 1 + t.length) % t.length; else if (e.key === 'Home') n = 0; else if (e.key === 'End') n = t.length - 1;
    if (n != null) { e.preventDefault(); pickFamily(t[n].dataset.fam, true); }
  });
  togEl.addEventListener('click', (e) => { const b = e.target.closest('.fl-sw'); if (b) setExtra(b.dataset.x, b.getAttribute('aria-checked') !== 'true'); });

  /* mobile: centred chip is active (IntersectionObserver); tap activates; swipe on the pipe cycles flavours */
  let chipIO = null, lock = 0;
  function observeChips() {
    if (chipIO) chipIO.disconnect();
    chipIO = new IntersectionObserver(() => {
      if (!mobile() || performance.now() < lock) return;
      const cr = carEl.getBoundingClientRect(), mid = cr.left + cr.width / 2; let best = null, bd = 1e9;
      carEl.querySelectorAll('.fl-chip').forEach((c) => { const r = c.getBoundingClientRect(), d = Math.abs(r.left + r.width / 2 - mid); if (d < bd) { bd = d; best = c; } });
      if (best && best.dataset.id !== S.id && bd < 60) setFlavour(best.dataset.id, 'carousel');
    }, { root: carEl, rootMargin: '0px -42% 0px -42%', threshold: [0, .5, 1] });
    carEl.querySelectorAll('.fl-chip').forEach((c) => chipIO.observe(c));
  }
  carEl.addEventListener('click', (e) => { const b = e.target.closest('.fl-chip'); if (b) { setFlavour(b.dataset.id, 'chip'); centerChip(b.dataset.id); } });
  function centerChip(id) {
    if (!mobile()) return; const c = carEl.querySelector(`[data-id="${id}"]`); if (!c) return;
    const cr = carEl.getBoundingClientRect(), r = c.getBoundingClientRect(), d = (r.left + r.width / 2) - (cr.left + cr.width / 2);
    if (Math.abs(d) < 2) return; lock = performance.now() + 700; carEl.scrollTo({ left: carEl.scrollLeft + d, behavior: RM ? 'auto' : 'smooth' });
  }
  let sx = null, sy = 0;
  pipeBox.addEventListener('pointerdown', (e) => { if (mode === 'venue' || !mobile()) return; sx = e.clientX; sy = e.clientY; });
  pipeBox.addEventListener('pointerup', (e) => {
    if (sx == null) return; const dx = e.clientX - sx, dy = e.clientY - sy; sx = null;
    if (Math.abs(dx) < 36 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
    const list = flav.filter((f) => f.family === S.fam), i = list.findIndex((f) => f.id === S.id);
    setFlavour(list[(i + (dx < 0 ? 1 : -1) + list.length) % list.length].id, 'swipe');
  });
  pipeBox.addEventListener('pointercancel', () => { sx = null; });

  /* ---------- run loop (scroll sync always; drawing only while the section is on screen) ---------- */
  let live = false;
  new IntersectionObserver(([en]) => { live = en.isIntersecting; if (live) { tint.dirty = true; } }, { rootMargin: '40% 0px' }).observe(section);
  // lazy assets: nothing from the Flavours set downloads until the section is within ~1.5 viewports
  let loaded = false;
  async function load() {
    if (loaded) return; loaded = true;
    const half = smallScreen();
    const fb = 'assets/fl/pipe-cutout' + (half ? '-h' : '') + '.webp', vid = wantVase();
    const vim = await vaseLoad(vid);
    pipeImg.src = vim ? vim.src : fb; VS.cur = VS.want = vid; VS.ready = true;
    const mu = `url(${fb})`; frost.style.webkitMaskImage = frost.style.maskImage = mu; trayGlow.style.webkitMaskImage = trayGlow.style.maskImage = mu;
    bowlImg.src = webp('bowl-packed', half);
    [bowlTex, maskTex] = await Promise.all([loadImg(webp('bowl-packed', half)), loadImg(maskUrl)]);
    tint.gl = initGL();
    if (!tint.gl) {                                        // CSS fallback: the bowl image + a masked colour-blend layer
      bowlCanvas.style.display = 'none'; bowlImg.style.display = 'block'; tintDiv.style.display = 'block';
      const m = maskTex ? `url(${maskUrl})` : 'radial-gradient(ellipse 46% 25% at 50% 27%,#000 70%,transparent 100%)';
      tintDiv.style.webkitMaskImage = tintDiv.style.maskImage = m; bowlBox.style.isolation = 'isolate';
    }
    bowlPx = 0; layout(); activate(); tint.dirty = true;
    ROOT.dataset.flAssets = '1';
  }
  new IntersectionObserver(([en]) => { if (en.isIntersecting && VS.ready) { (window.requestIdleCallback || setTimeout)(preloadVases); } }, { threshold: .05 }).observe(section);   // other four vases: only once Flavours is actually in view
  tabsEl.addEventListener('pointerenter', preloadVases, { once: true }); tabsEl.addEventListener('focusin', preloadVases, { once: true });
  const lazyMargin = () => Math.round(innerHeight * 1.5) + 'px 0px';
  if ('IntersectionObserver' in window) { const lio = new IntersectionObserver(([en]) => { if (en.isIntersecting) { lio.disconnect(); load(); } }, { rootMargin: lazyMargin() }); lio.observe(section); } else load();
  function frame(now) {
    requestAnimationFrame(frame);
    if (document.hidden) return;
    apply(now); stepArr(now);
    if (!live) return;
    if (tint.dirty) drawBowl(now);
  }
  let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(layout, 120); });
  addEventListener('orientationchange', () => setTimeout(layout, 300));

  /* ---------- go ---------- */
  layout();
  const t0 = performance.now();
  if (mode === 'venue') {
    tint.amtTo = tint.amt = tint.amtFrom = 0; tint.from = tint.to = NEUTRAL.leaf;
    section.style.setProperty('--fl-glow', NEUTRAL.glow); section.style.setProperty('--fl-ink', NEUTRAL.glow);
    tint.dirty = true; emit();
  } else {
    renderFamily(dflt.family, false); setFlavour(dflt.id, 'init');
    tint.t0 = -1e9; SET.st = -1e9;                          // default shows immediately, no transition on load
  }
  drawBowl(t0);
  requestAnimationFrame(frame);
  window.__fl = { VS, FAMVASE, AR, arrItems, setFlavour, setExtra, S, tint, layout, load, mode: () => mode, byId, pan };
  ROOT.dataset.flReady = '1';
})();
