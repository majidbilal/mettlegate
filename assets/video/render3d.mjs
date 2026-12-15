// Renders scene.html (Three.js) to an MP4, one deterministic frame at a time.
// node render3d.mjs [--fps 30] [--out name.mp4] [--only 5,9.5,30]   (--only writes stills, no video)
// Needs: npm install (three, playwright) here, and ffmpeg (FFMPEG env or ~/ffmpeg/ffmpeg.exe).
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { VOICE } from './scenes.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const FPS = +arg('--fps', 30);
const OUT = path.join(here, arg('--out', 'mettlegate-how-it-works.mp4'));
const ONLY = arg('--only', '');
const FFMPEG = process.env.FFMPEG || path.join(os.homedir(), 'ffmpeg', 'ffmpeg.exe');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json' };

const server = http.createServer((req, res) => {
  const p = path.normalize(path.join(here, decodeURIComponent(req.url.split('?')[0])));
  if (!p.startsWith(here) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/scene.html?render`;

const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) errors.push(m.text()); });
page.on('response', (r) => { if (r.status() >= 400 && !r.url().endsWith('favicon.ico')) errors.push(`${r.status()} ${r.url()}`); });
await page.goto(url);
await page.waitForFunction(() => window.sceneReady === true, null, { timeout: 60000 }).catch(() => {});
if (errors.length || !(await page.evaluate(() => window.sceneReady))) { console.error('scene failed:', errors.join(' | ') || 'not ready'); process.exit(1); }
const DURATION = await page.evaluate(() => window.DURATION);
const stage = page.locator('#stage');
const shot = async (t, file) => { await page.evaluate((x) => window.renderAt(x), t); await stage.screenshot({ path: file, type: 'png' }); };

if (ONLY) {
  for (const t of ONLY.split(',').map(Number)) { const f = path.join(here, `still-${t}.png`); await shot(t, f); console.log('still', f); }
} else {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-frames-'));
  const total = Math.round(DURATION * FPS);
  for (let n = 0; n < total; n++) {
    await shot(n / FPS, path.join(dir, `f${String(n).padStart(5, '0')}.png`));
    if (n % FPS === 0) console.log(`frame ${n}/${total}`);
  }
  await shot(VOICE.at[3] + 2, path.join(here, 'poster.png'));
  const voice = path.join(here, VOICE.file);
  const audio = fs.existsSync(voice) ? ['-i', voice, '-c:a', 'aac', '-b:a', '160k'] : [];
  await new Promise((ok, bad) => {
    const ff = spawn(FFMPEG, ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', path.join(dir, 'f%05d.png'), ...audio,
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', '-preset', 'slow', '-movflags', '+faststart', OUT], { stdio: 'inherit' });
    ff.on('exit', (c) => (c === 0 ? ok() : bad(new Error(`ffmpeg exit ${c}`))));
  });
  fs.rmSync(dir, { recursive: true, force: true });
  console.log('wrote', OUT, 'and poster.png');
}
if (errors.length) console.error('page errors:', errors.join(' | '));
await browser.close(); server.close();
