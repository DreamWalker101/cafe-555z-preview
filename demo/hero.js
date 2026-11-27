/* 555'z Cafe · Hero B "Charminar Portal" v2 — three.js (no build step)
   Layers (world units = svg units, y up, ground at y=0):
   back gallery z-150 · inner ring z-28 · facade z0 · pearl toran z+14 · minarets z+70
   smoke planes z-35/-90/-150 + backdrop z-200, clipped by the facade's own arch hole (depth), plus a soft mask. */
import { isLand, isSmall } from './env.js';
const gsap = window.gsap;
const $ = (s, r = document) => r.querySelector(s);
const root = document.documentElement;
const reduced = root.classList.contains('rm');
const coarse = matchMedia('(hover: none)').matches;
const params = new URLSearchParams(location.search);
const pin = $('#pin'), frame = $('#frame'), portal = $('#portal'), canvas = $('#glh'), wordmark = $('#wordmark');

/* ------------------------------------------------------------------ layout (svg units -> px) */
const G = 900, OPEN = { x1: 300, x2: 700, ys: 720, rise: 250 };
const FOV = 30;
const L = { W: 0, H: 0, s: 1, ox: 0, oy: 0, ax: 0, ay: 0, aw: 0, ah: 0, D: 2000, cyw: 400, mobile: false };

function layout() {
  const W = pin.clientWidth, H = pin.clientHeight, land = isLand(), mobile = !land && W < 760;
  // composition spans svg y 100 (finial tip) .. 930 (pearl line). Top pad keeps finials >=40px clear of the nav.
  // landscape phone: the Charminar owns the full height (nav row above, a hair of ground below); CTAs sit to its right
  const topPad = land ? 50 : mobile ? 96 : 106, botPad = land ? 14 : mobile ? 128 : (H < 780 ? 126 : 136);
  const availH = Math.max(200, H - topPad - botPad);
  // mobile: fit the whole silhouette (finials + minaret cornices, svg x 202..798) inside >=12px side margins
  const s = Math.min(availH / 830, mobile ? (W - 26) / 598 : (W - 40) / 600);
  const ox = W / 2 - 500 * s, oy = topPad + (availH - 830 * s) / 2 - 100 * s;
  const top = OPEN.ys - OPEN.rise;
  Object.assign(L, { W, H, s, ox, oy, mobile: land || mobile, land, ax: ox + OPEN.x1 * s, ay: oy + top * s, aw: (OPEN.x2 - OPEN.x1) * s, ah: (G - top) * s });
  L.D = (H / s) / 2 / Math.tan(FOV * Math.PI / 360);
  L.cyw = G - (H / 2 - oy) / s;
  for (const [k, v] of [['--ax', L.ax], ['--ay', L.ay], ['--aw', L.aw], ['--ah', L.ah]]) pin.style.setProperty(k, v + 'px');
  frame.setAttribute('viewBox', [-ox / s, -oy / s, W / s, H / s].join(' '));
  frame.setAttribute('preserveAspectRatio', 'none');
}
layout();

/* ------------------------------------------------------------------ shared state */
const S = { reveal: 0, smoke: 0, pearl: 0, fly: 0, fog: 0, op: 1, sheen: 0, ready: false };
const ptr = { nx: 0, ny: 0, sx: 0, sy: 0, cx: innerWidth / 2, cy: innerHeight / 2, moved: false, auto: coarse, last: 0 };
addEventListener('pointermove', (e) => {
  if (e.pointerType === 'touch') return;
  ptr.nx = e.clientX / innerWidth * 2 - 1; ptr.ny = -(e.clientY / innerHeight * 2 - 1);
  ptr.cx = e.clientX; ptr.cy = e.clientY; ptr.moved = true; ptr.auto = false; ptr.last = performance.now();
}, { passive: true });

let gl = null;      // set when the WebGL scene is alive
let intro = null;

/* ------------------------------------------------------------------ WebGL scene */
async function initGL() {
  if (params.has('nogl')) throw new Error('nogl');
  const THREE = await import('three');
  const [{ EffectComposer }, { RenderPass }, { UnrealBloomPass }, { OutputPass }, { ShaderPass }, { SVGLoader }, { RoomEnvironment }, { mergeGeometries }] = await Promise.all([
    import('three/addons/postprocessing/EffectComposer.js'), import('three/addons/postprocessing/RenderPass.js'),
    import('three/addons/postprocessing/UnrealBloomPass.js'), import('three/addons/postprocessing/OutputPass.js'),
    import('three/addons/postprocessing/ShaderPass.js'), import('three/addons/loaders/SVGLoader.js'),
    import('three/addons/environments/RoomEnvironment.js'), import('three/addons/utils/BufferGeometryUtils.js'),
  ]);
  const { Vector2, Vector3, Color } = THREE;
  const mobile = () => L.mobile;
  let dprStep = 0;                                  // adaptive stage 3: 1.25 -> 1.0 on phones
  const dprCap = () => Math.min(window.devicePixelRatio || 1, mobile() ? (dprStep ? 1 : 1.25) : 1.5);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false, preserveDrawingBuffer: params.has('pdb') });
  if (!renderer.capabilities.isWebGL2) throw new Error('webgl2 required');
  renderer.setPixelRatio(dprCap()); renderer.setSize(L.W, L.H, false);
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.0;
  renderer.setClearColor(0x0f0d12, 1);

  const col = (n, d) => new Color(getComputedStyle(root).getPropertyValue(n).trim() || d);
  const C = {
    bg: col('--bg', '#0F0D12'), surf: col('--surface', '#1A151C'), surf2: col('--surface-2', '#241C26'),
    text: col('--text', '#F4EBDD'), muted: col('--text-muted', '#B7A994'), gold: col('--accent', '#D4AF6A'),
    burg: col('--accent-deep', '#7A1F36'), ember: col('--ember', '#E8742C'),
  };
  const goldDeep = C.gold.clone().multiplyScalar(.7);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, L.W / L.H, 40, 7000);

  /* ---- environment + lights for the pearls */
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envRT.texture; scene.environmentIntensity = .85;
  pmrem.dispose();
  const key = new THREE.DirectionalLight(0xffe2b0, .75); key.position.set(-300, 700, 900); scene.add(key);
  const rim = new THREE.DirectionalLight(0xf4ebdd, .3); rim.position.set(500, 200, 600); scene.add(rim);

  /* ---- layer groups (scaled about the camera centre so everything registers at rest) */
  const layers = {};
  const mkLayer = (name, dz) => { const g = new THREE.Group(); g.name = name; layers[name] = { g, dz }; scene.add(g); return g; };
  const gBack = mkLayer('back', -150), gInner = mkLayer('inner', -28), gBody = mkLayer('body', 0), gTor = mkLayer('toran', 14),
    gMinL = mkLayer('minL', 70), gMinR = mkLayer('minR', 70);
  const smokeLayers = [];
  function placeLayers() {
    for (const { g, dz } of Object.values(layers).concat(smokeLayers)) {
      const k = (L.D - dz) / L.D;
      g.scale.set(k, k, 1); g.position.set(0, L.cyw * (1 - k), dz);
    }
  }

  /* ---- shared uniforms */
  const U = {
    uTime: { value: 0 }, uReveal: { value: 0 }, uSheen: { value: new Vector2(0, 300) }, uSheenAmt: { value: 0 },
    uAmt: { value: 0 }, uOpen: { value: 0 }, uFog: { value: 0 }, uPx: { value: 1000 },
    uTrail: { value: Array.from({ length: 12 }, () => new Vector3(0, 0, 0)) },
  };
  const YMAX = G - 100;

  const NOISE = /* glsl */`
    float sq(float x){return x*x;}
    float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
    float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
      return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
    float fbm(vec2 p){float v=0.,a=.5;mat2 m=mat2(1.6,1.2,-1.2,1.6);for(int i=0;i<4;i++){v+=a*noise(p);p=m*p;a*=.5;}return v;}`;

  /* ---- sky (screen-space gradient, replaces the CSS sky) */
  const skyMat = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false,
    uniforms: { cBg: { value: C.bg }, cS2: { value: C.surf2 }, cBurg: { value: C.burg }, cEmber: { value: C.ember }, uTime: U.uTime, uDim: { value: 1 } },
    vertexShader: `varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,1.,1.);}`,
    fragmentShader: `uniform vec3 cBg,cS2,cBurg,cEmber;uniform float uTime,uDim;varying vec2 vUv;${NOISE}
      void main(){
        float y=1.-vUv.y; float asp=1.;
        vec3 c=mix(cBg*.5,cBg,smoothstep(0.,.55,y));
        c=mix(c,cS2*.85+cBg*.15,smoothstep(.55,1.,y)*.8);
        float g=exp(-sq((vUv.x-.5)/.5)-sq((y-.84)/.3));
        c+=cBurg*.23*g*uDim;
        c+=cEmber*.035*uDim*exp(-sq((vUv.x-.5)/.28)-sq((y-1.02)/.14));
        c+=(noise(vUv*vec2(6.,3.)+uTime*.01)-.5)*.012;
        gl_FragColor=vec4(c,1.);
      }`,
  });
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), skyMat); sky.frustumCulled = false; sky.renderOrder = -100; scene.add(sky);

  /* ---- gold line meshes from the inline SVG (SVGLoader + pointsToStroke) */
  const WIDTH = { ln: 1.9, thin: 1.1, faint: .9 }, ALPHA = { ln: 1, thin: .72, faint: .42 };
  const lineMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { ...U, uGold: { value: C.gold }, uDeep: { value: goldDeep }, uHot: { value: new Color('#ffe6ae') }, uYmax: { value: YMAX }, uOpacity: { value: 1 } },
    vertexShader: `attribute float aAlpha;attribute float aGround;varying vec3 vP;varying float vA;varying float vG;
      void main(){vP=position;vA=aAlpha;vG=aGround;gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.);}`,
    fragmentShader: `uniform float uReveal,uSheenAmt,uYmax,uOpacity,uTime;uniform vec2 uSheen;uniform vec3 uGold,uDeep,uHot;
      varying vec3 vP;varying float vA;varying float vG;${NOISE}
      void main(){
        float y=vP.y;
        float n=(noise(vP.xy*.03)-.5)*80.+(noise(vP.xy*.11+3.)-.5)*14.;
        float front=uReveal*(uYmax+150.)-40.;
        float d=front-(y+n);
        float vis=smoothstep(0.,10.,d);
        float edge=smoothstep(0.,4.,d)*exp(-d/20.)*(1.-smoothstep(0.,1.,max(0.,d-260.)));
        vec3 c=mix(uDeep,uGold,.5+.5*smoothstep(0.,650.,y));
        c=mix(c,uGold*1.05,.0);
        // sheen band following the cursor
        vec2 q=vP.xy-uSheen;
        float along=dot(q,normalize(vec2(1.,.55)));
        float band=exp(-sq(along/46.))*exp(-dot(q,q)/(2.*230.*230.));
        c+=vec3(1.,.88,.62)*band*.8*uSheenAmt;
        c+=uHot*edge*2.1;
        c*=.96+.06*sin(vP.x*.05+vP.y*.04+uTime*.5)*0.;
        float a=vA*max(vis,edge*.9)*uOpacity;
        a*=mix(1.,1.-smoothstep(120.,440.,abs(vP.x)),vG);
        gl_FragColor=vec4(c,a);
      }`,
  });

  const svgLoader = new SVGLoader();
  function strokeMesh(groupId, parent, zOff = .5) {
    const g = $('#' + groupId, frame); const geos = [];
    const parsed = svgLoader.parse(`<svg xmlns="http://www.w3.org/2000/svg">${g.innerHTML}</svg>`);
    for (const sp of parsed.paths) {
      const cl = sp.userData.node.classList;
      const k = cl.contains('faint') ? 'faint' : cl.contains('thin') ? 'thin' : 'ln';
      const ground = cl.contains('ground') ? 1 : 0;
      for (const sub of sp.subPaths) {
        const pts = sub.getPoints(14).map(p => new Vector2(p.x - 500, G - p.y));
        const clean = pts.filter((p, i) => i === 0 || p.distanceToSquared(pts[i - 1]) > 1e-4);
        if (clean.length < 2) continue;
        const geo = SVGLoader.pointsToStroke(clean, { strokeLineJoin: 'round', strokeLineCap: 'butt', strokeMiterLimit: 3, strokeWidth: WIDTH[k] }, 10, .01);
        if (!geo) continue;
        const n = geo.getAttribute('position').count;
        geo.setAttribute('aAlpha', new THREE.BufferAttribute(new Float32Array(n).fill(ALPHA[k]), 1));
        geo.setAttribute('aGround', new THREE.BufferAttribute(new Float32Array(n).fill(ground), 1));
        geos.push(geo);
      }
    }
    const merged = mergeGeometries(geos); geos.forEach(x => x.dispose());
    const m = new THREE.Mesh(merged, lineMat); m.position.z = zOff; m.renderOrder = 10; m.frustumCulled = false; parent.add(m); return m;
  }
  strokeMesh('L-back', gBack); strokeMesh('L-body', gBody); strokeMesh('L-inner', gInner);
  strokeMesh('L-minL', gMinL); strokeMesh('L-minR', gMinR);

  /* ---- fills (opaque once gilded; facade has the arch hole that clips the smoke by depth) */
  const fillMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: true, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2,
    uniforms: { ...U, cTop: { value: C.surf2 }, cMid: { value: C.surf }, cBot: { value: C.bg }, uYmax: { value: YMAX } },
    vertexShader: `varying vec3 vP;void main(){vP=position;gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.);}`,
    fragmentShader: `uniform float uReveal,uYmax;uniform vec3 cTop,cMid,cBot;varying vec3 vP;${NOISE}
      void main(){
        float t=clamp(vP.y/620.,0.,1.);
        vec3 c=t>.45?mix(cMid,cTop,(t-.45)/.55):mix(cBot,cMid,t/.45);
        c+=(noise(vP.xy*.4)-.5)*.012;
        float n=(noise(vP.xy*.03)-.5)*80.+(noise(vP.xy*.11+3.)-.5)*14.;
        float d=uReveal*(uYmax+150.)-40.-(vP.y+n)-30.;
        gl_FragColor=vec4(c,smoothstep(0.,70.,d));
      }`,
  });
  const archPts = (x1, x2, ys, rise, n = 40) => {      // svg-space points of a pointed arch, left spring -> right spring
    const h = (x2 - x1) / 2, R = (rise * rise + h * h) / (2 * h), xm = (x1 + x2) / 2, cl = x1 + R, cr = x2 - R;
    const a0 = Math.PI, a1 = Math.atan2(-rise, xm - cl) + 2 * Math.PI, b0 = Math.atan2(-rise, xm - cr), pts = [];
    for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; pts.push([cl + R * Math.cos(a), ys + R * Math.sin(a)]); }
    for (let i = 1; i <= n; i++) { const a = b0 + (0 - b0) * i / n; pts.push([cr + R * Math.cos(a), ys + R * Math.sin(a)]); }
    return pts;
  };
  const W2 = ([x, y]) => new Vector2(x - 500, G - y);
  const fillMesh = (shape, parent, z, ro = 1) => { const m = new THREE.Mesh(new THREE.ShapeGeometry(shape, 12), fillMat); m.position.z = z; m.renderOrder = ro; m.frustumCulled = false; parent.add(m); return m; };
  {
    const outer = new THREE.Shape([[235, G + 4], [765, G + 4], [765, 424], [235, 424]].map(W2));
    const hole = new THREE.Path([[OPEN.x1, G], [OPEN.x1, OPEN.ys], ...archPts(OPEN.x1, OPEN.x2, OPEN.ys, OPEN.rise), [OPEN.x2, OPEN.ys], [OPEN.x2, G]].map(W2));
    outer.holes.push(hole); fillMesh(outer, gBody, 0);
    fillMesh(new THREE.Shape([[235, 458], [765, 458], [765, 298], [235, 298]].map(W2)), gBack, 0);
    for (const [cx, g] of [[235, gMinL], [765, gMinR]]) fillMesh(new THREE.Shape([[cx - 20, G], [cx + 20, G], [cx + 15, 215], [cx - 15, 215]].map(W2)), g, 0);
  }

  /* ---- smoke: 3 stacked domain-warped planes + dark backdrop, inside the arch */
  const hazeC = C.text.clone().lerp(C.muted, .18), shadeC = C.muted.clone().multiplyScalar(.28).lerp(C.surf2, .5);
  const warmC = new Color('#c98a5c');
  const smokeFrag = `uniform float uTime,uAmt,uOpen,uScale,uSpeed,uDens,uSeed,uMode;uniform vec3 uTrail[12];uniform vec3 uHaze,uShade,uWarm,uDeep;varying vec2 vL;${NOISE}
    void main(){
      vec2 p=vL;
      float mX=1.-smoothstep(214.,246.,abs(p.x));
      float mY=smoothstep(0.,3.,p.y)*(1.-smoothstep(418.,442.,p.y));
      float mask=mix(mX*mY,1.,uOpen);
      if(mask<.004) discard;
      if(uMode>.5){
        float g=clamp(p.y/430.,0.,1.);
        gl_FragColor=vec4(mix(uDeep*1.25,uDeep*.5,g),mask*clamp(uAmt*3.,0.,1.));
        return;
      }
      vec2 disp=vec2(0.);float cl=0.;
      for(int i=0;i<12;i++){vec2 d=(p-uTrail[i].xy)/95.;float f=exp(-dot(d,d))*uTrail[i].z;disp+=(vec2(-d.y,d.x)*56.+d*24.)*f;cl+=f;}
      vec2 q=(p+disp)/uScale+vec2(uSeed,uSeed*.6);
      float t=uTime*uSpeed;q.y-=t*1.1;
      vec2 w=vec2(fbm(q+vec2(0.,t)),fbm(q+vec2(5.2,1.3)-t*.6));
      vec2 r=vec2(fbm(q+3.*w+vec2(1.7,9.2)+.7*t),fbm(q+3.*w+vec2(8.3,2.8)-.6*t));
      float f=fbm(q+3.*r);
      float hy=clamp(p.y/430.,0.,1.);
      float dens=smoothstep(.36,.9,f);
      dens*=mix(1.25,.3,smoothstep(.1,.9,hy));
      dens*=1.-clamp(cl*.4,0.,.45);
      vec3 col=mix(uShade,uHaze,smoothstep(.2,.85,f*.7+r.x*.5));
      col*=.62+.5*f;
      float wg=exp(-p.y/34.)*(.5+.5*r.y);
      col=mix(col,uWarm,clamp(wg*.3,0.,.3));
      col+=uHaze*.1*cl;
      gl_FragColor=vec4(col,clamp(dens*uDens*uAmt,0.,1.)*mask);
    }`;
  const smokeCfg = [
    { z: -200, mode: 1, ro: 4 },
    { z: -150, scale: 320, speed: .045, dens: .42, seed: 3.1, ro: 5 },
    { z: -90, scale: 250, speed: .06, dens: .38, seed: 7.7, ro: 6 },
    { z: -35, scale: 190, speed: .08, dens: .32, seed: 11.3, ro: 7 },
  ];
  const smokeGeo = new THREE.PlaneGeometry(5200, 5200);
  for (const c of smokeCfg) {
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { ...U, uScale: { value: c.scale || 1 }, uSpeed: { value: c.speed || 0 }, uDens: { value: c.dens || 1 }, uSeed: { value: c.seed || 0 }, uMode: { value: c.mode || 0 },
        uHaze: { value: hazeC }, uShade: { value: shadeC }, uWarm: { value: warmC }, uDeep: { value: C.surf.clone().multiplyScalar(.8) } },
      vertexShader: `varying vec2 vL;void main(){vL=position.xy;gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.);}`,
      fragmentShader: smokeFrag,
    });
    const mesh = new THREE.Mesh(smokeGeo, m); mesh.renderOrder = c.ro; mesh.frustumCulled = false;
    const g = new THREE.Group(); g.add(mesh); scene.add(g); smokeLayers.push({ g, dz: c.z });
  }

  /* ---- fog quad: screen-filling haze for the fly-through */
  const fogMat = new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false,
    uniforms: { uFog: U.uFog, uTime: U.uTime, uHaze: { value: hazeC }, uShade: { value: shadeC }, uAsp: { value: 1 } },
    vertexShader: `varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader: `uniform float uFog,uTime,uAsp;uniform vec3 uHaze,uShade;varying vec2 vUv;${NOISE}
      void main(){
        if(uFog<.003) discard;
        vec2 p=(vUv-.5)*vec2(uAsp,1.)*2.2;float t=uTime*.07;
        vec2 w=vec2(fbm(p+vec2(0.,t)),fbm(p+vec2(5.2,1.3)-t));
        float f=fbm(p+2.4*w+t);
        vec3 c=mix(uShade,uHaze,smoothstep(.25,.8,f))*(.55+.45*f);
        gl_FragColor=vec4(c*.82,uFog*(.78+.22*f));
      }`,
  });
  const fog = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), fogMat); fog.frustumCulled = false; fog.renderOrder = 100; scene.add(fog);

  /* ---- pearl toran + pearl ground line (InstancedMesh, MeshPhysicalMaterial) */
  // Lustrous pearls: dark-ish ivory/pink nacre body, no emissive, small env speculars; the diffuse term is shaded
  // toward a fixed view-space key light so the far side falls off to a deep body tone (nothing glows, so nothing blooms).
  const pearlMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, roughness: .3, metalness: 0, clearcoat: .85, clearcoatRoughness: .09,
    sheen: .22, sheenRoughness: .6, sheenColor: new Color('#f0c4cc'),
    iridescence: .35, iridescenceIOR: 1.45, iridescenceThicknessMinimum: 200, iridescenceThicknessMaximum: 420, envMapIntensity: .62,
  });
  const pearlUL = { value: new Vector3(-.42, .62, .66).normalize() };
  pearlMat.onBeforeCompile = (sh) => {
    sh.uniforms.uPL = pearlUL;
    sh.fragmentShader = 'uniform vec3 uPL;\n' + sh.fragmentShader.replace('#include <aomap_fragment>', `#include <aomap_fragment>
      {
        float nl = dot(normalize(normal), uPL);
        float lit = smoothstep(-.55, .75, nl);
        reflectedLight.directDiffuse *= mix(.10, 1., lit);
        reflectedLight.indirectDiffuse *= mix(.07, .70, lit);
        reflectedLight.indirectSpecular *= mix(.3, 1., lit);
        // nacre: faint rose rim, stronger on the shaded limb
        float fr = pow(1. - clamp(dot(normalize(normal), normalize(vViewPosition)), 0., 1.), 2.2);
        reflectedLight.indirectDiffuse += vec3(.20, .11, .13) * fr * mix(.5, 1., 1. - lit) * .55;
      }`);
  };
  const pearls = [];                    // { x,y,r, delay, strand, idx, spring }
  const strands = [];
  {
    const sw = []; const N = 36;
    for (let k = 0; k < N; k++) { const t = k / (N - 1), u = 2 * t - 1; sw.push({ x: 268 + 464 * t, y: 430 + 28 * (1 - u * u), r: 4.5 }); }
    strands.push(sw);
    const pend = (cx, n, drop) => {
      const t = (cx - 268) / 464, u = 2 * t - 1, y0 = 430 + 28 * (1 - u * u), a = [];
      for (let k = 1; k <= n; k++) a.push({ x: cx, y: y0 + k * 9.2, r: k === n && drop ? 6 : 3.5 });
      strands.push(a);
    };
    pend(500, 4, true); pend(382, 3, false); pend(618, 3, false);
    for (const s of strands) s.forEach((p, i) => { p.delay = Math.abs(p.x - 500) / 232 * .35 + (p.y - 430) * .002; });
  }
  const nT = strands.reduce((a, s) => a + s.length, 0);
  const groundPearls = [];
  for (let i = -26; i <= 26; i++) { const big = i === 0; if (!big && Math.abs(i) < 1) continue; const a = 1 - Math.abs(i) / 30; groundPearls.push({ x: 500 + i * 15, y: 920, r: (big ? 4.6 : (i % 5 === 0 ? 2.8 : 1.8)) * (.6 + .4 * a), delay: Math.abs(i) / 26 * .3 }); }
  const total = nT + groundPearls.length;
  const pearlMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 22, 16), pearlMat, total);
  pearlMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); pearlMesh.frustumCulled = false; gTor.add(pearlMesh);
  {   // per-pearl nacre tint: ivory <-> blush pink, slightly varied in depth
    const ivory = new Color('#d9ccb8'), blush = new Color('#dba9b3'), tmp = new Color();
    for (let i = 0; i < total; i++) { const h = (Math.sin(i * 12.9898) * 43758.5453) % 1, t = Math.abs(h); tmp.copy(ivory).lerp(blush, .25 + .6 * t).multiplyScalar(.82 + .22 * Math.abs(Math.sin(i * 7.3))); pearlMesh.setColorAt(i, tmp); }
    pearlMesh.instanceColor.needsUpdate = true;
  }
  const spring = [];    // per toran pearl: rest (wx,wy), d(x,y,z), v(x,y,z), neighbours
  {
    let idx = 0;
    for (const s of strands) s.forEach((p, i) => {
      spring.push({ rx: p.x - 500, ry: G - p.y, r: p.r, delay: p.delay, dx: 0, dy: 0, dz: 0, vx: 0, vy: 0, vz: 0, a: idx - 1 < 0 || i === 0 ? -1 : idx - 1, b: i === s.length - 1 ? -1 : idx + 1, pend: s !== strands[0], i });
      idx++;
    });
  }
  const cursor = { wx: 0, wy: 400, vx: 0, vy: 0, has: false };
  const mtx = new THREE.Matrix4(), pos = new Vector3(), scl = new Vector3(), qI = new THREE.Quaternion();
  const easeBack = (t) => { const c1 = 1.5, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
  function stepPearls(dt, time) {
    const k = 34, c = 2.9, kn = 22;
    for (let i = 0; i < spring.length; i++) {
      const p = spring[i];
      // cursor impulse when sweeping fast nearby
      if (cursor.has) {
        const dx = p.rx - cursor.wx, dy = p.ry - cursor.wy, f = Math.exp(-(dx * dx + dy * dy) / (2 * 120 * 120)), sp = Math.hypot(cursor.vx, cursor.vy);
        if (sp > 60) { const m = Math.min(sp, 1800) * f * dt; p.vx += cursor.vx / sp * m * .16; p.vy += cursor.vy / sp * m * .09; p.vz += m * .06; }
      }
      const na = p.a >= 0 ? spring[p.a] : null, nb = p.b >= 0 ? spring[p.b] : null;
      let ax = -k * p.dx - c * p.vx, ay = -k * p.dy - c * p.vy, az = -k * p.dz - c * p.vz;
      if (na && nb) { ax += kn * ((na.dx + nb.dx) / 2 - p.dx); ay += kn * ((na.dy + nb.dy) / 2 - p.dy); az += kn * ((na.dz + nb.dz) / 2 - p.dz); }
      else if (na || nb) { const q = na || nb; ax += kn * (q.dx - p.dx); ay += kn * (q.dy - p.dy); az += kn * (q.dz - p.dz); }
      if (!p.pend && (i === 0 || i === 35)) { ax = ay = az = 0; p.vx = p.vy = p.vz = 0; }   // swag is pinned at both ends
      p.vx += ax * dt; p.vy += ay * dt; p.vz += az * dt;
      p.dx += p.vx * dt; p.dy += p.vy * dt; p.dz += p.vz * dt;
      p.dx = Math.max(-26, Math.min(26, p.dx)); p.dy = Math.max(-18, Math.min(18, p.dy)); p.dz = Math.max(-20, Math.min(30, p.dz));
    }
    writePearls(time);
  }
  function writePearls(time) {
    for (let i = 0; i < spring.length; i++) {
      const p = spring[i], a = Math.max(0, Math.min(1, S.pearl * 1.5 - p.delay * 1.4)), sc = p.r * (a >= 1 ? 1 : easeBack(a)) * (a <= 0 ? 0 : 1);
      const idle = Math.sin(time * 1.1 + p.rx * .03) * (p.pend ? 1.1 : .5);
      pos.set(p.rx + p.dx + idle * .6, p.ry + p.dy - (a < 1 ? (1 - a) * 18 : 0), p.dz); scl.set(sc, sc, sc);
      mtx.compose(pos, qI, scl); pearlMesh.setMatrixAt(i, mtx);
    }
    for (let j = 0; j < groundPearls.length; j++) {
      const p = groundPearls[j], a = Math.max(0, Math.min(1, S.pearl * 1.5 - p.delay * 1.4)), sc = p.r * easeBack(a) * (a <= 0 ? 0 : 1);
      pos.set(p.x - 500, G - p.y, 20); scl.set(sc, sc, sc); mtx.compose(pos, qI, scl); pearlMesh.setMatrixAt(nT + j, mtx);
    }
    pearlMesh.instanceMatrix.needsUpdate = true;
  }

  /* ---- depth particles: gold + pearl dust motes, soft bokeh */
  const pCount = () => mobile() ? 110 : 360;
  const partMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: U.uTime, uPx: U.uPx, uAmt: U.uAmt, uFade: { value: 1 }, uGold: { value: new Color('#ffcf85') }, uPearl: { value: new Color('#ffe6c4') }, uWarm: { value: new Color('#e9b25a') } },
    vertexShader: `attribute vec4 aA;attribute float aSpan;uniform float uTime,uPx;varying float vAlpha;varying float vBlur;varying float vKind;
      void main(){
        float ph=fract(aA.x+uTime*aA.y);
        vec3 p=position;p.y+=ph*aSpan;p.x+=sin(uTime*.35+aA.x*40.)*7.;p.z+=cos(uTime*.27+aA.x*30.)*14.;
        vec4 mv=modelViewMatrix*vec4(p,1.);float dist=max(-mv.z,1.);
        float blur=clamp(abs(p.z-0.)/420.,0.,1.);
        gl_PointSize=clamp(aA.z*(1.+blur*1.5)*uPx/dist,1.5,42.);
        vAlpha=smoothstep(0.,.14,ph)*smoothstep(1.,.86,ph)*(1.-.5*blur)*(1.-.4*smoothstep(.3,1.,blur));vBlur=blur;vKind=aA.w;
        gl_Position=projectionMatrix*mv;}`,
    fragmentShader: `uniform vec3 uGold,uPearl,uWarm;uniform float uAmt,uFade;varying float vAlpha;varying float vBlur;varying float vKind;
      void main(){
        vec2 c=gl_PointCoord-.5;float r=length(c)*2.;if(r>1.)discard;
        float soft=pow(1.-r,2.)*1.5;float disk=smoothstep(1.,.78,r)*(.45+.35*smoothstep(.5,1.,r));
        float a=mix(soft,disk,smoothstep(.12,.75,vBlur));
        vec3 col=vKind<.62?uGold:uPearl;
        col=mix(col,uWarm,smoothstep(.15,.8,vBlur));        // out-of-focus discs read warm gold, never grey
        gl_FragColor=vec4(col,a*vAlpha*.46*uAmt*uFade);}`,
  });
  let particles = null, pGeo = null;
  function buildParticles() {
    if (particles) { scene.remove(particles); pGeo.dispose(); }
    const n = pCount(); let sd = 555; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
    const posA = new Float32Array(n * 3), aA = new Float32Array(n * 4), span = new Float32Array(n);
    const th = Math.tan(FOV * Math.PI / 360), asp = L.W / L.H;
    for (let i = 0; i < n; i++) {
      const z = -260 + rnd() * 720, hh = (L.D - z) * th * 1.15, hw = hh * asp * 1.1;
      posA.set([(rnd() * 2 - 1) * hw, L.cyw - hh, z], i * 3);
      const far = z < -60 || z > 300, big = rnd() < .05;
      aA.set([rnd(), .004 + rnd() * .012, (big ? 2.2 + rnd() * 1.8 : .55 + rnd() * .95) * (far ? 1.15 : 1), rnd()], i * 4);
      span[i] = hh * 2;
    }
    pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(posA, 3)); pGeo.setAttribute('aA', new THREE.BufferAttribute(aA, 4)); pGeo.setAttribute('aSpan', new THREE.BufferAttribute(span, 1));
    particles = new THREE.Points(pGeo, partMat); particles.frustumCulled = false; particles.renderOrder = 30; scene.add(particles);
    pGeo.setDrawRange(0, qual.halfParticles ? Math.floor(n / 2) : n);
  }

  /* ---- post: MSAA composer, high-threshold bloom, tone map, grain + vignette */
  const qual = { bloom: true, halfParticles: false };
  const rt = new THREE.WebGLRenderTarget(L.W, L.H, { type: THREE.HalfFloatType, samples: mobile() ? 2 : 4 });
  const composer = new EffectComposer(renderer, rt);
  composer.setPixelRatio(dprCap()); composer.setSize(L.W, L.H);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new Vector2(L.W, L.H), .42, .6, .82); composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const finish = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uRes: { value: new Vector2(L.W, L.H) }, uGrain: { value: .034 }, uVig: { value: .62 } },
    vertexShader: `varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `uniform sampler2D tDiffuse;uniform float uTime,uGrain,uVig;uniform vec2 uRes;varying vec2 vUv;
      float h(vec2 p){p=fract(p*vec2(443.897,441.423));p+=dot(p,p.yx+19.19);return fract((p.x+p.y)*p.x);}
      void main(){
        vec4 c=texture2D(tDiffuse,vUv);
        float g=h(vUv*uRes+fract(uTime*7.13)*vec2(91.,57.))-.5;
        float lum=dot(c.rgb,vec3(.3,.5,.2));
        c.rgb+=g*uGrain*(.55+.9*sqrt(lum));
        vec2 v=vUv-.5;v.x*=uRes.x/uRes.y*.75;
        c.rgb*=1.-smoothstep(.18,.95,dot(v,v)*uVig*3.2)*.8;
        gl_FragColor=c;}`,
  });
  composer.addPass(finish);
  if (mobile()) { bloom.enabled = false; qual.bloom = false; }      // phones start without bloom (adaptive floor)
  if (params.has('nobloom')) bloom.enabled = false; if (params.has('nofin')) finish.enabled = false;

  /* ---- resize */
  function resize() {
    renderer.setPixelRatio(dprCap()); renderer.setSize(L.W, L.H, false);
    composer.setPixelRatio(dprCap()); composer.setSize(L.W, L.H);
    bloom.resolution.set(L.W, L.H); finish.uniforms.uRes.value.set(L.W, L.H);
    camera.aspect = L.W / L.H; camera.updateProjectionMatrix(); fogMat.uniforms.uAsp.value = L.W / L.H;
    U.uPx.value = L.H * dprCap() / Math.tan(FOV * Math.PI / 360);
    placeLayers(); buildParticles();
  }
  resize();

  /* ---- camera */
  const ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const ZEND = -300, rad = Math.PI / 180;
  const tgt = new Vector3(), off = new Vector3();
  function updateCamera() {
    const u = S.fly;
    const camZ = L.D - (L.D - ZEND) * Math.pow(u, 1.15);
    const camY = L.cyw + (190 - L.cyw) * ss(.08, .86, u);
    const amp = 1 - ss(.12, .7, u);
    const yaw = ptr.sx * 3.2 * rad * amp, pitch = -ptr.sy * 2.0 * rad * amp;
    const Ld = Math.max(camZ + 60, 420);
    tgt.set(0, camY + Math.tan(10 * rad) * Ld * ss(.84, .98, u), camZ - Ld);
    off.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(Ld);
    camera.position.copy(tgt).add(off); camera.lookAt(tgt);
    U.uOpen.value = ss(.76, .9, u); skyMat.uniforms.uDim.value = 1 - .85 * ss(.55, .85, u);
    camera.updateMatrixWorld();
  }

  /* ---- cursor -> world (z=0) */
  const ray = new THREE.Raycaster(), plane = new THREE.Plane(new Vector3(0, 0, 1), 0), hit = new Vector3(), ndc = new Vector2();
  const trailT = new Float32Array(12);     // birth times
  let tIdx = 0, lastPush = 0, prevWX = 0, prevWY = 0;

  /* ---- render loop */
  let running = false, visible = true, last = 0, raf = 0;
  const stats = { n: 0, sum: 0, t0: 0, stage: 0, fps: 0, win: [] };
  function frameOnce(now, dt, skip) {
    const t = reduced ? 14 : now / 1000;
    // pointer smoothing (auto drift on touch / before first move)
    if (ptr.auto || (!ptr.moved && !reduced)) {
      const a = now / 1000; ptr.nx = .55 * Math.sin(a * .37) + .12 * Math.sin(a * 1.1); ptr.ny = .38 * Math.sin(a * .29 + 1.3) + .08;
      ptr.cx = (ptr.nx * .5 + .5) * innerWidth; ptr.cy = (-(ptr.ny) * .5 + .5) * innerHeight;
    }
    if (reduced) { ptr.nx = ptr.ny = 0; }
    const k = 1 - Math.pow(.002, dt);      // frame-rate independent ease
    ptr.sx += (ptr.nx - ptr.sx) * k; ptr.sy += (ptr.ny - ptr.sy) * k;
    updateCamera();
    // cursor in world coordinates (use the raw ndc, but through the smoothed camera)
    ndc.set(ptr.sx, ptr.sy); ray.setFromCamera(ndc, camera);
    if (ray.ray.intersectPlane(plane, hit)) {
      const ix = hit.x, iy = hit.y;
      cursor.vx = (ix - cursor.wx) / Math.max(dt, .004); cursor.vy = (iy - cursor.wy) / Math.max(dt, .004);
      cursor.vx = Math.max(-2500, Math.min(2500, cursor.vx)); cursor.vy = Math.max(-2500, Math.min(2500, cursor.vy));
      cursor.wx = ix; cursor.wy = iy; cursor.has = !reduced;
      U.uSheen.value.set(ix, iy);
      const sp = Math.hypot(cursor.vx, cursor.vy);
      if (sp > 40 && now - lastPush > 30 && !reduced) {
        lastPush = now; trailT[tIdx % 12] = now;
        U.uTrail.value[tIdx % 12].set(ix, iy, Math.min(1, .35 + sp / 900)); tIdx++;
      }
    }
    for (let i = 0; i < 12; i++) { const v = U.uTrail.value[i]; v.z *= Math.pow(.5, dt / .8); if (v.z < .02) v.z = 0; }
    key.position.set(-300 + ptr.sx * 500, 700 + ptr.sy * 250, 900);
    U.uTime.value = t; U.uReveal.value = S.reveal; U.uAmt.value = S.smoke; U.uFog.value = S.fog; U.uSheenAmt.value = S.sheen;
    finish.uniforms.uTime.value = t;
    if (reduced) writePearls(t); else stepPearls(Math.min(dt, .033), t);
    // wordmark light sweep (CSS var)
    const wr = wordmark.getBoundingClientRect();
    wordmark.style.setProperty('--mx', (ptr.cx - wr.left).toFixed(1) + 'px'); wordmark.style.setProperty('--my', (ptr.cy - wr.top).toFixed(1) + 'px');
    wordmark.style.setProperty('--ms', (S.sheen * (ptr.moved || ptr.auto ? 1 : .7)).toFixed(2));
    if (skip) return;
    if (params.has('raw')) renderer.render(scene, camera); else composer.render(dt);
  }
  // driven by the page's single gsap ticker (main.js); no private rAF loop
  function step(now) {
    if (!running) return;
    const dt = Math.min(.1, Math.max(.001, (now - last) / 1000)); last = now;
    frameOnce(now, dt);
    // adaptive quality: >22ms avg over 2s -> drop bloom, then halve particles
    if (!params.has('noadapt') && S.ready) {
      stats.n++; stats.sum += dt * 1000; if (!stats.t0) stats.t0 = now;
      if (now - stats.t0 > 2000) {
        const avg = stats.sum / stats.n; stats.fps = 1000 / avg;
        if (avg > 22) {
          if (stats.stage === 0) { bloom.enabled = false; qual.bloom = false; stats.stage = 1; }
          else if (stats.stage === 1) { qual.halfParticles = true; pGeo.setDrawRange(0, Math.floor(pCount() / 2)); stats.stage = 2; }
          else if (stats.stage === 2 && mobile() && !dprStep) { dprStep = 1; resize(); stats.stage = 3; }
        }
        stats.n = 0; stats.sum = 0; stats.t0 = now;
      }
    }
  }
  const start = () => { if (running || reduced) return; running = true; last = performance.now(); };
  const stop = () => { running = false; };
  const renderStill = () => { U.uTime.value = 14; frameOnce(performance.now(), .016); };

  /* context loss -> fall back to the SVG */
  const lostCbs = [];
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); stop(); gl.lost = true; root.classList.remove('gl-on'); root.classList.add('gl-failed'); lostCbs.forEach(f => f()); });

  function dispose() {
    stop();
    scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m.dispose()); });
    envRT.dispose(); composer.dispose(); rt.dispose(); renderer.dispose();
  }
  addEventListener('pagehide', dispose);

  gl = { start, stop, step, resize, renderStill, dispose, stats, qual, bloom, renderer, scene, camera, frameOnce, time: () => U.uTime.value, lost: false, onLost: (f) => lostCbs.push(f), get running() { return running; } };
  frameOnce(performance.now(), .016);     // warm up (compile) before revealing the canvas
  return gl;
}

/* ------------------------------------------------------------------ public API */
export async function createHero() {
  let ok = false;
  try { await initGL(); ok = true; } catch (err) { console.warn('WebGL scene unavailable, using the SVG fallback:', err.message || err); }
  root.classList.add(ok ? 'gl-on' : 'gl-failed');
  const api = { S, L, ptr, ok, gl, layout, reduced, wordmark, get intro() { return intro; } };
  window.__hero = api;
  return api;
}

/* load intro (wordmark + gilding), played once fonts are ready */
export function buildIntro(ok) {
  const nav = $('#nav');
  gsap.set([wordmark, $('#sub'), $('#script')], { opacity: .16 });   // visible (dim) on the first frame: LCP candidate
  gsap.set([$('#ui'), nav], { opacity: 0 });
  if (!ok) gsap.set(frame, { opacity: 0 });
  intro = gsap.timeline({ paused: true, defaults: { ease: 'power2.out' } });
  if (ok) {
    intro.to(S, { reveal: 1, duration: 2.2, ease: 'power1.inOut' }, 0)
      .to(S, { smoke: 1, duration: 1.6, ease: 'power1.inOut' }, .9)
      .to(S, { pearl: 1, duration: 1.7, ease: 'power1.out' }, 1.35)
      .to(S, { sheen: 1, duration: 1.4, ease: 'power1.inOut' }, 2.0);
  } else {
    intro.to(frame, { opacity: 1, duration: 1.1, ease: 'power1.inOut' }, 0);
  }
  intro
    .fromTo(wordmark, { opacity: .16, filter: 'blur(14px) drop-shadow(0 .03em .06em rgba(0,0,0,.65))', scale: .94, letterSpacing: '.08em' }, { opacity: 1, filter: 'blur(0px) drop-shadow(0 .03em .06em rgba(0,0,0,.65))', scale: 1, letterSpacing: '-.02em', duration: 1.1 }, .1)
    .fromTo('#sub', { opacity: .16, y: 8 }, { opacity: .92, y: 0, duration: .7 }, .45)
    .fromTo('#script', { opacity: .16, y: 8 }, { opacity: 1, y: 0, duration: .7 }, .6)
    .fromTo('#ui', { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: .7 }, .75)
    .to(nav, { opacity: 1, duration: .8 }, .7);
  return intro;
}

/* reduced motion: one composed, static frame */
export function bootReduced(ok) {
  $('#nav').style.opacity = 1;
  if (ok) { S.reveal = 1; S.smoke = 1; S.pearl = 1; S.sheen = .5; gl.renderStill(); }
  addEventListener('resize', () => { layout(); if (ok) { gl.resize(); gl.renderStill(); } });
}
