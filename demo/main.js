/* 555'z Cafe · one-page demo: Charminar hero -> fly-through -> ritual I-V -> Flavours.
   ONE Lenis, ONE gsap ticker, ONE pinned (CSS sticky) stage. Two canvases, but only one renders at a time:
   the hero renders until its fog is total, then freezes on that frame while the ritual (whose scene opens with the
   same fog, same clock) fades in over it and lifts the haze off the rising pipe. */
import { createHero, buildIntro, bootReduced } from './hero.js';
import { createRitual } from './ritual.js';
import { mode as layoutMode } from './env.js';

const gsap = window.gsap, ScrollTrigger = window.ScrollTrigger;
const $ = (s, r = document) => r.querySelector(s);
const root = document.documentElement;
const params = new URLSearchParams(location.search);
const reduced = root.classList.contains('rm');
const stage = $('#stage'), track = $('#track');
const cl = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ss = (a, b, x) => { const t = cl((x - a) / (b - a)); return t * t * (3 - 2 * t); };

const T_FREEZE = 7.2;     // hero timeline time at which the fog is total: hero stops, ritual takes over
const T_END = 8.2;

(async () => {
  const [hero, ritual0] = await Promise.all([
    createHero(),
    reduced ? Promise.resolve(null) : createRitual({ stage, canvas: $('#glr') }).catch((err) => { console.warn('Ritual fallback:', err && err.message); root.classList.add('nogl'); return null; }),
  ]);
  let ritual = ritual0;
  if (reduced) return bootReduced(hero.ok);
  if (!window.gsap || !window.ScrollTrigger) { console.warn('GSAP missing'); return; }
  gsap.registerPlugin(ScrollTrigger);

  /* ---------- the one Lenis + the one ticker ---------- */
  let lenis = null;
  if (window.Lenis) {
    lenis = new window.Lenis({ lerp: .09, wheelMultiplier: .9 });
    window.__lenis = lenis;                // menu.js: lenis.stop()/start() around the body scroll lock, scrollTo for anchors
    lenis.on('scroll', ScrollTrigger.update);
    gsap.ticker.add((time) => lenis.raf(time * 1000));
    gsap.ticker.lagSmoothing(0);
  }
  ScrollTrigger.config({ ignoreMobileResize: true });

  /* Track lengths come from a STABLE height, captured on load and re-captured only on orientation change, a width change, or a
     big (>15%) height change: in-app browsers (Instagram, Maps) animate the toolbar and fire resize / visualViewport.resize
     constantly, and recomputing the pins from each of those drifts the beat windows. */
  let stableH = stage.clientHeight, stableW = innerWidth;
  const coarse = matchMedia('(pointer: coarse)').matches;
  const compactMode = () => { const m = layoutMode(); return m === 'phone' || m === 'land'; };
  const heroLen = () => Math.max(stableH * 2.4, layoutMode() === 'land' ? 1300 : 0);
  const ritLen = () => Math.max(stableH * (compactMode() ? 2.5 : 3.5), layoutMode() === 'land' ? 2100 : 0);
  // track = hero range + ritual range + one viewport during which the Flavours section scrolls in over the finished scene
  const sizeTrack = () => { track.style.height = Math.round(heroLen() + (ritual ? ritLen() + stableH : 0)) + 'px'; };
  sizeTrack();

  /* skip link */
  $('#skip').addEventListener('click', (e) => {
    e.preventDefault();
    const el = $('#flavours');
    if (lenis) lenis.scrollTo(el, { duration: 1.3 }); else el.scrollIntoView({ behavior: 'smooth' });
  });

  /* ---------- hero timeline: copy lifts, camera flies through the arch, fog goes total, ritual layer takes over ---------- */
  const intro = buildIntro(hero.ok);
  const S = hero.S, L = hero.L, canvasFrame = $('#frame'), portal = $('#portal');
  const tl = gsap.timeline({
    defaults: { ease: 'none' },
    scrollTrigger: { trigger: track, start: 'top top', end: () => '+=' + Math.round(heroLen()), scrub: params.get('scrub') === '0' ? true : .6, invalidateOnRefresh: true },
  });
  // (hero copy, beat lines and the Flavours heading are NOT tweened here: see updateCopy below)
  if (hero.ok) {
    tl.to(S, { fly: 1, duration: 7.4, ease: 'none' }, .2)
      .to(S, { fog: 1, duration: 1.2, ease: 'power1.in' }, 6.0);
  } else {
    tl.to(portal, { scale: 3.2, duration: 7.8, ease: 'power2.in', transformOrigin: () => `${L.ax + L.aw / 2}px ${L.ay + L.ah * .7}px` }, .2)   // scale through the arch right up to the ritual handoff
      .to(portal, { opacity: 0, duration: 3.5, ease: 'power1.in' }, 4.5);                                                                     // ...fading out only over the last stretch, so the fly is never blank
  }
  tl.to('#rit', { opacity: 1, duration: .8, ease: 'none' }, T_FREEZE)           // ritual layer (haze) fades in over the frozen hero frame
    .set('#pin', { autoAlpha: 0 }, T_FREEZE + .8)                                // hero layer gone once the ritual layer is opaque
    .to({}, { duration: T_END - (T_FREEZE + .8) }, T_FREEZE + .8);
  if (!hero.ok) gsap.set(canvasFrame, { opacity: 0 });

  /* ---------- ritual progress, rail + skip (only while the ritual is on screen) ---------- */
  const rail = $('#rail'), skip = $('#skip');
  let ritST = null;
  function makeRitualST() {
    ritST = ScrollTrigger.create({
      trigger: track, start: () => 'top+=' + Math.round(heroLen()) + ' top', end: 'bottom bottom', invalidateOnRefresh: true,
      onUpdate: (s) => {
        const p = s.progress; ritual && ritual.setTarget(p);
        const o = ss(.0, .035, p) * (1 - ss(.9, .95, p));
        gsap.set([rail, skip], { autoAlpha: o });
      },
      onRefresh: (s) => { ritual && ritual.setTarget(s.progress); },
    });
  }
  function dropRitual() {      // context loss in the ritual canvas: fall back to the stacked cards
    if (!ritual) return;
    ritual.stop(); ritual = null; root.classList.add('nogl');
    flInner.style.visibility = 'visible'; flInner.style.opacity = '1'; flInner.style.transform = '';
    ritST && ritST.kill(); ritST = null; gsap.set([rail, skip], { autoAlpha: 0 });
    sizeTrack(); ScrollTrigger.refresh();
  }
  if (ritual) { makeRitualST(); ritual.onLost(dropRitual); }

  /* ---------- copy blocks: one deterministic function of the scroll position ----------
     Exclusive windows, no tweens, so nothing can lag behind or overlap (flicks, jumps, skip link, reverse scroll).
     hero copy -> beat I..V -> Flavours heading; every block is visibility:hidden at opacity 0. */
  const heroCopy = $('#copy'), beatEls = [...document.querySelectorAll('.rit-copy .beat')], flInner = $('.fl-inner');
  const WIN = [[.06, .18], [.19, .375], [.40, .585], [.60, .785], [.80, .935]];
  const setBlock = (el, o, ty) => {
    if (o <= .001) { el.style.opacity = '0'; el.style.visibility = 'hidden'; return; }
    el.style.visibility = 'visible'; el.style.opacity = o.toFixed(3); el.style.transform = ty ? `translateY(${ty.toFixed(1)}px)` : '';
  };
  function updateCopy(y) {
    const H = heroLen(), V = stableH;
    const hf = cl(y / (H * .1));
    setBlock(heroCopy, 1 - ss(0, 1, hf), -36 * hf);
    const p = ritual ? cl((y - H) / ritLen()) : 0;
    beatEls.forEach((el, i) => {
      const [a, b] = WIN[i];
      const o = ritual ? ss(a, a + .022, p) * (1 - ss(b - .022, b, p)) : 0;
      setBlock(el, o, (1 - ss(a, a + .03, p)) * 16 - ss(b - .03, b, p) * 10);
    });
    if (ritual) setBlock(flInner, ss(.25, .6, (y - (H + ritLen())) / V), 0);
    fadeCanvas(p);
  }
  /* last ~4% of the ritual: the ritual canvas fades out so the Flavours pipe can crossfade in its place (its background is --fl-bg) */
  const glr = $('#glr'), vig = $('.vignette');
  let fadeOn = false;
  function fadeCanvas(p) {
    const o = 1 - ss(.96, 1, p);
    if (o < 1) { fadeOn = true; glr.style.opacity = o.toFixed(3); vig.style.opacity = o.toFixed(3); }
    else if (fadeOn) { fadeOn = false; glr.style.opacity = ''; vig.style.opacity = ''; }
  }

  /* ---------- single renderer at a time ---------- */
  let stageVisible = true, mode = null;
  new IntersectionObserver(([en]) => { stageVisible = en.isIntersecting; }, { rootMargin: '10% 0px' }).observe($('#ritual'));
  const heroLive = () => hero.ok && hero.gl && !hero.gl.lost;
  function setMode(want) {
    if (want === mode) return;
    if (mode === 'hero' && heroLive()) hero.gl.stop();
    if (mode === 'ritual' && ritual) ritual.stop();
    if (want === 'ritual' && ritual) {
      ritual.loadAssets();
      if (heroLive()) { hero.gl.frameOnce(performance.now(), .016); ritual.syncFog(hero.gl.time()); }   // last hero frame, then continue its fog clock
      else ritual.syncFog(14);
      ritual.start();
    }
    if (want === 'hero' && heroLive()) hero.gl.start();
    mode = want;
  }
  const manual = params.has('manual');
  gsap.ticker.add(() => {
    updateCopy(window.scrollY);
    if (manual) return;
    if (document.hidden || !stageVisible) { setMode(null); return; }
    const want = tl.time() >= T_FREEZE ? (ritual ? 'ritual' : null) : 'hero';
    setMode(want);
    const now = performance.now();
    if (mode === 'hero' && heroLive()) hero.gl.step(now); else if (mode === 'ritual' && ritual) ritual.step(now);
  });

  /* ---------- resize / orientation ---------- */
  function refreshAll() {
    hero.layout(); hero.gl && hero.gl.resize(); ritual && ritual.resize(); sizeTrack(); ScrollTrigger.refresh();
  }
  // apply a viewport change only when it matters: width / orientation changes always; height changes only when big on touch devices
  function viewportChanged(force) {
    const h = stage.clientHeight, w = innerWidth, dh = Math.abs(h - stableH) / Math.max(1, stableH);
    if (!(force || w !== stableW || (coarse ? dh > .15 : h !== stableH))) return;
    stableW = w; stableH = h; refreshAll();
  }
  let rz, vz, oz;
  addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => viewportChanged(false), 150); });
  if (window.visualViewport) visualViewport.addEventListener('resize', () => { clearTimeout(vz); vz = setTimeout(() => viewportChanged(false), 220); });
  // rotation: iOS/Android report the new size late, so wait for it to settle, then force a recapture
  addEventListener('orientationchange', () => { clearTimeout(oz); oz = setTimeout(() => viewportChanged(true), 350); setTimeout(() => viewportChanged(true), 800); });

  /* ---------- lazy ritual textures: on first scroll (fly-through starts) or after idle, never on first paint ---------- */
  let loadKicked = false;
  const kickLoad = () => { if (loadKicked || !ritual) return; loadKicked = true; ritual.loadAssets(); };
  addEventListener('scroll', () => { if (scrollY > 4) kickLoad(); }, { passive: true });
  const idleLoad = () => { const f = () => kickLoad(); if (window.requestIdleCallback) requestIdleCallback(f, { timeout: 3000 }); else setTimeout(f, 2500); };

  /* ---------- go ---------- */
  const go = () => {
    if (manual) { intro.pause(0); S.ready = true; root.dataset.ready = '1'; return; }
    intro.play(); S.ready = true; root.dataset.ready = '1';
  };
  Promise.race([document.fonts ? document.fonts.ready : Promise.resolve(), new Promise((r) => setTimeout(r, 1200))]).then(() => {
    stableH = stage.clientHeight; stableW = innerWidth;
    refreshAll(); go(); setTimeout(idleLoad, 1500);
  });

  /* deterministic test hooks (?scrub=0 makes the scrub instant) */
  window.__demo = {
    lenis, tl, hero, get ritual() { return ritual; }, dockRect: () => ritual && ritual.dockRect(), viewportChanged, kickLoad, get stableH() { return stableH; }, T_FREEZE, heroLen, ritLen, get mode() { return mode; },
    seek(y) { lenis && lenis.scrollTo(y, { immediate: true, force: true }); window.scrollTo(0, y); ScrollTrigger.update(); tl.progress(tl.progress()); ritual && ritual.settle(); updateCopy(window.scrollY); },
    updateCopy, copyEls: () => [heroCopy, ...beatEls, flInner],
  };
})();
