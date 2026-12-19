// Krillion — pixel-art ocean renderer.
// Sky, sea life and rock are drawn into a low-resolution canvas and scaled up with nearest-neighbour; the boat,
// water line, shrimp and bubbles are then drawn over it at full resolution, in CSS pixels.
// World coordinates are in meters below the surface (negative = sky).
(function () {
  'use strict';

  // ---------- helpers ----------
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  function hash(n) { // deterministic 0..1
    n = (n | 0) * 374761393 + 668265263; n = (n ^ (n >>> 13)) * 1274126177; n = n ^ (n >>> 16);
    return ((n >>> 0) % 100000) / 100000;
  }
  function hex(h) { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
  const rgb = (c, a) => a === undefined ? `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})` : `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
  const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

  // ---------- zones ----------
  const WATER = [
    [0, '#10141f'], [200, '#0e111c'], [1000, '#0d101b'], [4000, '#0a0d17'], [7200, '#06080f'],
  ].map(([m, h]) => [m, hex(h)]);
  function waterColor(m) {
    if (m <= WATER[0][0]) return WATER[0][1];
    for (let i = 1; i < WATER.length; i++) {
      if (m <= WATER[i][0]) { const [m0, c0] = WATER[i - 1], [m1, c1] = WATER[i]; return mix(c0, c1, (m - m0) / (m1 - m0)); }
    }
    return WATER[WATER.length - 1][1];
  }
  const ZONES = [
    { name: 'Sunlight Zone', from: 0, to: 200 },
    { name: 'Twilight Zone', from: 200, to: 1000 },
    { name: 'Midnight Zone', from: 1000, to: 4000 },
    { name: 'Abyssal Zone', from: 4000, to: 6000 },
    { name: 'Trench Zone', from: 6000, to: 99999 },
  ];
  const zoneIndex = m => m < 200 ? 0 : m < 1000 ? 1 : m < 4000 ? 2 : m < 6000 ? 3 : 4;
  // The shrimp's 0 m sits OFF meters below the drawn surface so the dive screen starts underwater.
  let OFF = 275; const dz = m => m - OFF;

  // ---------- sprites ----------
  // Each sprite: rows of chars, palette maps char -> color. '.' is transparent.
  const SPR = {
    fish: { p: { a: '#8a4b14', b: '#ffc94a', c: '#fff1b8', d: '#f08a24', k: '#1a1206' }, r: [
      '.....aaa.....',
      '...aabbbaa..a',
      '..abkbbbbbaaa',
      '.abbbbbbdbbda',
      '.accccbbdbbda',
      '..acccbbbaaaa',
      '...aaaaaa...a',
    ] },
    silhouette: { p: { s: 'S' }, r: [
      '....ss.....',
      's..ssssss..',
      'ssssssssss.',
      'sssssssssss',
      'ssssssssss.',
      's..ssssss..',
      '....ss.....',
    ] },
    minifish: { p: { s: 'S' }, r: [
      '.sss..s',
      'sssssss',
      '.sss..s',
    ] },
    whale: { p: { s: 'S' }, r: [
      '.........ssssssss.........',
      '......ssssssssssssss......',
      '...ssssssssssssssssssss...',
      'ss.sssssssssssssssssssss..',
      'sssssssssssssssssssssssss.',
      'ss..ssssssssssssssssssssss',
      '......ssssssssssssssss....',
      '...........ss.....s.......',
    ] },
    hatchet: { p: { a: '#b8c7d9', b: '#7f93ab', g: '#7ff3ff' }, r: [
      '.aaa..',
      'baaaa.',
      'bagaa.',
      '.aaab.',
      '..ab..',
    ] },
    squid: { p: { r: '#e6554e', R: '#ff8a78', d: '#8f2a2a', k: '#2a0a0c' }, r: [
      '....r....',
      '...rRr...',
      '..rRRrr..',
      '..rRRrr..',
      '..rRrrd..',
      '..rrrrd..',
      '..rkrkd..',
      '...rrd...',
      '..r.r.r..',
      '.r..r..r.',
      '.r.r.r.r.',
      'r..r.r..r',
      'r.r...r.r',
    ] },
    jelly: { p: { a: '#ff8fd1', b: '#ffd6f0', c: '#c05aa0', d: '#e070b8', w: '#ffffff' }, r: [
      '..bbbb..',
      '.bwaaab.',
      'bwaaaadb',
      'baaaaadb',
      'dddddddd',
      'c.c.c.c.',
      '.c.c.c.c',
      'c.c.c.c.',
      '.c...c..',
    ] },
    jelly2: { p: { a: '#7ff3ff', b: '#d7fbff', c: '#3bb6c9' }, r: [
      '.bbbb.',
      'baaaab',
      'aaaaaa',
      'c.cc.c',
      'c.c..c',
      '.c.c..',
    ] },
    eel: { p: { a: '#3c2f4f', b: '#5a4775', g: '#ff6ad5' }, r: [
      'aaaa..........',
      'abbaa.........',
      'aaaabbaaa.....',
      '..aaaaabbaaaag',
    ] },
    vamp: { p: { a: '#6b1f2f', b: '#952b42', e: '#7ff3ff' }, r: [
      '..aaaa..',
      '.abbbba.',
      '.abeeba.',
      'aabbbbaa',
      'a.a..a.a',
      'a..aa..a',
    ] },
    worm: { p: { w: '#e9e2d0', r: '#e8463c' }, r: [
      'rr',
      'rr',
      'w.',
      'w.',
      '.w',
      '.w',
      'w.',
      'w.',
    ] },
    coral: { p: { r: '#e6554e', R: '#ff8a78', d: '#a3302f' }, r: [
      'R...R...r',
      'R..r.R..r',
      '.R.r.R.r.',
      '.R..r..r.',
      '..R.r.r..',
      '..Rrrrd..',
      '...Rrd...',
      '....r....',
      '....d....',
      '..Rrrrd..',
    ] },
    octo: { p: { p: '#ff7f9e', P: '#ffb3c6', w: '#ffffff', k: '#2a0a14', d: '#c2506e' }, r: [
      '..pppp..',
      '.pPPppp.',
      'pPpppppp',
      'pwkppwkp',
      'pppppppd',
      '.p.pp.d.',
      'p.p..p.d',
      '.p....p.',
    ] },
    plankton: { p: { a: '#7fe9ff', b: '#3bb6c9' }, r: [
      '...aa...',
      '..a..a..',
      '...aa...',
      '.aa..aa.',
      'a..aa..a',
      '.aa..aa.',
    ] },
    turtle: { p: { a: '#6aa84f', b: '#3d7a32', c: '#a7d18a', k: '#111' }, r: [
      '..c........c..',
      '.cc.aaaaa..cc.',
      '...abababa.ckc',
      '..ababababacccc',
      '...abababa....',
      '.cc.aaaaa..cc.',
      '..c........c..',
    ] },
  };
  // the five rarity icons and the shrimp, traced from the mockups (js/art.js)
  const ART = { bubbles: window.ART.bubbles, fish2: window.ART.fish, squidIcon: window.ART.squid, angler: window.ART.angler, shrimpIcon: window.ART.shrimpIcon, shrimp: window.ART.shrimp,
    squidBig: window.ART.squidBig, anglerBig: window.ART.anglerBig, puffer: window.ART.puffer, fishBig: window.ART.fishBig, bubblesBig: window.ART.bubblesBig };
  function artSprite({ w, h, d }) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const px = c.getContext('2d').createImageData(w, h), raw = atob(d);
    for (let i = 0; i < raw.length; i++) px.data[i] = raw.charCodeAt(i);
    c.getContext('2d').putImageData(px, 0, 0);
    const f = document.createElement('canvas'); f.width = w; f.height = h; const fx = f.getContext('2d');
    fx.translate(w, 0); fx.scale(-1, 1); fx.drawImage(c, 0, 0);
    return { c, f, w, h };
  }
  // Pre-render sprites into offscreen canvases (and silhouettes on demand by color).
  const cache = {};
  function sprite(name, tint) {
    const key = name + (tint || '');
    if (cache[key]) return cache[key];
    if (ART[name]) return (cache[key] = artSprite(ART[name]));
    const s = SPR[name]; const h = s.r.length, w = Math.max(...s.r.map(r => r.length));
    const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d');
    for (let j = 0; j < h; j++) for (let i = 0; i < s.r[j].length; i++) {
      const ch = s.r[j][i]; if (ch === '.') continue;
      let col = tint || s.p[ch];
      if (tint && tint[0] === '~') { // shade-preserving tint: recolor by the original pixel's brightness
        const t = hex(tint.slice(1)); const o = /^#/.test(s.p[ch]) ? hex(s.p[ch]) : [180, 180, 180];
        const lum = (0.3 * o[0] + 0.59 * o[1] + 0.11 * o[2]) / 255;
        col = lum < 0.16 ? '#0a1222' : rgb(t.map(v => Math.min(255, v * (0.5 + 0.7 * lum))));
      }
      x.fillStyle = col; x.fillRect(i, j, 1, 1);
    }
    // flipped copy
    const f = document.createElement('canvas'); f.width = w; f.height = h; const fx = f.getContext('2d');
    fx.translate(w, 0); fx.scale(-1, 1); fx.drawImage(c, 0, 0);
    return (cache[key] = { c, f, w, h });
  }
  function drawSprite(ctx, name, x, y, flip, tint) {
    const s = sprite(name, tint); ctx.drawImage(flip ? s.f : s.c, Math.round(x), Math.round(y));
    return s;
  }

  // Chunky stair-stepped cloud; one cell is 12 CSS px
  const CLOUD_PX = 12;
  function makeCloud(seed) {
    const w = 18 + Math.floor(hash(seed) * 16), h = 6 + Math.floor(hash(seed + 7) * 3);
    const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d');
    const top = []; // height of each column: two or three overlapping humps
    const humps = Array.from({ length: 3 }, (_, i) => [w * (0.2 + 0.3 * i) + hash(seed + i) * 3, w * (0.16 + 0.1 * hash(seed + i * 5)), 0.55 + 0.45 * hash(seed + i * 9)]);
    for (let i = 0; i < w; i++) top[i] = Math.round(h * Math.max(...humps.map(([cx, r, k]) => k * Math.sqrt(Math.max(0, 1 - ((i - cx) / r) ** 2)))));
    for (let i = 0; i < w; i++) {
      const under = Math.floor(hash(seed + Math.floor(i / 3) * 7) * 2); // ragged underside
      for (let j = h - top[i]; j < h - under; j++) { x.fillStyle = j < h - top[i] + 2 && top[i] > h * 0.6 ? '#ffffff' : '#e1e9f2'; x.fillRect(i, j, 1, 1); }
    }
    return c;
  }

  // ---------- state ----------
  const O = {
    canvas: null, hi: null, lo: null, ctx: null, dpr: 1, cw: 0, ch: 0, dots: [], W: 0, H: 0, scale: 3,
    view: 'title', reduced: false, tmix: 1,
    shrimpM: 0, shrimpFrom: 0, shrimpTo: 0, tweenT0: 0, tweenDur: 0,
    topM: -9999, ppm: 0,
    t: 0, last: 0, bubbles: [], clouds: [], dims: 0,
    onDepth: null, showShrimp: false, sinking: false,
  };

  function resize() {
    const cw = window.innerWidth, ch = window.innerHeight;
    O.cw = cw; O.ch = ch; O.dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    O.scale = cw < 700 ? 2 : 3;
    O.W = Math.ceil(cw / O.scale); O.H = Math.ceil(ch / O.scale);
    O.lo.width = O.W; O.lo.height = O.H;
    O.canvas.width = Math.round(cw * O.dpr); O.canvas.height = Math.round(ch * O.dpr);
    O.ppm = O.H / 420; // ~420 m visible
    OFF = Math.ceil(gameAnchor() * 420) + 15; // keep the surface just above the screen during a dive
    O.ctx.imageSmoothingEnabled = false;
  }

  function viewTop() {
    const H = O.H, ppm = O.ppm;
    if (O.view === 'title') return -(H * (window.innerWidth < 700 ? 0.5 : 0.61)) / ppm;
    if (O.view === 'results') return -(H * (window.innerWidth < 700 ? 0.5 : 0.61)) / ppm; // the title scene, at dusk
    if (O.view === 'menu') return -(H * 0.3) / ppm;
    if (O.view === 'intro') return -(H * 0.42) / ppm;
    return shrimpWorld() - (H * gameAnchor()) / ppm;
  }
  const gameAnchor = () => window.innerWidth < 700 ? 0.74 : 0.62;
  const shrimpWorld = () => O.shrimpM + OFF; // shrimp floats a little below the surface at 0 m
  const shrimpX = () => Math.round(O.W * (O.sxf !== undefined ? O.sxf : (window.innerWidth < 700 ? 0.08 : 0.1)));

  // ---------- drawing ----------
  function disc(ctx, cx, cy, r) { for (let y = -r; y <= r; y++) { const w = Math.floor(Math.sqrt(r * r - y * y)); ctx.fillRect(cx - w, cy + y, w * 2 + 1, 1); } }
  function drawSky(ctx, yTop, ySurf) {
    if (ySurf <= 0) return;
    const hh = Math.ceil(ySurf) + 5, k = O.dusk || 0;
    // [CSS px above the water, day, dusk]
    const stops = [[0, '#eef5fd', '#50545f'], [60, '#e6f3fa', '#494d58'], [108, '#e1f0f9', '#42474f'], [265, '#d7eaf6', '#373e48'], [415, '#c7e3f3', '#2a313a'], [640, '#bcdcef', '#252c34']];
    const g = ctx.createLinearGradient(0, ySurf, 0, ySurf - 640 / O.scale);
    for (const [d, day, dusk] of stops) g.addColorStop(d / 640, rgb(mix(hex(day), hex(dusk), k)));
    ctx.fillStyle = g; ctx.fillRect(0, 0, O.W, hh);
    ctx.fillStyle = rgb(mix([202, 232, 236], [72, 84, 94], k)); ctx.fillRect(0, Math.round(ySurf - 1.6), O.W, 4); // pale band on the horizon
    // pixel sun, top right
    if (ySurf > 60 && k < 0.5) {
      const r = Math.max(10, Math.round(O.H * 0.06)), cx = Math.round(O.W * 0.9), cy = Math.round(-r * 0.25);
      for (let k = 3; k >= 1; k--) { ctx.fillStyle = `rgba(255, 236, 170, ${0.1 * (4 - k) / 3})`; disc(ctx, cx, cy, r + k * 5); }
      ctx.fillStyle = '#ffe9a0'; disc(ctx, cx, cy, r); ctx.fillStyle = '#fff6cf'; disc(ctx, cx - Math.round(r * 0.3), cy - Math.round(r * 0.3), Math.round(r * 0.45));
    }
    // clouds, slow drift
    for (let i = 0; i < O.clouds.length; i++) {
      const cl = O.clouds[i];
      const speed = 0.6 + hash(i * 31) * 1.2;
      const px = CLOUD_PX / O.scale, w = cl.width * px, h = cl.height * px, span = O.W + w * 2;
      const x = ((hash(i * 17 + 5) * span + O.t * speed) % span) - w;
      const y = hash(i * 13 + 2) * Math.max(4, ySurf * 0.12) - h * 0.45; // up top, clear of the logo
      if (y + h < 0) continue;
      ctx.globalAlpha = 1 - 0.9 * k; ctx.drawImage(k > 0.5 ? warm(cl) : cl, Math.round(x), Math.round(y), w, h); ctx.globalAlpha = 1;
    }
  }

  // dusk clouds are a dull brown
  function warm(cl) {
    if (cl.warm) return cl.warm;
    const c = cl.warm = document.createElement('canvas'); c.width = cl.width; c.height = cl.height;
    const g = c.getContext('2d'); g.drawImage(cl, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = '#b08a70'; g.fillRect(0, 0, c.width, c.height);
    return c;
  }

  function drawWater(ctx, ySurf) {
    const ppm = O.ppm; const start = Math.max(0, Math.floor(ySurf) + (ySurf > 0 ? 5 : 0));
    const band = 3;
    for (let y = start; y < O.H; y += band) {
      const m = O.topM + y / ppm;
      const c = waterColor(lerp(dz(m), Math.max(0, m) * 6, O.tmix));
      // retro banding: quantise
      ctx.fillStyle = rgb([Math.round(c[0] / 4) * 4, Math.round(c[1] / 4) * 4, Math.round(c[2] / 4) * 4]);
      ctx.fillRect(0, y, O.W, band);
    }
  }

  // Below the sunlit water the dark comes in as a dot pattern, coarser or denser as you sink.
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]; let dots = null;
  function drawDither(ctx) {
    const deep = clamp((O.shrimpM - 620) / 220, 0, 1) * (1 - O.tmix); if (deep < 0.02) return;
    const tint = ctx.createLinearGradient(0, 0, 0, O.H); tint.addColorStop(0, `rgba(4,20,28,${0.82 * deep})`); tint.addColorStop(0.5, `rgba(3,12,21,${0.8 * deep})`); tint.addColorStop(1, `rgba(6,11,21,${0.8 * deep})`); ctx.fillStyle = tint; ctx.fillRect(0, 0, O.W, O.H);
    const c = Math.max(1, Math.round(7 / O.scale)), n = c * 4;
    if (!dots || dots.c !== c) dots = { c, p: Array.from({ length: 12 }, (_, lvl) => {
      const k = document.createElement('canvas'); k.width = k.height = n; const x = k.getContext('2d'); x.fillStyle = '#01050c';
      BAYER.forEach((b, i) => { if (b < lvl) x.fillRect((i % 4) * c, (i >> 2) * c, c, c); }); return ctx.createPattern(k, 'repeat'); }) };
    const off = ((O.topM * O.ppm) % n + n) % n;
    ctx.save(); ctx.globalAlpha = 0.42 * deep; ctx.translate(0, -Math.round(off));
    for (let y = 0; y < O.H + n; y += n) {
      const lvl = Math.round(4.5 + 4.5 * Math.sin((y - off + O.topM * O.ppm) * O.scale * 0.0085)); if (lvl > 0) { ctx.fillStyle = dots.p[Math.min(11, lvl)]; ctx.fillRect(0, y, O.W, n); }
    }
    ctx.restore();
  }
  // A deep cut sinks in near darkness: only the water right around the answer stays lit.
  function drawDark(hi, dt) {
    O.dark = (O.dark || 0) + ((O.darkOn ? 1 : 0) - (O.dark || 0)) * (O.reduced ? 1 : 1 - Math.exp(-dt * 4)); if (O.dark < 0.01) return;
    const p = shrimpPos(), x = p.x - 74, y = p.y + 20, R = Math.max(320, Math.min(560, O.cw * 0.42)), a = O.dark;
    const g = hi.createRadialGradient(x, y, 0, x, y, R);
    [[0, 0.3], [0.3, 0.62], [0.6, 0.86], [1, 0.97]].forEach(([s, v]) => g.addColorStop(s, `rgba(2,3,10,${v * a})`));
    hi.fillStyle = g; hi.fillRect(0, 0, O.cw, O.ch);
  }
  // the teal light that travels down just above the answer, with bubbles shaken loose around it
  function drawTrail(hi, dt) {
    O.trail = (O.trail || 0) + ((O.sinking && O.sxTarget ? 1 : 0) - (O.trail || 0)) * (O.reduced ? 1 : 1 - Math.exp(-dt * 5)); if (O.trail < 0.02) return;
    const p = shrimpPos(), x = p.x - 78, y = p.y - 14, a = O.trail * (O.darkOn ? 1 : 0.6);
    const t = hi.createRadialGradient(x, y, 0, x, y, 88); t.addColorStop(0, `rgba(24,66,80,${0.8 * a})`); t.addColorStop(0.5, `rgba(16,48,60,${0.45 * a})`); t.addColorStop(1, 'rgba(8,24,34,0)');
    hi.fillStyle = t; hi.fillRect(x - 88, y - 88, 176, 176);
    if (O.sinking && !O.reduced && Math.random() < dt * (O.darkOn ? 5 : 26)) {
      const w = O.darkOn ? 30 : 170;
      O.bubbles.push({ x: x + (Math.random() - 0.5) * 2 * w, y: y + (O.darkOn ? -40 : 60) + (Math.random() - 0.5) * 110, vx: 0, vy: O.camV * O.ppm * O.scale * 0.6 - 18, r: 2 + Math.random() * 2, life: 0.9 + Math.random() * 0.7, age: 0, ph: Math.random() * 6 });
    }
  }

  // ---------- full-resolution layer (CSS px) ----------
  const swell = x => 2.7 * Math.sin(x * 0.0192 + 0.35 + O.t * 0.55) + 2 * Math.sin(x * 0.0091 + 2.2 - O.t * 0.33);
  const BOAT = { F: '#e66685', N: '#182231', W: '#6590a2' };
  function drawSurface(hi, y) {
    if (y < -60 || y > O.ch + 20) return;
    // boat, riding the swell; the water in front covers the bottom of its hull
    const b = O.cw < 700 ? 5 : 8, bw = 24 * b, bx = Math.round(O.cw * (O.cw < 700 ? 0.07 : 0.135));
    const by = y + swell(bx + bw / 2) - 15.6 * b, tilt = (swell(bx + bw * 0.8) - swell(bx + bw * 0.2)) / (bw * 0.6) * 0.35;
    hi.save(); hi.translate(bx + bw / 2, by + 14 * b); hi.rotate(tilt); hi.globalAlpha = 1;
    if (!(O.view === 'results' && O.cw < 700)) window.ART.boat.forEach((row, j) => { // runs of one colour as single rectangles, so no seams show when it tilts
      for (let i = 0; i < row.length;) { let n = 1; while (row[i + n] === row[i]) n++; if (row[i] !== '.') { hi.fillStyle = BOAT[row[i]]; hi.fillRect(i * b - bw / 2, (j - 14) * b, n * b, b + (j < 15 && row[i] === 'N' ? 0.6 : 0)); } i += n; }
    });
    hi.restore();
    const path = () => { hi.beginPath(); hi.moveTo(-4, y + swell(-4)); for (let x = 4; x <= O.cw + 8; x += 8) hi.lineTo(x, y + swell(x)); };
    const g = hi.createLinearGradient(0, y - 6, 0, y + 260);
    [[0, 45, 73, 114, 1], [0.1, 45, 73, 114, 1], [0.17, 36, 58, 93, 1], [0.32, 24, 38, 62, 1], [0.55, 16, 22, 36, 0.9], [1, 13, 16, 27, 0]].forEach(([p, r, gr, bl, a]) => g.addColorStop(p, `rgba(${r},${gr},${bl},${a})`));
    path(); hi.lineTo(O.cw + 8, y + 260); hi.lineTo(-4, y + 260); hi.closePath(); hi.fillStyle = g; hi.fill();
    path(); hi.lineWidth = 1.6; hi.strokeStyle = `rgba(193,210,222,${0.85 - 0.6 * (O.dusk || 0)})`; hi.stroke();
  }
  const shrimpArt = () => sprite('shrimp');
  // centre x, y; drawn at the mockup's exact size
  function paintShrimp(hi, x, y, k = 1, a = 1) {
    const s = shrimpArt(), w = s.w / 2 * k, h = s.h / 2 * k;
    const g = hi.createRadialGradient(x, y, 0, x, y, 44 * k);
    g.addColorStop(0, `rgba(232,60,84,${0.26 * a})`); g.addColorStop(0.5, `rgba(232,60,84,${0.1 * a})`); g.addColorStop(1, 'rgba(232,60,84,0)');
    hi.fillStyle = g; hi.fillRect(x - 44 * k, y - 44 * k, 88 * k, 88 * k);
    hi.globalAlpha = a; hi.imageSmoothingEnabled = k !== 1; hi.drawImage(s.c, snap(x - w / 2), snap(y - h / 2), w, h); hi.globalAlpha = 1; hi.imageSmoothingEnabled = false;
  }
  const snap = v => Math.round(v * O.dpr) / O.dpr;

  function zoneCreatures(z, rnd) {
    // returns a creature type for zone z
    const pick = arr => arr[Math.floor(rnd * arr.length) % arr.length];
    if (z === 0) return pick(['fish', 'fish', 'bubbles', 'school', 'fish', 'fish', 'fish', 'bubbles']);
    if (z === 1) return pick(['fish', 'hatchet', 'squidIcon', 'bubbles', 'fish', 'school', 'jelly2', 'fish']);
    if (z === 2) return pick(['jelly', 'squidIcon', 'octo', 'lantern', 'angler', 'jelly2']);
    if (z === 3) return pick(['angler', 'eel', 'lantern', 'vamp', 'jelly2', 'angler']);
    return pick(['angler', 'eel', 'vamp', 'lantern', 'jelly2']);
  }

  function glow(ctx, x, y, r, col, a) {
    // stepped octagonal glow so it reads as a soft pixel halo rather than a square
    for (let i = r; i > 0; i -= 2) {
      ctx.fillStyle = rgb(col, (a * 0.6 * (1 - i / (r + 1))).toFixed(3));
      const k = Math.round(i * 0.55);
      ctx.fillRect(Math.round(x - i), Math.round(y - k), i * 2, k * 2);
      ctx.fillRect(Math.round(x - k), Math.round(y - i), k * 2, i * 2);
    }
  }

  function drawFar(ctx) {
    // Far parallax silhouettes (darker shapes moving slowly)
    const ppm = O.ppm * 0.55; const top = O.topM * 0.55; const CH = 70;
    const c0 = Math.floor(top / CH) - 1, c1 = Math.floor((top + O.H / ppm) / CH) + 1;
    for (let c = c0; c <= c1; c++) {
      if (c < 1) continue;
      const n = 1 + Math.floor(hash(c * 5 + 1) * 2);
      for (let k = 0; k < n; k++) {
        const s = c * 13 + k * 101;
        const m = c * CH + hash(s) * CH; const y = (m - top) * ppm;
        if (y < -20 || y > O.H + 20) continue;
        const realM = O.topM + y / O.ppm; if (realM < 25) continue;
        const wc = waterColor(lerp(dz(realM), Math.max(0, realM) * 22, O.tmix));
        const tint = rgb(mix(wc, [4, 10, 22], 0.35));
        const dir = hash(s + 3) > 0.5 ? 1 : -1; const sp = (2 + hash(s + 4) * 4) * dir;
        const big = hash(s + 9) > 0.93 && dz(realM) > 250 && dz(realM) < 2500;
        const name = big ? 'whale' : 'silhouette';
        const w = big ? 26 : 11; const span = O.W + w * 2;
        let x = ((hash(s + 2) * span + O.t * sp) % span + span) % span - w;
        drawSprite(ctx, name, x, y, dir < 0, tint);
      }
    }
  }


  function drawSnow(hi) {
    // marine snow: small square specks, slightly faster parallax than the camera
    const n = Math.round((O.reduced ? 0.4 : 1) * clamp(O.cw * O.ch / 16000, 24, 90));
    const camPx = O.topM * O.ppm * O.scale * 1.15;
    for (let i = 0; i < n; i++) {
      const x = (hash(i * 3 + 1) * O.cw + Math.sin(O.t * 0.3 + i) * 8) % O.cw;
      const y = ((hash(i * 7) * O.ch - camPx + O.t * (7 + hash(i * 5) * 12)) % O.ch + O.ch) % O.ch;
      if (O.topM + y / (O.ppm * O.scale) < 5) continue;
      const bright = i % 5 === 0;
      hi.fillStyle = bright ? 'rgba(176,184,200,.6)' : 'rgba(150,160,180,.26)';
      const d = bright ? 3 : 1.5; hi.fillRect(snap(x), snap(y), d, d);
    }
  }

  function drawTrench(ctx) {
    const ppm = O.ppm; const startM = 2000 + OFF;
    const yStart = (startM - O.topM) * ppm; if (yStart > O.H) return;
    const floorM = 7120 + OFF; const yFloor = (floorM - O.topM) * ppm;
    for (let y = Math.max(0, Math.floor(yStart)); y < O.H; y += 2) {
      const m = O.topM + y / ppm;
      const t = clamp((m - startM) / 300, 0, 1) * (0.25 + 0.75 * clamp((m - startM) / 4800, 0, 1));
      const nL = Math.sin(m * 0.031) * 6 + Math.sin(m * 0.11) * 3 + hash(Math.floor(m / 6)) * 4;
      const nR = Math.sin(m * 0.027 + 2) * 6 + Math.sin(m * 0.09) * 3 + hash(Math.floor(m / 6) + 999) * 4;
      const wl = Math.max(0, t * O.W * 0.27 + nL), wr = Math.max(0, t * O.W * 0.27 + nR);
      ctx.fillStyle = '#0c1220'; ctx.fillRect(0, y, Math.round(wl), 2); ctx.fillRect(Math.round(O.W - wr), y, Math.round(wr) + 1, 2);
      ctx.fillStyle = '#1a2436'; if (wl > 2) ctx.fillRect(Math.round(wl) - 2, y, 2, 2); if (wr > 2) ctx.fillRect(Math.round(O.W - wr), y, 2, 2);
      if (hash(Math.floor(m)) > 0.97 && wl > 8) { ctx.fillStyle = '#26334a'; ctx.fillRect(Math.round(wl * 0.5), y, 3, 1); }
      if (hash(Math.floor(m) + 77) > 0.985 && wr > 10) { const gx = O.W - wr * (0.3 + hash(Math.floor(m)) * 0.5); glow(ctx, gx, y, 4, [127, 243, 255], 0.3 + 0.2 * Math.sin(O.t * 2 + m)); ctx.fillStyle = '#9ff3f7'; ctx.fillRect(Math.round(gx), y, 1, 1); }
      if (hash(Math.floor(m) + 41) > 0.985 && wl > 10) { const gx = wl * (0.3 + hash(Math.floor(m) + 3) * 0.5); glow(ctx, gx, y, 4, [255, 143, 209], 0.3 + 0.2 * Math.sin(O.t * 2.3 + m)); ctx.fillStyle = '#ffc4ea'; ctx.fillRect(Math.round(gx), y, 1, 1); }
    }
    // boulders: stacked rounded rocks with a lit top-left edge and glowing specks (mockup style)
    const BH = 15, BW = 20;
    const r0 = Math.floor((O.topM * ppm) / BH) - 1, r1 = Math.ceil(((O.topM * ppm) + O.H) / BH) + 1;
    for (let r = r0; r <= r1; r++) {
      const yb = Math.round(r * BH - O.topM * ppm); const m = O.topM + (yb + BH / 2) / ppm;
      if (m < startM + 40) continue;
      const t = clamp((m - startM) / 300, 0, 1) * (0.25 + 0.75 * clamp((m - startM) / 4800, 0, 1));
      for (const side of [0, 1]) {
        const wall = t * O.W * 0.27 + Math.sin(m * (side ? 0.027 : 0.031) + side * 2) * 6;
        const off = (r % 2) * (BW / 2);
        for (let c = 0; c * BW - off < wall - 4; c++) {
          const s = r * 131 + c * 17 + side * 7919;
          const w = BW - 2 - Math.floor(hash(s) * 4), h = BH - 2 - Math.floor(hash(s + 1) * 3);
          let x = c * BW - off + Math.floor(hash(s + 2) * 2);
          if (side) x = O.W - x - w;
          const y = yb + Math.floor(hash(s + 3) * 2);
          ctx.fillStyle = '#1a2334'; ctx.fillRect(x + 1, y, w - 2, h); ctx.fillRect(x, y + 1, w, h - 2);
          ctx.fillStyle = '#29354b'; ctx.fillRect(x + 1, y + 1, w - 3, 2); ctx.fillRect(x + 1, y + 1, 2, h - 3);
          ctx.fillStyle = '#0a0f19'; ctx.fillRect(x + 2, y + h - 2, w - 3, 2); ctx.fillRect(x + w - 1, y + 2, 1, h - 3);
          if (hash(s + 4) > 0.8) { ctx.fillStyle = hash(s + 5) > 0.5 ? 'rgba(255,110,150,0.8)' : 'rgba(110,230,220,0.75)'; ctx.fillRect(x + 3 + Math.floor(hash(s + 6) * (w - 6)), y + 3 + Math.floor(hash(s + 7) * (h - 5)), 1, 1); }
        }
      }
    }
    // dramatic spires rising from the floor and vents
    if (yFloor < O.H + 60) {
      for (let i = 0; i < 9; i++) {
        const cx = Math.round(hash(i * 41) * O.W); const hgt = 25 + hash(i * 43) * 70; const wd = 6 + hash(i * 47) * 14;
        for (let k = 0; k < hgt; k += 2) {
          const ww = Math.max(1, Math.round(wd * (1 - k / hgt)) + (k % 6 === 0 ? 1 : 0));
          ctx.fillStyle = k % 8 < 2 ? '#1a2436' : '#0e1626';
          ctx.fillRect(cx - ww, Math.round(yFloor - k), ww * 2, 2);
        }
      }
      ctx.fillStyle = '#0a0f1a'; ctx.fillRect(0, Math.round(yFloor), O.W, O.H);
      for (let x = 0; x < O.W; x += 2) { ctx.fillStyle = hash(x) > 0.7 ? '#1a2436' : '#111a2a'; ctx.fillRect(x, Math.round(yFloor + (hash(x * 3) * 3)), 2, 2); }
      // hydrothermal vents with glow & tube worms
      for (let i = 0; i < 4; i++) {
        const vx = Math.round(O.W * (0.2 + i * 0.2) + hash(i * 5) * 20);
        glow(ctx, vx, yFloor - 6, 12, [255, 120, 60], 0.12 + 0.05 * Math.sin(O.t * 2 + i));
        for (let w = 0; w < 4; w++) drawSprite(ctx, 'worm', vx - 8 + w * 4, yFloor - 8 - (w % 2) * 2);
        // rising shimmer
        for (let b = 0; b < 5; b++) {
          const by = yFloor - 10 - ((O.t * 10 + b * 9 + i * 7) % 40);
          ctx.fillStyle = 'rgba(255,200,150,0.25)'; ctx.fillRect(vx + Math.round(Math.sin(O.t * 3 + b) * 2), Math.round(by), 1, 1);
        }
      }
    }
  }

  function drawLurker(hi, y) {
    // the title screen's faint shrimp, lurking in the dark at the right
    if (O.tmix < 0.05 || O.view !== 'title') return;
    paintShrimp(hi, O.cw * 0.76, y + O.ch * 0.1 + Math.sin(O.t * 1.3) * 5, 1, 0.9 * O.tmix);
    if (Math.random() < 0.02 && !O.reduced) ring(O.cw * 0.76 - 8, y + O.ch * 0.1 - 10, 1);
  }
  function drawShrimp(hi) {
    if (!O.showShrimp || O.hidden) return;
    const p = shrimpPos(); if (p.y < -60 || p.y > O.ch + 60) return;
    paintShrimp(hi, p.x, p.y);
    if (!O.reduced && Math.random() < (O.sinking ? 0.35 : 0.03)) ring(p.x - 10 + Math.random() * 14, p.y - 14, 1);
  }
  // centre of the shrimp in CSS px
  const shrimpPos = () => ({ x: O.cw * (O.sxf ?? 0.1) + 18, y: (shrimpWorld() - O.topM) * O.ppm * O.scale + (O.sinking || O.reduced ? 0 : Math.sin(O.t * 2.2) * 3) });

  // Bubbles are thin rings that drift up and fade.
  function ring(x, y, n = 1, spreadX = 6, spreadY = 6) {
    for (let i = 0; i < n && O.bubbles.length < 400; i++) O.bubbles.push({ x: x + (Math.random() - 0.5) * spreadX * 2, y: y + (Math.random() - 0.5) * spreadY * 2, vx: (Math.random() - 0.5) * 12, vy: -(16 + Math.random() * 46), r: 1.9 + Math.random() * Math.random() * 5, life: 1.4 + Math.random() * 2.2, age: 0, ph: Math.random() * 6 });
  }
  function drawBubbles(hi, dt) {
    const cam = (O.camV || 0) * O.ppm * O.scale; // bubbles stay in the water while the camera moves
    hi.lineWidth = 1.1;
    for (let i = O.bubbles.length - 1; i >= 0; i--) {
      const b = O.bubbles[i]; b.age += dt;
      b.y += (b.vy - cam * 0.75) * dt; b.x += (b.vx * Math.exp(-b.age) + Math.sin(b.ph + b.age * 2.4) * 5) * dt;
      if (b.age > b.life || b.y < -20) { O.bubbles.splice(i, 1); continue; }
      const a = 0.72 * Math.min(1, b.age * 8, (b.life - b.age) * 1.6);
      if (b.sq) { hi.globalAlpha = a; hi.fillStyle = b.sq; hi.fillRect(b.x - b.r, b.y - b.r, b.r * 2, b.r * 2); hi.globalAlpha = 1; continue; }
      hi.strokeStyle = `rgba(146,156,192,${a.toFixed(3)})`; hi.beginPath(); hi.arc(b.x, b.y, b.r, 0, 6.2832); hi.stroke();
    }
  }
  // the impact: a teal bloom behind the answer and an arc of glowing dots pushed out below it
  function drawSplash(hi, dt) {
    const sp = O.splash; if (!sp) return;
    sp.age += dt; if (sp.age > sp.life) { O.splash = null; return; }
    sp.y -= (O.camV || 0) * O.ppm * O.scale * 0.75 * dt;
    const a = Math.min(1, sp.age * 6) * Math.min(1, (sp.life - sp.age) / 0.9), R = 104;
    const g = hi.createRadialGradient(sp.x, sp.y, 0, sp.x, sp.y, R);
    g.addColorStop(0, `rgba(44,84,98,${0.62 * a})`); g.addColorStop(0.45, `rgba(36,68,82,${0.4 * a})`); g.addColorStop(1, 'rgba(30,60,74,0)');
    hi.fillStyle = g; hi.fillRect(sp.x - R, sp.y - R, R * 2, R * 2);
    const push = 1 - Math.exp(-sp.age * 2.2);
    for (let i = -4; i <= 4; i++) {
      const dx = i * 53 * (0.4 + 0.6 * push), y = sp.y + 60 + 157 * push + dx * dx / 960;
      hi.fillStyle = `rgba(74,140,164,${(0.62 * a * (1 - Math.abs(i) / 6)).toFixed(3)})`; hi.beginPath(); hi.arc(sp.x + dx, y, 2.3, 0, 6.2832); hi.fill();
    }
  }

  function vignette(ctx) {
    const m = O.topM + O.H / O.ppm / 2;
    const a = clamp((dz(m) - 1500) / 5000, 0, 0.55);
    if (a <= 0) return;
    const steps = 6;
    for (let i = 0; i < steps; i++) {
      const pad = Math.round((i + 1) * Math.min(O.W, O.H) * 0.035);
      ctx.fillStyle = `rgba(0,0,6,${(a / steps).toFixed(3)})`;
      ctx.fillRect(0, 0, O.W, pad); ctx.fillRect(0, O.H - pad, O.W, pad);
      ctx.fillRect(0, 0, pad, O.H); ctx.fillRect(O.W - pad, 0, pad, O.H);
    }
  }

  function frame(now) {
    const dt = Math.min(0.05, (now - (O.last || now)) / 1000); O.last = now; O.t += dt;
    // shrimp tween
    if (O.tweenDur > 0) {
      const p = clamp((now - O.tweenT0) / O.tweenDur, 0, 1);
      const e = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
      O.shrimpM = lerp(O.shrimpFrom, O.shrimpTo, e); O.sinking = p < 1;
      if (O.onDepth) O.onDepth(O.shrimpM, p >= 1);
      if (p >= 1) { O.tweenDur = 0; O.sinking = false; }
    }
    // shrimp glides between its idle spot and center stage during a descent
    const sxTarget = O.sxTarget !== null && O.sxTarget !== undefined ? O.sxTarget : (window.innerWidth < 700 ? 0.08 : 0.1);
    O.sxf = O.sxf === undefined ? sxTarget : O.sxf + (sxTarget - O.sxf) * (O.reduced ? 1 : 1 - Math.exp(-dt * 3));
    const target = viewTop();
    const prev = O.topM;
    if (O.topM < -5000 || O.reduced) O.topM = target;
    else O.topM += (target - O.topM) * (1 - Math.exp(-dt * (O.sinking ? 9 : 2.6)));
    O.camV = dt > 0 ? (O.topM - prev) / dt : 0;

    const tm = O.view === 'game' || O.view === 'intro' ? 0 : 1;
    O.tmix = O.reduced ? tm : O.tmix + (tm - O.tmix) * (1 - Math.exp(-dt * 2.2));
    const ctx = O.ctx, hi = O.hi; const ySurf = (0 - O.topM) * O.ppm;
    ctx.clearRect(0, 0, O.W, O.H);
    O.dusk = (O.dusk || 0) + ((O.view === 'results' ? 1 : 0) - (O.dusk || 0)) * (O.reduced ? 1 : 1 - Math.exp(-dt * 2.6)); // the results screen is at dusk
    drawSky(ctx, 0, ySurf);
        drawWater(ctx, ySurf);
    drawFar(ctx);
    drawTrench(ctx); drawDither(ctx);
    vignette(ctx);
    const yTop = ySurf * O.scale;
    hi.setTransform(O.dpr, 0, 0, O.dpr, 0, 0); hi.imageSmoothingEnabled = false;
    hi.drawImage(O.lo, 0, 0, O.W * O.scale, O.H * O.scale);
    drawSurface(hi, yTop); drawSnow(hi); drawLurker(hi, yTop); drawDark(hi, dt); drawTrail(hi, dt); drawSplash(hi, dt);
    if (O.dusk > 0.01 && O.view === 'results') { hi.fillStyle = `rgba(6,14,26,${0.68 * O.dusk})`; hi.beginPath(); hi.moveTo(0, yTop + swell(0)); for (let x = 8; x <= O.cw + 8; x += 8) hi.lineTo(x, yTop + swell(x)); hi.lineTo(O.cw + 8, O.ch); hi.lineTo(0, O.ch); hi.fill(); }
    drawBubbles(hi, dt); drawShrimp(hi);
    requestAnimationFrame(frame);
  }

  // ---------- public API ----------
  const Ocean = {
    ZONES, zoneIndex, waterColor, drawSprite, sprite,
    init(canvas) {
      O.canvas = canvas; O.hi = canvas.getContext('2d', { alpha: false });
      O.lo = document.createElement('canvas'); O.ctx = O.lo.getContext('2d');
      for (let i = 0; i < 7; i++) O.clouds.push(makeCloud(i * 19 + 3));
      resize(); window.addEventListener('resize', resize);
      requestAnimationFrame(frame);
    },
    setView(v, instant) { O.view = v; O.showShrimp = v === 'game' || v === 'intro'; if (instant) O.topM = viewTop(); },
    setDark(on) { O.darkOn = !!on; },
    sparks(x, y, color) { if (!O.reduced) for (let i = 0; i < 9; i++) O.bubbles.push({ sq: color, x: x + (Math.random() - 0.5) * 70, y: y + (Math.random() - 0.5) * 12, vx: (Math.random() - 0.5) * 40, vy: -20 + Math.random() * 50, r: 1.5 + Math.random() * 1.5, life: 0.7 + Math.random() * 0.8, age: 0, ph: 0 }); },
    hideShrimp(h) { if (h && !O.hidden) O.bubbles.forEach(b => { b.life = Math.min(b.life, b.age + 0.45); }); O.hidden = h; },
    setReduced(r) { O.reduced = !!r; },
    setDepth(m, opts = {}) {
      if (opts.instant || O.reduced) { O.shrimpM = m; O.tweenDur = 0; O.sinking = false; if (O.onDepth) O.onDepth(m, true); return 0; }
      O.shrimpFrom = O.shrimpM; O.shrimpTo = m; O.tweenT0 = performance.now();
      O.tweenDur = opts.duration || clamp(900 + Math.abs(m - O.shrimpM) * 1.6, 900, 2800);
      return O.tweenDur;
    },
    get depth() { return O.shrimpM; },
    // the answer hits the water at x, y (CSS px)
    splash(x, y, w = 200) { O.splash = { x, y: y - 39, age: 0, life: 3.4 }; if (!O.reduced) ring(x - 22, y - 42, 38, 52, 42); },
    ring(x, y, n, sx, sy) { if (!O.reduced) ring(x, y, n, sx, sy); },
    set onDepth(fn) { O.onDepth = fn; },
    setShrimpX(f, now) { O.sxTarget = f; if (now) O.sxf = f; },
    // CSS-pixel screen position helpers for DOM overlays
    depthToScreenY(d) { return ((OFF + d) - O.topM) * O.ppm * O.scale; },
    screenYToDepth(y) { return y / (O.ppm * O.scale) + O.topM - OFF; },
    shrimpScreen: shrimpPos,
  };
  window.Ocean = Ocean;
})();
