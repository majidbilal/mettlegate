// Tests for consolidated token-guard rules, built-in docsec, and mandatory Graphify enforcement.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { searchDocSections } from '../docsec.mjs';
import { decide, recordGraphifyQuery, recordSessionList } from '../tokens.mjs';

function makeTempRepo() {
  const root = mkdtempSync(join(tmpdir(), 'mettlegate-tokenguard-'));
  mkdirSync(join(root, '.claude'), { recursive: true });
  mkdirSync(join(root, 'docs'), { recursive: true });
  writeFileSync(join(root, '.claude', 'gate.json'), JSON.stringify({ version: 1, packs: [] }));
  const longLines = ['# Guide', '## Payments', 'Stripe webhook verification runs here.', '## Other', ...Array.from({ length: 130 }, (_, index) => `line ${index}`)];
  writeFileSync(join(root, 'docs', 'GUIDE.md'), longLines.join('\n') + '\n');
  writeFileSync(join(root, 'docs', 'report.pdf'), '%PDF-1.4 mock');
  return root;
}

test('tokenguard: docsec returns matching sections and scoped reads pass', () => {
  const root = makeTempRepo();
  try {
    const result = searchDocSections(root, 'stripe webhook', { files: ['GUIDE'] });
    assert.match(result, /Payments/);
    assert.match(result, /Stripe webhook verification/);
    const scoped = decide({ tool_name: 'Read', tool_input: { file_path: join(root, 'docs', 'GUIDE.md'), offset: 1, limit: 20 }, cwd: root, session_id: 's-scoped' }, {});
    assert.equal(scoped.refuse, null);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('tokenguard: long markdown, binary docs, phone screencap, browser cap, and session reuse are refused', () => {
  const root = makeTempRepo();
  try {
    const mdRefusal = decide({ tool_name: 'Read', tool_input: { file_path: join(root, 'docs', 'GUIDE.md') }, cwd: root, session_id: 's-md' }, {});
    assert.match(mdRefusal.refuse || '', /gate docsec/);

    const pdfRefusal = decide({ tool_name: 'Read', tool_input: { file_path: join(root, 'docs', 'report.pdf') }, cwd: root, session_id: 's-pdf' }, {});
    assert.match(pdfRefusal.refuse || '', /binary document/);

    const phoneRefusal = decide({ tool_name: 'Bash', tool_input: { command: 'adb shell screencap -p /sdcard/a.png' }, cwd: root, session_id: 's-phone' }, {});
    assert.match(phoneRefusal.refuse || '', /SCREENSHOT_OK/);

    const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const sessionRefusal = decide({ tool_name: 'mcp__ccd_session__start_session', tool_input: {}, cwd: root, session_id: `s-new-${runId}` }, {});
    assert.match(sessionRefusal.refuse || '', /list_sessions/);
    recordSessionList(`s-new-${runId}`);
    const sessionAllowed = decide({ tool_name: 'mcp__ccd_session__start_session', tool_input: {}, cwd: root, session_id: `s-new-${runId}` }, {});
    assert.equal(sessionAllowed.refuse, null);

    const lowCap = { rules: { 'tokens.browser.cap': { action: 'block', params: { maxCalls: 1 } } } };
    const firstBrowser = decide({ tool_name: 'mcp__Claude_Browser__read_page', tool_input: { max_chars: 1000 }, cwd: root, session_id: `s-bcap-${runId}` }, lowCap);
    assert.equal(firstBrowser.refuse, null);
    const secondBrowser = decide({ tool_name: 'mcp__Claude_Browser__read_page', tool_input: { max_chars: 1000 }, cwd: root, session_id: `s-bcap-${runId}` }, lowCap);
    assert.match(secondBrowser.refuse || '', /exceeds cap/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('tokenguard: recursive grep without recent graphify query is refused', () => {
  const root = makeTempRepo();
  try {
    mkdirSync(join(root, 'graphify-out'), { recursive: true });
    writeFileSync(join(root, 'graphify-out', 'graph.json'), '{}');
    const refusal = decide({ tool_name: 'Bash', tool_input: { command: 'rg loadUser src' }, cwd: root, session_id: 's-graph-deny' }, {});
    assert.match(refusal.refuse || '', /graphify/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('tokenguard: recent graphify query allows follow-up grep', () => {
  const root = makeTempRepo();
  try {
    mkdirSync(join(root, 'graphify-out'), { recursive: true });
    writeFileSync(join(root, 'graphify-out', 'graph.json'), '{}');
    recordGraphifyQuery(root);
    const allowed = decide({ tool_name: 'Bash', tool_input: { command: 'rg loadUser src' }, cwd: root, session_id: 's-graph-ok' }, {});
    assert.equal(allowed.refuse, null);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
