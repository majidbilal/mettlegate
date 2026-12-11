// Writes assets/hero.svg (animated) and assets/refusal.svg. Run: node assets/make-graphics.mjs
// Plain SVG + CSS, no scripts, so GitHub renders it. With reduced motion the finished state shows.
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = dirname(fileURLToPath(import.meta.url));
// tokens
const C = { bg: '#12161b', line: '#2c343e', ring: '#4a5562', text: '#e7ebee', muted: '#a3adb8', pass: '#52c48f', refuse: '#e8837a', change: '#f0c45a' };
const FONT = "-apple-system, 'Segoe UI', system-ui, Helvetica, Arial, sans-serif";
const MONO = "ui-monospace, 'SF Mono', 'Cascadia Mono', Consolas, monospace";
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// ---------- hero ----------
const W = 960, H = 400, Y = 196, X0 = 90, STEP = 130, T = 16;
const gates = [
  ['Plan', 'task written first', 'Plan: the task and its functions are written down before any code.'],
  ['Study', 'knows what breaks', 'Study: the agent records what the change touches and what depends on it.'],
  ['Build', 'edits stay in task', 'Build: code edits are allowed only inside the open task.'],
  ['Prove', 'real test output', 'Prove: the tests ran and passed. The function is proven.'],
  ['Review', 'commit reviewed', 'Review: the exact commit being pushed has a recorded review.'],
  ['Ship', 'audit, no secrets', 'Ship: the security audit is current and no secrets are staged.'],
  ['Watch', 'production checked', 'Watch: production is checked right after the deploy.'],
];
const x = (i) => X0 + i * STEP;
const arrive = [6, 15, 24, 33, 55, 64, 73];
const leave = arrive.map((a, i) => (i === 3 ? 48 : a + 3));
const PASS3 = 46, DONE = 80, OUTAT = 94;
const passAt = (i) => (i === 3 ? PASS3 : arrive[i] + 1.5);

// the change's position over the cycle
const pos = [[0, 0], [3, 0]];
gates.forEach((_, i) => { pos.push([arrive[i], x(i) - X0], [leave[i], x(i) - X0]); });
pos.push([OUTAT, x(6) - X0], [97, x(6) - X0], [100, 0]);
const kf = (name, rows) => `@keyframes ${name}{${rows.map(([p, v]) => `${p}%{${v}}`).join('')}}`;
const L = x(6) - X0;
let css = `
text{font-family:${FONT}}
.mono{font-family:${MONO}}
.anim{animation-duration:${T}s;animation-iteration-count:infinite;animation-timing-function:linear}
${kf('move', pos.filter((r) => r[0] !== 100).map(([p, v]) => [p, `transform:translateX(${v}px)`]).concat([[100, 'transform:translateX(0px)']]))}
${kf('runner', [[0, 'opacity:0'], [3, 'opacity:1'], [OUTAT, 'opacity:1'], [97, 'opacity:0'], [100, 'opacity:0']])}
${kf('progress', pos.map(([p, v]) => [p, `stroke-dashoffset:${L - v}`]).concat([[97.5, `stroke-dashoffset:${L}`]]).sort((a, b) => a[0] - b[0]))}
${kf('shake', [[0, 'transform:translateX(0)'], [35, 'transform:translateX(0)'], [36, 'transform:translateX(-7px)'], [37, 'transform:translateX(7px)'], [38, 'transform:translateX(-5px)'], [39, 'transform:translateX(5px)'], [40, 'transform:translateX(0)'], [100, 'transform:translateX(0)']])}
${kf('refused', [[0, 'opacity:0'], [34, 'opacity:0'], [35, 'opacity:1'], [44, 'opacity:1'], [45.5, 'opacity:0'], [100, 'opacity:0']])}
.runner{animation-name:runner}
.move{animation-name:move}
.progress{animation-name:progress}
.shake{animation-name:shake}
.refused{animation-name:refused;opacity:0}
`;
const show = (name, from, to) => kf(name, [[0, 'opacity:0'], [Math.max(from - 0.5, 0.01), 'opacity:0'], [from, 'opacity:1'], [to - 0.6, 'opacity:1'], [to, 'opacity:0'], [100, 'opacity:0']]);
gates.forEach((_, i) => {
  css += kf(`pass${i}`, [[0, 'opacity:0'], [passAt(i) - 0.5, 'opacity:0'], [passAt(i) + 0.5, 'opacity:1'], [OUTAT, 'opacity:1'], [97, 'opacity:0'], [100, 'opacity:0']]) + `.pass${i}{animation-name:pass${i}}`;
});
const caps = [
  ['cap0', 0.01, arrive[1], gates[0][2], C.text],
  ['cap1', arrive[1], arrive[2], gates[1][2], C.text],
  ['cap2', arrive[2], arrive[3], gates[2][2], C.text],
  ['cap3a', arrive[3], PASS3, 'Prove: refused. "All tests pass" is not proof without real test output.', C.refuse],
  ['cap3b', PASS3, arrive[4], gates[3][2], C.text],
  ['cap4', arrive[4], arrive[5], gates[4][2], C.text],
  ['cap5', arrive[5], arrive[6], gates[5][2], C.text],
  ['cap6', arrive[6], DONE, gates[6][2], C.text],
  ['cap7', DONE, 97, 'Shipped, with proof behind every step.', C.pass],
];
caps.forEach(([n, a, b]) => { css += show(n, a, b) + `.${n}{animation-name:${n};opacity:0}`; });
css += `.cap7{opacity:1}
@media (prefers-reduced-motion: reduce){.anim{animation:none !important}.cap7{opacity:1}}`;

const check = (cx) => `<path d="M${cx - 7} ${Y} l5 5 l10 -11" fill="none" stroke="${C.bg}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`;
const hero = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-labelledby="t d">
<title id="t">mettlegate: seven gates between an AI agent's change and production</title>
<desc id="d">A change moves through seven gates: plan, study, build, prove, review, ship and watch. It is refused at prove until real test output exists, then passes every gate and ships.</desc>
<style>${css}</style>
<rect width="${W}" height="${H}" rx="16" fill="${C.bg}"/>
<text x="${X0 - 22}" y="62" font-size="30" font-weight="700" fill="${C.text}">mettlegate</text>
<text x="${X0 - 22}" y="94" font-size="18" fill="${C.muted}">Your AI agent says it is done. mettlegate makes it prove it, at every step.</text>
<line x1="${X0}" y1="${Y}" x2="${x(6)}" y2="${Y}" stroke="${C.line}" stroke-width="4" stroke-linecap="round"/>
<line class="anim progress" x1="${X0}" y1="${Y}" x2="${x(6)}" y2="${Y}" stroke="${C.pass}" stroke-width="4" stroke-linecap="round" stroke-dasharray="${L}" stroke-dashoffset="0"/>
${gates.map(([name, sub], i) => `<g>
  <circle cx="${x(i)}" cy="${Y}" r="21" fill="${C.bg}" stroke="${C.ring}" stroke-width="2"/>
  <g class="anim pass${i}"><circle cx="${x(i)}" cy="${Y}" r="21" fill="${C.pass}"/>${check(x(i))}</g>
  <text x="${x(i)}" y="${Y + 52}" text-anchor="middle" font-size="17" font-weight="600" fill="${C.text}">${i + 1}. ${name}</text>
  <text x="${x(i)}" y="${Y + 74}" text-anchor="middle" font-size="14" fill="${C.muted}">${sub}</text>
</g>`).join('\n')}
<g class="anim refused"><circle cx="${x(3)}" cy="${Y}" r="29" fill="none" stroke="${C.refuse}" stroke-width="3"/>
  <text x="${x(3)}" y="${Y - 58}" text-anchor="middle" font-size="15" font-weight="600" fill="${C.refuse}">refused</text></g>
<g class="anim move"><g class="anim shake"><g class="anim runner">
  <circle cx="${X0}" cy="${Y}" r="10" fill="${C.change}"/>
  <text x="${X0}" y="${Y - 32}" text-anchor="middle" font-size="14" font-weight="600" fill="${C.change}">change</text>
</g></g></g>
<line x1="${X0 - 22}" y1="${H - 78}" x2="${W - X0 + 22}" y2="${H - 78}" stroke="${C.line}" stroke-width="1"/>
${caps.map(([n, , , t, col]) => `<text class="anim ${n}" x="${W / 2}" y="${H - 38}" text-anchor="middle" font-size="18" fill="${col}">${esc(t)}</text>`).join('\n')}
</svg>
`;
writeFileSync(join(OUT, 'hero.svg'), hero);

// ---------- refusal terminal (message text is gate.mjs's own, for an example function cart.total) ----------
const lines = [
  ['$ ', C.muted, 'git push', C.text],
  ['', '', 'Build framework gate (push) refused:', C.refuse],
  ['', '', '  cart.total: built but not proven; push needs proof', C.text],
  ['', '', '  review: HEAD 3f9c2a1 has no recorded review. Review the commits being', C.text],
  ['', '', '  pushed (e.g. /code-review), fix what it finds, then:', C.text],
  ['', '', '  gate review tool=<what reviewed it> findings=<n> fixed=<n>', C.change],
  ['', '', 'Fix these, or excuse once with GATE_OK="<reason>" in the command (logged).', C.muted],
];
const TW = 960, LH = 30, TOP = 74, TH = TOP + lines.length * LH + 30;
const term = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${TW} ${TH}" width="${TW}" height="${TH}" role="img" aria-labelledby="t d">
<title id="t">gate refusing a git push</title>
<desc id="d">An AI agent runs git push. gate refuses it: the function cart.total is built but not proven by test output, and the commit has no recorded review.</desc>
<style>text{font-family:${MONO};font-size:17px}</style>
<rect width="${TW}" height="${TH}" rx="14" fill="${C.bg}"/>
<line x1="0" y1="46" x2="${TW}" y2="46" stroke="${C.line}"/>
<text x="26" y="30" fill="${C.muted}" style="font-family:${FONT};font-size:15px">Claude Code, terminal: the agent tries to push</text>
${lines.map(([p, pc, t, tc], i) => `<text x="26" y="${TOP + i * LH + 10}" xml:space="preserve">${p ? `<tspan fill="${pc}">${esc(p)}</tspan>` : ''}<tspan fill="${tc}">${esc(t)}</tspan></text>`).join('\n')}
</svg>
`;
writeFileSync(join(OUT, 'refusal.svg'), term);
console.log('wrote hero.svg and refusal.svg');
