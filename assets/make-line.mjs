// Writes assets/line.svg: robots do the work, gates ask for proof, a person checks the receipts.
// Run: node assets/make-line.mjs. Plain SVG + CSS, no scripts, so GitHub renders it.
// With reduced motion (or no animation support) the finished state shows: the default styles are the end state.
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = dirname(fileURLToPath(import.meta.url));
const C = { bg: '#12161b', line: '#2c343e', ring: '#4a5562', text: '#e7ebee', muted: '#a3adb8', pass: '#52c48f', refuse: '#e8837a', change: '#f0c45a' };
const FONT = "-apple-system, 'Segoe UI', system-ui, Helvetica, Arial, sans-serif";
const MONO = "ui-monospace, 'SF Mono', 'Cascadia Mono', Consolas, monospace";
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const W = 960, H = 440, T = 22, FLOOR = 320;
const STOP = [170, 380, 590, 800];            // where the change waits (centre x)
const GATE = [235, 445, 655];                 // gate frames
const ROBOT = [110, 320, 530];
const HUMAN = 885;
const OFF = STOP.map((s) => s - STOP[0]);

// timeline, in % of the loop
const t = {
  build: [1, 11], claim: [11, 19], reply: [19, 27], test: [27, 38], r1: 36, open1: 38, move1: [40, 46],
  review: [46, 58], r2: 56, open2: 58, move2: [60, 65], sec: [65, 76], r3: 74, open3: 76, move3: [78, 83],
  panel: 83, checks: [85, 87, 89], stamp: 91, end: 97,
};

const kf = (name, rows) => `@keyframes ${name}{${rows.map(([p, v]) => `${p}%{${v}}`).join('')}}`;
const vis = (name, a, b = t.end) => kf(name, [[0, 'opacity:0'], [a, 'opacity:0'], [a + 0.8, 'opacity:1'], [b, 'opacity:1'], [Math.min(b + 0.8, 100), 'opacity:0'], [100, 'opacity:0']]);
const wiggle = (name, wins) => {
  const rows = [[0, 'transform:rotate(0deg)']];
  for (const [a, b] of wins) { rows.push([a, 'transform:rotate(0deg)']); for (let p = a + 1; p < b; p += 1) rows.push([p, `transform:rotate(${(p - a) % 2 ? -22 : 8}deg)`]); rows.push([b, 'transform:rotate(0deg)']); }
  rows.push([100, 'transform:rotate(0deg)']);
  return kf(name, rows);
};

const css = [];
const anims = []; // [selector, keyframe name]
const use = (sel, name, frames) => { css.push(frames); anims.push(`${sel}{animation-name:${name}}`); };

// the change moving along the line
use('.box', 'box', kf('box', [[0, 'transform:translateX(0px)'], [t.move1[0], 'transform:translateX(0px)'], [t.move1[1], `transform:translateX(${OFF[1]}px)`],
  [t.move2[0], `transform:translateX(${OFF[1]}px)`], [t.move2[1], `transform:translateX(${OFF[2]}px)`], [t.move3[0], `transform:translateX(${OFF[2]}px)`],
  [t.move3[1], `transform:translateX(${OFF[3]}px)`], [100, `transform:translateX(${OFF[3]}px)`]]));
use('.boxin', 'boxin', kf('boxin', [[0, 'opacity:0'], [t.build[0], 'opacity:0'], [t.build[0] + 3, 'opacity:1'], [t.end, 'opacity:1'], [t.end + 2, 'opacity:0'], [100, 'opacity:0']]));
use('.boxfill', 'boxfill', kf('boxfill', [[0, `fill:${C.change}`], [t.stamp, `fill:${C.change}`], [t.stamp + 0.6, `fill:${C.pass}`], [100, `fill:${C.pass}`]]));
use('.lab-change', 'labc', kf('labc', [[0, 'opacity:1'], [t.stamp, 'opacity:1'], [t.stamp + 0.6, 'opacity:0'], [100, 'opacity:0']]));
use('.lab-ok', 'labo', vis('labo', t.stamp));
[t.r1, t.r2, t.r3].forEach((at, i) => use(`.rc${i}`, `rc${i}`, kf(`rc${i}`, [[0, 'transform:scale(0)'], [at, 'transform:scale(0)'], [at + 1, 'transform:scale(1.25)'], [at + 1.8, 'transform:scale(1)'], [100, 'transform:scale(1)']])));

// robots working
use('.arm0', 'arm0', wiggle('arm0', [t.build, t.test]));
use('.arm1', 'arm1', wiggle('arm1', [[t.review[0], t.review[0] + 8]]));
use('.arm2', 'arm2', wiggle('arm2', [[t.sec[0], t.sec[0] + 8]]));
use('.scan1', 'scan1', kf('scan1', [[0, 'opacity:0;transform:translateX(0px)'], [t.review[0] + 1, 'opacity:0;transform:translateX(0px)'], [t.review[0] + 1.5, 'opacity:1;transform:translateX(0px)'], [t.review[0] + 5, 'opacity:1;transform:translateX(56px)'], [t.review[0] + 8.5, 'opacity:1;transform:translateX(0px)'], [t.review[0] + 9, 'opacity:0;transform:translateX(0px)'], [100, 'opacity:0']]));
use('.scan2', 'scan2', kf('scan2', [[0, 'opacity:0;transform:translateX(0px)'], [t.sec[0] + 1, 'opacity:0;transform:translateX(0px)'], [t.sec[0] + 1.5, 'opacity:1;transform:translateX(0px)'], [t.sec[0] + 5, 'opacity:1;transform:translateX(56px)'], [t.sec[0] + 8.5, 'opacity:1;transform:translateX(0px)'], [t.sec[0] + 9, 'opacity:0;transform:translateX(0px)'], [100, 'opacity:0']]));

// talk
use('.say-claim', 'sayc', vis('sayc', t.claim[0], t.claim[1]));
use('.say-reply', 'sayr', vis('sayr', t.reply[0], t.reply[1]));
use('.say-rev', 'sayv', vis('sayv', t.review[0] + 2, t.review[1]));
use('.say-sec', 'says', vis('says', t.sec[0] + 2, t.sec[1]));
use('.term', 'term', vis('term', t.test[0], t.move1[1]));
[0, 1, 2, 3].forEach((i) => use(`.tl${i}`, `tl${i}`, vis(`tl${i}`, t.test[0] + 1 + i * 2, t.move1[1])));

// gates
[t.open1, t.open2, t.open3].forEach((at, i) => {
  use(`.door${i}`, `door${i}`, kf(`door${i}`, [[0, 'transform:scaleY(1);opacity:1'], [at, 'transform:scaleY(1);opacity:1'], [at + 1.5, 'transform:scaleY(0.04);opacity:0'], [100, 'transform:scaleY(0.04);opacity:0']]));
  use(`.gcol${i}`, `gcol${i}`, kf(`gcol${i}`, [[0, `fill:${C.muted}`], [at, `fill:${C.muted}`], [at + 1, `fill:${C.pass}`], [100, `fill:${C.pass}`]]));
  use(`.gpost${i}`, `gpost${i}`, kf(`gpost${i}`, [[0, `fill:${C.ring}`], [at, `fill:${C.ring}`], [at + 1, `fill:${C.pass}`], [100, `fill:${C.pass}`]]));
});
use('.doorfill0', 'doorfill0', kf('doorfill0', [[0, `fill:${C.muted}`], [t.reply[0], `fill:${C.muted}`], [t.reply[0] + 0.5, `fill:${C.refuse}`], [t.reply[1], `fill:${C.refuse}`], [t.reply[1] + 0.5, `fill:${C.muted}`], [100, `fill:${C.muted}`]]));

// the person checking
use('.panel', 'panel', vis('panel', t.panel));
t.checks.forEach((at, i) => use(`.ck${i}`, `ck${i}`, vis(`ck${i}`, at)));
use('.stamp', 'stamp', kf('stamp', [[0, 'transform:translateY(0px);opacity:0'], [t.stamp - 2.5, 'transform:translateY(0px);opacity:0'], [t.stamp - 1.8, 'transform:translateY(0px);opacity:1'], [t.stamp, 'transform:translateY(30px);opacity:1'], [t.stamp + 1.5, 'transform:translateY(0px);opacity:1'], [t.stamp + 2.5, 'transform:translateY(0px);opacity:0'], [100, 'opacity:0']]));
use('.approved', 'appr', vis('appr', t.stamp + 0.5));

// captions
const caps = [
  [0, 11, 'A robot agent builds the change.'],
  [11, 27, 'It says "done, all tests pass". The gate does not take its word.'],
  [27, 46, 'So it runs the tests. The real output becomes the first receipt.'],
  [46, 63, 'A reviewer robot checks the exact commit. Second receipt.'],
  [63, 81, 'A checker robot runs the security audit. Third receipt.'],
  [81, 100, 'You do not redo the work. You check the receipts, then approve.'],
];
caps.forEach(([a, b], i) => use(`.cap${i}`, `cap${i}`, kf(`cap${i}`, a === 0
  ? [[0, 'opacity:1'], [b, 'opacity:1'], [b + 0.6, 'opacity:0'], [99.4, 'opacity:0'], [100, 'opacity:1']]
  : [[0, 'opacity:0'], [a, 'opacity:0'], [a + 0.6, 'opacity:1'], [Math.min(b, 99.4), 'opacity:1'], [Math.min(b + 0.6, 100), 'opacity:0'], [100, 'opacity:0']])));

// ---------- drawing ----------
const robot = (cx, i, name) => `
<g>
  <rect x="${cx - 11}" y="${FLOOR - 12}" width="7" height="12" rx="2" fill="${C.ring}"/><rect x="${cx + 4}" y="${FLOOR - 12}" width="7" height="12" rx="2" fill="${C.ring}"/>
  <rect x="${cx - 16}" y="${FLOOR - 44}" width="32" height="33" rx="7" fill="${C.line}" stroke="${C.ring}" stroke-width="2"/>
  <circle cx="${cx}" cy="${FLOOR - 28}" r="4" fill="${C.ring}"/>
  <line x1="${cx}" y1="${FLOOR - 76}" x2="${cx}" y2="${FLOOR - 68}" stroke="${C.ring}" stroke-width="2"/><circle cx="${cx}" cy="${FLOOR - 78}" r="3.5" fill="${C.change}"/>
  <rect x="${cx - 14}" y="${FLOOR - 68}" width="28" height="22" rx="7" fill="${C.line}" stroke="${C.ring}" stroke-width="2"/>
  <circle cx="${cx - 5}" cy="${FLOOR - 57}" r="2.8" fill="${C.text}"/><circle cx="${cx + 5}" cy="${FLOOR - 57}" r="2.8" fill="${C.text}"/>
  <rect class="anim arm${i}" style="transform-origin:${cx + 14}px ${FLOOR - 36}px" x="${cx + 14}" y="${FLOOR - 38.5}" width="24" height="5" rx="2.5" fill="${C.muted}"/>
  <text x="${cx}" y="${FLOOR + 32}" text-anchor="middle" font-size="14" fill="${C.muted}">${name}</text>
</g>`;

const gate = (gx, i, name) => `
<g>
  <rect class="anim gpost${i}" x="${gx - 16}" y="${FLOOR - 82}" width="5" height="82" fill="${C.pass}"/>
  <rect class="anim gpost${i}" x="${gx + 11}" y="${FLOOR - 82}" width="5" height="82" fill="${C.pass}"/>
  <rect class="anim gpost${i}" x="${gx - 20}" y="${FLOOR - 88}" width="40" height="7" rx="2" fill="${C.pass}"/>
  <g class="anim door${i}" style="transform-origin:${gx}px ${FLOOR - 81}px;opacity:0;transform:scaleY(0.04)"><rect class="${i === 0 ? 'anim doorfill0' : ''}" x="${gx - 9}" y="${FLOOR - 81}" width="18" height="81" rx="2" fill="${C.muted}"/></g>
  <text class="anim gcol${i}" x="${gx}" y="${FLOOR - 98}" text-anchor="middle" font-size="15" font-weight="600" fill="${C.pass}">${name}</text>
</g>`;

const bubble = (cls, cx, y, text, color = C.text, edge = C.ring) => {
  const w = Math.round(text.length * 7.4 + 28), x0 = Math.max(16, Math.min(W - 16 - w, cx - w / 2));
  const tail = Math.max(x0 + 14, Math.min(x0 + w - 14, cx));
  return `<g class="anim ${cls}" style="opacity:0">
  <rect x="${x0}" y="${y}" width="${w}" height="32" rx="10" fill="${C.bg}" stroke="${edge}" stroke-width="2"/>
  <path d="M${tail - 7} ${y + 31} L${tail} ${y + 41} L${tail + 7} ${y + 31}" fill="${C.bg}" stroke="${edge}" stroke-width="2" stroke-linejoin="round"/>
  <rect x="${tail - 6}" y="${y + 29}" width="12" height="3" fill="${C.bg}"/>
  <text x="${x0 + w / 2}" y="${y + 21}" text-anchor="middle" font-size="14" fill="${color}">${esc(text)}</text>
</g>`;
};

const BX = STOP[0], BW = 60, BH = 36;
const receipt = (i) => {
  const rx = BX - 24 + i * 17, ry = FLOOR - BH - 24, rot = [-8, 2, 9][i];
  return `<g transform="rotate(${rot} ${rx + 8} ${ry + 10})"><g class="anim rc${i}" style="transform-box:fill-box;transform-origin:center">
    <rect x="${rx}" y="${ry}" width="16" height="21" rx="2" fill="${C.text}"/>
    <line x1="${rx + 3}" y1="${ry + 6}" x2="${rx + 13}" y2="${ry + 6}" stroke="${C.ring}" stroke-width="1.6"/>
    <line x1="${rx + 3}" y1="${ry + 10.5}" x2="${rx + 11}" y2="${ry + 10.5}" stroke="${C.ring}" stroke-width="1.6"/>
    <path d="M${rx + 4} ${ry + 15.5} l2.5 2.5 l5 -5" fill="none" stroke="${C.pass}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
  </g></g>`;
};

const check = (x, y) => `<path d="M${x} ${y} l4 4 l8 -9" fill="none" stroke="${C.pass}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`;
const panelX = 690, panelY = 92;
const panelRows = ['Tests: 5 passed, 0 failed', 'Review: 2 found, 2 fixed', 'Security: audit current'];
const termX = 262, termY = 92;
const termRows = [['$ npm test', C.muted], ['pass  cart.total (3 tests)', C.pass], ['pass  cart.discount (2 tests)', C.pass], ['tests 5, pass 5, fail 0', C.text]];

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-labelledby="t d">
<title id="t">How mettlegate works</title>
<desc id="d">A builder robot makes a change and says it is done. The gate stays shut until the robot runs the tests; the real output becomes a receipt. A reviewer robot and a security checker robot each add a receipt at their gates. At the end a person checks the three receipts and approves the change.</desc>
<style>
text{font-family:${FONT}}
.mono{font-family:${MONO}}
@media (prefers-reduced-motion: no-preference){
.anim{animation-duration:${T}s;animation-iteration-count:infinite;animation-timing-function:ease-in-out;animation-fill-mode:both}
${css.join('\n')}
${anims.join('\n')}
}
</style>
<rect width="${W}" height="${H}" rx="16" fill="${C.bg}"/>
<text x="40" y="50" font-size="26" font-weight="700" fill="${C.text}">How mettlegate works</text>
<text x="40" y="76" font-size="15" fill="${C.muted}">Robots do the work. Gates ask for proof. You check the receipts.</text>

<rect x="36" y="${FLOOR}" width="${STOP[3] + 40 - 36}" height="8" rx="4" fill="${C.line}"/>
${Array.from({ length: 21 }, (_, k) => `<circle cx="${52 + k * 38}" cy="${FLOOR + 4}" r="2" fill="${C.ring}"/>`).join('')}

${gate(GATE[0], 0, 'Prove gate')}
${gate(GATE[1], 1, 'Review gate')}
${gate(GATE[2], 2, 'Ship gate')}

<g class="anim box" style="transform:translateX(${OFF[3]}px)"><g class="anim boxin">
  <rect class="anim boxfill" x="${BX - BW / 2}" y="${FLOOR - BH}" width="${BW}" height="${BH}" rx="5" fill="${C.pass}"/>
  <text class="anim lab-change" style="opacity:0" x="${BX}" y="${FLOOR - 13}" text-anchor="middle" font-size="13" font-weight="600" fill="${C.bg}">change</text>
  <text class="anim lab-ok" x="${BX}" y="${FLOOR - 13}" text-anchor="middle" font-size="13" font-weight="600" fill="${C.bg}">approved</text>
  ${[0, 1, 2].map(receipt).join('')}
</g></g>

<line class="anim scan1" style="opacity:0" x1="${STOP[1] - 28}" y1="${FLOOR - BH - 6}" x2="${STOP[1] - 28}" y2="${FLOOR + 2}" stroke="${C.text}" stroke-width="2"/>
<line class="anim scan2" style="opacity:0" x1="${STOP[2] - 28}" y1="${FLOOR - BH - 6}" x2="${STOP[2] - 28}" y2="${FLOOR + 2}" stroke="${C.text}" stroke-width="2"/>

${robot(ROBOT[0], 0, 'Builder robot')}
${robot(ROBOT[1], 1, 'Reviewer robot')}
${robot(ROBOT[2], 2, 'Checker robot')}

<g>
  <circle cx="${HUMAN}" cy="${FLOOR - 70}" r="13" fill="${C.muted}"/>
  <path d="M${HUMAN - 22} ${FLOOR - 16} v-22 a14 14 0 0 1 14 -14 h16 a14 14 0 0 1 14 14 v22 z" fill="${C.ring}"/>
  <rect x="${HUMAN - 44}" y="${FLOOR - 18}" width="92" height="8" rx="3" fill="${C.line}" stroke="${C.ring}" stroke-width="1.5"/>
  <rect x="${HUMAN - 38}" y="${FLOOR - 10}" width="5" height="10" fill="${C.ring}"/><rect x="${HUMAN + 37}" y="${FLOOR - 10}" width="5" height="10" fill="${C.ring}"/>
  <text x="${HUMAN}" y="${FLOOR + 32}" text-anchor="middle" font-size="14" font-weight="600" fill="${C.text}">You</text>
  <text class="anim approved" x="${HUMAN - 10}" y="${FLOOR - 98}" text-anchor="middle" font-size="18" font-weight="700" fill="${C.pass}">Approved</text>
</g>
<g class="anim stamp" style="opacity:0">
  <rect x="${STOP[3] - 4}" y="${FLOOR - 112}" width="8" height="18" rx="3" fill="${C.muted}"/>
  <rect x="${STOP[3] - 15}" y="${FLOOR - 95}" width="30" height="9" rx="2" fill="${C.muted}"/>
</g>

${bubble('say-claim', ROBOT[0], 170, 'Done. All tests pass.', C.text)}
${bubble('say-reply', GATE[0], 170, 'Proof first: show the real test output.', C.refuse, C.refuse)}
${bubble('say-rev', ROBOT[1], 170, 'Commit reviewed: 2 found, 2 fixed.')}
${bubble('say-sec', ROBOT[2], 170, 'Audit current. No secrets staged.')}

<g class="anim term" style="opacity:0">
  <rect x="${termX}" y="${termY}" width="300" height="104" rx="10" fill="${C.bg}" stroke="${C.ring}" stroke-width="2"/>
  ${termRows.map(([s, col], i) => `<text class="mono anim tl${i}" x="${termX + 16}" y="${termY + 26 + i * 22}" font-size="14" fill="${col}">${esc(s)}</text>`).join('\n  ')}
</g>

<g class="anim panel">
  <rect x="${panelX}" y="${panelY}" width="250" height="104" rx="10" fill="${C.bg}" stroke="${C.ring}" stroke-width="2"/>
  <text x="${panelX + 16}" y="${panelY + 26}" font-size="15" font-weight="700" fill="${C.text}">Your check: 3 receipts</text>
  ${panelRows.map((s, i) => `<g class="anim ck${i}">${check(panelX + 16, panelY + 44 + i * 22)}<text x="${panelX + 38}" y="${panelY + 52 + i * 22}" font-size="14" fill="${C.text}">${esc(s)}</text></g>`).join('\n  ')}
</g>

${caps.map(([, , s], i) => `<text class="anim cap${i}" ${i === caps.length - 1 ? '' : 'style="opacity:0" '}x="${W / 2}" y="${H - 34}" text-anchor="middle" font-size="17" fill="${C.text}">${esc(s)}</text>`).join('\n')}
</svg>
`;
writeFileSync(join(OUT, 'line.svg'), svg);
console.log('wrote line.svg', svg.length);
