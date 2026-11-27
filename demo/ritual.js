// 555'z Cafe - The Ritual (prototype). One three.js canvas, parts as textured planes positioned from the manifest.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { mode as layoutMode, isSmall, lowTex } from './env.js';

const root = document.documentElement;
const qs = new URLSearchParams(location.search);
const $ = (s, r = document) => r.querySelector(s);

/* The ritual scene. Driven by main.js: setTarget(p) from ScrollTrigger, step(now) from the shared gsap ticker. */
export async function createRitual({ stage, canvas }) {
  if (qs.has('noglr')) throw new Error('noglr');      // test hook: force the stacked-image fallback

  const isMobile = () => isSmall();

  /* ---------- renderer ---------- */
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
  } catch (e) { throw new Error('webgl unavailable'); }
  if (!renderer.getContext()) throw new Error('webgl unavailable');
  let dprLow = false;
  const dprCap = () => (isMobile() ? (dprLow ? 1 : 1.25) : 1.5);
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, dprCap()));
  const BG = new THREE.Color('#0F0D12');
  const scene = new THREE.Scene();
  scene.background = BG;
  const FOV = 22;
  const camera = new THREE.PerspectiveCamera(FOV, 1, 100, 30000);

  /* ---------- assets: placeholder textures now, real images lazy-loaded via api.loadAssets() ---------- */
  const loader = new THREE.TextureLoader();
  const names = ['pipe', 'bowl-empty', 'bowl-packed', 'bowl-foiled', 'coals-unlit', 'coals-lit', 'tongs'];
  const TEXDIR = lowTex() ? 'assets/m/' : 'assets/';       // ~50% set for viewports <= 820 wide / phones
  const halfTex = lowTex();
  const mkTex = (cs, mip) => { const t = new THREE.Texture(); t.colorSpace = cs; t.anisotropy = 4; t.generateMipmaps = mip; t.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.magFilter = THREE.LinearFilter; return t; };
  const TX = {};
  for (const n of [...names, 'bowl-foiled-555']) TX[n] = mkTex(THREE.SRGBColorSpace, true);
  const maskTex = mkTex(THREE.NoColorSpace, false);
  const fetchImg = (url) => new Promise((res) => { const im = new Image(); im.decoding = 'async'; im.onload = () => res(im); im.onerror = () => res(null); im.src = url; });
  const fill = (t, im) => { if (im) { t.image = im; t.needsUpdate = true; } };
  let loadP = null, assetsReady = false;
  function loadAssets() {
    if (loadP) return loadP;
    loadP = (async () => {
      await Promise.all([...names, 'bowl-foiled-555'].map(async (n) => {
        let im = null;
        if (n === 'pipe' && window.__vase && window.__vase !== 'original' && window.__vasePath) {   // vase variant: resolver path, fall back to the original on error
          im = await fetchImg(window.__vasePath((lowTex() ? 'm/' : '') + n + '.webp'));
        }
        fill(TX[n], im || await fetchImg(TEXDIR + n + '.webp'));
      }));
      const src = await fetchImg(TEXDIR + 'bowl-foiled-555-mask.webp');   // lossless; r = mask dilated a few px (hole rims share the hole's punch time), g = raw mask
      if (src) {
        const w = src.naturalWidth, h = src.naturalHeight, cv = document.createElement('canvas'); cv.width = w; cv.height = h;
        const cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(src, 0, 0); const id = cx.getImageData(0, 0, w, h), d = id.data;
        const raw = new Uint8Array(w * h), tmp = new Uint8Array(w * h), dil = new Uint8Array(w * h);
        for (let i = 0; i < w * h; i++) raw[i] = d[i * 4];
        const RD = halfTex ? 3 : 6;
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let m = 0; for (let k = Math.max(0, x - RD); k <= Math.min(w - 1, x + RD); k++) { const v = raw[y * w + k]; if (v > m) m = v; } tmp[y * w + x] = m; }
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let m = 0; for (let k = Math.max(0, y - RD); k <= Math.min(h - 1, y + RD); k++) { const v = tmp[k * w + x]; if (v > m) m = v; } dil[y * w + x] = m; }
        for (let i = 0; i < w * h; i++) { d[i * 4] = dil[i]; d[i * 4 + 1] = raw[i]; d[i * 4 + 2] = 0; d[i * 4 + 3] = 255; }
        cx.putImageData(id, 0, 0); maskTex.image = cv; maskTex.needsUpdate = true;
      }
      for (const t of [...Object.values(TX), maskTex]) { if (t.image) { try { renderer.initTexture(t); } catch (e) { /* noop */ } } }   // upload now (idle), not on the first ritual frame
      assetsReady = true; root.dataset.ritualAssets = '1';
    })();
    return loadP;
  }

  const cssFlavour = getComputedStyle(root).getPropertyValue('--flavour').trim() || '#D77A8A';
  const FLAVOUR = new THREE.Color(cssFlavour);
  const EMBER = new THREE.Color('#E8742C');
  const PEARL = new THREE.Color('#F4EBDD');
  const SURFACE = new THREE.Color('#1A151C');     // fallback end-of-wipe fill; the page overrides it with --fl-bg on :root
  const FLBG = SURFACE.clone();
  let flBgRaw = null;
  function readFlBg() {                           // --fl-bg (set by the Flavours section); falls back to SURFACE
    const raw = getComputedStyle(root).getPropertyValue('--fl-bg').trim();
    if (raw === flBgRaw) return; flBgRaw = raw;
    const c = new THREE.Color(); let ok = false;
    if (raw) { try { c.setStyle(raw); ok = !(isNaN(c.r) || isNaN(c.g) || isNaN(c.b)); } catch (e) { ok = false; } }
    if (ok) FLBG.copy(c); else FLBG.copy(SURFACE);
    if (typeof disc !== 'undefined') disc.material.uniforms.uC.value.copy(FLBG);
  }

  /* ---------- manifest (master px; y down) ---------- */
  const M = {
    pipe: { w: 1024, h: 1536, s: 1, pv: [0.5, 0.5], a: [512, 768] },
    'bowl-empty': { w: 915, h: 881, s: 0.255, pv: [0.5, 1], a: [511, 36] },
    'bowl-packed': { w: 914, h: 1011, s: 0.255, pv: [0.5, 1], a: [511, 36] },
    'bowl-foiled': { w: 919, h: 887, s: 0.255, pv: [0.5, 1], a: [511, 36] },
    'bowl-foiled-555': { w: 919, h: 887, s: 0.255, pv: [0.5, 1], a: [511, 36] },
    'coals-unlit': { w: 1092, h: 504, s: 0.163, pv: [0.5, 0.8], a: [511, -145] },
    'coals-lit': { w: 1092, h: 504, s: 0.163, pv: [0.5, 0.8], a: [511, -145] },
    tongs: { w: 912, h: 773, s: 0.36, pv: [0.5, 0.5], a: [840, -190] },
  };
  const place = (n) => { // world position (x right, y up = -master y) + size
    const m = M[n]; const w = m.w * m.s, h = m.h * m.s;
    return { w, h, x: m.a[0] + (0.5 - m.pv[0]) * w, y: -(m.a[1] + (0.5 - m.pv[1]) * h) };
  };
  const COALS_Y = place('coals-lit').y, COALS_X = 511;
  const WC = (() => { const p = place('bowl-foiled'); return { x: p.x, y: p.y, w: p.w, h: p.h }; })();   // wipe frame: the foil's own box

  /* ---------- shaders ---------- */
  const NOISE = `
  float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
  float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
  float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<4;i++){v+=a*vn(p);p=p*2.03+vec2(7.1,3.7);a*=.5;}return v;}`;
  const VERT = `varying vec2 vUv; varying vec3 vW;
  void main(){vUv=uv; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w;}`;
  const mkMat = (frag, uniforms, blending = THREE.NormalBlending) => new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: frag, uniforms, transparent: true, depthTest: false, depthWrite: false, blending,
  });

  const PART_FRAG = `precision highp float;
  uniform sampler2D uMap; uniform float uOpacity,uDesat,uFlood,uSoft,uMaxR,uTime,uWarm,uEmis,uReveal,uGlint,uGlintPos,uSheen,uMode,uMaskV,uEraseV,uThresh,uFlashAmt;
  uniform sampler2D uMask; uniform vec4 uWC;
  uniform vec2 uFC; uniform vec3 uTint;
  varying vec2 vUv; varying vec3 vW;
  ${NOISE}
  void main(){
    vec4 t=texture2D(uMap,vUv); float a=t.a*uOpacity; vec3 c=t.rgb;
    float n=vn(vUv*vec2(26.,20.));
    if(uMode>.5&&uMode<1.5){ a*=1.-smoothstep(uMaskV-.06,uMaskV,vUv.y-n*.05); }       // rise from the cup line
    // side wipe, in WORLD space so the foil (reveals) and the packed mound (erases) share one identical edge
    float nw=vn(vW.xy*vec2(.11,.085)); float wv=(vW.x-uWC.x)/uWC.z+.5+(nw-.5)*.07+((vW.y-uWC.y)/uWC.w)*.12;
    if(uMode>1.5&&uMode<2.5){ a*=1.-smoothstep(uMaskV-.05,uMaskV,wv); }
    if(uEraseV>-5.){ a*=smoothstep(uEraseV-.05,uEraseV,wv); }
    float flash=0.;
    if(uMode>2.5){ vec4 mk=texture2D(uMask,vUv); a*=step(.002,mk.r)*smoothstep(mk.r-.006,mk.r+.006,uThresh);
      flash=exp(-pow((uThresh-mk.r)/.022,2.))*step(.002,mk.g)*uFlashAmt; a=max(a,flash*t.a*.85); }
    if(uReveal>-.5){ a*=1.-smoothstep(uReveal-.12,uReveal,vUv.y+(n-.5)*.03); }
    float lum=dot(c,vec3(.299,.587,.114));
    float d=distance(vW.xy,uFC); float reach=uFlood*uMaxR;
    float k=1.-smoothstep(reach-uSoft,reach,d);
    vec3 mono=vec3(lum)*uTint;
    c=mix(c,mono,uDesat*(1.-k));
    float fr=exp(-pow((d-reach)/90.,2.))*uFlood*(1.-smoothstep(.9,1.,uFlood));
    c+=vec3(.91,.45,.17)*fr*lum*.7;
    c+=vec3(.95,.5,.2)*uWarm*exp(-d/650.)*lum*.5;
    if(uGlint>0.){ float s=vW.y*.94+vW.x*.34; float b=exp(-pow((s-uGlintPos)/60.,2.));
      c+=vec3(1.,.93,.8)*b*uGlint*(pow(lum,1.4)*2.4+.05); }
    if(uSheen>-.5){ float sx=vUv.x+vUv.y*.35; float b=exp(-pow((sx-uSheen)/.06,2.)); c+=vec3(1.,1.,1.05)*b*.7*smoothstep(.55,.7,vUv.y); }
    c+=vec3(1.,.86,.55)*flash*1.4;
    c*=uEmis;
    gl_FragColor=vec4(c,a);
    #include <colorspace_fragment>
  }`;
  const partUniforms = (map, o = {}) => ({
    uMap: { value: map }, uOpacity: { value: 1 }, uDesat: { value: o.desat ?? 1 }, uFlood: { value: 0 }, uSoft: { value: 420 },
    uMaxR: { value: 2600 }, uTime: { value: 0 }, uWarm: { value: 0 }, uEmis: { value: 1 }, uReveal: { value: -1 },
    uGlint: { value: 0 }, uGlintPos: { value: -2000 }, uSheen: { value: -1 }, uMode: { value: o.mode ?? 0 }, uMaskV: { value: 0 }, uEraseV: { value: -9 }, uThresh: { value: -1 }, uFlashAmt: { value: 0 }, uMask: { value: maskTex }, uWC: { value: new THREE.Vector4(WC.x, WC.y, WC.w, WC.h) },
    uFC: { value: new THREE.Vector2(COALS_X, COALS_Y) }, uTint: { value: new THREE.Color(0.93, 0.945, 1.0) },
  });
  const plane = new THREE.PlaneGeometry(1, 1);
  const add = (mesh, order, z = 0) => { mesh.renderOrder = order; mesh.position.z = z; mesh.frustumCulled = false; scene.add(mesh); return mesh; };
  const mkPart = (name, order, o = {}) => {
    const p = place(name); const mat = mkMat(PART_FRAG, partUniforms(TX[name], o));
    const mesh = add(new THREE.Mesh(plane, mat), order, o.z || 0);
    mesh.scale.set(p.w, p.h, 1); mesh.userData = { bx: p.x, by: p.y, u: mat.uniforms }; mesh.position.set(p.x, p.y, o.z || 0);
    return mesh;
  };
  const partList = [];
  const HAS555 = true;
  const pipe = mkPart('pipe', 5);
  const bowlE = mkPart('bowl-empty', 10), bowlP = mkPart('bowl-packed', 11, { mode: 1 }), bowlF = mkPart('bowl-foiled', 12, { mode: 2 });
  const coalU = mkPart('coals-unlit', 14, { desat: 1, z: 8 }), coalL = mkPart('coals-lit', 15, { desat: 0, z: 8 });
  const tongs = mkPart('tongs', 20, { z: 300 });
  const bowlH = HAS555 ? mkPart('bowl-foiled-555', 13, { mode: 3 }) : null;
  partList.push(pipe, bowlE, bowlP, bowlF, coalU, coalL, tongs);
  if (bowlH) partList.push(bowlH);

  // soft contact shadow where the bowl lands
  const SH_FRAG = `precision highp float; uniform float uOpacity; varying vec2 vUv;
    void main(){ float r=length((vUv-.5)*2.); float a=pow(1.-smoothstep(0.,1.,r),1.6)*uOpacity; gl_FragColor=vec4(.01,.005,.01,a);
    #include <colorspace_fragment>
    }`;
  const shadow = add(new THREE.Mesh(plane, mkMat(SH_FRAG, { uOpacity: { value: 0 } })), 6.5);
  shadow.position.set(511, -26, 0); shadow.scale.set(190, 54, 1);

  // ember glow sprite (additive, gets bloomed) + room warmth behind everything
  const GLOW_FRAG = `precision highp float; uniform float uI; uniform vec3 uC; uniform float uPow; varying vec2 vUv;
    void main(){ float r=length((vUv-.5)*2.); float a=exp(-r*r*uPow)*(1.-smoothstep(.85,1.,r)); gl_FragColor=vec4(uC*a*uI,1.);
    #include <colorspace_fragment>
    }`;
  const mkGlow = (order, w, h, color, pw) => {
    const m = new THREE.Mesh(plane, mkMat(GLOW_FRAG, { uI: { value: 0 }, uC: { value: color.clone() }, uPow: { value: pw } }, THREE.AdditiveBlending));
    add(m, order); m.scale.set(w, h, 1); return m;
  };
  const glow = mkGlow(16, 330, 200, EMBER, 4.5); glow.position.set(COALS_X, COALS_Y + 6, 20);
  const room = mkGlow(1, 1700, 1700, new THREE.Color('#E8742C'), 5.5); room.position.set(COALS_X, COALS_Y - 120, -100);

  // wipe disc: the Flavours background, revealed behind the pipe by the expanding ring
  const DISC_FRAG = `precision highp float; uniform float uR; uniform vec3 uC,uF; uniform vec2 uO; uniform float uA; varying vec3 vW;
    void main(){ float d=distance(vW.xy,uO); float a=(1.-smoothstep(uR-8.,uR+8.,d))*uA;
      vec3 col=uC+uF*.05*exp(-d/1500.); gl_FragColor=vec4(col,a);
    #include <colorspace_fragment>
    }`;
  const disc = add(new THREE.Mesh(plane, mkMat(DISC_FRAG, { uR: { value: 0 }, uC: { value: FLBG.clone() }, uF: { value: FLAVOUR.clone() }, uO: { value: new THREE.Vector2(COALS_X, COALS_Y + 150) }, uA: { value: 0 } })), 2, -50);
  disc.scale.set(16000, 16000, 1); disc.position.set(COALS_X, COALS_Y + 150, -50);

  // smoke: stylised wisps (soft ribbons), flavour tinted
  const SMOKE_FRAG = `precision highp float; uniform float uTime,uAlpha,uGather; uniform vec3 uColor; varying vec2 vUv; ${NOISE}
    void main(){
      float y=vUv.y, t=uTime;
      vec2 p=vec2(vUv.x*2.6,y*2.4);
      vec2 q=vec2(fbm(p+vec2(0.,-t*.22)),fbm(p+vec2(5.2,1.3-t*.18)));
      vec2 w=p+(q-.5)*2.2; w.y-=t*.3;
      float n=fbm(w*1.15+vec2(0.,-t*.12));
      float n2=fbm(w*2.3+vec2(3.,t*.1));
      float dens=smoothstep(.40,.74,n*.75+n2*.35);
      float sway=sin(y*3.1-t*.5)*.05*(1.+y*2.)+ (q.x-.5)*.25*y + .09*y*y;
      float dx=vUv.x-.5-sway*(1.-uGather*.7);
      float wd=(.07+.2*y)*(1.-.5*uGather);
      float col=exp(-dx*dx/(wd*wd));
      float fy=smoothstep(0.,.14,y)*(1.-smoothstep(.55,1.,y));
      float a=dens*col*fy*uAlpha*.55;
      gl_FragColor=vec4(uColor,a);
    #include <colorspace_fragment>
    }`;
  const smokeMat = mkMat(SMOKE_FRAG, { uTime: { value: 0 }, uAlpha: { value: 0 }, uGather: { value: 0 }, uColor: { value: PEARL.clone().lerp(FLAVOUR, .3) } });
  const smokeG = new THREE.Group(); smokeG.rotation.z = 0; scene.add(smokeG);
  const smoke = new THREE.Mesh(plane, smokeMat); smoke.renderOrder = 30; smoke.frustumCulled = false; smokeG.add(smoke);
  const SMOKE_W = 900, SMOKE_H = 1300;
  smoke.scale.set(SMOKE_W, SMOKE_H, 1); smoke.position.set(0, SMOKE_H / 2, 0); smokeG.position.set(COALS_X + 4, COALS_Y + 70, 40);

  // smoke ring
  const RING_FRAG = `precision highp float; uniform float uTime,uAlpha; uniform vec3 uColor; varying vec2 vUv; ${NOISE}
    void main(){ vec2 p=(vUv-.5)*2.; float r=length(p); vec2 d=p/max(r,1e-4);
      float rr=r+(fbm(d*1.3+uTime*.1)-.5)*.14+(fbm(d*3.1+vec2(3.,uTime*.4))-.5)*.05;
      float core=exp(-pow((rr-.62)/.075,2.));
      float feather=exp(-pow((rr-.62)/.2,2.))*.35;
      float cloud=fbm(d*2.4+vec2(rr*7.,uTime*.2));
      float dens=smoothstep(.28,.72,cloud);
      float lobe=.55+.45*sin(d.x*2.1+d.y*1.3+fbm(d*1.5+uTime*.2)*3.);
      float a=(core*.9+feather)*dens*lobe*uAlpha*(1.-smoothstep(.92,1.,r));
      gl_FragColor=vec4(uColor,clamp(a,0.,1.)*.5);
    #include <colorspace_fragment>
    }`;
  const ringMat = mkMat(RING_FRAG, { uTime: { value: 0 }, uAlpha: { value: 0 }, uColor: { value: PEARL.clone().lerp(FLAVOUR, .3) } });
  const ring = add(new THREE.Mesh(plane, ringMat), 40, 200);
  const RING_C = { x: COALS_X, y: COALS_Y + 150 };

  // haze: the hero's fly-through fog, same shader/colours/phase, so beat I's pipe rises out of the very same darkness
  const hazeC = new THREE.Color('#F4EBDD').lerp(new THREE.Color('#B7A994'), .18);
  const shadeC = new THREE.Color('#B7A994').multiplyScalar(.28).lerp(new THREE.Color('#241C26'), .5);
  // the hero's noise, verbatim (the fog must be pixel-for-pixel the same field)
  const HERO_NOISE = `
    float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
    float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
      return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
    float fbm(vec2 p){float v=0.,a=.5;mat2 m=mat2(1.6,1.2,-1.2,1.6);for(int i=0;i<4;i++){v+=a*noise(p);p=m*p;a*=.5;}return v;}`;
  const FOG_FRAG = `precision highp float; uniform float uFog,uTime,uAsp; uniform vec3 uHaze,uShade; varying vec2 vUv; ${HERO_NOISE}
    void main(){
      float k=clamp(uFog*1.5-.5+(.5-vUv.y)*.7*sin(3.14159*uFog),0.,1.);
      if(k<.003) discard;
      vec2 p=(vUv-.5)*vec2(uAsp,1.)*2.2; float t=uTime*.07;
      vec2 w=vec2(fbm(p+vec2(0.,t)),fbm(p+vec2(5.2,1.3)-t));
      float f=fbm(p+2.4*w+t);
      vec3 c=mix(uShade,uHaze,smoothstep(.25,.8,f))*(.55+.45*f);
      vec3 col=c*.82;
      // the hero's last stages, applied to the fog colour: Neutral tone-map black offset + its vignette (so the two frames match)
      float xm=min(col.r,min(col.g,col.b)); col-=(xm<.08?xm-6.25*xm*xm:.04);
      vec2 vv=vUv-.5; vv.x*=uAsp*.75; col*=1.-smoothstep(.18,.95,dot(vv,vv)*.62*3.2)*.8;
      gl_FragColor=vec4(max(col,0.),k*(.78+.22*f));
    }`;
  const fogMat = new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false,
    uniforms: { uFog: { value: 1 }, uTime: { value: 0 }, uAsp: { value: 1 }, uHaze: { value: hazeC }, uShade: { value: shadeC } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader: FOG_FRAG,
  });
  const fog = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), fogMat); fog.frustumCulled = false; fog.renderOrder = 100; scene.add(fog);
  let fogOff = 14, fogRef = 0;   // fog clock: continues from the hero's frozen frame (syncFog)

  /* ---------- particles ---------- */
  const mobile = isMobile();
  const PVERT = `attribute float aSize; attribute float aAlpha; uniform float uPx; varying float vA; varying vec3 vW;
    void main(){ vA=aAlpha; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; gl_PointSize=max(aSize*uPx,1.); }`;
  const PFRAG = `precision highp float; uniform vec3 uColor; uniform float uMode; uniform vec4 uVase; varying float vA; varying vec3 vW;
    void main(){ vec2 q=gl_PointCoord-.5; float d=length(q)*2.; if(d>1.) discard; float a; vec3 c=uColor;
      if(uMode<.5){ a=1.-smoothstep(.55,1.,d); c*=.65+.7*(q.x+.5); }
      else if(uMode<1.5){ a=pow(1.-d,1.5); c=uColor*(1.6+3.*(1.-d)); }
      else { float rim=smoothstep(.6,.86,d)*(1.-smoothstep(.86,1.,d)); float hi=smoothstep(.5,.0,length(q-vec2(-.17,.17))*2.2);
        a=rim*.85+.06+hi*.55; c=vec3(1.,.82,.88)*1.2;
        vec2 e=(vW.xy-uVase.xy)/uVase.zw; a*=1.-smoothstep(.78,1.,length(e)); }
      gl_FragColor=vec4(c,a*vA);
    #include <colorspace_fragment>
    }`;
  // vase glass (master px, y down): half-width of the glass at height y, measured from pipe.webp's alpha
  const VASE = { cx: 504, stemY: 1322, waterY: 1092, wall: 36, prof: [[905, 86], [940, 92], [970, 102], [1000, 115], [1030, 132], [1060, 154], [1090, 178], [1120, 197], [1150, 213], [1180, 228], [1210, 234], [1240, 237], [1270, 233], [1300, 227], [1330, 213], [1360, 193], [1390, 170]] };
  const vaseHW = (my) => { const P = VASE.prof; if (my <= P[0][0]) return P[0][1]; for (let i = 1; i < P.length; i++) if (my <= P[i][0]) { const t = (my - P[i - 1][0]) / (P[i][0] - P[i - 1][0]); return P[i - 1][1] + (P[i][1] - P[i - 1][1]) * t; } return P[P.length - 1][1]; };
  class Pts {
    constructor(n, mode, color, blending, order, z = 30) {
      this.n = n; this.pos = new Float32Array(n * 3); this.size = new Float32Array(n); this.alpha = new Float32Array(n);
      this.gain = 1; this.s = Array.from({ length: n }, () => ({ life: 0, max: 1, vx: 0, vy: 0, x: 0, y: 0, sz: 1, ph: 0 }));
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1)); g.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1));
      this.mat = new THREE.ShaderMaterial({ vertexShader: PVERT, fragmentShader: PFRAG, transparent: true, depthTest: false, depthWrite: false, blending,
        uniforms: { uPx: { value: 1 }, uColor: { value: color }, uMode: { value: mode }, uVase: { value: new THREE.Vector4(504, -1215, 196, 172) } } });
      this.obj = new THREE.Points(g, this.mat); this.obj.frustumCulled = false; this.obj.renderOrder = order; this.obj.position.z = z; scene.add(this.obj); this.g = g;
    }
    // evenly-staggered spawner (interval seconds, jittered); each particle tracks its own age
    updateTimed(dt, interval, spawn, step) {
      this.acc = (this.acc || 0) + dt; this.nextIv = this.nextIv || 0;
      if (interval > 0) { let guard = 0; while (this.acc >= this.nextIv && guard++ < 6) { this.acc -= this.nextIv; this.nextIv = interval * (.45 + Math.random() * 1.1); const p = this.s.find((q) => q.life <= 0); if (p) { spawn(p); p.life = p.max; p.age = 0; } } } else this.acc = 0;
      for (let i = 0; i < this.n; i++) {
        const p = this.s[i];
        if (p.life <= 0) { this.alpha[i] = 0; continue; }
        p.life -= dt; p.age += dt; step(p, dt, 1 - p.life / p.max);
        if (p.life <= 0) { this.alpha[i] = 0; continue; }
        this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.size[i] = p.sz; this.alpha[i] = p.a * this.gain;
      }
      this.g.attributes.position.needsUpdate = this.g.attributes.aSize.needsUpdate = this.g.attributes.aAlpha.needsUpdate = true;
    }
    update(dt, rate, spawn, step) {
      let want = rate * dt * this.n; // expected spawns this frame
      for (let i = 0; i < this.n; i++) {
        const p = this.s[i];
        if (p.life <= 0) { if (rate > 0 && Math.random() < want / Math.max(1, this.n * .25)) { spawn(p); p.life = p.max; } else { this.alpha[i] = 0; continue; } }
        p.life -= dt; const k = 1 - p.life / p.max; step(p, dt, k);
        this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.size[i] = p.sz; this.alpha[i] = p.a * this.gain;
      }
      this.g.attributes.position.needsUpdate = this.g.attributes.aSize.needsUpdate = this.g.attributes.aAlpha.needsUpdate = true;
    }
  }
  const nF = mobile ? 28 : 56, nS = mobile ? 34 : 80, nB = mobile ? 16 : 28;
  const flakes = new Pts(nF, 0, new THREE.Color('#8c8c90'), THREE.NormalBlending, 17, 20);
  const sparks = new Pts(nS, 1, new THREE.Color('#ff8a3a'), THREE.AdditiveBlending, 31, 30);
  const bubbles = new Pts(nB, 2, new THREE.Color('#ffffff'), THREE.AdditiveBlending, 6, 10);
  const R = Math.random;
  const sim = {
    flakes: [(p) => { p.x = 511 + (R() - .5) * 150; p.y = 340 + R() * 150; p.vx = (R() - .5) * 18; p.vy = -(120 + R() * 90); p.sz = 5 + R() * 6; p.max = 1.6; p.ph = R() * 6; },
      (p, dt, k) => { p.vy -= 90 * dt; p.x += (p.vx + Math.sin(p.ph + k * 9) * 22) * dt; p.y += p.vy * dt; p.a = (p.y < 190 ? Math.max(0, (p.y - 150) / 40) : 1); if (p.y < 150) p.life = 0; }],
    sparks: [(p) => { p.x = COALS_X + (R() - .5) * 120; p.y = COALS_Y + 30 + R() * 22; p.vx = (R() - .5) * 40; p.vy = 70 + R() * 150; p.sz = 4 + R() * 6; p.max = 1.4 + R() * 1.8; p.ph = R() * 6; },
      (p, dt, k) => { p.x += (p.vx + Math.sin(p.ph + k * 7) * 28) * dt; p.y += p.vy * dt; p.vy *= (1 - .25 * dt); p.a = Math.sin(Math.PI * Math.min(1, k * 1.15)) * (.6 + .4 * Math.sin(k * 40 + p.ph)); }],
    // a loose column from the down-stem's mouth: varied sizes, widening slightly with height, popping at the water line, always inside the glass
    bubbles: [(p) => {
      const r = R(); p.sz = 9 + 21 * r * r; p.x0 = VASE.cx + (R() - .5) * 9; p.x = p.x0; p.y = -VASE.stemY;
      p.vy = 58 + p.sz * 2.6 + R() * 26; p.vx = (R() - .5) * 2 * 38 * (.4 + R() * .9); p.max = 6; p.ph = R() * 6.28; p.wob = 7 + 10 * (1 - p.sz / 30); p.pop = -1; p.base = p.sz; p.a = 0;
    },
    (p, dt) => {
      if (p.pop >= 0) { p.pop += dt; const t = p.pop / .17; p.sz = p.base * (1 + .9 * t); p.a = .85 * (1 - t); if (t >= 1) p.life = 0; return; }
      p.y += p.vy * dt; p.x0 += p.vx * dt * .75;
      const rise = Math.min(1, (VASE.stemY + p.y) / (VASE.stemY - VASE.waterY));        // 0 at the stem, 1 at the water line
      p.x = p.x0 + Math.sin(p.ph + p.age * 5.2) * p.wob * (.25 + .75 * rise);
      const lim = Math.max(4, vaseHW(-p.y) - VASE.wall - p.sz * .55);                    // keep inside the glass body
      p.x = VASE.cx + Math.max(-lim, Math.min(lim, p.x - VASE.cx));
      p.a = Math.min(1, p.age / .18) * .85;
      if (-p.y <= VASE.waterY) { p.pop = 0; p.y = -VASE.waterY; }
    }],
  };

  /* ---------- post: shimmer + bloom ---------- */
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const shimmer = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uC: { value: new THREE.Vector2(.5, .5) }, uS: { value: new THREE.Vector2(.1, .2) }, uAmt: { value: 0 }, uTime: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 uC,uS; uniform float uAmt,uTime; varying vec2 vUv;
      void main(){ vec2 q=(vUv-uC)/uS; float m=smoothstep(1.,.25,abs(q.x))*smoothstep(-.15,.2,q.y)*(1.-smoothstep(.45,1.,q.y));
        float w=sin(vUv.y*120.-uTime*6.)+sin(vUv.y*61.+uTime*3.4+vUv.x*24.)*.8;
        gl_FragColor=texture2D(tDiffuse,vUv+vec2(w*.0022*uAmt*m,0.)); }`,
  });
  composer.addPass(shimmer);
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.0, 0.55, 0.88);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  let bloomOn = !mobile;           // no bloom on mobile
  let postOn = true;
  const lockQ = qs.get('q') === 'high';
  if (qs.get('q') === 'mobile') bloomOn = false;

  /* ---------- helpers ---------- */
  const cl = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const ss = (a, b, x) => { const t = cl((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const lin = (a, b, x) => cl((x - a) / (b - a));
  const eo3 = (t) => 1 - Math.pow(1 - t, 3);
  const eio = (t) => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const mix = (a, b, t) => a + (b - a) * t;

  /* ---------- camera keys (H = visible world height at z=0) ---------- */
  const phoneL = () => layoutMode() === 'phone';
  const HF = () => (phoneL() ? 2250 : layoutMode() === 'land' ? 1900 : 2060);
  const camKeys = () => {
    const m = phoneL(), Hf = HF(), land = layoutMode() === 'land', fy = m ? -650 : land ? -575 : -543;
    // short phones (360x640, 375x667): lift the pipe ~4.5% of the frame so its base stays above the copy scrim
    const short = m && innerHeight < 700, lift = short ? .03 : 0, ly = (y, H) => y - lift * H;
    // ...but beats I-II show the whole pipe right under the skip pill: there the bowl is held LOWER than neutral (>=16px clearance from the pill)
    const topLift = short ? -.022 : 0, ty = (y, H) => y - topLift * H;
    const ZB = m ? 830 : 640, bz = (H) => 143 - H * (m ? .12 : .035);
    const mid = m ? 1900 : 1300, HV = m ? 2350 : 2300, yV = m ? -690 : land ? -450 : -380;   // landscape: held ~12px higher so the vase foot clears the bottom edge
    return [
      { p: 0, H: Hf, x: 512, y: ty(fy, Hf) }, { p: .17, H: Hf, x: 512, y: ty(fy, Hf) },
      { p: .36, H: m ? 1700 : 1500, x: 512, y: ty(m ? -330 : -230, m ? 1700 : 1500) },
      { p: .405, H: ZB, x: 511, y: ly(bz(ZB), ZB) }, { p: .565, H: ZB, x: 511, y: ly(bz(ZB), ZB) },
      { p: .62, H: mid, x: m ? 540 : 600, y: ly(m ? -250 : -150, mid) }, { p: .84, H: HV, x: 512, y: ly(yV, HV) }, { p: 1, H: HV, x: 512, y: ly(yV, HV) },
    ];
  };
  let keys = camKeys();
  // horizontal framing: phones keep the pipe centred (copy sits below); tablets / landscape phones hold the pipe offset to the
  // right for the whole ritual so the side copy has a clear column; desktop docks right at the end.
  const sideFrac = () => { const m = layoutMode(); return m === 'tablet' ? .69 : m === 'land' ? .67 : .735; };
  const viewX = (c, dock) => {
    const m = layoutMode(); if (m === 'phone') return c.x;
    const k = (m === 'tablet' || m === 'land') ? 1 : dock;
    return c.x - k * (sideFrac() - .5) * c.H * (W / Hh);
  };
  const camAt = (p) => {
    let i = 0; while (i < keys.length - 2 && p > keys[i + 1].p) i++;
    const a = keys[i], b = keys[i + 1], t = eio(lin(a.p, b.p, p));
    return { H: Math.exp(mix(Math.log(a.H), Math.log(b.H), t)), x: mix(a.x, b.x, t), y: mix(a.y, b.y, t) };
  };

  /* ---------- progress -> scene ---------- */
    const dots = [...document.querySelectorAll('.rail .dot')];
  const railFill = $('#railFill');
  const WIN = [[.06, .18], [.19, .375], [.40, .585], [.60, .785], [.80, .935]];
  const STARTS = [.02, .19, .40, .60, .80];
  const view = { H: HF(), x: 512, y: -543, aspect: 1.6 };
  let simTime = 0;
  let P = 0;
  const S = { sparkRate: 0, flakeRate: 0, bubbleRate: 0, shimmer: 0, bloomStr: 0, coalsScr: [.5, .5] };

  function apply(p) {
    // --- I · Stand
    const rise = eio(lin(.012, .115, p));
    pipe.position.y = pipe.userData.by - (1 - rise) * 130;
    pipe.userData.u.uReveal.value = mix(-.15, 1.15, rise);
    pipe.userData.u.uOpacity.value = ss(.004, .05, p);
    const gl = lin(.085, .19, p);
    pipe.userData.u.uGlint.value = gl > 0 && gl < 1 ? Math.sin(Math.PI * Math.min(1, gl)) * .9 + .05 : 0;
    pipe.userData.u.uGlintPos.value = mix(-1560, 120, eio(gl));

    // --- II · Pack
    const bd = lin(.195, .285, p), bowlAppear = ss(.195, .225, p);
    const land = .86;
    let dy = bd < land ? 430 * (1 - eo3(bd / land)) * (1 - 0) : -6.5 * Math.sin(Math.PI * lin(land, 1, bd));
    if (bd >= 1) dy = 0;
    const rot = (1 - eo3(cl(bd / land))) * -.045;
    const fill = lin(.285, .36, p);
    const wipe = lin(.40, .455, p);                         // foil wipe starts exactly as beat III begins
    const bowlHidden = p < .195 ? 0 : 1;
    for (const b of (bowlH ? [bowlE, bowlP, bowlF, bowlH] : [bowlE, bowlP, bowlF])) { b.position.y = b.userData.by + dy; b.rotation.z = rot; b.userData.u.uOpacity.value = bowlAppear * bowlHidden; }
    const wipeDone = wipe >= 1;
    bowlE.userData.u.uOpacity.value = bowlAppear * (wipeDone ? 0 : 1);
    bowlP.userData.u.uMode.value = 1;
    bowlP.userData.u.uMaskV.value = mix(.56, 1.06, eo3(fill));
    // the mound is erased by the very same edge the foil is revealed with; fully gone (and not drawn) once the wipe ends
    const wv = mix(-.2, 1.2, eio(wipe));
    bowlP.userData.u.uEraseV.value = wipe > 0 ? wv : -9;
    bowlP.userData.u.uOpacity.value = bowlAppear * (fill > 0 ? 1 : 0) * (wipeDone ? 0 : 1);
    bowlF.userData.u.uMaskV.value = wv;
    bowlF.userData.u.uOpacity.value = wipe > 0 ? 1 : 0;
    const shp = lin(.44, .49, p);
    bowlF.userData.u.uSheen.value = shp > 0 && shp < 1 ? mix(-.2, 1.3, shp) : -1;
    shadow.userData.o = 0;
    shadow.material.uniforms.uOpacity.value = ss(.7, 1, bd) * .7 * bowlAppear * (p > .6 ? 1 : 1);
    shadow.scale.set(190 * (1.15 - .15 * ss(.7, 1, bd)), 54, 1);
    S.flakeRate = (p > .27 && p < .325 ? 1 : 0) * 1.0;      // stops well before beat II ends (.375)
    S.flakeGain = 1 - ss(.325, .358, p);                      // existing flakes fully faded by .358

    // --- III · the 555 punches in digit by digit (threshold over the mask), then holds
    if (bowlH) {
      const hp = lin(.47, .545, p), hu = bowlH.userData.u;
      hu.uOpacity.value = bowlAppear * (wipeDone ? 1 : 0);
      hu.uThresh.value = mix(-.03, 1.03, hp);
      hu.uFlashAmt.value = hp > 0 && hp < 1 ? 1 : 0;
    }

    // --- IV · Light
    const enter = eio(lin(.585, .65, p));
    const down = eio(lin(.65, .675, p));
    const hold = 110 * (1 - down);
    const exitE = eio(lin(.735, .795, p));
    const lift = ss(.675, .73, p) * 26;
    const far = [1500, 900];
    const jx = 128, jy = 98;
    const cx = COALS_X + (1 - enter) * far[0], cy = COALS_Y + hold + (1 - enter) * far[1];
    const placed = p > .675;
    const cxx = placed ? COALS_X : cx, cyy = placed ? COALS_Y : cy;
    const cOut = 1 - ss(.925, .962, p);                     // seam: the bowl coals, glow, sparks and smoke leave BEFORE the Flavours pipe takes over (they live on its tray now)
    const coalOpacity = p > .583 ? cOut : 0;
    for (const c of [coalU, coalL]) { c.position.x = cxx; c.position.y = cyy; c.userData.u.uOpacity.value = coalOpacity; }
    tongs.position.x = COALS_X + jx + (1 - enter) * far[0] + lift * .8 + exitE * far[0];
    tongs.position.y = COALS_Y + jy + hold + (1 - enter) * far[1] + lift + exitE * far[1];
    tongs.rotation.z = -.05 * (1 - enter) + .04 * ss(.675, .73, p);
    tongs.userData.u.uOpacity.value = p > .583 && exitE < 1 ? 1 : 0;
    const lit = ss(.675, .725, p);
    coalL.userData.u.uOpacity.value = coalOpacity * lit;
    const flick = .5 + .5 * Math.sin(simTime * 9.1) * Math.sin(simTime * 5.3 + 1.7) + (Math.sin(simTime * 23.) * .12);
    coalL.userData.u.uEmis.value = 1 + lit * (.12 + .4 * flick);
    coalU.userData.u.uEmis.value = 1;
    glow.material.uniforms.uI.value = lit * cOut * (.32 + .22 * flick) * (placed ? 1 : 0);
    glow.position.x = COALS_X;
    const flood = eio(lin(.69, .80, p));
    const warm = lit * (.35 + .65 * flood);
    room.material.uniforms.uI.value = warm * .07 * (.9 + .1 * flick);
    S.shimmer = lit * (placed ? 1 : 0) * (1 - ss(.82, .88, p));
    S.sparkRate = lit * cOut * (placed ? 1 : 0);
    S.bloomStr = lit * .85 * cOut;
    for (const o of partList) { const u = o.userData.u; u.uFlood.value = flood; u.uWarm.value = warm; u.uTime.value = simTime; }
    coalL.userData.u.uDesat.value = 0; coalU.userData.u.uDesat.value = 1 - lit; // lit coals are always colour
    tongs.userData.u.uDesat.value = 1;
    // --- V · Breathe
    S.bubbleRate = ss(.795, .83, p);
    smokeMat.uniforms.uAlpha.value = ss(.80, .88, p) * (1 - ss(.9, .94, p));
    smokeMat.uniforms.uGather.value = ss(.88, .93, p);
    smokeMat.uniforms.uTime.value = simTime;
    ringMat.uniforms.uTime.value = simTime;
    const rt = lin(.915, .985, p);
    ringMat.uniforms.uAlpha.value = ss(.905, .935, p) * (1 - ss(.965, .995, p));
    // camera/dock first, so the wipe can be sized to the farthest viewport corner
    const c = camAt(p);
    const dock = eio(lin(.84, 1, p));
    view.H = c.H; view.y = c.y;
    view.x = viewX(c, dock);
    RING_C.y = COALS_Y + 150 + 170 * ss(.9, .96, p) * (1 - lin(.4, .7, rt));
    const hw = view.H * view.aspect / 2 + 40, hh = view.H / 2 + 40;        // + camera sway / perspective slack
    const farR = Math.hypot(Math.abs(RING_C.x - view.x) + hw, Math.abs(RING_C.y - view.y) + hh) + 120;
    const Rr = rt < .4 ? 85 + 60 * rt : 109 * Math.pow(farR / 109, Math.pow((rt - .4) / .6, 1.1));
    ringMat.uniforms.uAlpha.value = ss(.905, .935, p) * (1 - ss(.965, .995, p));
    const ringPlane = (2 * Rr) / .62;
    ring.scale.set(ringPlane, ringPlane, 1); ring.position.set(RING_C.x, RING_C.y, 200);
    disc.material.uniforms.uO.value.set(RING_C.x, RING_C.y);
    disc.material.uniforms.uR.value = rt >= 1 ? farR * 3 : (rt > .5 ? Rr * .985 : 0);     // finish with a full-viewport fill
    disc.material.uniforms.uA.value = ss(.915, .94, p);
    disc.material.uniforms.uF.value.copy(FLAVOUR).multiplyScalar(1 - ss(.94, .985, p));   // flat --fl-bg by the end so the Flavours section matches exactly
    smokeMat.uniforms.uColor.value.copy(PEARL).lerp(FLAVOUR, .3);

    fogMat.uniforms.uFog.value = 1 - ss(.0, .095, p);
    // (copy blocks are driven by main.js from the scroll position; the rail below follows the same progress)
    let cur = -1; STARTS.forEach((s, i) => { if (p >= s) cur = i; });
    dots.forEach((d, i) => { d.classList.toggle('on', p >= STARTS[i]); d.classList.toggle('cur', i === cur); });
    railFill.style.transform = `scaleY(${cl(p).toFixed(3)})`;
  }

  /* ---------- sizing ---------- */
  let W = 1, Hh = 1;
  function resize() {
    W = stage.clientWidth; Hh = stage.clientHeight;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, dprCap()));
    renderer.setSize(W, Hh, false); composer.setSize(W, Hh); camera.aspect = W / Hh; view.aspect = W / Hh; camera.updateProjectionMatrix(); fogMat.uniforms.uAsp.value = W / Hh;
    keys = camKeys(); readFlBg();
  }
  resize();

  /* where the docked pipe ends up on screen (viewport px) at the end of the ritual, for the current viewport/layout.
     Same projection the live camera uses at p = 1 (incl. the final sway), applied to the pipe quad. */
  function dockRect() {
    const aspect = W / Hh, c = camAt(1), vx = viewX(c, 1);
    const sway = .5 * 70, D = (c.H / 2) / Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const cam = new THREE.PerspectiveCamera(FOV, aspect, 100, 30000);
    cam.position.set(vx + sway, c.y, D); cam.lookAt(vx + sway * .2, c.y, 0); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
    const p = place('pipe'); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; const v = new THREE.Vector3();
    for (const [ox, oy] of [[-.5, -.5], [.5, -.5], [.5, .5], [-.5, .5]]) {
      v.set(p.x + ox * p.w, p.y + oy * p.h, 0).project(cam);
      const sx = (v.x * .5 + .5) * W, sy = (1 - (v.y * .5 + .5)) * Hh;
      x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
    }
    return { x: x0, y: y0, left: x0, top: y0, right: x1, bottom: y1, width: x1 - x0, height: y1 - y0 };
  }

  const projCoal = new THREE.Vector3();
  function render() {
    const D = (view.H / 2) / Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const sway = (P - .5) * 70;
    camera.position.set(view.x + sway, view.y, D); camera.lookAt(view.x + sway * .2, view.y, 0); camera.updateMatrixWorld();
    const px = renderer.domElement.height / view.H;
    for (const s of [flakes, sparks, bubbles]) s.mat.uniforms.uPx.value = px;
    // shimmer region above the coals
    projCoal.set(COALS_X, COALS_Y + 40, 0).project(camera);
    shimmer.uniforms.uC.value.set(projCoal.x * .5 + .5, projCoal.y * .5 + .5);
    const unitsToUvY = 1 / view.H, unitsToUvX = 1 / (view.H * view.aspect);
    shimmer.uniforms.uS.value.set(150 * unitsToUvX, 360 * unitsToUvY);
    fogMat.uniforms.uTime.value = fogOff + (performance.now() / 1000 - fogRef);
    shimmer.uniforms.uAmt.value = S.shimmer; shimmer.uniforms.uTime.value = simTime;
    bloom.strength = S.bloomStr * .75; bloom.enabled = bloomOn && S.bloomStr > .01;
    if (postOn && (bloomOn || S.shimmer > .01)) composer.render(); else renderer.render(scene, camera);
  }

  function stepSim(dt) {
    simTime += dt;
    flakes.gain = S.flakeGain ?? 1; if (flakes.gain <= 0) for (const q of flakes.s) q.life = 0;
    flakes.update(dt, S.flakeRate * 2.2, sim.flakes[0], sim.flakes[1]);
    sparks.update(dt, S.sparkRate * 1.6, sim.sparks[0], sim.sparks[1]);
    bubbles.updateTimed(dt, S.bubbleRate > .02 ? .16 / S.bubbleRate : 0, sim.bubbles[0], sim.bubbles[1]);
  }

  /* ---------- loop (driven by the shared ticker; main.js decides when this scene is the active renderer) ---------- */
  let flTick = 0;
  let target = 0, forced = false, running = false, last = performance.now(), acc = 0, accN = 0, accT = 0;
  const cl2 = cl;
  function step(now) {
    if (!running) return;
    const dt = Math.min(.05, (now - last) / 1000); last = now;
    if (!forced) { P += (target - P) * (1 - Math.exp(-dt * 9)); if (Math.abs(target - P) < 1e-4) P = target; }
    if (++flTick % 90 === 1) readFlBg();
    stepSim(dt); apply(P); render();
    // adaptive quality: drop bloom if avg frame > 22ms across 2s
    if (!lockQ) { acc += dt * 1000; accN++; accT += dt; if (accT >= 2) {
      if (acc / accN > 22) { if (bloomOn) { bloomOn = false; root.dataset.quality = 'low'; } else if (mobile && !dprLow) { dprLow = true; root.dataset.quality = 'low'; resize(); } }   // stage 2 on phones: DPR 1.25 -> 1
      acc = accN = accT = 0; } }
  }
  const start = () => { if (running) return; running = true; last = performance.now(); };
  const stop = () => { running = false; };
  const lostCbs = [];
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); stop(); api.lost = true; lostCbs.forEach((f) => f()); });
  addEventListener('pagehide', () => { stop(); try { composer.dispose(); renderer.dispose(); } catch (e) { /* noop */ } });

  const api = {
    lost: false, start, stop, step, loadAssets, dockRect, get assetsReady() { return assetsReady; }, resize: () => { resize(); apply(P); render(); },
    onLost: (f) => lostCbs.push(f), get running() { return running; },
    setTarget: (p) => { target = cl2(p); },
    settle: () => { P = target; },
    /* continue the haze from the hero's frozen last frame so the two fogs are the same picture */
    syncFog: (heroTime) => { fogOff = heroTime; fogRef = performance.now() / 1000; },
    renderNow: () => { stepSim(0); apply(P); render(); },
    get quality() { return { bloomOn }; },
  };
  // test/debug hook
  window.__ritual = {
    force(p, warm = 3.5) { forced = true; target = P = p; for (let t = 0; t < warm; t += 1 / 30) { stepSim(1 / 30); apply(P); } apply(P); render(); },
    release() { forced = false; },
    get quality() { return { bloomOn }; },
    bubbles: () => bubbles.s.filter((p) => p.life > 0).map((p) => ({ x: p.x, y: -p.y, sz: p.sz, pop: p.pop })),
  };
  target = P = 0;
  apply(P); render();     // compile + warm; the canvas is hidden behind the hero until the handoff
  return api;
}
