// OPERATION STOCKWERK – VR-Häuserkampf für Meta Quest (WebXR + three.js)
// Eigenständiges Spiel, alle Grafiken und Sounds werden prozedural im Code erzeugt.
import * as THREE from 'three';

// =====================================================================
//  KARTE – EIN STOCKWERK (1 Zeichen = 1 m)
//  # Außenwand (Beton)  i Innenwand (Putz)  w Fensterwand  c Kiste  b Sandsäcke
//  . Boden  o offener Innenhof  E Soldat  H Schwerer  D Drohne
//  R Durchbruchpunkt Verstärkung  a Munition  P Start  X Evakuierung
// =====================================================================
const FH = 3.4;
const MAP = [
  '####ww####ww######ww####ww######',
  '#......i.......i.......i.......#',
  '#..P...i...E...i..c....i...E...#',
  'w......i.......i.......i.......w',
  '#..c...i...c...i.......i..c....#',
  '#.........................H....#',
  '#...a..i.......i.......i.......#',
  '#iiii.iiiii.iiiibb..iiiii.iiii.#',
  '#......b......oooooooo.....c...#',
  'w..E...b......oooooooo.........w',
  '#.............oooXoooo...E.....#',
  '#...c.....R...oooooooo....a....#',
  '#......b......oo.bb.oo....D....#',
  '#..E..........oooooooo..c......#',
  '#.....c..R....oooooooo.....R...#',
  '####ww####ww######ww####ww######',
];
const COLS = MAP[0].length, ROWS = MAP.length;
MAP.forEach((r, i) => { if (r.length !== COLS) console.error('Kartenzeile', i, 'hat Länge', r.length); });
const FLOOR_NAMES = ['STOCKWERK'];
const FLOOR_SHORT = ['OG'];
const TINT = new THREE.Color(0xd8d4cc);
const WALK = new Set(['.', 'E', 'H', 'D', 'R', 'P', 'a', 'o', 'X']);
function cell(f, x, z) {
  const r = MAP[Math.floor(z)];
  if (!r || x < 0 || z < 0) return ' ';
  const c = r[Math.floor(x)];
  return c === undefined ? ' ' : c;
}
const isWalk = (c) => WALK.has(c);
const inYard = (x, z) => x >= 14 && x < 22 && z >= 8 && z < 15;
const isWallish = (c) => c === '#' || c === 'w' || c === 'i' || c === 'c' || c === 'b';
const floorOf = () => 0;
function walkBlocked(f, x, z) { return !isWalk(cell(0, x, z)); }
function blockedR(f, x, z, r = 0.22) {
  return walkBlocked(0, x - r, z - r) || walkBlocked(0, x + r, z - r) || walkBlocked(0, x - r, z + r) || walkBlocked(0, x + r, z + r);
}
function enemyBlocked(f, x, z) { return blockedR(0, x, z, 0.25); }
function heightAt() { return 0; }
function isDoorway(x, z) {
  const c = cell(0, x, z); if (!isWalk(c)) return false;
  const l = cell(0, x - 1, z), r = cell(0, x + 1, z), u = cell(0, x, z - 1), d = cell(0, x, z + 1);
  const w = (k) => k === 'i' || k === '#';
  return (w(l) && w(r)) || (w(u) && w(d));
}
// Feste Geometrie für Schüsse / Sichtlinien
function solidAt(x, y, z) {
  if (y < 0) return true;
  if (x < 0 || x >= COLS || z < 0 || z >= ROWS) return false;
  const c = cell(0, x, z);
  if (y > FH) return !inYard(x, z) && y < FH + 0.35;
  if (y < 0.04) return true;
  switch (c) {
    case '#': case 'i': return true;
    case 'w': return y < 1.0 || y > 2.15;
    case 'c': return y < 0.95;
    case 'b': return y < 1.05;
    default: return y > 2.25 && isDoorway(x, z);
  }
}
const _m0 = new THREE.Vector3(), _m1 = new THREE.Vector3();
function march(o, d, maxDist, step = 0.04) {
  _m0.copy(o);
  for (let t = step; t <= maxDist; t += step) {
    _m1.copy(o).addScaledVector(d, t);
    if (solidAt(_m1.x, _m1.y, _m1.z)) {
      const n = new THREE.Vector3();
      if (solidAt(_m1.x, _m0.y, _m0.z) && Math.floor(_m1.x) !== Math.floor(_m0.x)) n.set(-Math.sign(d.x), 0, 0);
      else if (solidAt(_m0.x, _m0.y, _m1.z) && Math.floor(_m1.z) !== Math.floor(_m0.z)) n.set(0, 0, -Math.sign(d.z));
      else if (solidAt(_m0.x, _m1.y, _m0.z)) n.set(0, -Math.sign(d.y), 0);
      else n.copy(d).multiplyScalar(-1);
      return { dist: t, point: _m0.clone(), normal: n };
    }
    _m0.copy(_m1);
  }
  return null;
}
function lineOfSight(a, b) {
  const d = _m1.copy(b).sub(a); const len = d.length(); d.divideScalar(len);
  const dir = d.clone();
  for (let t = 0.3; t < len - 0.3; t += 0.2) {
    if (solidAt(a.x + dir.x * t, a.y + dir.y * t, a.z + dir.z * t)) return false;
  }
  return true;
}

// =====================================================================
//  RENDERER / SZENE
// =====================================================================
const params = new URLSearchParams(location.search);
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: params.has('shot') });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
renderer.xr.setFoveation(0.6);
document.getElementById('app').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x8f7a66, 14, 150);
const camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.05, 600);
camera.position.set(0, 1.65, 0);
const rig = new THREE.Group();
rig.add(camera);
scene.add(rig);
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

scene.add(new THREE.HemisphereLight(0xe4e8f0, 0xa08a72, 2.6));
scene.add(new THREE.AmbientLight(0xffe8d0, 0.5));
const sun = new THREE.DirectionalLight(0xffc690, 2.0);
sun.position.set(-40, 30, 25);
scene.add(sun);
const flashLight = new THREE.PointLight(0xffaa55, 0, 7, 1.6);
scene.add(flashLight);

// ---------------- Prozedurale Texturen ----------------
const rnd = (a, b) => a + Math.random() * (b - a);
let seed = 1337;
const srnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
function makeTex(size, draw, repeat = true) {
  const cv = document.createElement('canvas'); cv.width = cv.height = size;
  const g = cv.getContext('2d'); draw(g, size);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = 4;
  return t;
}
function wrapped(s, x, y, r, fn) {
  for (const ox of [-s, 0, s]) for (const oy of [-s, 0, s]) {
    const X = x + ox, Y = y + oy;
    if (X + r < 0 || Y + r < 0 || X - r > s || Y - r > s) continue;
    fn(X, Y);
  }
}
function grain(g, s, n, amp, maxR = 3) {
  for (let i = 0; i < n; i++) {
    const x = Math.random() * s, y = Math.random() * s, r = Math.random() * maxR + 0.6, v = Math.random() * 2 - 1;
    g.fillStyle = v > 0 ? `rgba(255,250,240,${v * amp})` : `rgba(0,0,0,${-v * amp})`;
    wrapped(s, x, y, r, (X, Y) => g.fillRect(X, Y, r, r));
  }
}
function stains(g, s, n, col, maxR, alpha) {
  for (let i = 0; i < n; i++) {
    const x = Math.random() * s, y = Math.random() * s, r = rnd(maxR * 0.3, maxR);
    wrapped(s, x, y, r, (X, Y) => {
      const gr = g.createRadialGradient(X, Y, 0, X, Y, r);
      gr.addColorStop(0, `rgba(${col},${alpha})`); gr.addColorStop(1, `rgba(${col},0)`);
      g.fillStyle = gr; g.fillRect(X - r, Y - r, r * 2, r * 2);
    });
  }
}
function cracks(g, s, n, alpha) {
  g.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    let x = Math.random() * s, y = Math.random() * s, a = Math.random() * Math.PI * 2;
    g.strokeStyle = `rgba(15,12,10,${alpha})`; g.lineWidth = rnd(0.8, 2);
    g.beginPath(); g.moveTo(x, y);
    for (let k = 0; k < 14; k++) { a += rnd(-0.7, 0.7); x += Math.cos(a) * rnd(4, 12); y += Math.sin(a) * rnd(4, 12); g.lineTo(x, y); }
    g.stroke();
  }
}
const texWall = makeTex(512, (g, s) => {
  g.fillStyle = '#9a968c'; g.fillRect(0, 0, s, s);
  stains(g, s, 30, '120,112,100', 120, 0.35);
  grain(g, s, 9000, 0.12, 2.5);
  stains(g, s, 10, '45,40,34', 110, 0.18);
  for (let i = 0; i < 26; i++) { // Wasserläufe
    const x = Math.random() * s, w = rnd(2, 7), h = rnd(s * 0.15, s * 0.7), y0 = rnd(0, s * 0.3);
    const gr = g.createLinearGradient(0, y0, 0, y0 + h);
    gr.addColorStop(0, 'rgba(40,36,30,0.25)'); gr.addColorStop(1, 'rgba(40,36,30,0)');
    g.fillStyle = gr; g.fillRect(x, y0, w, h);
  }
  g.fillStyle = 'rgba(30,28,24,0.35)'; g.fillRect(0, s / 2 - 1, s, 2); g.fillRect(0, 0, s, 2); // Schalungsfugen
  for (let i = 0; i < 10; i++) { const x = rnd(0, s), y = rnd(0, s); g.fillStyle = 'rgba(20,20,20,0.35)'; g.beginPath(); g.arc(x, y, rnd(1.5, 3), 0, 7); g.fill(); }
  cracks(g, s, 7, 0.45);
});
const texFloor = makeTex(512, (g, s) => {
  g.fillStyle = '#5e5a52'; g.fillRect(0, 0, s, s);
  grain(g, s, 9000, 0.15, 3);
  stains(g, s, 14, '30,26,22', 110, 0.25);
  stains(g, s, 12, '110,100,85', 70, 0.18);
  g.strokeStyle = 'rgba(20,18,16,0.55)'; g.lineWidth = 3;
  for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * s / 4, 0); g.lineTo(i * s / 4, s); g.stroke(); g.beginPath(); g.moveTo(0, i * s / 4); g.lineTo(s, i * s / 4); g.stroke(); }
  cracks(g, s, 10, 0.5);
  for (let i = 0; i < 160; i++) { const x = rnd(0, s), y = rnd(0, s), r = rnd(1, 4); g.fillStyle = `rgba(${rnd(60, 110) | 0},${rnd(55, 100) | 0},${rnd(50, 90) | 0},0.8)`; g.fillRect(x, y, r, r); }
});
const texCeil = makeTex(256, (g, s) => {
  g.fillStyle = '#8c8a84'; g.fillRect(0, 0, s, s);
  grain(g, s, 3000, 0.1, 2);
  stains(g, s, 10, '50,45,38', 60, 0.35);
  g.strokeStyle = 'rgba(40,40,40,0.5)'; g.lineWidth = 2; g.strokeRect(1, 1, s - 2, s - 2);
});
const texCrate = makeTex(256, (g, s) => {
  g.fillStyle = '#4c5232'; g.fillRect(0, 0, s, s);
  for (let i = 0; i < 5; i++) { g.fillStyle = i % 2 ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.04)'; g.fillRect(0, i * s / 5, s, s / 5); g.fillStyle = 'rgba(0,0,0,0.4)'; g.fillRect(0, i * s / 5, s, 2); }
  grain(g, s, 2500, 0.15, 2);
  g.strokeStyle = '#2a2d1c'; g.lineWidth = 12; g.strokeRect(6, 6, s - 12, s - 12);
  g.fillStyle = 'rgba(230,220,180,0.75)'; g.font = 'bold 34px monospace'; g.textAlign = 'center';
  g.fillText('MUN-7', s / 2, s / 2 + 2); g.font = 'bold 18px monospace'; g.fillText('5.56 · 840 STK', s / 2, s / 2 + 30);
  stains(g, s, 8, '20,18,10', 50, 0.4);
}, false);
const texGround = makeTex(512, (g, s) => {
  g.fillStyle = '#5a4c3c'; g.fillRect(0, 0, s, s);
  stains(g, s, 40, '35,28,20', 90, 0.45);
  stains(g, s, 20, '120,105,85', 70, 0.25);
  grain(g, s, 12000, 0.18, 3);
  for (let i = 0; i < 300; i++) { const x = rnd(0, s), y = rnd(0, s), r = rnd(2, 7); g.fillStyle = `rgba(${rnd(70, 130) | 0},${rnd(65, 120) | 0},${rnd(60, 110) | 0},0.85)`; g.beginPath(); g.ellipse(x, y, r, r * rnd(0.4, 1), rnd(0, 3), 0, 7); g.fill(); }
});
texGround.repeat.set(60, 60);
const texSmoke = makeTex(128, (g, s) => {
  for (let i = 0; i < 18; i++) {
    const x = s / 2 + rnd(-22, 22), y = s / 2 + rnd(-22, 22), r = rnd(18, 40);
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(255,255,255,0.22)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, s, s);
  }
}, false);
const texGlow = makeTex(64, (g, s) => {
  const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,220,160,0.8)'); gr.addColorStop(1, 'rgba(255,140,40,0)');
  g.fillStyle = gr; g.fillRect(0, 0, s, s);
}, false);
const texFlash = makeTex(128, (g, s) => {
  g.translate(s / 2, s / 2);
  for (let i = 0; i < 7; i++) {
    g.rotate(Math.PI * 2 / 7 + rnd(-0.2, 0.2));
    const gr = g.createLinearGradient(0, 0, s / 2, 0);
    gr.addColorStop(0, 'rgba(255,240,200,1)'); gr.addColorStop(1, 'rgba(255,120,20,0)');
    g.fillStyle = gr; g.beginPath(); g.moveTo(0, -5); g.lineTo(s / 2 * rnd(0.6, 1), 0); g.lineTo(0, 5); g.fill();
  }
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, s / 4);
  gr.addColorStop(0, 'rgba(255,255,230,1)'); gr.addColorStop(1, 'rgba(255,160,40,0)');
  g.fillStyle = gr; g.fillRect(-s / 2, -s / 2, s, s);
}, false);
const texSky = makeTex(512, (g, s) => {
  const gr = g.createLinearGradient(0, 0, 0, s);
  gr.addColorStop(0, '#2b2f3a'); gr.addColorStop(0.32, '#5a5560'); gr.addColorStop(0.45, '#a07458');
  gr.addColorStop(0.5, '#d9894a'); gr.addColorStop(0.53, '#8f6a52'); gr.addColorStop(1, '#3a3026');
  g.fillStyle = gr; g.fillRect(0, 0, s, s);
  for (let i = 0; i < 60; i++) { // Rauchschleier
    const x = rnd(0, s), y = rnd(s * 0.2, s * 0.5), r = rnd(20, 80);
    const gg = g.createRadialGradient(x, y, 0, x, y, r);
    gg.addColorStop(0, 'rgba(40,36,34,0.25)'); gg.addColorStop(1, 'rgba(40,36,34,0)');
    g.fillStyle = gg; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
}, false);
texSky.wrapS = THREE.RepeatWrapping;

const M = {
  wall: new THREE.MeshLambertMaterial({ map: texWall, vertexColors: true }),
  floor: new THREE.MeshLambertMaterial({ map: texFloor, vertexColors: true }),
  ceil: new THREE.MeshLambertMaterial({ map: texCeil, vertexColors: true }),
  crate: new THREE.MeshLambertMaterial({ map: texCrate, vertexColors: true }),
  plaster: new THREE.MeshLambertMaterial({ map: texWall, color: 0xb8c0b0, vertexColors: true }),
  sandbag: new THREE.MeshLambertMaterial({ color: 0x9a8a68, vertexColors: true }),
  metal: new THREE.MeshLambertMaterial({ color: 0x55575a, vertexColors: true }),
  lamp: new THREE.MeshBasicMaterial({ color: 0xfff1d0, vertexColors: true }),
  ground: new THREE.MeshLambertMaterial({ map: texGround }),
  ruin: new THREE.MeshLambertMaterial({ color: 0x2c2a29 }),
  ruinWin: new THREE.MeshBasicMaterial({ color: 0xff7a2a, fog: false }),
  uniform: new THREE.MeshLambertMaterial({ color: 0x3e4430 }),
  uniformDark: new THREE.MeshLambertMaterial({ color: 0x23261c }),
  vest: new THREE.MeshLambertMaterial({ color: 0x2f3324 }),
  tan: new THREE.MeshLambertMaterial({ color: 0x6b5e46 }),
  black: new THREE.MeshLambertMaterial({ color: 0x141414 }),
  heavy: new THREE.MeshLambertMaterial({ color: 0x45494e }),
  gun: new THREE.MeshLambertMaterial({ color: 0x26282b }),
  gunTan: new THREE.MeshLambertMaterial({ color: 0x7a6a4e }),
  glove: new THREE.MeshLambertMaterial({ color: 0x2b2a26 }),
  visor: new THREE.MeshBasicMaterial({ color: 0xff4a12 }),
  red: new THREE.MeshBasicMaterial({ color: 0xff2020 }),
  green: new THREE.MeshBasicMaterial({ color: 0x5cff6a }),
  tracer: new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
  eproj: new THREE.MeshBasicMaterial({ color: 0xff4418, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
  laser: new THREE.MeshBasicMaterial({ color: 0xff2a2a, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false }),
  elaser: new THREE.MeshBasicMaterial({ color: 0xff1a1a, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }),
  decal: new THREE.MeshBasicMaterial({ color: 0x0c0b0a, transparent: true, opacity: 0.9, polygonOffset: true, polygonOffsetFactor: -4, depthWrite: false }),
  marker: new THREE.MeshBasicMaterial({ color: 0xffc23a, transparent: true, opacity: 0.9, depthTest: false, depthWrite: false }),
  vignette: new THREE.MeshBasicMaterial({ color: 0x8a0000, transparent: true, opacity: 0, side: THREE.BackSide, depthTest: false, depthWrite: false }),
  fire: new THREE.SpriteMaterial({ map: texGlow, color: 0xff8a30, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }),
};

// ---------------- Higgsfield-HD-Texturen (mit prozeduralem Rückfall) ----------------
const texLoader = new THREE.TextureLoader();
const maxAniso = renderer.capabilities.getMaxAnisotropy();
function loadHF(name, mat, { normal = true, color = 0xffffff, nScale = 0.9 } = {}) {
  texLoader.load(`hf/${name}.jpg`, (t) => {
    t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = maxAniso;
    mat.map = t; mat.color.setHex(color); mat.needsUpdate = true;
  }, undefined, () => {});
  if (normal) texLoader.load(`hf/${name}_n.jpg`, (t) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = maxAniso;
    mat.normalMap = t; mat.normalScale.set(nScale, nScale); mat.needsUpdate = true;
  }, undefined, () => {});
}
loadHF('wall', M.wall);
loadHF('plaster', M.plaster);
loadHF('floor', M.floor);
loadHF('ceiling', M.ceil, { nScale: 0.6 });
loadHF('crate', M.crate);
loadHF('metal', M.metal, { color: 0xbbbbbb });
loadHF('sandbag', M.sandbag, { nScale: 1.4 });
loadHF('sandbag', M.uniform, { color: 0x6a7350, nScale: 1.2 });
loadHF('sandbag', M.uniformDark, { color: 0x3e4232, nScale: 1.2 });
loadHF('metal', M.heavy, { color: 0x9aa0a8 });
loadHF('metal', M.gun, { color: 0x4a4c50, nScale: 0.5 });

// ---------------- Level-Geometrie ----------------
class GB {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; }
  quad(pts, n, cols, uvs = 0.5) {
    const v = pts.map((p, i) => ({ p, c: cols ? cols[i] : [1, 1, 1] }));
    const [a, b, c] = v.map((o) => o.p);
    const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const cr = [ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2], ab[0] * ac[1] - ab[1] * ac[0]];
    if (cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2] < 0) { const t = v[1]; v[1] = v[3]; v[3] = t; }
    for (const i of [0, 1, 2, 0, 2, 3]) {
      const { p, c: col } = v[i];
      this.p.push(p[0], p[1], p[2]); this.n.push(n[0], n[1], n[2]); this.c.push(col[0], col[1], col[2]);
      if (Math.abs(n[0]) > 0.5) this.u.push(p[2] * uvs, p[1] * uvs);
      else if (Math.abs(n[1]) > 0.5) this.u.push(p[0] * uvs, p[2] * uvs);
      else this.u.push(p[0] * uvs, p[1] * uvs);
    }
  }
  box(x0, y0, z0, x1, y1, z1, tint, skip = {}, baseY = null, uvs = 0.5) {
    const col = (y) => { const k = baseY === null ? 1 : (y - baseY < 0.02 ? 0.55 : (y - baseY > FH - 0.05 ? 0.85 : 1)); return [tint.r * k, tint.g * k, tint.b * k]; };
    const F = (pts, n) => this.quad(pts, n, pts.map((p) => col(p[1])), uvs);
    if (!skip.px) F([[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]], [1, 0, 0]);
    if (!skip.nx) F([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0]);
    if (!skip.py) F([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [0, 1, 0]);
    if (!skip.ny) F([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0]);
    if (!skip.pz) F([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1]);
    if (!skip.nz) F([[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], [0, 0, -1]);
  }
  mesh(mat) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat); m.matrixAutoUpdate = false; return m;
  }
}
const levelSpawns = []; // {type,f,x,z}
const pickups = [];
const fires = [];
const checkpoints = [];
function cornerAO(f, cx, cz) {
  let n = 0;
  for (const [dx, dz] of [[-1, -1], [0, -1], [-1, 0], [0, 0]]) if (isWallish(cell(f, cx + dx + 0.5, cz + dz + 0.5))) n++;
  return [1, 0.82, 0.68, 0.58, 0.5][n];
}
function buildLevel() {
  const gW = new GB(), gP = new GB(), gF = new GB(), gC = new GB(), gK = new GB(), gM = new GB(), gL = new GB(), gS = new GB();
  const DIRS = { px: [1, 0], nx: [-1, 0], pz: [0, 1], nz: [0, -1] };
  const f = 0, by = 0, tint = TINT, white = new THREE.Color(1, 1, 1);
  for (let z = 0; z < ROWS; z++) for (let x = 0; x < COLS; x++) {
    const c = cell(0, x, z);
    const nb = (d) => cell(0, x + DIRS[d][0] + 0.5, z + DIRS[d][1] + 0.5);
    if (c === '#' || c === 'i') {
      // Außenseite Beton, Innenseite Putz: Flächen nach Nachbar-Typ aufteilen
      for (const d in DIRS) {
        const n = nb(d); if (n === '#' || n === 'i') continue;
        const outside = n === ' ';
        const gb = c === '#' && outside ? gW : gP;
        const skip = { px: true, nx: true, py: true, ny: true, pz: true, nz: true }; skip[d] = false;
        gb.box(x, by, z, x + 1, by + FH, z + 1, c === '#' && outside ? white : tint, skip, by);
      }
      gW.box(x, FH, z, x + 1, FH + 0.35, z + 1, white, { ny: true }, null); // Dachkante
    } else if (c === 'w') {
      const skip = { ny: true };
      for (const d in DIRS) if ('#iw'.includes(nb(d))) skip[d] = true;
      gW.box(x, by, z, x + 1, by + 1.0, z + 1, white, skip, by);
      gW.box(x, by + 2.15, z, x + 1, by + FH + 0.35, z + 1, white, { ...skip, ny: false }, by);
      gM.box(x - 0.01, by + 0.97, z + 0.35, x + 1.01, by + 1.04, z + 0.65, new THREE.Color(0.8, 0.8, 0.8)); // Fensterbank
      gM.box(x + 0.47, by + 1.0, z + 0.45, x + 0.53, by + 2.15, z + 0.55, new THREE.Color(0.6, 0.6, 0.6)); // Gitterstab
    } else if (c === 'c') {
      const k = 0.07;
      gK.box(x + k, by, z + k, x + 1 - k, by + 0.95, z + 1 - k, white, { ny: true }, null, 1 / 0.86);
    } else if (c === 'b') {
      gS.box(x - 0.02, by, z + 0.15, x + 1.02, by + 1.05, z + 0.85, white, { ny: true }, null, 1.0);
    }
    // Boden
    if (isWalk(c) || c === 'c' || c === 'b') {
      const cols = [[x, z], [x + 1, z], [x + 1, z + 1], [x, z + 1]].map(([cx, cz]) => { const a = cornerAO(f, cx, cz) * (c === 'o' || c === 'X' ? 1.05 : 0.92); return [a, a, a]; });
      gF.quad([[x, by, z], [x + 1, by, z], [x + 1, by, z + 1], [x, by, z + 1]], [0, 1, 0], cols, 0.4);
    }
    // Decke (nicht über dem Innenhof)
    if (c !== '#' && c !== 'i' && c !== 'w' && !inYard(x, z)) {
      const cy = FH - 0.002;
      const cols = [[x, z], [x + 1, z], [x + 1, z + 1], [x, z + 1]].map(([cx, cz]) => { const a = cornerAO(f, cx, cz) * 0.85; return [a, a, a]; });
      gC.quad([[x, cy, z], [x + 1, cy, z], [x + 1, cy, z + 1], [x, cy, z + 1]], [0, -1, 0], cols, 0.5);
      if (x % 4 === 1 && z % 3 === 1 && !isDoorway(x, z)) gL.box(x + 0.1, cy - 0.05, z + 0.38, x + 0.9, cy, z + 0.62, srnd() < 0.2 ? new THREE.Color(0.18, 0.18, 0.18) : new THREE.Color(1, 0.96, 0.86));
      // Stirnseite der Decke zum Innenhof
      for (const d in DIRS) {
        if (!inYard(x + DIRS[d][0], z + DIRS[d][1])) continue;
        const skip = { px: true, nx: true, py: true, ny: true, pz: true, nz: true }; skip[d] = false;
        gW.box(x, FH, z, x + 1, FH + 0.35, z + 1, white, skip, null);
        skip.ny = false; gW.box(x, FH - 0.25, z, x + 1, FH, z + 1, new THREE.Color(0.7, 0.7, 0.7), { ...skip, ny: true }, null);
      }
      if (c !== 'c' && c !== 'b' && isDoorway(x, z)) { // Türsturz
        const l = cell(0, x - 1, z);
        if (l === 'i' || l === '#') gP.box(x, 2.25, z + 0.3, x + 1, FH, z + 0.7, tint, {}, null);
        else gP.box(x + 0.3, 2.25, z, x + 0.7, FH, z + 1, tint, {}, null);
        gM.box(x, 2.2, z + 0.28, x + 1, 2.25, z + 0.72, new THREE.Color(0.5, 0.5, 0.5));
      }
    }
    if ('EHDR'.includes(c)) levelSpawns.push({ type: c, f: 0, x: x + 0.5, z: z + 0.5 });
    if (c === 'a') pickups.push({ f: 0, x: x + 0.5, z: z + 0.5 });
    if (c === 'P') checkpoints[0] = new THREE.Vector3(x + 0.5, 0, z + 0.5);
    if (c === 'X') G.extractPos.set(x + 0.5, 0, z + 0.5);
    // Schutt
    if (isWalk(c) && c !== 'X' && srnd() < 0.1) {
      for (let i = 0; i < 4; i++) {
        const px = x + srnd() * 0.8 + 0.1, pz = z + srnd() * 0.8 + 0.1, s = 0.04 + srnd() * 0.16;
        gW.box(px - s, 0, pz - s * 0.7, px + s, s * 0.7, pz + s * 0.7, new THREE.Color(0.7, 0.68, 0.64), { ny: true });
      }
    }
  }
  [gW.mesh(M.wall), gP.mesh(M.plaster), gF.mesh(M.floor), gC.mesh(M.ceil), gK.mesh(M.crate), gM.mesh(M.metal), gL.mesh(M.lamp), gS.mesh(M.sandbag)].forEach((m) => scene.add(m));
}

// ---------------- Umgebung ----------------
function buildEnvironment() {
  const sky = new THREE.Mesh(new THREE.SphereGeometry(450, 32, 16), new THREE.MeshBasicMaterial({ map: texSky, side: THREE.BackSide, fog: false, depthWrite: false }));
  sky.position.set(12, 0, 7); sky.renderOrder = -10; scene.add(sky);
  texLoader.load('hf/sky.jpg', (t) => {
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = maxAniso;
    const R = 420, H = (2 * Math.PI * R) / (t.image.width / t.image.height);
    const pano = new THREE.Mesh(new THREE.CylinderGeometry(R, R, H, 64, 1, true), new THREE.MeshBasicMaterial({ map: t, side: THREE.BackSide, fog: false, depthWrite: false }));
    pano.position.set(16, H * 0.08, 8); pano.renderOrder = -9; scene.add(pano);
  }, undefined, () => {});
  const sunGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: texGlow, color: 0xffa050, fog: false, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  sunGlow.position.copy(sun.position).normalize().multiplyScalar(400).add(new THREE.Vector3(12, -20, 7)); sunGlow.scale.setScalar(120); scene.add(sunGlow);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), M.ground);
  ground.rotation.x = -Math.PI / 2; ground.position.set(12, -0.02, 7); scene.add(ground);
  // Ruinen-Silhouetten
  const gR = new GB(), gWin = new GB();
  const dark = new THREE.Color(1, 1, 1);
  for (let i = 0; i < 70; i++) {
    const a = rnd(0, Math.PI * 2), d = rnd(40, 170), w = rnd(6, 18), h = rnd(6, 40), dd = rnd(6, 16);
    const cx = 12 + Math.cos(a) * d, cz = 7 + Math.sin(a) * d;
    gR.box(cx - w / 2, 0, cz - dd / 2, cx + w / 2, h, cz + dd / 2, dark);
    if (Math.random() < 0.55) for (let k = 0; k < 6; k++) { // brennende Fenster
      const wy = rnd(2, h - 2), wx = cx + rnd(-w / 2 + 1, w / 2 - 1), side = Math.random() < 0.5 ? -1 : 1;
      gWin.box(wx - 0.6, wy, cz + side * dd / 2 - 0.05, wx + 0.6, wy + 1.2, cz + side * dd / 2 + 0.05, new THREE.Color(1, rnd(0.4, 0.8), 0.3));
    }
    if (Math.random() < 0.18) fires.push(addFire(new THREE.Vector3(cx, h, cz), rnd(4, 9), true));
  }
  // Autowracks & Sandsäcke ums Gebäude
  for (let i = 0; i < 9; i++) {
    const side = i % 4, t = rnd(0, 1);
    const cx = side < 2 ? -6 + t * 44 : (side === 2 ? -7 : 39), cz = side === 0 ? -6 : side === 1 ? 22 : -4 + t * 24;
    gR.box(cx - 1, 0, cz - 2.2, cx + 1, 1.3, cz + 2.2, dark);
    gR.box(cx - 0.9, 1.3, cz - 1, cx + 0.9, 1.9, cz + 1, dark);
  }
  const ruins = gR.mesh(M.ruin); scene.add(ruins);
  const wins = gWin.mesh(M.ruinWin); scene.add(wins);
  for (let i = 0; i < 7; i++) {
    const a = rnd(0, Math.PI * 2), d = rnd(30, 90);
    smokeColumns.push(new THREE.Vector3(12 + Math.cos(a) * d, 0, 7 + Math.sin(a) * d));
    fires.push(addFire(new THREE.Vector3(12 + Math.cos(a) * d, 0.5, 7 + Math.sin(a) * d), 5, true));
  }
}
const smokeColumns = [];
function addFire(pos, size, far = false) {
  const s = new THREE.Sprite(M.fire); s.position.copy(pos).add(new THREE.Vector3(0, size * 0.35, 0)); s.scale.set(size, size * 1.3, 1);
  if (far) s.material = M.fire;
  scene.add(s); return { s, base: size, pos: pos.clone() };
}
// Brennfässer drinnen
function addBarrels() {
  const spots = [[0, 5.5, 5.5], [0, 20.5, 1.5], [0, 15.5, 13.5], [0, 29.5, 13.5], [0, 2.5, 10.5]];
  const g = new THREE.CylinderGeometry(0.28, 0.28, 0.85, 12);
  const mat = new THREE.MeshLambertMaterial({ color: 0x3b2a1f });
  for (const [f, x, z] of spots) {
    const m = new THREE.Mesh(g, mat); m.position.set(x, f * FH + 0.425, z); scene.add(m);
    fires.push(addFire(new THREE.Vector3(x, f * FH + 0.8, z), 0.9));
  }
}

// =====================================================================
//  AUDIO (prozedural)
// =====================================================================
let AC = null, master = null, noiseBuf = null;
function audio() {
  if (!AC) {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    const comp = AC.createDynamicsCompressor(); comp.connect(AC.destination);
    master = AC.createGain(); master.gain.value = 0.9; master.connect(comp);
    noiseBuf = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    startAmbience();
  }
  if (AC.state === 'suspended') AC.resume();
  return AC;
}
function setP(p, pos) {
  if (p.positionX) { p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z; } else p.setPosition(pos.x, pos.y, pos.z);
}
function sfx(type, pos, vol = 1) {
  if (!AC) return;
  const ac = AC, t = ac.currentTime;
  let out = ac.createGain(); out.gain.value = vol; out.connect(master);
  if (pos) { const p = ac.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = 1.5; p.rolloffFactor = 0.9; setP(p, pos); p.connect(out); out = p; }
  const N = (d, f0, f1, v, ft = 'lowpass', q = 0.7, delay = 0) => {
    const s = ac.createBufferSource(); s.buffer = noiseBuf;
    const f = ac.createBiquadFilter(); f.type = ft; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t + delay); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + delay + d);
    const g = ac.createGain(); g.gain.setValueAtTime(v, t + delay); g.gain.exponentialRampToValueAtTime(0.001, t + delay + d);
    s.connect(f).connect(g).connect(out); s.start(t + delay, Math.random()); s.stop(t + delay + d + 0.05);
  };
  const T = (d, f0, f1, v, w = 'sine', delay = 0) => {
    const o = ac.createOscillator(); o.type = w;
    o.frequency.setValueAtTime(f0, t + delay); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + delay + d);
    const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t + delay); g.gain.linearRampToValueAtTime(v, t + delay + 0.005); g.gain.exponentialRampToValueAtTime(0.001, t + delay + d);
    o.connect(g).connect(out); o.start(t + delay); o.stop(t + delay + d + 0.05);
  };
  switch (type) {
    case 'shot': N(0.25, 8000, 220, 0.9); N(0.04, 14000, 5000, 0.6, 'highpass'); T(0.13, 150, 38, 1.0); N(0.5, 900, 120, 0.18, 'lowpass', 0.7, 0.05); break;
    case 'eshot': N(0.22, 5200, 350, 0.75, 'bandpass', 1.1); T(0.09, 260, 70, 0.45, 'square'); break;
    case 'hit': T(0.05, 1900, 1500, 0.22, 'square'); N(0.06, 3000, 800, 0.3, 'bandpass', 2); break;
    case 'headshot': T(0.06, 2600, 2400, 0.25, 'square'); T(0.1, 3400, 3200, 0.2, 'triangle', 0.04); break;
    case 'helmet': T(0.25, 2200, 1900, 0.3, 'triangle'); T(0.2, 3300, 3100, 0.15, 'sine'); break;
    case 'die': T(0.25, 220, 80, 0.3, 'sawtooth'); N(0.3, 1200, 200, 0.4); break;
    case 'impact': N(0.08, 5000, 1200, 0.35, 'bandpass', 1.5); break;
    case 'explode': N(1.6, 3000, 40, 1.0); T(1.0, 80, 22, 1.0); N(0.35, 9000, 1500, 0.5, 'highpass'); N(2.5, 600, 60, 0.3, 'lowpass', 0.7, 0.2); break;
    case 'distant': N(2.5, 500, 30, 0.6); T(1.5, 50, 20, 0.5); break;
    case 'reload': T(0.04, 1200, 900, 0.3, 'square'); N(0.05, 3000, 1500, 0.3, 'bandpass', 2, 0.05); T(0.05, 700, 500, 0.35, 'square', 0.6); break;
    case 'rack': N(0.07, 4000, 2000, 0.5, 'bandpass', 2); T(0.05, 900, 600, 0.3, 'square', 0.09); N(0.05, 2500, 1500, 0.4, 'bandpass', 2, 0.12); break;
    case 'empty': T(0.03, 1500, 1400, 0.3, 'square'); break;
    case 'hurt': T(0.22, 180, 70, 0.6, 'sawtooth'); N(0.2, 1500, 200, 0.6); break;
    case 'whiz': N(0.22, 4200, 900, 0.5, 'bandpass', 5); break;
    case 'heart': T(0.12, 70, 45, 0.8); T(0.12, 65, 40, 0.6, 'sine', 0.22); break;
    case 'pickup': T(0.1, 600, 900, 0.3, 'triangle'); T(0.15, 900, 1300, 0.3, 'triangle', 0.1); break;
    case 'pin': T(0.04, 2500, 2400, 0.25, 'square'); N(0.05, 6000, 3000, 0.3, 'highpass', 1, 0.05); break;
    case 'bounce': T(0.06, 900, 600, 0.25, 'triangle'); break;
    case 'alert': T(0.3, 520, 520, 0.18, 'square'); T(0.3, 390, 390, 0.18, 'square', 0.32); break;
    case 'clear': [523, 659, 784, 1047].forEach((f, i) => T(0.35, f, f, 0.22, 'triangle', i * 0.13)); break;
    case 'click': T(0.03, 800, 700, 0.2, 'square'); break;
    case 'heli': N(3.5, 300, 200, 0.4, 'lowpass'); for (let i = 0; i < 16; i++) N(0.09, 500, 120, 0.5, 'lowpass', 1, i * 0.2); break;
  }
}
function startAmbience() {
  const s = AC.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
  const f = AC.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 380;
  const g = AC.createGain(); g.gain.value = 0.07;
  s.connect(f).connect(g).connect(master); s.start();
}
const _lf = new THREE.Vector3(), _lu = new THREE.Vector3(), _lp = new THREE.Vector3(), _lq = new THREE.Quaternion();
function updateListener() {
  if (!AC) return;
  camera.getWorldPosition(_lp); camera.getWorldQuaternion(_lq);
  _lf.set(0, 0, -1).applyQuaternion(_lq); _lu.set(0, 1, 0).applyQuaternion(_lq);
  const L = AC.listener;
  if (L.positionX) {
    L.positionX.value = _lp.x; L.positionY.value = _lp.y; L.positionZ.value = _lp.z;
    L.forwardX.value = _lf.x; L.forwardY.value = _lf.y; L.forwardZ.value = _lf.z;
    L.upX.value = _lu.x; L.upY.value = _lu.y; L.upZ.value = _lu.z;
  } else { L.setPosition(_lp.x, _lp.y, _lp.z); L.setOrientation(_lf.x, _lf.y, _lf.z, _lu.x, _lu.y, _lu.z); }
}

// =====================================================================
//  EFFEKTE
// =====================================================================
const PMAX = 600;
const pGeo = new THREE.BufferGeometry();
const pPos = new Float32Array(PMAX * 3).fill(-999), pCol = new Float32Array(PMAX * 3);
pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
const pts = new THREE.Points(pGeo, new THREE.PointsMaterial({ size: 0.035, map: texGlow, vertexColors: true, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
pts.frustumCulled = false; scene.add(pts);
const parts = Array.from({ length: PMAX }, () => ({ life: 0, max: 1, v: new THREE.Vector3(), c: new THREE.Color(), g: 1 }));
let pIdx = 0;
function emit(pos, n, color, speed, life, normal = null, grav = 1) {
  const col = new THREE.Color(color);
  for (let i = 0; i < n; i++) {
    const p = parts[pIdx]; const k = pIdx * 3; pIdx = (pIdx + 1) % PMAX;
    p.life = p.max = life * rnd(0.5, 1); p.g = grav; p.c.copy(col);
    p.v.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize().multiplyScalar(speed * rnd(0.3, 1));
    if (normal) p.v.addScaledVector(normal, speed * 0.8);
    pPos[k] = pos.x; pPos[k + 1] = pos.y; pPos[k + 2] = pos.z;
  }
}
function updateParticles(dt) {
  for (let i = 0; i < PMAX; i++) {
    const p = parts[i], k = i * 3;
    if (p.life <= 0) { if (pPos[k + 1] > -900) { pPos[k + 1] = -999; pCol[k] = pCol[k + 1] = pCol[k + 2] = 0; } continue; }
    p.life -= dt; p.v.y -= 9.8 * p.g * dt; p.v.multiplyScalar(1 - 1.5 * dt);
    pPos[k] += p.v.x * dt; pPos[k + 1] += p.v.y * dt; pPos[k + 2] += p.v.z * dt;
    const a = Math.max(0, p.life / p.max);
    pCol[k] = p.c.r * a; pCol[k + 1] = p.c.g * a; pCol[k + 2] = p.c.b * a;
  }
  pGeo.attributes.position.needsUpdate = true; pGeo.attributes.color.needsUpdate = true;
}
// Rauch
const smokes = [];
for (let i = 0; i < 40; i++) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: texSmoke, color: 0x77716a, transparent: true, depthWrite: false, opacity: 0 }));
  s.visible = false; scene.add(s); smokes.push({ s, life: 0, max: 1, grow: 1, v: new THREE.Vector3() });
}
let sIdx = 0;
function puff(pos, size, life, color = 0x77716a, rise = 0.3) {
  const o = smokes[sIdx]; sIdx = (sIdx + 1) % smokes.length;
  o.s.visible = true; o.s.position.copy(pos); o.s.scale.setScalar(size); o.s.material.color.setHex(color);
  o.s.material.rotation = rnd(0, 6.28);
  o.life = o.max = life; o.grow = size * 1.8; o.v.set(rnd(-0.2, 0.2), rise, rnd(-0.2, 0.2));
}
function updateSmoke(dt) {
  for (const o of smokes) {
    if (o.life <= 0) { o.s.visible = false; continue; }
    o.life -= dt; const k = o.life / o.max;
    o.s.position.addScaledVector(o.v, dt);
    o.s.scale.addScalar(o.grow * dt / o.max);
    o.s.material.opacity = Math.min(1, k * 1.5) * 0.85;
  }
}
// Einschusslöcher
const decalGeo = new THREE.CircleGeometry(0.03, 7);
const decals = [];
for (let i = 0; i < 60; i++) { const d = new THREE.Mesh(decalGeo, M.decal); d.visible = false; scene.add(d); decals.push(d); }
let dIdx = 0;
function addDecal(p, n) {
  const d = decals[dIdx]; dIdx = (dIdx + 1) % decals.length;
  d.visible = true; d.position.copy(p).addScaledVector(n, 0.004);
  d.lookAt(_m1.copy(d.position).add(n)); d.rotation.z = rnd(0, 6); d.scale.setScalar(rnd(0.7, 1.3));
}
// Leuchtspur / Laser (Einheitszylinder entlang +Z)
const unitCyl = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true); unitCyl.rotateX(Math.PI / 2); unitCyl.translate(0, 0, 0.5);
const tracers = [];
for (let i = 0; i < 12; i++) { const m = new THREE.Mesh(unitCyl, M.tracer.clone()); m.visible = false; scene.add(m); tracers.push({ m, life: 0 }); }
let tIdx = 0;
function tracer(a, b) {
  const t = tracers[tIdx]; tIdx = (tIdx + 1) % tracers.length;
  t.m.visible = true; t.life = 0.06; t.m.position.copy(a); t.m.lookAt(b);
  t.m.scale.set(0.006, 0.006, a.distanceTo(b)); t.m.material.opacity = 1;
}
function updateTracers(dt) { for (const t of tracers) if (t.life > 0) { t.life -= dt; t.m.material.opacity = Math.max(0, t.life / 0.06); if (t.life <= 0) t.m.visible = false; } }
let flashT = 0;
function lightFlash(pos, intensity = 6, dur = 0.05) { flashLight.position.copy(pos); flashLight.intensity = intensity; flashT = dur; }

// =====================================================================
//  UI-PANELS (Canvas-Texturen)
// =====================================================================
class Panel {
  constructor(w, h, cw, ch, overlay = true) {
    this.c = document.createElement('canvas'); this.c.width = cw; this.c.height = ch;
    this.g = this.c.getContext('2d');
    this.tex = new THREE.CanvasTexture(this.c); this.tex.colorSpace = THREE.SRGBColorSpace;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthTest: !overlay, depthWrite: false, fog: false }));
    this.mesh.renderOrder = overlay ? 999 : 10;
  }
  draw(fn) { const { g, c } = this; g.clearRect(0, 0, c.width, c.height); fn(g, c.width, c.height); this.tex.needsUpdate = true; }
}
function rrect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
const msg = new Panel(1.0, 0.56, 1024, 576); scene.add(msg.mesh); msg.mesh.visible = false;
const toastP = new Panel(0.7, 0.12, 1024, 176); scene.add(toastP.mesh); toastP.mesh.visible = false;
let toastT = 0, msgSnap = true;
function showMsg(title, lines, accent = '#ffb347') {
  msg.draw((g, w, h) => {
    g.fillStyle = 'rgba(12,13,10,0.88)'; rrect(g, 8, 8, w - 16, h - 16, 26); g.fill();
    g.strokeStyle = accent; g.lineWidth = 4; rrect(g, 8, 8, w - 16, h - 16, 26); g.stroke();
    g.fillStyle = accent; g.fillRect(40, 118, 180, 6);
    g.font = 'bold 74px "Arial Black", Impact, sans-serif'; g.fillStyle = '#f2ead8'; g.textAlign = 'left';
    g.fillText(title, 40, 100);
    g.font = '38px Arial, sans-serif'; g.fillStyle = '#d8d2c2';
    lines.forEach((l, i) => { if (l.startsWith('!')) { g.fillStyle = accent; g.font = 'bold 40px Arial'; g.fillText(l.slice(1), 40, 190 + i * 54); g.fillStyle = '#d8d2c2'; g.font = '38px Arial'; } else g.fillText(l, 40, 190 + i * 54); });
  });
  msg.mesh.visible = true; msgSnap = true;
}
function hideMsg() { msg.mesh.visible = false; }
function toast(text, sub = '', color = '#ffb347', dur = 2.2) {
  toastP.draw((g, w, h) => {
    const gr = g.createLinearGradient(0, 0, w, 0);
    gr.addColorStop(0, 'rgba(10,10,8,0)'); gr.addColorStop(0.2, 'rgba(10,10,8,0.8)'); gr.addColorStop(0.8, 'rgba(10,10,8,0.8)'); gr.addColorStop(1, 'rgba(10,10,8,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.textAlign = 'center'; g.fillStyle = color; g.font = 'bold 66px "Arial Black", Impact, sans-serif'; g.fillText(text, w / 2, sub ? 78 : 108);
    if (sub) { g.fillStyle = '#e8e0cc'; g.font = '38px Arial'; g.fillText(sub, w / 2, 140); }
  });
  toastP.mesh.visible = true; toastT = dur; toastSnap = true;
}
let toastSnap = true;
const _hp = new THREE.Vector3(), _hq = new THREE.Quaternion(), _fw = new THREE.Vector3(), _tg = new THREE.Vector3();
function follow(mesh, dist, yOff, dt, snap) {
  camera.getWorldPosition(_hp); camera.getWorldQuaternion(_hq);
  _fw.set(0, 0, -1).applyQuaternion(_hq); _fw.y = 0; if (_fw.lengthSq() < 1e-4) _fw.set(0, 0, -1); _fw.normalize();
  _tg.copy(_hp).addScaledVector(_fw, dist); _tg.y = _hp.y + yOff;
  if (snap) mesh.position.copy(_tg); else mesh.position.lerp(_tg, 1 - Math.exp(-2.5 * dt));
  mesh.lookAt(_hp);
}
// Handgelenk-HUD
const wrist = new Panel(0.17, 0.095, 512, 288, false);
const ammoP = new Panel(0.07, 0.035, 256, 128, false);
let hudDirty = true, hudT = 0;
function drawHUD() {
  wrist.draw((g, w, h) => {
    g.fillStyle = 'rgba(10,12,9,0.9)'; rrect(g, 4, 4, w - 8, h - 8, 22); g.fill();
    g.strokeStyle = '#ffb347'; g.lineWidth = 3; rrect(g, 4, 4, w - 8, h - 8, 22); g.stroke();
    g.font = 'bold 30px Arial'; g.fillStyle = '#ffb347'; g.fillText(FLOOR_SHORT[G.pf] + ' · ' + objectiveShort(), 22, 46);
    g.fillStyle = '#333'; g.fillRect(22, 66, w - 44, 30);
    const hp = Math.max(0, G.hp) / 100; g.fillStyle = hp > 0.5 ? '#7bd36b' : hp > 0.25 ? '#f0c040' : '#ff4a3a';
    g.fillRect(22, 66, (w - 44) * hp, 30);
    g.fillStyle = '#fff'; g.font = 'bold 24px Arial'; g.fillText('HP ' + Math.ceil(Math.max(0, G.hp)), 30, 90);
    g.font = 'bold 40px Arial'; g.fillStyle = '#f2ead8';
    g.fillText(`${G.ammo}/${G.reserve}`, 22, 150); g.fillText('◆ ' + G.grenades, 300, 150);
    g.font = '26px Arial'; g.fillStyle = '#c8c0ad';
    g.fillText(`Punkte ${G.score}   Kills ${G.kills}`, 22, 200);
    g.fillText(G.objective, 22, 246);
  });
  ammoP.draw((g, w, h) => {
    g.fillStyle = 'rgba(5,6,5,0.85)'; g.fillRect(0, 0, w, h);
    g.textAlign = 'center'; g.font = 'bold 84px monospace';
    g.fillStyle = G.reloading > 0 ? '#ffb347' : G.ammo <= 8 ? '#ff4a3a' : '#9dff8a';
    g.fillText(G.reloading > 0 ? 'RLD' : String(G.ammo).padStart(2, '0'), w / 2, 98);
  });
  hudDirty = false;
}

// =====================================================================
//  SPIELER-WAFFE
// =====================================================================
function bx(parent, w, h, d, mat, x, y, z, rx = 0) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.rotation.x = rx; parent.add(m); return m; }
function makeRifle() {
  const g = new THREE.Group();
  bx(g, 0.05, 0.065, 0.3, M.gun, 0, 0, 0);
  bx(g, 0.056, 0.058, 0.2, M.gunTan, 0, 0.002, -0.23);
  for (let i = 0; i < 5; i++) bx(g, 0.058, 0.008, 0.012, M.gun, 0, 0.032, -0.15 - i * 0.035);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.2, 8), M.gun); barrel.rotation.x = Math.PI / 2; barrel.position.set(0, 0.008, -0.42); g.add(barrel);
  const brake = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.05, 8), M.black); brake.rotation.x = Math.PI / 2; brake.position.set(0, 0.008, -0.53); g.add(brake);
  bx(g, 0.032, 0.13, 0.06, M.black, 0, -0.09, -0.04, 0.22);
  bx(g, 0.03, 0.09, 0.04, M.gun, 0, -0.07, 0.09, -0.35);
  bx(g, 0.042, 0.07, 0.17, M.gunTan, 0, -0.012, 0.22);
  bx(g, 0.044, 0.09, 0.03, M.black, 0, -0.02, 0.31);
  bx(g, 0.012, 0.012, 0.22, M.gun, 0, 0.04, -0.02); // Schiene
  // Rotpunkt
  bx(g, 0.034, 0.04, 0.06, M.black, 0, 0.068, 0.0);
  const lens = new THREE.Mesh(new THREE.PlaneGeometry(0.024, 0.026), new THREE.MeshBasicMaterial({ color: 0x223322, transparent: true, opacity: 0.35 })); lens.position.set(0, 0.07, 0.031); g.add(lens);
  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.0016, 6, 4), M.red); dot.position.set(0, 0.07, -0.03); g.add(dot);
  // Laser-Modul
  bx(g, 0.02, 0.02, 0.05, M.black, 0.035, 0, -0.27);
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.008, -0.56); g.add(muzzle);
  const laserOrigin = new THREE.Object3D(); laserOrigin.position.set(0.035, 0, -0.3); g.add(laserOrigin);
  const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: texFlash, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  flash.position.copy(muzzle.position).add(new THREE.Vector3(0, 0, -0.05)); flash.scale.setScalar(0.2); flash.visible = false; g.add(flash);
  return { g, muzzle, flash, laserOrigin };
}
const rifle = makeRifle();
const gunRig = new THREE.Group(); // Halterung
const gunKick = new THREE.Group(); gunRig.add(gunKick); gunKick.add(rifle.g);
rifle.g.position.set(0, -0.035, 0.07);
ammoP.mesh.position.set(-0.033, 0.03, 0.08); ammoP.mesh.rotation.set(-0.5, -0.5, 0); rifle.g.add(ammoP.mesh);
const laser = new THREE.Mesh(unitCyl, M.laser); scene.add(laser); laser.visible = false;
const laserDot = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), M.red); scene.add(laserDot); laserDot.visible = false;
// Linke Hand
function makeGlove() {
  const g = new THREE.Group();
  bx(g, 0.07, 0.03, 0.09, M.glove, 0, 0, 0.01);
  for (let i = 0; i < 4; i++) bx(g, 0.015, 0.02, 0.06, M.glove, -0.025 + i * 0.017, -0.005, -0.06, 0.4);
  bx(g, 0.018, 0.02, 0.05, M.glove, 0.045, 0, -0.01, 0).rotation.y = -0.6;
  bx(g, 0.075, 0.035, 0.06, M.uniformDark, 0, 0, 0.08);
  return g;
}
const glove = makeGlove();
const grenadeGeo = new THREE.SphereGeometry(0.045, 10, 8);
const grenadeMat = new THREE.MeshLambertMaterial({ color: 0x4a5236 });
const heldGrenade = new THREE.Mesh(grenadeGeo, grenadeMat); heldGrenade.visible = false; heldGrenade.position.set(0, 0.0, -0.04); glove.add(heldGrenade);

// =====================================================================
//  GEGNER
// =====================================================================
const enemies = [], enemyParts = [];
function makeSoldier(heavy) {
  const g = new THREE.Group();
  const body = heavy ? M.heavy : M.uniform;
  const hipL = new THREE.Group(); hipL.position.set(-0.11, 0.86, 0); g.add(hipL);
  const hipR = new THREE.Group(); hipR.position.set(0.11, 0.86, 0); g.add(hipR);
  for (const hip of [hipL, hipR]) { bx(hip, 0.15, 0.82, 0.17, M.uniformDark, 0, -0.41, 0); bx(hip, 0.16, 0.1, 0.26, M.black, 0, -0.82, 0.04); bx(hip, 0.16, 0.12, 0.08, M.black, 0, -0.42, 0.09); }
  bx(g, 0.42, 0.24, 0.22, M.uniformDark, 0, 0.9, 0);
  bx(g, 0.44, 0.56, 0.25, body, 0, 1.2, 0);
  bx(g, 0.48, 0.42, 0.32, heavy ? M.black : M.vest, 0, 1.18, 0.01);
  for (let i = -1; i <= 1; i++) bx(g, 0.11, 0.12, 0.07, M.tan, i * 0.13, 1.03, 0.18);
  bx(g, 0.22, 0.3, 0.1, M.vest, 0, 1.2, -0.2);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.115, 12, 10), M.uniformDark); head.position.set(0, 1.6, 0); g.add(head);
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), body); helmet.position.set(0, 1.62, -0.01); helmet.scale.set(1, 0.9, 1.08); g.add(helmet);
  bx(g, 0.19, 0.032, 0.03, M.visor, 0, 1.61, 0.11);
  bx(g, 0.05, 0.05, 0.05, M.black, 0, 1.73, 0.1);
  if (heavy) { bx(g, 0.62, 0.12, 0.34, M.black, 0, 1.45, 0); bx(g, 0.26, 0.18, 0.05, M.black, 0, 1.52, 0.13); }
  const armL = bx(g, 0.11, 0.48, 0.12, body, -0.27, 1.18, 0.1, -0.8);
  const armR = bx(g, 0.11, 0.48, 0.12, body, 0.27, 1.18, 0.1, -0.9);
  const gun = new THREE.Group(); gun.position.set(0.08, 1.2, 0.32); g.add(gun);
  bx(gun, 0.06, 0.08, heavy ? 0.7 : 0.55, M.gun, 0, 0, 0);
  bx(gun, 0.04, 0.12, 0.05, M.black, 0, -0.08, 0.05);
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.01, heavy ? 0.38 : 0.3); gun.add(muzzle);
  const parts = [];
  g.traverse((o) => { if (o.isMesh) parts.push(o); });
  head.userData.head = true; helmet.userData.head = true;
  if (heavy) g.scale.setScalar(1.12);
  return { g, parts, legs: [hipL, hipR], muzzle, arms: [armL, armR] };
}
function makeDrone() {
  const g = new THREE.Group();
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 10), M.heavy); g.add(core);
  bx(g, 0.8, 0.03, 0.06, M.black, 0, 0, 0).rotation.y = Math.PI / 4;
  bx(g, 0.8, 0.03, 0.06, M.black, 0, 0, 0).rotation.y = -Math.PI / 4;
  const rotors = [];
  for (const [x, z] of [[0.28, 0.28], [-0.28, 0.28], [0.28, -0.28], [-0.28, -0.28]]) {
    const r = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.01, 10), new THREE.MeshBasicMaterial({ color: 0x222222, transparent: true, opacity: 0.6 }));
    r.position.set(x, 0.04, z); g.add(r); rotors.push(r);
  }
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), M.visor); eye.position.set(0, -0.02, 0.16); g.add(eye);
  bx(g, 0.04, 0.04, 0.2, M.gun, 0, -0.14, 0.08);
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, -0.14, 0.2); g.add(muzzle);
  const parts = []; g.traverse((o) => { if (o.isMesh) parts.push(o); });
  return { g, parts, legs: [], muzzle, rotors };
}
const STATS = {
  E: { hp: 100, speed: 1.4, burst: 3, gap: 0.13, acc: 0.55, dmg: 7, aim: 0.75 },
  H: { hp: 280, speed: 0.8, burst: 7, gap: 0.09, acc: 0.5, dmg: 11, aim: 0.9 },
  D: { hp: 70, speed: 2.2, burst: 2, gap: 0.2, acc: 0.6, dmg: 7, aim: 0.6 },
  R: { hp: 100, speed: 1.6, burst: 3, gap: 0.12, acc: 0.62, dmg: 9, aim: 0.65 },
};
function spawnEnemy(sp, opts = {}) {
  const type = sp.type;
  const model = type === 'D' ? makeDrone() : makeSoldier(type === 'H');
  const st = STATS[type];
  const diff = 1 + sp.f * 0.12;
  const e = {
    ...model, type, f: sp.f, hp: st.hp, st, home: new THREE.Vector3(sp.x, sp.f * FH, sp.z),
    state: opts.climb ? 'climb' : 'idle', t: 0, alert: false, canSee: false, losT: Math.random() * 0.3,
    lastSeen: new THREE.Vector3(), goal: new THREE.Vector3(), burstLeft: 0, fireCd: 0, walk: 0, dying: 0,
    acc: Math.min(0.85, st.acc * diff), dmg: st.dmg * (1 + sp.f * 0.08), seed: Math.random() * 10, reactT: 0,
    laser: new THREE.Mesh(unitCyl, M.elaser), climb: opts.climb || null,
  };
  e.g.position.copy(e.home);
  if (type === 'D') e.g.position.y += 2.2;
  e.g.rotation.y = Math.random() * Math.PI * 2;
  if (opts.climb) { e.g.position.y -= 1.9; e.alert = true; }
  e.laser.visible = false; scene.add(e.laser);
  for (const p of e.parts) { p.userData.enemy = e; enemyParts.push(p); }
  scene.add(e.g); enemies.push(e);
  return e;
}
function removeEnemy(e) {
  scene.remove(e.g); scene.remove(e.laser);
  const i = enemies.indexOf(e); if (i >= 0) enemies.splice(i, 1);
}
const _ev = new THREE.Vector3(), _ew = new THREE.Vector3(), _eh = new THREE.Vector3();
function lerpAngle(a, b, t) { let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI; if (d < -Math.PI) d += Math.PI * 2; return a + d * t; }
function eyeOf(e, out) { out.copy(e.g.position); out.y += e.type === 'D' ? 0 : 1.55; return out; }
function pickReposition(e, head) {
  const pos = e.g.position;
  for (let i = 0; i < 12; i++) {
    const toP = _ev.set(head.x - pos.x, 0, head.z - pos.z); const dist = toP.length(); toP.normalize();
    const side = new THREE.Vector3(-toP.z, 0, toP.x).multiplyScalar((Math.random() < 0.5 ? -1 : 1) * rnd(1, 2.6));
    const fwd = toP.clone().multiplyScalar(dist > 7 ? rnd(0.5, 2.5) : rnd(-1.5, 0.5));
    const gx = pos.x + side.x + fwd.x, gz = pos.z + side.z + fwd.z;
    if (!enemyBlocked(e.f, gx, gz)) { e.goal.set(gx, pos.y, gz); return true; }
  }
  e.goal.copy(pos); return false;
}
function moveEnemy(e, target, dt, speed) {
  const pos = e.g.position;
  const d = _ew.set(target.x - pos.x, 0, target.z - pos.z); const len = d.length();
  if (len < 0.15) return true;
  d.multiplyScalar(Math.min(len, speed * dt) / len);
  if (e.type === 'D') { const nx = pos.x + d.x, nz = pos.z + d.z; if (!solidAt(nx, pos.y, nz)) { pos.x = nx; pos.z = nz; } else return true; return false; }
  let moved = false;
  if (!enemyBlocked(e.f, pos.x + d.x, pos.z)) { pos.x += d.x; moved = true; }
  if (!enemyBlocked(e.f, pos.x, pos.z + d.z)) { pos.z += d.z; moved = true; }
  return !moved;
}
function animateLegs(e, dt, moving) {
  if (!e.legs.length) return;
  if (moving) e.walk += dt * 8; else e.walk *= Math.max(0, 1 - dt * 8);
  const s = Math.sin(e.walk) * 0.55 * (moving ? 1 : Math.min(1, Math.abs(e.walk)));
  e.legs[0].rotation.x = s; e.legs[1].rotation.x = -s;
}
function aimLaser(e, head) {
  const o = e.muzzle.getWorldPosition(_ev);
  e.laser.visible = true; e.laser.position.copy(o);
  _eh.copy(head); _eh.y -= 0.35; _eh.x += Math.sin(G.time * 3 + e.seed) * 0.15;
  e.laser.lookAt(_eh); e.laser.scale.set(0.004, 0.004, o.distanceTo(_eh) * 0.97);
}
function enemyShoot(e, head) {
  const o = e.muzzle.getWorldPosition(new THREE.Vector3());
  const tgt = head.clone(); tgt.y -= Math.random() < 0.6 ? 0.25 : 0.5;
  const spread = 0.12 + 0.75 * (1 - e.acc) + (G.moving ? 0.2 : 0);
  tgt.x += rnd(-spread, spread); tgt.y += rnd(-spread * 0.6, spread * 0.6); tgt.z += rnd(-spread, spread);
  const dir = tgt.sub(o).normalize();
  spawnProjectile(o, dir, 15 + e.f * 2, e.dmg);
  sfx('eshot', o); emit(o, 6, 0xffaa44, 2, 0.12, dir, 0);
  lightFlash(o, 3, 0.04);
}
function alertFloor(f, pos, radius = 14) {
  for (const e of enemies) if (e.f === f && e.dying <= 0 && e.g.position.distanceTo(pos) < radius) { if (!e.alert) { e.alert = true; e.lastSeen.copy(pos); } }
}
function updateEnemy(e, dt, head) {
  const pos = e.g.position;
  if (e.dying > 0) {
    e.dying -= dt; const k = 1 - Math.max(0, e.dying) / 0.9;
    if (e.type === 'D') { pos.y = Math.max(e.f * FH + 0.15, pos.y - dt * 4 * k); e.g.rotation.z += dt * 6; }
    else { e.g.rotation.x = -k * k * Math.PI / 2 * 0.95; }
    if (e.dying <= -6) removeEnemy(e);
    return;
  }
  e.g.visible = e.f === G.pf || (e.f === G.pf + 1 && G.pf < 3) || e.alert;
  if (e.type === 'D') { for (const r of e.rotors) r.rotation.y += dt * 40; pos.y = e.f * FH + 2.1 + Math.sin(G.time * 2 + e.seed) * 0.15; }
  if (G.state !== 'play' || e.f !== G.pf) { e.laser.visible = false; animateLegs(e, dt, false); return; }
  e.t += dt;
  // Sichtlinie
  e.losT -= dt;
  if (e.losT <= 0) {
    e.losT = 0.25;
    const eye = eyeOf(e, new THREE.Vector3());
    const dist = eye.distanceTo(head);
    let facing = true;
    if (!e.alert) { const fwd = new THREE.Vector3(Math.sin(e.g.rotation.y), 0, Math.cos(e.g.rotation.y)); const to = head.clone().sub(eye).setY(0).normalize(); facing = fwd.dot(to) > -0.2 || dist < 3; }
    e.canSee = dist < 22 && facing && lineOfSight(eye, head);
    if (e.canSee) { if (!e.alert) { e.alert = true; e.state = 'react'; e.t = 0; e.reactT = rnd(0.35, 0.8); } e.lastSeen.copy(head); }
  }
  const look = e.alert ? (e.canSee ? head : e.lastSeen) : null;
  if (look) e.g.rotation.y = lerpAngle(e.g.rotation.y, Math.atan2(look.x - pos.x, look.z - pos.z), 1 - Math.exp(-7 * dt));
  let moving = false;
  switch (e.state) {
    case 'climb': {
      const top = e.f * FH; pos.y = Math.min(top, pos.y + dt * 1.6);
      if (pos.y >= top) { e.state = 'move'; e.goal.set(pos.x + rnd(1, 2.5) * Math.sign(12 - pos.x), top, pos.z); e.t = 0; puff(pos.clone().setY(top + 0.5), 0.8, 1.5); }
      moving = true; break;
    }
    case 'idle':
      if (e.alert) { e.state = 'search'; e.t = 0; }
      else if (e.type !== 'D' && Math.sin(G.time * 0.4 + e.seed) > 0.97) e.g.rotation.y += dt * 1.5;
      break;
    case 'react':
      if (e.t > e.reactT) { e.state = e.canSee ? 'aim' : 'search'; e.t = 0; if (e.canSee && Math.random() < 0.4) sfx('alert', pos, 0.4); }
      break;
    case 'aim':
      aimLaser(e, head);
      if (!e.canSee) { e.laser.visible = false; e.state = 'search'; e.t = 0; }
      else if (e.t > e.st.aim) { e.state = 'fire'; e.t = 0; e.burstLeft = e.st.burst; e.fireCd = 0; }
      break;
    case 'fire':
      aimLaser(e, head);
      e.fireCd -= dt;
      if (e.fireCd <= 0 && e.burstLeft > 0) { enemyShoot(e, head); e.burstLeft--; e.fireCd = e.st.gap; }
      if (e.burstLeft <= 0 && e.fireCd <= 0) { e.laser.visible = false; e.state = 'reposition'; e.t = 0; pickReposition(e, head); }
      break;
    case 'reposition':
      moving = !moveEnemy(e, e.goal, dt, e.st.speed);
      if (!moving || e.t > 2.2) { e.state = e.canSee ? 'aim' : 'search'; e.t = 0; }
      break;
    case 'search':
      if (e.canSee) { e.state = 'aim'; e.t = 0; break; }
      moving = !moveEnemy(e, e.lastSeen, dt, e.st.speed * 0.8);
      if (!moving && e.t > 1.5) { e.state = 'idle'; e.t = 0; e.alert = false; }
      if (e.t > 8) { e.state = 'idle'; e.t = 0; }
      break;
    case 'move':
      moving = !moveEnemy(e, e.goal, dt, e.st.speed);
      if (!moving || e.t > 3) { e.state = e.canSee ? 'aim' : 'search'; e.t = 0; e.lastSeen.copy(head); }
      break;
  }
  if (!['aim', 'fire'].includes(e.state)) e.laser.visible = false;
  animateLegs(e, dt, moving);
}
function separateEnemies() {
  for (let i = 0; i < enemies.length; i++) for (let j = i + 1; j < enemies.length; j++) {
    const a = enemies[i], b = enemies[j]; if (a.f !== b.f || a.dying > 0 || b.dying > 0 || a.type === 'D' || b.type === 'D') continue;
    const dx = b.g.position.x - a.g.position.x, dz = b.g.position.z - a.g.position.z, d2 = dx * dx + dz * dz;
    if (d2 < 0.36 && d2 > 1e-4) { const d = Math.sqrt(d2), push = (0.6 - d) / 2 / d; a.g.position.x -= dx * push; a.g.position.z -= dz * push; b.g.position.x += dx * push; b.g.position.z += dz * push; }
  }
}
function damageEnemy(e, head, point, dmg) {
  if (e.dying > 0) return;
  let d = dmg;
  if (head) d = e.type === 'H' ? 120 : 200;
  e.hp -= d;
  emit(point, head ? 18 : 10, head ? 0xffe0a0 : 0xffaa55, 3, 0.25);
  puff(point, 0.15, 0.6, 0x5a4a40, 0.1);
  if (e.hp <= 0) killEnemy(e, head, point);
  else {
    sfx(head && e.type === 'H' ? 'helmet' : 'hit', null, 0.8);
    if (!e.alert || e.state === 'idle') { e.alert = true; e.lastSeen.copy(G.head); e.state = 'react'; e.t = 0; e.reactT = 0.2; }
  }
}
function killEnemy(e, head, point) {
  e.dying = 0.9; e.laser.visible = false;
  for (const p of e.parts) { const i = enemyParts.indexOf(p); if (i >= 0) enemyParts.splice(i, 1); }
  G.kills++; if (head) G.headshots++;
  G.score += 100 + (head ? 50 : 0) + e.f * 25 + (e.type === 'H' ? 150 : 0);
  sfx(head ? 'headshot' : 'die', point);
  if (e.type === 'D') { emit(e.g.position, 50, 0xffa040, 5, 0.8); puff(e.g.position.clone(), 0.8, 2, 0x333333); sfx('explode', e.g.position, 0.5); lightFlash(e.g.position, 8, 0.15); }
  toast(head ? 'KOPFTREFFER' : 'AUSGESCHALTET', '+' + (100 + (head ? 50 : 0) + e.f * 25 + (e.type === 'H' ? 150 : 0)), head ? '#ff6a3a' : '#ffb347', 0.9);
  hudDirty = true;
  checkObjective();
}

// Feindliche Projektile
const projectiles = [];
const projPool = [];
function spawnProjectile(o, dir, speed, dmg) {
  const m = projPool.pop() || new THREE.Mesh(unitCyl, M.eproj);
  m.visible = true; scene.add(m);
  projectiles.push({ m, pos: o.clone(), vel: dir.clone().multiplyScalar(speed), dmg, life: 3, whiz: false });
}
const _pp = new THREE.Vector3(), _seg = new THREE.Vector3();
function segDist(p, a, b) { _seg.copy(b).sub(a); const l2 = _seg.lengthSq(); let t = l2 > 0 ? _pp.copy(p).sub(a).dot(_seg) / l2 : 0; t = Math.max(0, Math.min(1, t)); return _pp.copy(a).addScaledVector(_seg, t).distanceTo(p); }
function updateProjectiles(dt, head) {
  const torso = head.clone(); torso.y -= 0.5;
  for (let i = projectiles.length - 1; i >= 0; i--) {
    const p = projectiles[i];
    const prev = p.pos.clone(); p.pos.addScaledVector(p.vel, dt); p.life -= dt;
    p.m.position.copy(prev); p.m.lookAt(p.pos); p.m.scale.set(0.012, 0.012, Math.max(0.3, prev.distanceTo(p.pos)));
    let dead = p.life <= 0;
    if (!dead && G.state === 'play') {
      const dh = segDist(head, prev, p.pos), dtor = segDist(torso, prev, p.pos);
      if (dh < 0.17 || dtor < 0.24) { hurtPlayer(p.dmg, prev); dead = true; }
      else if (!p.whiz && dh < 1.0) { p.whiz = true; sfx('whiz', p.pos, 0.8); }
    }
    if (!dead && solidAt(p.pos.x, p.pos.y, p.pos.z)) { emit(prev, 6, 0xffb060, 2, 0.2); dead = true; if (prev.distanceTo(head) < 6) sfx('impact', prev, 0.5); }
    if (dead) { scene.remove(p.m); projPool.push(p.m); projectiles.splice(i, 1); }
  }
}

// =====================================================================
//  SPIELZUSTAND
// =====================================================================
const G = {
  state: 'menu', time: 0, hp: 100, ammo: 30, mag: 30, reserve: 150, grenades: 2, reloading: 0, fireCd: 0,
  score: 0, kills: 0, headshots: 0, pf: 0, head: new THREE.Vector3(), lastHurt: -10, vign: 0, moving: false,
  objective: '', cleared: [false, false, false, false], roofWave: 0, waveTimer: 0, startTime: 0, heartT: 0,
  laserOn: true, xr: false, extractPos: new THREE.Vector3(17.5, 0, 10.5), deaths: 0, waveSpawning: false,
};
const SAVE_KEY = 'opstock_v2';
const save = JSON.parse(localStorage.getItem(SAVE_KEY) || '{"best":0,"bestTime":0}');

const marker = new THREE.Mesh(new THREE.OctahedronGeometry(0.16), M.marker); marker.renderOrder = 998; scene.add(marker); marker.visible = false;
const vignette = new THREE.Mesh(new THREE.SphereGeometry(0.25, 16, 12), M.vignette); vignette.renderOrder = 1000; scene.add(vignette);
let heli = null;

function objectiveShort() {
  if (G.state === 'extract') return 'EVAKUIERUNG';
  if (G.state === 'win') return 'ERFOLG';
  const alive = floorAlive(0);
  return alive ? `FEINDE ${alive}` : 'GESICHERT';
}
function floorAlive() { return enemies.filter((e) => e.dying <= 0).length; }
function checkObjective() {
  if (G.state === 'play' && floorAlive() === 0 && G.waveTimer <= 0 && !G.waveSpawning) {
    if (G.roofWave === 0 && !G.cleared[0]) { G.cleared[0] = true; G.score += 500; sfx('clear'); }
    if (G.roofWave < 2) { G.waveTimer = 4; toast('VERSTÄRKUNG!', 'Feinde sprengen sich durch die Wände', '#ff6a3a', 3.5); sfx('alert'); }
    else startExtraction();
  }
  updateObjectiveText();
}
function updateObjectiveText() {
  if (G.state === 'extract') G.objective = 'In den Innenhof zum grünen Rauch!';
  else if (G.waveTimer > 0) G.objective = 'Verstärkung im Anmarsch';
  else G.objective = G.roofWave ? `Welle ${G.roofWave}/2 abwehren` : 'Stockwerk säubern';
  hudDirty = true;
}
function spawnRoofWave() {
  G.roofWave++; G.waveSpawning = true;
  const pts = levelSpawns.filter((s) => s.type === 'R');
  const n = 3 + G.roofWave * 2;
  for (let i = 0; i < n; i++) {
    const sp = pts[i % pts.length];
    setTimeout(() => {
      if (G.state !== 'play') { G.waveSpawning = false; return; }
      if (i < pts.length) breachFX(new THREE.Vector3(sp.x, 1.2, sp.z));
      const type = (G.roofWave === 2 && i === n - 1) ? 'H' : (i % 4 === 3 ? 'D' : 'R');
      const e = spawnEnemy({ ...sp, type, x: sp.x + rnd(-0.3, 0.3), z: sp.z + rnd(-0.3, 0.3) });
      e.alert = true; e.lastSeen.copy(G.head); e.state = 'search';
      if (i === n - 1) { G.waveSpawning = false; updateObjectiveText(); }
    }, 600 + i * 1100);
  }
  toast('WELLE ' + G.roofWave + '/2', '', '#ff6a3a', 2);
}
function breachFX(p) {
  sfx('explode', p); lightFlash(p, 14, 0.25);
  emit(p, 90, 0xffa040, 6, 0.9); emit(p, 50, 0x9a9080, 3, 1.6, null, 0.6);
  for (let i = 0; i < 7; i++) puff(p.clone().add(new THREE.Vector3(rnd(-0.8, 0.8), rnd(-0.6, 0.8), rnd(-0.8, 0.8))), rnd(1, 1.8), rnd(2.5, 4.5), 0x5a5550, 0.3);
  pulse('left', 0.8, 150); pulse('right', 0.8, 150);
}
function startExtraction() {
  G.state = 'extract'; sfx('heli');
  toast('EVAKUIERUNG KOMMT', 'Geh in den Innenhof zum grünen Rauch', '#9dff8a', 4);
  heli = makeHeli(); heli.position.set(G.extractPos.x - 70, 35, G.extractPos.z - 50); scene.add(heli);
  updateObjectiveText();
}
function makeHeli() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(1.1, 3.2, 6, 12), M.uniformDark); body.rotation.x = Math.PI / 2; g.add(body);
  bx(g, 0.3, 0.6, 4.5, M.uniformDark, 0, 0.4, -3.6);
  bx(g, 0.1, 1.3, 0.6, M.uniformDark, 0, 1.0, -5.7);
  const rotor = new THREE.Group(); rotor.position.y = 1.5; g.add(rotor);
  bx(rotor, 11, 0.04, 0.3, M.black, 0, 0, 0); bx(rotor, 0.3, 0.04, 11, M.black, 0, 0, 0);
  bx(g, 0.1, 0.1, 3, M.black, -1.1, -1.3, 0); bx(g, 0.1, 0.1, 3, M.black, 1.1, -1.3, 0);
  const light = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), M.red); light.position.set(0, -0.9, 1.5); g.add(light);
  g.userData.rotor = rotor;
  return g;
}

// =====================================================================
//  SPIELER-AKTIONEN
// =====================================================================
const _ao = new THREE.Vector3(), _ad = new THREE.Vector3(), _aq = new THREE.Quaternion();
const ray = new THREE.Raycaster();
function getAim() {
  if (G.xr) { rifle.muzzle.getWorldPosition(_ao); rifle.g.getWorldQuaternion(_aq); _ad.set(0, 0, -1).applyQuaternion(_aq); }
  else { camera.getWorldPosition(_ao); camera.getWorldQuaternion(_aq); _ad.set(0, 0, -1).applyQuaternion(_aq); }
  return { o: _ao, d: _ad };
}
function castShot(o, d, far = 60) {
  ray.set(o, d); ray.far = far;
  const hits = ray.intersectObjects(enemyParts, false);
  const wall = march(o, d, far);
  if (hits.length && (!wall || hits[0].distance < wall.dist)) return { enemy: hits[0].object.userData.enemy, head: !!hits[0].object.userData.head, point: hits[0].point, dist: hits[0].distance };
  if (wall) return { wall: true, point: wall.point, normal: wall.normal, dist: wall.dist };
  return null;
}
function fire() {
  G.ammo--; G.fireCd = 0.095; hudDirty = true;
  const { o, d } = getAim();
  const dir = d.clone().add(new THREE.Vector3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(0.007 + (G.moving ? 0.008 : 0))).normalize();
  const hit = castShot(o, dir);
  const mz = rifle.muzzle.getWorldPosition(new THREE.Vector3());
  let end;
  if (hit) {
    end = hit.point;
    if (hit.enemy) damageEnemy(hit.enemy, hit.head, hit.point, hit.enemy.type === 'H' ? 30 : 36);
    else { addDecal(hit.point, hit.normal); emit(hit.point, 7, 0xffc070, 2.5, 0.25, hit.normal); puff(hit.point.clone().addScaledVector(hit.normal, 0.05), 0.12, 0.8, 0x8a8278, 0.05); }
  } else end = o.clone().addScaledVector(dir, 60);
  if (Math.random() < 0.6) tracer(mz, end);
  rifle.flash.visible = true; rifle.flash.material.rotation = rnd(0, 6.28); rifle.flash.scale.setScalar(rnd(0.15, 0.26));
  lightFlash(mz, 5, 0.04);
  kick = 1;
  sfx('shot', null, 0.9);
  pulse('right', 0.7, 35);
  alertFloor(G.pf, G.head, 16);
}
let kick = 0;
function startReload() {
  if (G.reloading > 0 || G.ammo >= G.mag || G.reserve <= 0) { if (G.reserve <= 0) toast('KEINE MUNITION', 'Suche Munitionskisten', '#ff6a3a', 1.5); return; }
  G.reloading = 1.7; sfx('reload'); hudDirty = true;
}
function finishReload() {
  const need = G.mag - G.ammo, take = Math.min(need, G.reserve);
  G.ammo += take; G.reserve -= take; G.reloading = 0; sfx('rack'); hudDirty = true;
}
function hurtPlayer(dmg, from) {
  if (G.state !== 'play' && G.state !== 'extract') return;
  G.hp -= dmg; G.lastHurt = G.time; G.vign = 1; hudDirty = true;
  sfx('hurt', null, 0.7); pulse('left', 0.6, 80); pulse('right', 0.6, 80);
  if (G.hp <= 0) playerDied();
}
function playerDied() {
  G.state = 'dead'; G.deaths++; G.score = Math.max(0, G.score - 200);
  showMsg('GEFALLEN', [`Punkte: ${G.score}  (−200)`, '', '!Abzug: am Startpunkt neu einsteigen'], '#ff4a3a');
  for (const p of projectiles) scene.remove(p.m); projectiles.length = 0;
}
function respawn() {
  const cp = checkpoints[G.pf] || checkpoints[0];
  teleportTo(cp);
  G.hp = 100; G.reserve = Math.max(G.reserve, 90); G.ammo = G.mag; G.reloading = 0; G.state = heli ? 'extract' : 'play'; if (G.state === 'play' && floorAlive() === 0) setTimeout(checkObjective, 500);
  for (const e of enemies) if (e.f === G.pf && e.dying <= 0) { e.alert = false; e.state = 'idle'; e.canSee = false; }
  hideMsg(); hudDirty = true; updateObjectiveText();
}
function teleportTo(p) {
  camera.getWorldPosition(_hp);
  rig.position.x += p.x - _hp.x; rig.position.z += p.z - _hp.z; rig.position.y = p.y;
  lastValid.set(p.x, 0, p.z);
}
// Granaten
const grenades = [];
let grenadeHeld = false;
const handHist = [];
function throwGrenade(pos, vel) {
  const m = new THREE.Mesh(grenadeGeo, grenadeMat); m.position.copy(pos); scene.add(m);
  grenades.push({ m, vel: vel.clone(), fuse: 2.3 });
}
function updateGrenades(dt) {
  for (let i = grenades.length - 1; i >= 0; i--) {
    const gr = grenades[i]; gr.fuse -= dt;
    gr.vel.y -= 9.8 * dt;
    const p = gr.m.position, n = p.clone().addScaledVector(gr.vel, dt);
    if (solidAt(n.x, n.y, n.z)) {
      if (solidAt(n.x, p.y, p.z)) gr.vel.x *= -0.4;
      if (solidAt(p.x, p.y, n.z)) gr.vel.z *= -0.4;
      if (solidAt(p.x, n.y, p.z)) { gr.vel.y *= -0.35; gr.vel.x *= 0.7; gr.vel.z *= 0.7; }
      if (gr.vel.length() > 1) sfx('bounce', p, 0.6);
    } else p.copy(n);
    gr.m.rotation.x += dt * 8;
    if (gr.fuse <= 0) { explode(p.clone()); scene.remove(gr.m); grenades.splice(i, 1); }
  }
}
function explode(p) {
  sfx('explode', p); lightFlash(p, 14, 0.2);
  emit(p, 120, 0xffa040, 7, 0.9); emit(p, 60, 0xff5010, 4, 1.4);
  for (let i = 0; i < 8; i++) puff(p.clone().add(new THREE.Vector3(rnd(-0.6, 0.6), rnd(0, 0.8), rnd(-0.6, 0.6))), rnd(0.8, 1.6), rnd(2, 4), 0x4a4540, 0.4);
  const R = 5;
  for (const e of [...enemies]) {
    if (e.dying > 0) continue;
    const c = e.g.position.clone(); c.y += e.type === 'D' ? 0 : 1;
    const d = c.distanceTo(p);
    if (d < R && lineOfSight(p.clone().setY(p.y + 0.2), c)) damageEnemy(e, false, c, 260 * (1 - d / R) + 30);
  }
  const dp = G.head.distanceTo(p);
  if (dp < R && lineOfSight(p.clone().setY(p.y + 0.2), G.head)) hurtPlayer(70 * (1 - dp / R), p);
  pulse('left', 1, 200); pulse('right', 1, 200);
  alertFloor(0, p, 20);
}
function pulse(hand, v, ms) {
  const c = ctrls.find((o) => o.hand === hand);
  const h = c?.src?.gamepad?.hapticActuators?.[0];
  if (h) h.pulse(v, ms);
}

// =====================================================================
//  EINGABE
// =====================================================================
const ctrls = [0, 1].map((i) => {
  const c = renderer.xr.getController(i), grip = renderer.xr.getControllerGrip(i);
  rig.add(c); rig.add(grip);
  const o = { c, grip, src: null, hand: null, prev: {} };
  c.addEventListener('connected', (e) => { o.src = e.data; o.hand = e.data.handedness; attachHand(o); });
  c.addEventListener('disconnected', () => { o.src = null; });
  return o;
});
function attachHand(o) {
  if (o.hand === 'right') { o.c.add(gunRig); gunRig.position.set(0, 0, 0); gunRig.rotation.set(0, 0, 0); }
  if (o.hand === 'left') {
    o.grip.add(glove); glove.position.set(0, 0, 0); glove.rotation.set(0, 0, 0);
    o.grip.add(wrist.mesh); wrist.mesh.position.set(0, 0.045, 0.1); wrist.mesh.rotation.set(-1.0, 0, 0);
  }
}
const input = { fire: false, mx: 0, mz: 0 };
function edge(now, prev, k) { return now[k] && !prev[k]; }
function pollXR() {
  input.fire = false; input.mx = input.mz = 0;
  for (const o of ctrls) {
    const gp = o.src?.gamepad; if (!gp) continue;
    const b = (i) => !!gp.buttons[i]?.pressed;
    const ax = gp.axes.length >= 4 ? gp.axes[2] : gp.axes[0] || 0, ay = gp.axes.length >= 4 ? gp.axes[3] : gp.axes[1] || 0;
    const now = { trig: b(0), grip: b(1), a: b(4), b: b(5), sx: ax, sy: ay };
    const pr = o.prev;
    if (o.hand === 'right') {
      input.fire = now.trig;
      if (edge(now, pr, 'trig')) onTrigger();
      if (edge(now, pr, 'a')) startReload();
      if (edge(now, pr, 'b')) { G.laserOn = !G.laserOn; sfx('click'); }
      if (now.sx > 0.7 && !(pr.sx > 0.7)) snapTurn(-Math.PI / 6);
      if (now.sx < -0.7 && !(pr.sx < -0.7)) snapTurn(Math.PI / 6);
    } else if (o.hand === 'left') {
      input.mx = Math.abs(ax) > 0.15 ? ax : 0; input.mz = Math.abs(ay) > 0.15 ? ay : 0;
      if (edge(now, pr, 'a')) startReload();
      if (edge(now, pr, 'b')) { G.laserOn = !G.laserOn; sfx('click'); }
      if (edge(now, pr, 'trig')) onTrigger(true);
      if (edge(now, pr, 'grip')) grabGrenade();
      if (!now.grip && pr.grip) releaseGrenade(o);
    }
    o.prev = now;
  }
}
function grabGrenade() {
  if (G.state !== 'play' && G.state !== 'extract') return;
  if (G.grenades <= 0) { toast('KEINE GRANATEN', '', '#ff6a3a', 1); return; }
  grenadeHeld = true; heldGrenade.visible = true; sfx('pin'); handHist.length = 0;
}
function releaseGrenade(o) {
  if (!grenadeHeld) return;
  grenadeHeld = false; heldGrenade.visible = false; G.grenades--; hudDirty = true;
  const pos = heldGrenade.getWorldPosition(new THREE.Vector3());
  let vel = new THREE.Vector3();
  if (handHist.length >= 4) { const a = handHist[Math.max(0, handHist.length - 6)], b = handHist[handHist.length - 1]; vel.copy(b.p).sub(a.p).divideScalar(Math.max(0.01, b.t - a.t)).multiplyScalar(1.5); }
  if (vel.length() < 1.5) { const q = o.grip.getWorldQuaternion(new THREE.Quaternion()); vel.set(0, 0.3, -1).applyQuaternion(q).normalize().multiplyScalar(5); }
  if (vel.length() > 20) vel.setLength(20);
  throwGrenade(pos, vel);
}
function onTrigger(left = false) {
  audio();
  if (G.state === 'brief') startGame();
  else if (G.state === 'dead') respawn();
  else if (G.state === 'win') { resetGame(); G.state = 'brief'; showBriefing(); }
}
function snapTurn(a) {
  camera.getWorldPosition(_hp); const before = _hp.clone();
  rig.rotation.y += a; rig.updateMatrixWorld(true);
  camera.getWorldPosition(_hp);
  rig.position.x += before.x - _hp.x; rig.position.z += before.z - _hp.z;
}
// Desktop-Steuerung
const keys = {}; let yaw = Math.PI, pitch = 0;
const canvas = renderer.domElement;
canvas.addEventListener('mousedown', (e) => {
  if (!G.preview) return;
  if (document.pointerLockElement !== canvas) { canvas.requestPointerLock(); return; }
  if (e.button === 0) { input.fireMouse = true; onTrigger(); }
  if (e.button === 2) { grabGrenade(); if (grenadeHeld) { grenadeHeld = false; heldGrenade.visible = false; G.grenades--; hudDirty = true; const q = camera.getWorldQuaternion(new THREE.Quaternion()); const p = camera.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0.2, -0.2, -0.4).applyQuaternion(q)); throwGrenade(p, new THREE.Vector3(0, 0.25, -1).applyQuaternion(q).normalize().multiplyScalar(11)); } }
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('mouseup', (e) => { if (e.button === 0) input.fireMouse = false; });
addEventListener('mousemove', (e) => { if (document.pointerLockElement === canvas) { yaw -= e.movementX * 0.0022; pitch = Math.max(-1.45, Math.min(1.45, pitch - e.movementY * 0.0022)); } });
addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (!G.preview) return;
  if (e.code === 'KeyR') startReload();
  if (e.code === 'KeyL') G.laserOn = !G.laserOn;
  if (e.code === 'Space' || e.code === 'Enter') onTrigger();
});
addEventListener('keyup', (e) => { keys[e.code] = false; });

// =====================================================================
//  BEWEGUNG
// =====================================================================
const lastValid = new THREE.Vector3();
const _mv = new THREE.Vector3();
function locomotion(dt) {
  camera.getWorldPosition(_hp);
  let mx = input.mx, mz = input.mz;
  if (G.preview) {
    mx = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0); mz = (keys.KeyS ? 1 : 0) - (keys.KeyW ? 1 : 0);
    camera.rotation.set(pitch, yaw, 0, 'YXZ');
  }
  G.moving = Math.abs(mx) + Math.abs(mz) > 0.1;
  const canMove = G.state === 'play' || G.state === 'extract';
  if (G.moving && canMove) {
    camera.getWorldQuaternion(_hq);
    const fwd = _fw.set(0, 0, -1).applyQuaternion(_hq); fwd.y = 0; fwd.normalize();
    const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
    const speed = (G.preview && keys.ShiftLeft ? 3.6 : 2.4);
    _mv.set(0, 0, 0).addScaledVector(fwd, -mz).addScaledVector(right, mx);
    if (_mv.lengthSq() > 1) _mv.normalize();
    _mv.multiplyScalar(speed * dt);
    const f = floorOf(rig.position.y);
    let nx = _hp.x + _mv.x, nz = _hp.z;
    if (blockedR(f, nx, nz)) nx = _hp.x;
    nz = _hp.z + _mv.z;
    if (blockedR(f, nx, nz)) nz = _hp.z;
    rig.position.x += nx - _hp.x; rig.position.z += nz - _hp.z;
  }
  // Physisches Gehen in Wände verhindern
  camera.getWorldPosition(_hp);
  const f = floorOf(rig.position.y);
  if (blockedR(f, _hp.x, _hp.z, 0.15)) { rig.position.x += lastValid.x - _hp.x; rig.position.z += lastValid.z - _hp.z; }
  else lastValid.set(_hp.x, 0, _hp.z);
  camera.getWorldPosition(_hp);
  const h = heightAt(_hp.x, _hp.z, rig.position.y);
  if (h !== null) { if (h < rig.position.y - 0.05) rig.position.y = Math.max(h, rig.position.y - dt * 9); else rig.position.y = h; }
  const pf = floorOf(rig.position.y);
  if (pf !== G.pf) { G.pf = pf; onFloorChange(pf); }
}
function onFloorChange(f) {
  hudDirty = true; updateObjectiveText();
  if (G.state !== 'play') return;
  toast(FLOOR_NAMES[f], floorAlive(f) ? `${floorAlive(f)} Feinde gemeldet` : 'Gesichert', '#ffb347', 2.5);
}

// =====================================================================
//  ABLAUF
// =====================================================================
function resetGame() {
  for (const e of [...enemies]) removeEnemy(e);
  enemyParts.length = 0;
  for (const g of grenades) scene.remove(g.m); grenades.length = 0;
  for (const p of projectiles) scene.remove(p.m); projectiles.length = 0;
  if (heli) { scene.remove(heli); heli = null; }
  Object.assign(G, { hp: 100, ammo: 30, reserve: 150, grenades: 2, reloading: 0, score: 0, kills: 0, headshots: 0, cleared: [false], roofWave: 0, waveTimer: 0, deaths: 0, waveSpawning: false });
  for (const s of levelSpawns) if (s.type !== 'R') spawnEnemy(s);
  for (const p of pickups) { p.taken = false; p.mesh.visible = true; }
  rig.rotation.y = 0;
  teleportTo(checkpoints[0]);
  G.pf = 0; hudDirty = true;
}
function showBriefing() {
  showMsg('OPERATION STOCKWERK', [
    'Feindliche Einheit hat das Gebäude besetzt.',
    '!Auftrag: Stockwerk säubern, zwei Wellen',
    '!Verstärkung abwehren, dann Evakuierung.',
    'Linker Stick: gehen · Rechter Stick: drehen',
    'Abzug: schießen · A/X: nachladen · B/Y: Laser',
    'Linke Grifftaste halten + werfen: Granate',
    '!Abzug drücken zum Start',
  ]);
}
function startGame() {
  G.state = 'play'; G.startTime = G.time; hideMsg();
  toast('STOCKWERK STÜRMEN', `${floorAlive()} Feinde gemeldet`, '#ffb347', 3);
  updateObjectiveText(); sfx('alert');
}
function win() {
  G.state = 'win';
  const secs = Math.round(G.time - G.startTime);
  if (G.score > save.best) { save.best = G.score; save.bestTime = secs; localStorage.setItem(SAVE_KEY, JSON.stringify(save)); }
  sfx('clear');
  showMsg('MISSION ERFÜLLT', [`Punkte: ${G.score}   (Rekord ${save.best})`, `Kills: ${G.kills} · Kopftreffer: ${G.headshots}`, `Zeit: ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')} · Gefallen: ${G.deaths}×`, '', '!Abzug: neue Mission'], '#9dff8a');
}

// =====================================================================
//  HAUPTSCHLEIFE
// =====================================================================
let clockPrev = performance.now();
let distantT = 4;
function update(dt) {
  G.time += dt;
  if (G.xr) pollXR(); else input.fire = !!input.fireMouse;
  locomotion(dt);
  camera.getWorldPosition(G.head);
  // Waffe
  G.fireCd -= dt;
  if (input.fire && (G.state === 'play' || G.state === 'extract') && G.reloading <= 0 && G.fireCd <= 0) {
    if (G.ammo > 0) fire();
    else if (G.fireCd < -0.25) { sfx('empty'); G.fireCd = 0.3; if (G.reserve > 0) startReload(); }
  }
  if (G.reloading > 0) { G.reloading -= dt; if (G.reloading <= 0) finishReload(); }
  kick *= Math.exp(-18 * dt);
  const rl = G.reloading > 0 ? Math.sin(Math.min(1, (1.7 - G.reloading) / 1.7) * Math.PI) : 0;
  gunKick.position.set(0, -rl * 0.06, kick * 0.035); gunKick.rotation.set(kick * 0.07 - rl * 0.5, 0, rl * 0.6);
  if (rifle.flash.visible && kick < 0.6) rifle.flash.visible = false;
  // Laser
  if (G.laserOn && G.state !== 'brief' && G.state !== 'menu') {
    const o = rifle.laserOrigin.getWorldPosition(new THREE.Vector3());
    const q = rifle.g.getWorldQuaternion(new THREE.Quaternion());
    const d = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
    const hit = castShot(o, d, 30);
    const end = hit ? hit.point : o.clone().addScaledVector(d, 30);
    laser.visible = true; laser.position.copy(o); laser.lookAt(end); laser.scale.set(0.0018, 0.0018, o.distanceTo(end));
    laserDot.visible = !!hit; if (hit) laserDot.position.copy(hit.point);
  } else { laser.visible = false; laserDot.visible = false; }
  // Granate in der Hand
  if (grenadeHeld && G.xr) { const lc = ctrls.find((o) => o.hand === 'left'); if (lc) { handHist.push({ p: lc.grip.getWorldPosition(new THREE.Vector3()), t: G.time }); if (handHist.length > 12) handHist.shift(); } }
  // Spielwelt
  for (const e of [...enemies]) updateEnemy(e, dt, G.head);
  separateEnemies();
  updateProjectiles(dt, G.head);
  updateGrenades(dt);
  updateParticles(dt); updateSmoke(dt); updateTracers(dt);
  if (flashT > 0) { flashT -= dt; if (flashT <= 0) flashLight.intensity = 0; }
  // Gesundheit
  if (G.state === 'play' || G.state === 'extract') {
    if (G.time - G.lastHurt > 4 && G.hp < 100) { G.hp = Math.min(100, G.hp + 22 * dt); hudDirty = true; }
    if (G.hp < 35) { G.heartT -= dt; if (G.heartT <= 0) { G.heartT = 0.9; sfx('heart', null, 0.8); } }
  }
  G.vign = Math.max(0, G.vign - dt * 1.8);
  M.vignette.opacity = Math.max(G.vign * 0.5, G.hp < 35 && G.state === 'play' ? 0.22 + 0.08 * Math.sin(G.time * 7) : 0, G.state === 'dead' ? 0.55 : 0);
  vignette.position.copy(G.head); vignette.visible = M.vignette.opacity > 0.01;
  // Pickups
  for (const p of pickups) {
    if (p.taken) continue;
    p.mesh.rotation.y += dt; p.glow.material.opacity = 0.5 + 0.3 * Math.sin(G.time * 4);
    if (G.pf === p.f && Math.hypot(G.head.x - p.x, G.head.z - p.z) < 0.9 && G.state === 'play') {
      p.taken = true; p.mesh.visible = false; G.reserve += 90; G.grenades += 1; hudDirty = true;
      sfx('pickup'); toast('MUNITION', '+90 Schuss · +1 Granate', '#9dff8a', 1.6);
    }
  }
  // Dach-Wellen
  if (G.waveTimer > 0) { G.waveTimer -= dt; if (G.waveTimer <= 0 && G.state === 'play') spawnRoofWave(); }
  // Ziel-Markierung
  updateMarker(dt);
  // Evakuierung
  if (heli) {
    heli.userData.rotor.rotation.y += dt * 25;
    const target = new THREE.Vector3(G.extractPos.x, FH + 5.5, G.extractPos.z);
    heli.position.lerp(target, 1 - Math.exp(-0.35 * dt));
    heli.lookAt(target.x, heli.position.y, target.z + 0.01);
    if (Math.random() < dt * 6) puff(G.extractPos.clone().add(new THREE.Vector3(rnd(-0.2, 0.2), 0.3, rnd(-0.2, 0.2))), 0.5, 3, 0x4cff66, 0.8);
    if (G.state === 'extract' && Math.hypot(G.head.x - G.extractPos.x, G.head.z - G.extractPos.z) < 2.2 && heli.position.distanceTo(target) < 4) win();
  }
  // Fernes Kampfgeschehen
  distantT -= dt;
  if (distantT <= 0 && AC) {
    distantT = rnd(5, 13);
    const a = rnd(0, 6.28); const p = new THREE.Vector3(12 + Math.cos(a) * 40, 5, 7 + Math.sin(a) * 40);
    if (Math.random() < 0.6) sfx('distant', p, 1.6); else for (let i = 0; i < 6; i++) setTimeout(() => sfx('eshot', p, 0.5), i * 110);
  }
  // Feuer flackern & Rauchsäulen
  for (const f of fires) { const k = 1 + Math.sin(G.time * 13 + f.pos.x) * 0.08 + Math.sin(G.time * 7.3 + f.pos.z) * 0.06; f.s.scale.set(f.base * k, f.base * 1.3 * k, 1); }
  if (Math.random() < dt * 3) { const c = smokeColumns[(Math.random() * smokeColumns.length) | 0]; if (c) puff(c.clone().setY(rnd(1, 4)), rnd(6, 10), 9, 0x3a3532, 2.5); }
  // UI
  if (toastT > 0) { toastT -= dt; follow(toastP.mesh, 1.3, 0.22, dt, toastSnap); toastSnap = false; if (toastT <= 0) toastP.mesh.visible = false; }
  if (msg.mesh.visible) { follow(msg.mesh, 1.5, -0.05, dt, msgSnap); msgSnap = false; }
  hudT -= dt; if (hudDirty && hudT <= 0) { drawHUD(); hudT = 0.1; }
  updateListener();
}
function updateMarker(dt) {
  let p = null;
  if (G.state === 'extract') p = G.extractPos.clone().setY(1.8);
  marker.visible = !!p;
  if (p) { marker.position.copy(p); marker.position.y += Math.sin(G.time * 3) * 0.08; marker.rotation.y += dt * 2; }
}
function frameLoop() {
  const now = performance.now(); const dt = Math.min(0.05, (now - clockPrev) / 1000); clockPrev = now;
  update(dt);
  renderer.render(scene, camera);
}

// =====================================================================
//  START
// =====================================================================
seed = 4242;
buildLevel();
buildEnvironment();
addBarrels();
const crateGeo = new THREE.BoxGeometry(0.5, 0.3, 0.32);
for (const p of pickups) {
  const g = new THREE.Group(); g.position.set(p.x, p.f * FH + 0.15, p.z);
  g.add(new THREE.Mesh(crateGeo, M.crate));
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.51, 0.05, 0.33), new THREE.MeshBasicMaterial({ color: 0xffc23a })); g.add(stripe);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: texGlow, color: 0xffc23a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  glow.scale.setScalar(0.9); g.add(glow);
  scene.add(g); p.mesh = g; p.glow = glow;
}

const overlay = document.getElementById('overlay');
function enterGame(xr) {
  G.xr = xr; G.preview = !xr;
  overlay.classList.add('hidden');
  if (xr) { scene.add(gunRig); }
  resetGame();
  if (!xr) {
    camera.add(gunRig); gunRig.position.set(0.17, -0.2, -0.32);
    camera.add(wrist.mesh); wrist.mesh.position.set(-0.2, -0.17, -0.4); wrist.mesh.rotation.set(0.1, 0.35, 0);
    document.getElementById('crosshair').style.display = 'block';
    yaw = Math.PI; pitch = 0;
  }
  G.state = 'brief'; showBriefing(); drawHUD();
}
async function startVR() {
  audio();
  try {
    const session = await navigator.xr.requestSession('immersive-vr', { requiredFeatures: ['local-floor'], optionalFeatures: ['bounded-floor'] });
    renderer.xr.setFramebufferScaleFactor(quality === 'ultra' ? 1.5 : 1.25);
    await renderer.xr.setSession(session);
    session.addEventListener('end', () => { G.xr = false; G.state = 'menu'; overlay.classList.remove('hidden'); hideMsg(); });
    enterGame(true);
  } catch (err) { alert('VR konnte nicht gestartet werden: ' + err.message); }
}
let quality = localStorage.getItem('opstock_q2') || 'hoch';
const qBtn = document.getElementById('btnQuality');
qBtn.textContent = 'Grafik: ' + quality;
qBtn.onclick = () => { quality = quality === 'ultra' ? 'hoch' : 'ultra'; localStorage.setItem('opstock_q2', quality); qBtn.textContent = 'Grafik: ' + quality; };
const vrBtn = document.getElementById('btnVR');
if (navigator.xr) {
  navigator.xr.isSessionSupported('immersive-vr').then((ok) => {
    if (ok) { vrBtn.disabled = false; vrBtn.textContent = 'VR STARTEN'; }
    else vrBtn.textContent = 'VR hier nicht verfügbar';
  });
} else vrBtn.textContent = 'VR hier nicht verfügbar (Quest-Browser nutzen)';
vrBtn.onclick = startVR;
document.getElementById('btnPreview').onclick = () => { audio(); enterGame(false); };
document.getElementById('best').textContent = save.best ? `Rekord: ${save.best} Punkte` : '';

renderer.setAnimationLoop(frameLoop);

// Test-Hilfe: ?shot=x,y,z,yaw,pitch platziert die Kamera für Screenshots
if (params.has('shot')) {
  enterGame(false); startGame();
  const [x, y, z, yw, pt] = params.get('shot').split(',').map(Number);
  teleportTo(new THREE.Vector3(x, y, z)); yaw = yw; pitch = pt || 0;
  window.__ready = true;
}
window.__G = G; window.__dbg = { input, keys, rig, enemies };
