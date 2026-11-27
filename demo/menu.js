/* Mobile / landscape-phone menu + nav backdrop. Independent of main.js so it also works with reduced motion / no WebGL.
   Lenis is picked up lazily from window.__lenis (set by main.js). */
const $ = (s, r = document) => r.querySelector(s);
const root = document.documentElement;
const nav = $('#nav'), toggle = $('#navToggle'), menu = $('#menu');
if (nav && toggle && menu) {
  const compact = matchMedia('(max-width: 760px), (max-height: 500px) and (orientation: landscape)');
  const mark = $('.nav-mark', nav);
  const links = [...menu.querySelectorAll('a')];
  const trap = () => [mark, toggle, ...links];
  const lenis = () => window.__lenis || null;
  const inertTargets = () => [$('#top'), $('#skip')].filter(Boolean);
  let open = false;

  function setOpen(v, { restore = true } = {}) {
    if (v === open) return;
    open = v;
    root.classList.toggle('menu-open', v);
    toggle.setAttribute('aria-expanded', String(v));
    toggle.setAttribute('aria-label', v ? 'Close menu' : 'Open menu');
    menu.setAttribute('aria-hidden', String(!v));
    inertTargets().forEach((el) => { if (v) el.setAttribute('inert', ''); else el.removeAttribute('inert'); });
    const l = lenis();
    if (v) { l && l.stop(); links[0].focus({ preventScroll: true }); }
    else { l && l.start(); if (restore) toggle.focus({ preventScroll: true }); }
  }
  toggle.addEventListener('click', () => setOpen(!open));

  addEventListener('keydown', (e) => {
    if (!open) return;
    if (e.key === 'Escape') { e.preventDefault(); setOpen(false); return; }
    if (e.key !== 'Tab') return;
    const f = trap(), i = f.indexOf(document.activeElement);
    if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
    else if (!e.shiftKey && (i === -1 || i === f.length - 1)) { e.preventDefault(); f[0].focus(); }
  });

  /* iOS: html overflow:hidden alone does not stop rubber-banding; swallow touchmoves unless the sheet itself scrolls */
  menu.addEventListener('touchmove', (e) => { if (menu.scrollHeight <= menu.clientHeight + 1) e.preventDefault(); }, { passive: false });

  function go(hash) {
    const el = hash && hash.length > 1 ? document.getElementById(hash.slice(1)) : null;
    if (!el) return false;
    const l = lenis();
    if (l) { l.start(); l.scrollTo(el, { duration: 1.3 }); }
    else el.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    return true;
  }
  /* every in-page anchor (menu, desktop nav, mark) goes through Lenis */
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[href^="#"]'); if (!a || a.id === 'skip') return;
    const h = a.getAttribute('href'); if (h === '#top') { e.preventDefault(); const l = lenis(); if (open) setOpen(false, { restore: false }); l ? l.scrollTo(0, { duration: 1.2 }) : scrollTo({ top: 0 }); return; }
    if (!document.getElementById(h.slice(1))) return;
    e.preventDefault();
    const wasOpen = open; if (wasOpen) setOpen(false, { restore: false });
    setTimeout(() => go(h), wasOpen ? 60 : 0);
  });
  /* leaving the compact layout (rotate / resize) closes the sheet */
  compact.addEventListener('change', () => { if (!compact.matches) setOpen(false, { restore: false }); });

  /* nav backdrop once past the hero */
  let solid = false;
  const check = () => {
    const d = window.__demo, y = scrollY;
    const edge = d && d.heroLen ? d.heroLen() * .98 : innerHeight * .8;
    const s = y > edge; if (s !== solid) { solid = s; nav.classList.toggle('solid', s); }
  };
  addEventListener('scroll', check, { passive: true }); addEventListener('resize', check); check();
}
