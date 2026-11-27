// sections.js · venue data, live open/closed badge, the Chit, 5:55 egg, anchors via the single Lenis, scroll reveals.
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const params = new URLSearchParams(location.search);
const reduced = document.documentElement.classList.contains('rm');
const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const DAY_LABEL = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' };
let V = null; // venue.json

/* ---------- Europe/London clock (override with ?t=HH:MM for testing) ---------- */
function londonNow() {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date());
  const g = (t) => parts.find((p) => p.type === t)?.value;
  let hh = parseInt(g('hour'), 10) % 24, mm = parseInt(g('minute'), 10);
  const day = DAYS.indexOf(g('weekday').toLowerCase().slice(0, 3));
  const t = /^(\d{1,2}):(\d{2})$/.exec(params.get('t') || '');
  if (t) { hh = +t[1]; mm = +t[2]; }
  return { day, hh, mm, min: hh * 60 + mm };
}
const toMin = (s) => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
function status(now) {
  const H = V && V.hours;
  if (!H) return { open: true, label: 'Open now · coals lit' };
  const today = H[DAYS[now.day]], yest = H[DAYS[(now.day + 6) % 7]];
  let open = false;
  if (today) { const o = toMin(today[0]), c = toMin(today[1]); open = c > o ? (now.min >= o && now.min < c) : now.min >= o; }
  if (!open && yest) { const o = toMin(yest[0]), c = toMin(yest[1]); if (c <= o && now.min < c) open = true; }
  return { open };
}

/* ---------- fill placeholders from venue.json ---------- */
/* own-drawn line glyphs for the footer socials (simple, not brand artwork) */
const SOC_ICONS = {
  instagram: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="5"/><circle cx="12" cy="12" r="3.6"/><circle cx="16.8" cy="7.2" r=".6"/></svg>',
  tiktok: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 4v10.5a3 3 0 1 1-3-3"/><path d="M13 4c.4 2.4 1.9 3.9 4.5 4.2"/></svg>',
  facebook: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 20v-7h2.6l.4-3H14V8.3c0-.9.3-1.3 1.4-1.3H17V4.2C16.6 4.15 15.8 4 15 4c-2.2 0-3.5 1.3-3.5 3.6V10H9v3h2.5v7"/></svg>',
  google: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s6.5-5.7 6.5-11a6.5 6.5 0 1 0-13 0C5.5 15.3 12 21 12 21z"/><circle cx="12" cy="10" r="2.3"/></svg>',
  link: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M4 12h16"/></svg>'
};
function fillVenue() {
  if (!V) return;
  $$('[data-v="address"]').forEach((el) => { el.replaceChildren(); V.address.lines.forEach((l, i) => { if (i) el.append(document.createElement('br')); el.append(l); }); });
  $$('[data-v="phone"]').forEach((el) => { el.textContent = V.phone; if (V.phoneTel) el.href = 'tel:' + V.phoneTel; else el.removeAttribute('href'); });
  $$('[data-v="hoursNote"]').forEach((el) => { el.textContent = V.hoursNote; });
  $$('[data-v="rating"]').forEach((el) => { el.textContent = V.reviews && V.reviews.rating ? V.reviews.rating : '—.—'; });
  $$('[data-v-href="mapsUrl"]').forEach((el) => { el.href = V.address.mapsUrl; });
  $$('[data-v-href="googleUrl"]').forEach((el) => { el.href = V.reviews.googleUrl; });
  $$('a[href^="https://wa.me/"]').forEach((el) => { el.href = 'https://wa.me/' + V.whatsapp; });
  const soc = $('#socials');
  if (soc && V.socials) soc.replaceChildren(...V.socials.map((s) => { const li = document.createElement('li'), a = document.createElement('a'); a.href = s.href; a.setAttribute('aria-label', s.label); if (s.href !== '#') { a.target = '_blank'; a.rel = 'noopener'; } a.innerHTML = (SOC_ICONS[s.label.toLowerCase()] || SOC_ICONS.link) + '<span></span>'; $('span', a).textContent = s.label; li.append(a); return li; }));
  const ev = $('#eventList');
  if (ev && V.events) ev.replaceChildren(...V.events.map((e) => { const li = document.createElement('li'); li.className = 'event'; li.dataset.rv = ''; li.innerHTML = '<div class="date"><b></b><i>TBC</i></div><div><h4></h4><p></p></div>'; $('b', li).textContent = e.day; $('h4', li).textContent = e.title; $('p', li).textContent = e.text; return li; }));
  const egg = $('#egg'); if (egg && V.easter) egg.textContent = V.easter.message;
  renderHours();
}
function renderHours() {
  const ul = $('#hoursList'); if (!ul || !V || !V.hours) return;
  const now = londonNow();
  ul.replaceChildren(...DAYS.map((d, i) => { const li = document.createElement('li'); if (i === now.day) li.className = 'is-today'; const h = V.hours[d]; li.innerHTML = '<span></span><span></span>'; li.children[0].textContent = DAY_LABEL[d]; li.children[1].textContent = h ? h[0] + ' – ' + h[1] : 'Closed'; return li; }));
}

/* ---------- live status: Find us badge, footer badge, hero pill, "tonight" strip, 5:55 ---------- */
function tick() {
  const now = londonNow(), st = status(now);
  const txt = st.open ? 'Open now · coals lit' : 'Closed · coals resting';
  $$('[data-open-badge]').forEach((b) => { b.classList.toggle('is-closed', !st.open); const t = $('[data-open-text]', b); if (t) t.textContent = txt; });
  const pill = $('.pill');   // hero's existing pill: swap only the text node after the dot
  if (pill) { pill.classList.toggle('is-closed', !st.open); const tn = [...pill.childNodes].reverse().find((n) => n.nodeType === 3); if (tn) tn.textContent = ' ' + txt; }
  const tt = $('#tonightText');
  if (tt && V && V.hours) { const h = V.hours[DAYS[now.day]]; tt.textContent = h ? `Doors ${h[0]} · ${st.open ? 'coals lit' : 'coals resting'} until ${h[1]}` : 'Closed tonight · coals resting'; }
  const egg = (now.hh % 12 === 5 && now.mm === 55);
  const strip = $('#tonight'); if (strip) { strip.classList.toggle('is-555', egg); const e = $('#egg'); if (e) e.hidden = !egg; }
}

/* ---------- the Chit ---------- */
const chit = { detail: null };
function fmtDate(v) { if (!v) return ''; const d = new Date(v + 'T12:00:00'); return isNaN(d) ? v : d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }); }
const XL = { icePipe: 'Ice pipe', pineappleHead: 'Pineapple head' };
function extrasText(x) { if (!x) return ''; if (!Array.isArray(x) && typeof x === 'object' && Object.values(x).every((v) => typeof v === 'boolean')) return Object.keys(x).filter((k) => x[k]).map((k) => XL[k] || k).join(', '); const a = Array.isArray(x) ? x : (typeof x === 'object' ? Object.values(x) : [x]); return a.map((e) => (e && typeof e === 'object') ? (e.name || e.label || e.id || '') : String(e)).filter(Boolean).join(', '); }
function updateChit() {
  const d = chit.detail, has = !!(d && d.name);
  const pick = $('#chitPick'); if (pick) pick.hidden = !has;
  const aside = $('#chitAside'); if (aside) aside.hidden = !has;
  let pipe = '', ex = '';
  if (has) {
    pipe = d.name + (d.tierLabel || d.tier ? ` (${d.tierLabel || d.tier}${d.price != null ? ', £' + d.price : ''})` : (d.price != null ? ` (£${d.price})` : ''));
    ex = extrasText(d.extras);
    $('#chitFlavour').textContent = pipe;
    const sw = $('#chitSwatch'); if (sw && d.color) sw.style.setProperty('--flavour', d.color);
    $('#chitExtras').textContent = ex; $('#chitExtrasLine').hidden = !ex;
  }
  const name = $('#chitName').value.trim(), party = $('#chitParty').value, date = fmtDate($('#chitDate').value), time = $('#chitTime').value;
  const L = ['Hello 555’z Cafe, I’d like to ask about a table, please.', ''];
  if (name) L.push('Name: ' + name);
  L.push('Party of: ' + party);
  if (date) L.push('Date: ' + date);
  if (time) L.push('Time: ' + time);
  if (pipe) L.push('Shisha: ' + pipe);
  if (ex) L.push('Extras: ' + ex);
  L.push('', 'Could you let me know if that works? Thank you!');
  const num = (V && V.whatsapp) || '440000000000';
  $('#chitSend').href = 'https://wa.me/' + num + '?text=' + encodeURIComponent(L.join('\n'));
}
function initChit() {
  if (!$('#chit')) return;
  const dt = $('#chitDate'); const n = new Date(); dt.min = n.toISOString().slice(0, 10);
  ['input', 'change'].forEach((ev) => $('#chit').addEventListener(ev, updateChit));
  window.addEventListener('flavour:change', (e) => { chit.detail = e.detail || null; updateChit(); });
  updateChit();
}

/* ---------- anchors through the single Lenis ---------- */
function initAnchors() {
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="#"]'); if (!a) return;
    let id = a.getAttribute('href'); if (id === '#') return;
    if (id === '#menu') id = '#flavours';          // hero ghost button still points at #menu
    const el = $(id); if (!el) return;
    e.preventDefault();
    const lenis = window.__demo && window.__demo.lenis;
    if (id === '#top') { lenis ? lenis.scrollTo(0, { duration: 1.6 }) : scrollTo({ top: 0, behavior: 'smooth' }); return; }
    if (lenis) lenis.scrollTo(el, { duration: 1.6 }); else el.scrollIntoView({ behavior: 'smooth' });
  });
}

/* ---------- reveals ---------- */
// Reveal anything at or above 90% of the viewport. Position-based (not trigger-based) so jumps, reloads and anchor flights never leave content hidden.
function initReveals() {
  const gsap = window.gsap;
  if (reduced || !gsap) return;
  let pending = $$('[data-rv]'), raf = 0;
  gsap.set(pending, { autoAlpha: 0, y: 26 });
  const check = () => {
    raf = 0;
    const lim = innerHeight * .9, go = pending.filter((el) => el.getBoundingClientRect().top < lim);
    if (!go.length) return;
    pending = pending.filter((el) => !go.includes(el));
    gsap.to(go, { autoAlpha: 1, y: 0, duration: .9, stagger: { each: .1, amount: .5 }, ease: 'power2.out', overwrite: true });
  };
  addEventListener('scroll', () => { if (!raf && pending.length) raf = requestAnimationFrame(check); }, { passive: true });
  check();
}
function whenReady(fn) {   // wait for main.js to size its track so trigger positions are right
  const t0 = performance.now();
  (function poll() { if (window.__demo || reduced || performance.now() - t0 > 6000) fn(); else requestAnimationFrame(poll); })();
}

/* ---------- Nawab's Table: line art -> photo "matter morph" ---------- */
const NS = 'http://www.w3.org/2000/svg';
const svgEl = (n, a = {}) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); return e; };
const coarse = matchMedia('(hover: none)').matches;
const small = () => innerWidth < 700;
const jget = async (u) => { try { const r = await fetch(u, { cache: 'no-cache' }); return r.ok ? await r.json() : null; } catch (e) { return null; } };

function buildMorph(svg, id, card) {
  const vb = svg.viewBox.baseVal, W = vb.width, H = vb.height;
  const ln = svg.querySelector('.ln'); if (!ln) return null;
  const uid = 'mm-' + id;
  const defs = svgEl('defs');
  const mask = svgEl('mask', { id: uid + '-m', maskUnits: 'userSpaceOnUse', x: 0, y: 0, width: W, height: H });
  const mg = svgEl('g', { class: 'mm-mask' });
  const fillAll = svgEl('rect', { class: 'mm-fill', width: W, height: H, fill: '#fff', stroke: 'none' });
  const flt = svgEl('filter', { id: uid + '-f', x: '-10%', y: '-10%', width: '120%', height: '120%' });
  flt.append(svgEl('feGaussianBlur', { stdDeviation: Math.round(W / 70) }));
  mg.setAttribute('filter', 'url(#' + uid + '-f)');
  mask.append(mg, fillAll); defs.append(flt, mask);
  const img = svgEl('image', { class: 'mm-img', x: 0, y: 0, width: W, height: H, preserveAspectRatio: 'xMidYMid slice', mask: 'url(#' + uid + '-m)' });
  svg.insertBefore(defs, svg.firstChild); svg.insertBefore(img, ln);
  // the dissolve grows outward from a copy of the strokes themselves
  mg.replaceChildren(...[...ln.children].map((c) => { const k = c.cloneNode(true); ['class', 'style', 'stroke-width', 'opacity'].forEach((a) => k.removeAttribute(a)); return k; }));
  const m = { img, loaded: false, on: false };
  m.load = () => {
    if (m.loaded) return; m.loaded = true;
    img.addEventListener('error', () => { card.classList.remove('mm-ready'); }, { once: true });
    img.addEventListener('load', () => card.classList.add('mm-ready'), { once: true });
    img.setAttribute('href', 'assets/table/' + (small() ? 'm/' : '') + id + '.webp');
  };
  m.set = (on) => { if (m.on === on) return; m.on = on; if (on) m.load(); card.classList.toggle('mm-on', on); };
  return m;
}

async function initMorph() {
  const cards = [...$$('.pair'), ...$$('.chai-art')];
  const man = await jget('assets/table/manifest.json');
  const ready = new Set((man && man.ready) || []);
  const ids = ['pair-1', 'pair-2', 'pair-3'];
  await Promise.all(cards.map(async (host, i) => {
    const id = host.classList.contains('chai-art') ? 'chai' : ids[i]; if (!ready.has(id)) return;
    const svg = $('svg', host); if (!svg) return;
    try {   // exact traced line art (currentColor), if shipped, replaces the hand-drawn strokes
      const r = await fetch('assets/table/' + id + '-line.svg', { cache: 'no-cache' });
      if (r.ok) {
        const doc = new DOMParser().parseFromString(await r.text(), 'image/svg+xml'), root = doc.documentElement;
        if (root && root.nodeName.toLowerCase() === 'svg' && !doc.querySelector('parsererror')) {
          const g = $('.ln', svg), nodes = [...root.childNodes].filter((n) => n.nodeType === 1 && !/^(title|desc|metadata)$/i.test(n.nodeName));
          if (g && nodes.length) { g.replaceChildren(...nodes.map((n) => document.importNode(n, true))); g.classList.add('is-traced'); g.setAttribute('fill-rule', root.getAttribute('fill-rule') || 'nonzero'); }
        }
      }
    } catch (e) { /* keep hand-drawn */ }
    const m = buildMorph(svg, id, host); if (!m) return;
    if ($('.ln.is-traced', svg)) host.classList.add('mm-traced');
    host.classList.add('mm'); host.dataset.mm = id;
    const tag = document.createElement('span'); tag.className = 'mm-tag'; tag.textContent = 'Illustrative'; host.append(tag);
    host.tabIndex = 0;
    if ('IntersectionObserver' in window) { const io = new IntersectionObserver((en) => { if (en.some((e) => e.isIntersecting)) { io.disconnect(); m.load(); } }, { rootMargin: '600px 0px' }); io.observe(host); } else m.load();
    if (!coarse) {
      host.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') m.set(true); });
      host.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') m.set(false); });
      host.addEventListener('focus', () => m.set(true)); host.addEventListener('blur', () => m.set(false));
    } else {   // touch: morph when the card is centred in the viewport; a tap flips it by hand
      if ('IntersectionObserver' in window) { const io2 = new IntersectionObserver((en) => en.forEach((e) => { if (!host._tapped) m.set(e.isIntersecting); }), { rootMargin: '-38% 0px -38% 0px', threshold: 0 }); io2.observe(host); }
      host.addEventListener('click', () => { host._tapped = true; m.set(!m.on); });
    }
    host._mm = m;
  }));
}

/* ---------- item thumbnails (bar-card items + Sip/Plate names) ---------- */
const slug = (t) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/†/g, '').replace(/&/g, 'and').replace(/ñ/g, 'n').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
async function initThumbs() {
  const man = await jget('assets/thumbs/manifest.json'); if (!man) return;
  const boxes = [];
  [...$$('.bar-col li'), ...$$('.pair-rows dd')].forEach((box) => {
    const tn = [...box.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim()); if (!tn) return;
    const file = man[slug(tn.textContent)]; if (!file) return;
    const nm = document.createElement('span'); nm.className = 'nm';
    tn.replaceWith(nm); nm.append(tn);
    const img = document.createElement('img'); img.className = 'th'; img.alt = ''; img.decoding = 'async'; img.setAttribute('aria-hidden', 'true'); img.dataset.src = 'assets/thumbs/' + file;
    nm.append(img);
    box.classList.add('has-th'); nm.tabIndex = 0;
    const load = () => { if (!img.getAttribute('src')) img.src = img.dataset.src; };
    img.addEventListener('error', () => { box.classList.remove('has-th'); img.remove(); nm.removeAttribute('tabindex'); });
    box.addEventListener('pointerenter', load); nm.addEventListener('focus', load);
    nm.addEventListener('click', () => { load(); const was = box.classList.contains('is-th'); boxes.forEach((b) => b.classList.remove('is-th')); if (!was) box.classList.add('is-th'); });
    boxes.push(box);
  });
  document.addEventListener('click', (e) => { if (!e.target.closest('.has-th')) boxes.forEach((b) => b.classList.remove('is-th')); });
}

/* ---------- Tehzeeb: scroll-linked highlight 1 -> 5 ---------- */
function initTehzeeb() {
  const lis = $$('.courtesies li'); if (!lis.length) return;
  let cur = -1;
  const act = (i) => { if (i === cur) return; cur = i; lis.forEach((li, k) => { li.classList.toggle('is-on', k === i); li.classList.toggle('is-past', k < i); }); $('.courtesies').dataset.on = i + 1; };
  act(0);
  const ST = window.ScrollTrigger;
  if (ST) lis.forEach((li, i) => ST.create({ trigger: li, start: 'top 56%', end: 'bottom 56%', onToggle: (self) => { if (self.isActive) act(i); } }));
  else { const chk = () => { let k = 0; lis.forEach((li, i) => { if (li.getBoundingClientRect().top <= innerHeight * .56) k = i; }); act(k); }; addEventListener('scroll', chk, { passive: true }); chk(); }
}

/* lazy font: Courier Prime (the Chit) loads only when the Table/Chit/footer area is within ~1.5 viewports */
function lazyFont() {
  const go = () => { if (document.getElementById('cp-font')) return; const l = document.createElement('link'); l.id = 'cp-font'; l.rel = 'stylesheet'; l.href = 'https://fonts.googleapis.com/css2?family=Courier+Prime:wght@400;700&display=swap'; document.head.appendChild(l); };
  const t = $('#chit') || $('#footer'); if (!t || !('IntersectionObserver' in window)) return go();
  const io = new IntersectionObserver((en) => { if (en.some((e) => e.isIntersecting)) { io.disconnect(); go(); } }, { rootMargin: Math.round(innerHeight * 1.5) + 'px 0px' });
  io.observe(t);
}

(async function boot() {
  lazyFont();
  try { const r = await fetch('data/venue.json'); if (r.ok) V = await r.json(); } catch (e) { console.warn('venue.json not loaded', e); }
  fillVenue(); initChit(); initAnchors(); tick(); setInterval(tick, 20000);
  whenReady(initReveals); whenReady(initTehzeeb); initThumbs(); (() => { const t = $('#table'); if (!t || !('IntersectionObserver' in window)) return initMorph(); const io = new IntersectionObserver((en) => { if (en.some((e) => e.isIntersecting)) { io.disconnect(); initMorph(); } }, { rootMargin: Math.round(innerHeight * 1.5) + 'px 0px' }); io.observe(t); })();
})();
