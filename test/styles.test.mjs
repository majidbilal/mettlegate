// node --test test/styles.test.mjs : style names are clear, and nothing is styled twice.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readStyles } from '../styles.mjs';
import { G, commit, gate, project as plainProject, read, write } from './helpers/project.mjs';

const project = (files) => plainProject({ 'package.json': '{"scripts":{"test":"node --test"},"dependencies":{"vue":"3"}}', ...files });
const edit = (root, tool_input, level) => { // name-ok: the hook sends this field name
  const context = G.load(root);
  context.state.active = { id: 'adhoc', at: new Date().toISOString() };
  if (level) context.adapter.rules = { ...context.adapter.rules, 'edit.styles': level };
  return { refusal: G.styleGate(context, { tool_input }, tool_input.file_path), notes: (context.notes || []).join('\n') };
};
const writing = (root, file, content) => edit(root, { file_path: file, content }).refusal;
const problemsOf = (file, content) => writing(project({ 'start.mjs': 'export const started = true;\n' }), file, content) || '';
const isRefused = (file, content, reason) => assert.match(problemsOf(file, content), reason, `${file}: ${content}`);
const CARD = '.rent-card {\n  color: red;\n  margin: 4px;\n  padding: 8px;\n}\n';

test('styles: clear styles pass in every kind of style file', () => {
  assert.equal(problemsOf('app.css', `/* the page: a card and its title */
@import url("other.css;x");
:root { --space-2: 8px; --card-shadow: 0 1px 2px #0003; --brand-colour: #123456; --link-colour: var(--brand-colour); }
[data-theme="dark"] { --brand-colour: #654321; }
.rent-card, .unit-card__title--open:hover > a[href=".t6"] { background: url(data:image/png;base64,.t7{}); }
.rent-card .unit-card__title--open { color: red; }
.col-2 { width: 50%; }
.md\\:hidden { display: none; }
@media (min-width: 40rem) { .rent-card { color: blue; } }
@keyframes fade-in { from { opacity: 0; } 50.5% { opacity: .5; } to { opacity: 1; } }
/* .t8 { color: red } */
`), '');
  assert.equal(problemsOf('app.scss', `// a card; it's small { }
$card-width: 40px;
@mixin round-corner($size) { border-radius: $size; }
.rent-card { @include round-corner(4px); &:hover { color: red; } &__title { color: blue; } #{$card-width} & { color: red; } }
`), '');
  assert.equal(problemsOf('app.less', '@card-width: 40px;\n.rent-card { width: @card-width; }\n'), '');
  assert.equal(problemsOf('card.module.css', '.rentCard { color: red; }\n'), '');
  assert.equal(problemsOf('src/card.vue', '<template><p class="t6" /></template>\n<script setup>\nconst total = 4;\n</script>\n<style scoped>\n.rent-card { color: red; }\n</style>\n'), '');
});
test('styles: an unclear name of any kind is refused', () => {
  isRefused('app.css', '.t6 { color: red; }\n', /app\.css:1: "t6" is a code/);
  isRefused('app.css', 'a {\n  color: red;\n}\n.ab,\n.xy { color: red; }\n', /app\.css:4: "ab" is too short[\s\S]*app\.css:5: "xy" is too short/);
  isRefused('app.css', '.tmp { color: red; }\n', /"tmp" could be anything/);
  isRefused('app.css', '.card-hdr { color: red; }\n', /"card-hdr" shortens a word.*header/);
  isRefused('app.css', '#a7 { color: red; }\n', /"a7" is a code/);
  isRefused('app.css', ':root { --c1: red; --q: 4px; }\n', /"--c1" is a code[\s\S]*"--q" is too short/);
  isRefused('app.css', '@keyframes k1 { from { opacity: 0; } }\n', /"k1" is a code/);
  isRefused('app.scss', '$w2: 4px;\n@mixin m1 { color: red; }\n%p3 { color: red; }\n', /"\$w2"[\s\S]*"m1"[\s\S]*"%p3"/);
  isRefused('app.less', '@w2: 4px;\n', /"@w2" is a code/);
  isRefused('app.css', '.rentCard { color: red; }\n.unit_card { color: red; }\n', /"rentCard" is not written.*rent-card[\s\S]*"unit_card" is not written.*unit-card/);
  isRefused('app.css', '@media print {\n  .rent-card .t9 { color: red; }\n}\n', /app\.css:2: "t9" is a code/);
  isRefused('src/card.vue', '<template><p /></template>\n<style>\n.t6 { color: red; }\n</style>\n', /src\/card\.vue:3: "t6" is a code/);
});
test('styles: the same styling written twice is refused', () => {
  const root = project({ 'app.css': CARD });
  assert.match(writing(root, 'app.css', `${CARD}\n.rent-card { width: 4px; }\n`), /app\.css:7: "\.rent-card" is already styled at app\.css:1; put both in one place/);
  assert.match(writing(root, 'app.css', `${CARD}.unit-card { padding: 8px; color: red; margin: 4px }\n`), /app\.css:6: "\.unit-card" repeats all of "\.rent-card" at app\.css:1/);
  assert.match(writing(root, 'late.css', '.unit-card { color: red; margin: 4px; padding: 8px; }\n'), /late\.css:1: "\.unit-card" repeats all of "\.rent-card" at app\.css:1/);
  assert.equal(writing(root, 'app.css', `${CARD}.unit-card { color: red; margin: 4px; }\n`), null, 'two lines are alike by chance');
  assert.equal(writing(root, 'app.css', `${CARD}@media print { .rent-card { color: blue; } }\n`), null, 'another condition is another place');
  assert.equal(writing(root, 'app.css', `${CARD}.rent-card { width: 4px; } /* style-ok: must come after the reset */\n`), null);
  assert.match(writing(root, 'late.scss', '.unit-card { .late-title { color: red; } }\n.unit-card { .late-title { width: 4px; } }\n'), /"\.unit-card" is already styled at late\.scss:1/);
});
test('styles: a name or value like another is questioned', () => {
  const root = project({ 'app.css': `${CARD}:root { --brand-colour: #123456; --card-gap: 4px; }\n` });
  assert.match(writing(root, 'late.css', '.card-rent { color: red; }\n'), /"card-rent" looks like "rent-card" at app\.css:1[\s\S]*gate name card-rent unlike=rent-card/);
  assert.match(writing(root, 'late.css', ':root { --title-colour: #123456; }\n'), /"--title-colour" holds the same value as "--brand-colour" at app\.css:6[\s\S]*var\(--brand-colour\)/);
  assert.equal(writing(root, 'late.css', ':root { --list-gap: 4px; }\n[data-theme="dark"] { --title-colour: #123456; }\n'), null, 'a small size or another theme is no copy');
  assert.equal(gate(root, 'name', 'card-rent', 'unlike=rent-card', 'why=the price line inside the card').status, 0);
  assert.equal(writing(root, 'late.css', '.card-rent { color: red; }\n'), null);
  assert.match(read(root, 'docs/gate/names.json'), /card-rent/);
});
test('styles: a page that stands alone is compared with itself', () => {
  const page = (styles) => `<style>\n${styles}</style>\n<p class="t6"></p>\n`;
  const card = '.rent-card { color: red; margin: 4px; padding: 8px; }\n';
  const root = project({ 'first.html': page(card) });
  assert.equal(writing(root, 'second.html', page(card)), null, 'it cannot use the style block of another page');
  assert.match(writing(root, 'second.html', page(card + card)), /second\.html:3: "\.rent-card" is already styled at second\.html:2/);
  assert.match(writing(root, 'second.html', page('.t6 { color: red; }\n')), /second\.html:2: "t6" is a code/);
});
test('styles: only the folders the packs look after are checked', () => {
  const root = project({ 'web/app.css': '.rent-card { color: red; }\n' });
  const settings = JSON.parse(readFileSync(join(root, '.claude/gate.json'), 'utf8'));
  settings.bases = Object.fromEntries(settings.packs.map((pack) => [pack, ['web']]));
  write(root, { '.claude/gate.json': JSON.stringify(settings) });
  assert.equal(writing(root, 'design/sketch.css', '.t6 { color: red; }\n'), null);
  assert.match(writing(root, 'web/late.css', '.t6 { color: red; }\n'), /"t6" is a code/);
});
test('styles: a broken sheet with endless nesting does not use up the memory', () => {
  const { sheets } = readStyles({ file: 'broken.css', text: '.rent-card {'.repeat(2000) });
  assert.ok(Math.max(...sheets.flat().map(({ parents }) => parents.length)) <= 50);
});
test('styles: what was there before is left alone', () => {
  const old = '.t6 { color: red; }\n.t6 { width: 4px; }\n';
  const root = project({ 'app.css': old, 'dist/app.css': '.t7 { color: red; }\n', 'tiny.css': `${'.t8{color:red}'.repeat(60)}\n` });
  assert.equal(writing(root, 'app.css', `${old}.rent-card { color: red; }\n`), null);
  assert.equal(writing(root, 'app.css', old.replace('4px', '5px')), null);
  assert.equal(writing(root, 'dark.css', '.t6 { color: blue; }\n'), null, 'a name the project has is not new');
  assert.equal(writing(root, 'dist/app.css', '.t9 { color: red; }\n'), null, 'built files are not written by hand');
  assert.equal(writing(root, 'tiny.css', '.t9{color:red}'.repeat(60)), null, 'nor are minified ones');
  assert.equal(writing(root, 'late.css', '.btn-primary { color: red; }\n.x2 { color: red; } /* name-ok: the map library asks for it */\n'), null);
});
test('styles: an edit and a commit are both refused', () => {
  const root = project({ 'app.css': CARD });
  const context = G.load(root);
  context.state.active = { id: 'adhoc', at: new Date().toISOString() };
  assert.match(G.preEdit(context, { tool_input: { file_path: 'app.css', old_string: 'rent-card', new_string: 't6' } }), /"t6" is a code/);
  assert.match(edit(root, { file_path: 'app.css', old_string: 'rent-card', new_string: 't6' }, 'warn').notes, /"t6" is a code/);
  assert.equal(edit(root, { file_path: 'app.css', old_string: 'rent-card', new_string: 't6' }, 'off').refusal, null);
  write(root, { 'app.css': `${CARD}.t6 { color: red; }\n.rent-card { width: 4px; }\n`, 'src/card.vue': '<style>\n.t7 { color: red; }\n</style>\n' });
  const problems = G.styleProblems(G.load(root)).join('\n');
  assert.match(problems, /app\.css:6: "t6"[\s\S]*src\/card\.vue:2: "t7"[\s\S]*app\.css:7: "\.rent-card" is already styled/);
  assert.match(G.preBash(G.load(root), { tool_input: { command: 'git commit -m x' } }), /"t6" is a code/);
  commit(root);
  assert.deepEqual(G.styleProblems(G.load(root)), []);
  assert.match(gate(root, 'names', '--all').text, /app\.css:6: "t6"[\s\S]*already styled/);
});
