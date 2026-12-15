// mettlegate how-it-works video: a Three.js scene drawn as a pure function of time.
// window.renderAt(t) draws second t exactly, so render3d.mjs can capture frames one by one.
// Without ?render the page plays in real time. Every caption comes from scenes.mjs, whose claims
// test/media.test.mjs checks against the registry.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SCENES, DURATION, VOICE } from './scenes.mjs';

const W = 1920, H = 1080;
const COL = { amber: 0xf0c45a, red: 0xff4d5e, green: 0x3ddc97, cyan: 0x5ad1ff, gold: 0xffc94d, grey: 0x5b6573, white: 0xe9eef2 };
const CSS = { amber: '#f0c45a', red: '#ff5d6c', green: '#3ddc97', cyan: '#5ad1ff', gold: '#ffcf5a', grey: '#6b7682' };

// ---------- time helpers ----------
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const seg = (t, a, b) => clamp((t - a) / (b - a));
const ease = (x) => x * x * (3 - 2 * x);
const eio = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const pulse = (t, a, b) => Math.sin(Math.PI * seg(t, a, b));
const lerp = (a, b, k) => a + (b - a) * k;
function rng(seed) { return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let x = Math.imul(seed ^ (seed >>> 15), 1 | seed); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; }; }
const scene = (id) => SCENES.find((s) => s.id === id);

// ---------- renderer ----------
const stage = document.getElementById('stage');
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1); renderer.setSize(W, H);
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.25;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
stage.prepend(renderer.domElement);

const world = new THREE.Scene();
world.background = new THREE.Color(0x141c26);
world.fog = new THREE.FogExp2(0x141c26, 0.012);
const camera = new THREE.PerspectiveCamera(40, W / H, 0.1, 400);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(world, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(W, H), 0.3, 0.35, 0.92);
composer.addPass(bloom);
composer.addPass(new OutputPass());

world.add(new THREE.HemisphereLight(0xcfe0ff, 0x2a3440, 1.3));
const key = new THREE.DirectionalLight(0xffffff, 2.6);
key.position.set(8, 16, 10); key.castShadow = true; key.shadow.mapSize.set(2048, 2048);
Object.assign(key.shadow.camera, { left: -20, right: 20, top: 20, bottom: -20, far: 80 });
world.add(key, key.target);

// floor: dark glossy plane with a soft glowing grid
const floor = new THREE.Mesh(new THREE.PlaneGeometry(800, 200), new THREE.MeshStandardMaterial({ color: 0x1f2a36, metalness: 0.3, roughness: 0.55 }));
floor.rotation.x = -Math.PI / 2; floor.position.x = 150; floor.receiveShadow = true; world.add(floor);
const grid = new THREE.GridHelper(800, 400, 0x1d3a4a, 0x14232d);
grid.position.set(150, 0.01, 0); grid.material.transparent = true; grid.material.opacity = 0.55; world.add(grid);

// drifting dust
const DUST = 900, dustPos = new Float32Array(DUST * 3), dustBase = [];
{ const r = rng(7); for (let i = 0; i < DUST; i++) dustBase.push([r() * 320 - 20, r() * 14 + 0.3, r() * 40 - 20, r() * 6.28]); }
const dustGeo = new THREE.BufferGeometry(); dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
world.add(new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: 0x7fc8ff, size: 0.06, transparent: true, opacity: 0.7, depthWrite: false })));

// ---------- builders ----------
function stripes(color) {
  const c = document.createElement('canvas'); c.width = 64; c.height = 256; const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 0, 256); grd.addColorStop(0, 'rgba(255,255,255,0)'); grd.addColorStop(0.5, 'rgba(255,255,255,0.9)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  for (let y = 0; y < 256; y += 32) { g.fillStyle = grd; g.globalAlpha = 0.35; g.fillRect(0, y, 64, 10); }
  g.globalAlpha = 0.18; g.fillStyle = '#fff'; g.fillRect(0, 0, 64, 256);
  const tex = new THREE.CanvasTexture(c); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(2, 3);
  return new THREE.MeshBasicMaterial({ map: tex, color, transparent: true, opacity: 0.35, blending: THREE.NormalBlending, side: THREE.DoubleSide, depthWrite: false });
}
const metal = new THREE.MeshStandardMaterial({ color: 0x1f2832, metalness: 0.85, roughness: 0.28 });

function makeGate(w = 5, h = 6) {
  const g = new THREE.Group();
  const glow = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: COL.amber, emissiveIntensity: 2.2 });
  for (const s of [-1, 1]) {
    const p = new THREE.Mesh(new RoundedBoxGeometry(0.8, h, 0.8, 4, 0.12), metal); p.position.set(s * (w / 2 + 0.4), h / 2, 0); p.castShadow = true; g.add(p);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.08, h - 0.6, 0.5), glow); strip.position.set(s * (w / 2 - 0.02), h / 2, 0); g.add(strip);
  }
  const top = new THREE.Mesh(new RoundedBoxGeometry(w + 2.4, 0.9, 0.9, 4, 0.14), metal); top.position.y = h + 0.3; top.castShadow = true; g.add(top);
  const topStrip = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, 0.5), glow); topStrip.position.y = h - 0.18; g.add(topStrip);
  const field = new THREE.Mesh(new THREE.PlaneGeometry(w, h - 0.3), stripes(COL.amber)); field.position.y = (h - 0.3) / 2; g.add(field);
  const light = new THREE.PointLight(COL.amber, 30, 14, 2); light.position.set(0, h / 2, 1.5); g.add(light);
  const api = {
    group: g, field,
    set(color, open = 0, t = 0, power = 1) {
      glow.emissive.setHex(color); glow.emissiveIntensity = 0.8 + power * 0.5; light.color.setHex(color); light.intensity = 6 + power * 8;
      field.material.color.setHex(color); field.material.opacity = 0.3 * (1 - open); field.scale.y = Math.max(0.001, 1 - open);
      field.position.y = ((h - 0.3) / 2) * (1 - open) + (h - 0.3) * open; field.material.map.offset.y = -t * 0.6;
    },
  };
  api.set(COL.amber);
  return api;
}

function makeRobot() {
  const g = new THREE.Group();
  const shell = new THREE.MeshStandardMaterial({ color: 0xd5dde5, metalness: 0.2, roughness: 0.5 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x0d1218, metalness: 0.5, roughness: 0.2 });
  const eye = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: COL.cyan, emissiveIntensity: 3 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.62, 0.9, 8, 24), shell); body.position.y = 1.75; body.castShadow = true; g.add(body);
  const chest = new THREE.Mesh(new THREE.CircleGeometry(0.2, 32), eye); chest.position.set(0, 1.9, 0.63); g.add(chest);
  const head = new THREE.Group(); head.position.y = 3.0; g.add(head);
  head.add(Object.assign(new THREE.Mesh(new RoundedBoxGeometry(1.25, 0.95, 1.0, 5, 0.3), shell), { castShadow: true }));
  const visor = new THREE.Mesh(new RoundedBoxGeometry(1.0, 0.5, 0.1, 3, 0.08), dark); visor.position.set(0, 0, 0.48); head.add(visor);
  for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.09, 16, 16), eye); e.position.set(s * 0.22, 0.02, 0.55); e.scale.set(1, 1.25, 0.5); head.add(e); }
  const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.4), dark); ant.position.y = 0.65; head.add(ant);
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.09, 16, 16), eye); tip.position.y = 0.9; head.add(tip);
  const legs = [-1, 1].map((s) => { const l = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.55, 6, 12), dark); l.position.set(s * 0.3, 0.55, 0); l.castShadow = true; g.add(l); return l; });
  const arms = [-1, 1].map((s) => { const a = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.6, 6, 12), shell); a.position.set(s * 0.82, 1.85, 0); a.castShadow = true; g.add(a); return a; });
  return {
    group: g, eye, arms,
    pose(t, moving = 0, color = COL.cyan, ph = 0) {
      legs.forEach((l, i) => { l.rotation.x = Math.sin(ph + i * Math.PI) * 0.6 * moving; });
      arms.forEach((a, i) => { a.rotation.x = Math.sin(ph + i * Math.PI) * 0.4 * moving; a.rotation.z = (i ? -1 : 1) * 0.08; });
      body.position.y = 1.75 + (Math.abs(Math.cos(ph)) - 0.5) * 0.1 * moving + Math.sin(t * 1.6) * 0.02 * (1 - moving);
      body.rotation.x = 0.12 * moving;
      head.position.y = body.position.y + 1.25; head.position.z = 0.14 * moving; head.rotation.z = Math.sin(t * 0.9) * 0.04 * (1 - moving);
      eye.emissive.setHex(color);
    },
  };
}

function cardTexture(lines, accent) {
  const c = document.createElement('canvas'); c.width = 768; c.height = 384; const g = c.getContext('2d');
  g.fillStyle = 'rgba(12,18,26,0.96)'; g.beginPath(); g.roundRect(6, 6, 756, 372, 36); g.fill();
  g.strokeStyle = accent; g.lineWidth = 8; g.stroke();
  g.fillStyle = accent; g.font = '700 54px Segoe UI, sans-serif'; g.fillText(lines[0], 48, 100);
  g.fillStyle = '#dfe6ec'; g.font = '500 40px Cascadia Mono, Consolas, monospace';
  lines.slice(1).forEach((l, i) => g.fillText(l, 48, 180 + i * 64));
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  return new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, toneMapped: false });
}
const card = (lines, accent, w = 3.2) => new THREE.Mesh(new THREE.PlaneGeometry(w, w / 2), cardTexture(lines, accent));

function glowMat(color, i = 2.5) { return new THREE.MeshStandardMaterial({ color: 0x050505, emissive: color, emissiveIntensity: i }); }

// ---------- HTML overlay ----------
const ui = document.getElementById('ui');
const el = (html, cls = 'label', style = '') => { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; d.style.cssText = style; ui.appendChild(d); return d; };
const panel = el('<div class="kicker"></div><div class="title"></div><div class="caption"></div>', 'panel');
const [pk, pt, pc] = panel.children;
const labels = [];
function label(html, pos, color, show) { const d = el(html); d.style.setProperty('--line', color); labels.push({ d, pos, show }); return d; }
const v = new THREE.Vector3();
function placeLabels(t) {
  for (const L of labels) {
    const a = L.show(t); L.d.style.opacity = a; if (a <= 0.001) continue;
    v.copy(typeof L.pos === 'function' ? L.pos(t) : L.pos).project(camera);
    L.d.style.left = `${(v.x * 0.5 + 0.5) * W}px`; L.d.style.top = `${(-v.y * 0.5 + 0.5) * H}px`;
  }
}

// ---------- sets ----------
const X = { proof: 0, around: 70, skip: 140, tokens: 210, ship: 280 };

// 1 intro + proof
const proveGate = makeGate(); proveGate.group.position.set(X.proof, 0, 0); world.add(proveGate.group);
const bot1 = makeRobot(); world.add(bot1.group);
const receipt = card(['RECEIPT  build.prove', 'node --test', '232 pass  0 fail'], CSS.green); world.add(receipt);
const ciCard = card(['CI re-ran the tests', 'gate ci', 'committed proof ignored'], CSS.cyan, 2.8); world.add(ciCard);
const STREAM = 60, streamMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.06, 0.06), glowMat(COL.green, 3), STREAM); world.add(streamMesh);
const S = scene('proof');
label('Done! All tests pass.', new THREE.Vector3(X.proof - 9, 4.4, 0), CSS.cyan, (t) => seg(t, 0.8, 1.2) * (1 - seg(t, 5.2, 5.6))).classList.add('bubble');
label('<code>Refused by rule build.prove</code><small>cart.total is built, not proven</small>', new THREE.Vector3(X.proof, 7.6, 0), CSS.red, (t) => seg(t, 6.2, 6.5) * (1 - seg(t, 8.6, 9)));
label('<code>node --test</code>  232 pass', new THREE.Vector3(X.proof - 3.6, 3.6, 1), CSS.green, (t) => seg(t, 7.2, 7.5) * (1 - seg(t, 9.2, 9.6)));
label('PROVE', new THREE.Vector3(X.proof, 7.4, 0), CSS.green, (t) => seg(t, 9.2, 9.6) * (1 - seg(t, S.to - 0.4, S.to)));

// 2 around: four paths, four walls
const aroundGate = makeGate(4, 5); aroundGate.group.position.set(X.around, 0, -6); world.add(aroundGate.group);
const bot2 = makeRobot(); bot2.group.position.set(X.around, 0, 2); world.add(bot2.group);
const A = scene('around');
const paths = A.paths.map(([name, rule], i) => {
  const ang = [Math.PI, Math.PI * 0.72, Math.PI * 0.28, 0][i]; // left, back-left, back-right, right
  const dir = new THREE.Vector3(Math.cos(ang), 0, -Math.sin(ang));
  const end = new THREE.Vector3(X.around, 0, 2).addScaledVector(dir, 7.5);
  const line = new THREE.Mesh(new THREE.BoxGeometry(7.5, 0.04, 0.12), glowMat(COL.cyan, 1.2));
  line.position.set(X.around, 0.03, 2).addScaledVector(dir, 3.75); line.rotation.y = -Math.atan2(dir.z, dir.x); world.add(line);
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 3.2), stripes(COL.red)); wall.position.copy(end).setY(1.6); wall.lookAt(X.around + dir.x * 3, 1.6, 20); world.add(wall);
  const probe = new THREE.Mesh(new THREE.SphereGeometry(0.22, 24, 24), glowMat(COL.cyan, 4)); world.add(probe);
  const t0 = A.from + 1.0 + i * 1.75;
  label(`${name}<small><code>Refused by rule ${rule}</code></small>`, end.clone().setY(4.1), CSS.red, (t) => seg(t, t0 + 1.0, t0 + 1.3) * (1 - seg(t, A.to - 0.4, A.to)));
  return { dir, end, line, wall, probe, t0 };
});

// 3 skip: excuse card, scanner, ledger, owner key
const skipGate = makeGate(); skipGate.group.position.set(X.skip, 0, 0); world.add(skipGate.group);
const bot3 = makeRobot(); bot3.group.position.set(X.skip - 5, 0, 1.5); bot3.group.rotation.y = 0.5; world.add(bot3.group);
const excuse = card(['EXCUSE  ship.scan', 'proof: deps=0', 'checked by the gate'], CSS.amber, 2.8); world.add(excuse);
const scanBeam = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 0.08), glowMat(COL.cyan, 5)); world.add(scanBeam);
const ledger = []; for (let i = 0; i < 6; i++) { const m = new THREE.Mesh(new RoundedBoxGeometry(2.6, 0.14, 1.4, 2, 0.05), glowMat(i === 5 ? COL.gold : COL.grey, i === 5 ? 2.4 : 0.6)); m.position.set(X.skip + 6.5, 0.1 + i * 0.22, 1); world.add(m); ledger.push(m); }
const keyG = new THREE.Group(); { const km = glowMat(COL.gold, 3.2); const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.12, 16, 48), km); const shaft = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.16, 0.16), km); shaft.position.x = 1.05; const bit = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.38, 0.16), km); bit.position.set(1.5, -0.2, 0); keyG.add(ring, shaft, bit); } world.add(keyG);
const K = scene('skip');
const listEl = el(['Proof checked by the gate', 'Logged in excuses.log', 'Shown to you next session'].map((s) => `<div><span class="tick">✓</span>${s}</div>`).join(''), 'list');
label('excuses.log', new THREE.Vector3(X.skip + 6.5, 2.2, 1), CSS.grey, (t) => seg(t, K.from + 3.4, K.from + 3.8) * (1 - seg(t, K.to - 0.4, K.to)));
label('<code>gate allow</code><small>your terminal only</small>', () => keyG.position.clone().add(new THREE.Vector3(0, 1.2, 0)), CSS.gold, (t) => seg(t, K.from + 5.6, K.from + 6) * (1 - seg(t, K.to - 0.4, K.to)));

// 4 tokens: log column squeezes, budget gauge fills
const T = scene('tokens');
const LINES = 70, lineMesh = new THREE.InstancedMesh(new RoundedBoxGeometry(1, 1, 1, 2, 0.2), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), LINES); world.add(lineMesh);
const kinds = []; { const r = rng(42); for (let i = 0; i < LINES; i++) kinds.push([11, 27, 44, 58].includes(i) ? 'err' : i === 35 ? 'secret' : 'log'), r(); }
const lineCol = { log: new THREE.Color(0x3a4553), err: new THREE.Color(COL.red).multiplyScalar(1.6), secret: new THREE.Color(COL.amber).multiplyScalar(1.4) };
kinds.forEach((k, i) => lineMesh.setColorAt(i, lineCol[k]));
const lineW = Array.from({ length: LINES }, (_, i) => 2.2 + ((i * 37) % 11) / 5);
const SEGS = 44, gauge = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.16, 0.16), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), SEGS); world.add(gauge);
const GC = new THREE.Vector3(X.tokens + 13, 6.2, 0);
label('<code>2,000 lines</code>', new THREE.Vector3(X.tokens + 6, 12.2, 0), CSS.grey, (t) => seg(t, T.from + 0.6, T.from + 1) * (1 - seg(t, T.from + 2.6, T.from + 3)));
label('every error line kept', new THREE.Vector3(X.tokens + 6, 6.4, 0), CSS.red, (t) => seg(t, T.from + 3.4, T.from + 3.8) * (1 - seg(t, T.to - 0.4, T.to)));
label('secret <code>•••••</code> redacted', new THREE.Vector3(X.tokens + 6, 2.4, 2), CSS.amber, (t) => seg(t, T.from + 3.6, T.from + 4) * (1 - seg(t, T.to - 0.4, T.to)));
label('<code>budget: hard stop</code><small>task, agent, model</small>', GC.clone().add(new THREE.Vector3(0, 3.9, 0)), CSS.red, (t) => seg(t, T.from + 6.4, T.from + 6.7) * (1 - seg(t, T.to - 0.4, T.to)));

// 5 ship: audit pylons, review card, ship gate, burst
const R = scene('ship');
const shipGate = makeGate(5.5, 6.5); shipGate.group.position.set(X.ship + 4, 0, 0); world.add(shipGate.group);
const bot5 = makeRobot(); world.add(bot5.group);
const pylons = R.audit.map((name, i) => {
  const x = X.ship - 9 + i * 2.4; const base = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.6, 1.6, 32), metal); base.position.set(x, 0.8, -5); base.castShadow = true; world.add(base);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.38, 24, 24), glowMat(COL.grey, 0.8)); cap.position.set(x, 1.95, -5); world.add(cap);
  const t0 = R.from + 1.4 + i * 0.5; label(name, new THREE.Vector3(x, 3.1, -5), CSS.green, (t) => seg(t, t0, t0 + 0.3) * (1 - seg(t, R.to - 2.8, R.to - 2.4)));
  return { cap, t0 };
});
const review = card(['REVIEW  recorded', 'gate review', 'HEAD: 1 found, 1 fixed'], CSS.cyan, 2.8); world.add(review);
const BURST = 260, burstPos = new Float32Array(BURST * 3), burstDir = []; { const r = rng(9); for (let i = 0; i < BURST; i++) { const a = r() * 6.28, e = r() * 1.2 + 0.2, s = 4 + r() * 7; burstDir.push([Math.cos(a) * Math.cos(e) * s, Math.sin(e) * s, Math.sin(a) * Math.cos(e) * s, r()]); } }
const burstGeo = new THREE.BufferGeometry(); burstGeo.setAttribute('position', new THREE.BufferAttribute(burstPos, 3));
const burst = new THREE.Points(burstGeo, new THREE.PointsMaterial({ color: COL.green, size: 0.16, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); world.add(burst);
label('SHIP', new THREE.Vector3(X.ship + 4, 8.0, 0), CSS.green, (t) => seg(t, R.from + 4.1, R.from + 4.4) * (1 - seg(t, R.to - 2.8, R.to - 2.4)));
const endCard = el('<h1>mettlegate</h1><p>Proof before done. Every gate, every agent, every repo.</p><div class="cmd mono">npm install -g mettlegate</div>', 'end');

// ---------- cameras ----------
const CAM = {
  intro: [[X.proof - 3, 3.2, 9], [X.proof - 8.5, 2.6, 0], [0.5, 0.15, -0.6]],
  proof: [[X.proof + 4, 4.6, 15], [X.proof - 1, 3, 0], [-1.2, 0, 0]],
  around: [[X.around, 15, 17], [X.around, 0.5, -1], [2.2, -1, 0.4]],
  skip: [[X.skip + 1, 4.6, 14], [X.skip, 2.8, 0], [1.6, 0.2, -0.8]],
  tokens: [[X.tokens + 6, 6.5, 22], [X.tokens + 6.5, 5.8, 0], [-1.4, 0, -0.6]],
  ship: [[X.ship - 1, 5.5, 18], [X.ship, 2.6, 0], [1.8, 0.4, -1]],
};
const camAt = (s, k) => { const [p, l, d] = CAM[s.id]; return [new THREE.Vector3(...p).add(new THREE.Vector3(...d).multiplyScalar(k)), new THREE.Vector3(...l)]; };

// a walker: position from a function of time; legs turn with distance, so feet never slide
function walk(bot, xf, t, color) {
  const x = xf(t), sp = Math.abs(xf(t + 0.05) - xf(t - 0.05)) / 0.1;
  bot.group.position.x = x; bot.pose(t, clamp(sp / 2.2), color, x * 2.4);
}
// ---------- draw second t ----------
const tmp = new THREE.Object3D();
// real seconds (the voice) -> design seconds (scenes.mjs from/to): each scene stretches to its spoken paragraph
function warp(real) {
  const a = VOICE.at; let k = 0; while (k < SCENES.length - 1 && real >= a[k + 1]) k++;
  const s = SCENES[k]; return clamp(s.from + ((real - a[k]) / (a[k + 1] - a[k])) * (s.to - s.from), 0, DURATION);
}
function renderAt(real) {
  const t = warp(clamp(real, 0, VOICE.duration));
  const i = SCENES.findIndex((s) => t >= s.from && t < s.to); const sc = SCENES[i < 0 ? SCENES.length - 1 : i];
  const k = seg(t, sc.from, sc.to);
  let [cp, cl] = camAt(sc, ease(k));
  if (i > 0 && t - sc.from < 1.1) { const prev = SCENES[i - 1]; const [pp, pl] = camAt(prev, 1); const m = eio(seg(t, sc.from, sc.from + 1.1)); cp = pp.lerp(cp, m); cl = pl.lerp(cl, m); }
  camera.position.copy(cp); camera.lookAt(cl);
  key.position.set(cl.x + 8, 16, 10); key.target.position.copy(cl);

  // overlay text
  const fade = seg(t, sc.from + 0.25, sc.from + 0.85) * (1 - seg(t, sc.to - 0.35, sc.to)) * (1 - seg(t, R.to - 2.6, R.to - 2.2));
  pk.textContent = sc.kicker; pt.textContent = sc.title; pc.textContent = sc.caption;
  panel.style.opacity = fade; panel.style.transform = `translateY(${(1 - fade) * 18}px)`;

  // dust
  for (let n = 0; n < DUST; n++) { const [x, y, z, p] = dustBase[n]; dustPos[n * 3] = x + Math.sin(t * 0.3 + p) * 0.6; dustPos[n * 3 + 1] = y + ((t * 0.25 + p) % 3) - 1.5; dustPos[n * 3 + 2] = z + Math.cos(t * 0.25 + p) * 0.6; }
  dustGeo.attributes.position.needsUpdate = true;

  // 1 intro + proof
  const walk1 = seg(t, 4.2, 6.1), pass1 = seg(t, 9.7, 11.6);
  const bump = pulse(t, 6.1, 6.6);
  const x1 = (u) => lerp(X.proof - 9, X.proof - 2.2, eio(seg(u, 4.2, 6.1))) - pulse(u, 6.1, 6.6) * 0.5 + lerp(0, 6.2, eio(seg(u, 9.7, 11.6)));
  bot1.group.rotation.y = Math.PI / 2 - (t < 4 ? 0.9 * (1 - seg(t, 3, 4)) : 0);
  const refused1 = t > 6.1 && t < 9.3;
  walk(bot1, x1, t, refused1 ? COL.red : COL.cyan);
  const open1 = ease(seg(t, 9.3, 9.9));
  proveGate.set(refused1 ? COL.red : open1 > 0 ? COL.green : COL.amber, open1, t, 1 + bump * 1.5 + pulse(t, 9.3, 9.9));
  for (let n = 0; n < STREAM; n++) {
    const life = seg(t, 7.2 + n * 0.03, 8.4 + n * 0.03); const on = life > 0 && life < 1;
    const p0 = new THREE.Vector3(X.proof - 2.2, 2.2, 0), p1 = new THREE.Vector3(X.proof, 3.2 + Math.sin(n) * 1.6, 0.4);
    tmp.position.copy(p0.lerp(p1, ease(life))); tmp.position.y += Math.sin(life * Math.PI) * 1.4; tmp.scale.setScalar(on ? 1 : 0.0001); tmp.updateMatrix(); streamMesh.setMatrixAt(n, tmp.matrix);
  }
  streamMesh.instanceMatrix.needsUpdate = true;
  const rc = ease(seg(t, 9.5, 10.3));
  receipt.position.set(X.proof + 1.2 + rc * 1.8, 1 + rc * 4.6 + Math.sin(t * 2) * 0.08, 1.2); receipt.rotation.y = -0.25 + Math.sin(t) * 0.05; receipt.scale.setScalar(Math.max(0.0001, rc));
  const ci = ease(seg(t, 10.4, 11.1)) * (1 - seg(t, S.to - 0.2, S.to));
  ciCard.position.set(X.proof - 5.6, 1 + ci * 3.6, 1.5); ciCard.rotation.y = 0.3; ciCard.scale.setScalar(Math.max(0.0001, ci));

  // 2 around
  bot2.pose(t, 0, t > A.from + 1.9 ? COL.red : COL.cyan); bot2.group.rotation.y = Math.PI + Math.sin(t * 0.8) * 0.4;
  aroundGate.set(COL.amber, 0, t, 0.6);
  for (const p of paths) {
    const fly = seg(t, p.t0, p.t0 + 1.0), hit = pulse(t, p.t0 + 1.0, p.t0 + 1.6), done = t > p.t0 + 1.0;
    p.probe.position.set(X.around, 1.4, 2).addScaledVector(p.dir, 7.2 * ease(fly)); p.probe.scale.setScalar(fly > 0 && !done ? 1 : 0.0001);
    p.wall.material.color.setHex(done ? COL.red : 0x3a4654); p.wall.material.opacity = 0.35 + hit * 0.6 + (done ? 0.2 : 0); p.wall.material.map.offset.y = -t * 0.5;
    p.line.material.emissive.setHex(done ? COL.red : COL.cyan); p.line.material.emissiveIntensity = fly > 0 && !done ? 3 : 1.2;
  }

  // 3 skip
  const kt = t - K.from;
  bot3.pose(t, 0, COL.amber);
  bot3.arms[1].rotation.x = -1.2 * ease(seg(kt, 0.3, 1));
  const ex = ease(seg(kt, 0.4, 1.4));
  excuse.position.set(lerp(X.skip - 4, X.skip - 1.6, ex), 2.8 + Math.sin(t * 2) * 0.05, 2.2); excuse.rotation.y = 0.35 * (1 - ex); excuse.scale.setScalar(Math.max(0.0001, ex));
  const sb = seg(kt, 1.6, 3.0); scanBeam.position.set(X.skip - 1.6, 2.8 + 0.7 - sb * 1.4 + 0, 2.3); scanBeam.scale.setScalar(sb > 0 && sb < 1 ? 1 : 0.0001);
  [...listEl.children].forEach((d, n) => { const a = seg(kt, 2.6 + n * 0.8, 3.0 + n * 0.8); d.style.opacity = a * (1 - seg(t, K.to - 0.4, K.to)); d.style.transform = `translateX(${(1 - a) * 30}px)`; });
  listEl.style.display = t >= K.from && t < K.to ? 'block' : 'none';
  ledger.forEach((m, n) => { m.position.y = n === 5 ? 0.1 + n * 0.22 + (1 - ease(seg(kt, 3.4, 4.0))) * 2 : 0.1 + n * 0.22; m.visible = n < 5 || kt > 3.4; });
  const kf = ease(seg(kt, 5.4, 6.6));
  keyG.position.set(lerp(X.skip + 9, X.skip + 0.6, kf), lerp(7, 3.2, kf), 2.2); keyG.rotation.set(0, 0, -kf * Math.PI * 2 + Math.PI / 2 * (kf > 0.99 ? 1 : 0) * 0); keyG.visible = kt > 5.2;
  const granted = kt > 6.6; skipGate.set(granted ? COL.gold : COL.amber, ease(seg(kt, 6.6, 7.2)) * 0.85, t, 0.8 + pulse(t, K.from + 6.6, K.from + 7.2));

  // 4 tokens
  const tt = t - T.from, sq = eio(seg(tt, 1.6, 3.4)), gf = ease(seg(tt, 4.2, 6.4));
  let kept = 0;
  kinds.forEach((kd, n) => {
    const keep = kd !== 'log'; const y0 = 2.6 + n * 0.14; const yk = 4.6 + kept * 0.55;
    if (keep) kept++;
    const y = keep ? lerp(y0, yk, sq) : lerp(y0, 2.6 + n * 0.02, sq);
    tmp.position.set(X.tokens + 6, y, 0);
    const vis = keep ? 1 : 1 - sq;
    tmp.scale.set(lerp(lineW[n], keep ? 4.2 : lineW[n], sq), keep ? lerp(0.09, 0.34, sq) : 0.09 * vis + 0.0001, 0.5);
    tmp.rotation.set(0, 0, 0); tmp.updateMatrix(); lineMesh.setMatrixAt(n, tmp.matrix);
    if (kd === 'secret') lineMesh.setColorAt(n, lineCol.secret.clone().lerp(new THREE.Color(0x2a2f36), seg(tt, 3.2, 3.8) * 0.7));
  });
  lineMesh.instanceMatrix.needsUpdate = true; lineMesh.instanceColor.needsUpdate = true;
  for (let n = 0; n < SEGS; n++) {
    const a = Math.PI * 1.15 - (n / (SEGS - 1)) * Math.PI * 1.3; const r = 2.6;
    tmp.position.set(GC.x + Math.cos(a) * r, GC.y + Math.sin(a) * r, 0); tmp.rotation.set(0, 0, a + Math.PI / 2); tmp.scale.setScalar(1); tmp.updateMatrix(); gauge.setMatrixAt(n, tmp.matrix);
    const lit = n / SEGS < gf; const c = n > SEGS * 0.86 ? COL.red : n > SEGS * 0.6 ? COL.amber : COL.green;
    gauge.setColorAt(n, new THREE.Color(lit ? c : 0x1c242d).multiplyScalar(lit ? 1.5 * (gf >= 1 && n > SEGS * 0.86 ? 1 + Math.sin(t * 12) * 0.5 : 1) : 1));
  }
  gauge.instanceMatrix.needsUpdate = true; gauge.instanceColor.needsUpdate = true;

  // 5 ship
  const rt = t - R.from;
  pylons.forEach((p) => { const on = t > p.t0; p.cap.material.emissive.setHex(on ? COL.green : COL.grey); p.cap.material.emissiveIntensity = on ? 2.6 + pulse(t, p.t0, p.t0 + 0.5) * 3 : 0.8; });
  const rv = ease(seg(rt, 0.5, 1.2)); review.position.set(X.ship - 5.5, 1 + rv * 4.4, 0.5); review.rotation.y = 0.25; review.scale.setScalar(Math.max(0.0001, rv * (1 - seg(t, R.to - 2.8, R.to - 2.4))));
  const open5 = ease(seg(rt, 4.0, 4.5)), w5 = seg(rt, 0.4, 4.0), p5 = seg(rt, 4.4, 5.4);
  shipGate.set(open5 > 0 ? COL.green : COL.amber, open5, t, 1 + pulse(t, R.from + 4, R.from + 4.6) * 2);
  bot5.group.rotation.y = Math.PI / 2;
  walk(bot5, (u) => lerp(X.ship - 3, X.ship + 1.2, eio(seg(u - R.from, 0.4, 4.0))) + lerp(0, 6, eio(seg(u - R.from, 4.4, 5.4))), t, open5 > 0 ? COL.green : COL.cyan);
  const bl = seg(rt, 4.0, 6.5);
  for (let n = 0; n < BURST; n++) { const [dx, dy, dz, d] = burstDir[n]; const q = bl * (0.7 + d * 0.3); burstPos[n * 3] = X.ship + 4 + dx * q; burstPos[n * 3 + 1] = 4 + dy * q - 4.9 * q * q; burstPos[n * 3 + 2] = dz * q; }
  burstGeo.attributes.position.needsUpdate = true; burst.material.opacity = bl > 0 ? 1 - bl : 0;
  const endA = seg(t, R.to - 2.4, R.to - 1.6); endCard.style.opacity = endA; endCard.style.transform = `scale(${0.96 + endA * 0.04})`;
  bloom.strength = 0.3 + endA * 0.1;
  world.fog.density = 0.012 + endA * 0.05;

  placeLabels(t);
  composer.render();
}

window.renderAt = renderAt;
window.DURATION = VOICE.duration;
await document.fonts.ready;
renderAt(0);
window.sceneReady = true;
if (!new URLSearchParams(location.search).has('render')) {
  const start = performance.now(), at = +new URLSearchParams(location.search).get('t') || 0;
  const loop = () => { renderAt(at + ((performance.now() - start) / 1000) % VOICE.duration); requestAnimationFrame(loop); };
  if (!new URLSearchParams(location.search).has('still')) loop(); else renderAt(at);
}
