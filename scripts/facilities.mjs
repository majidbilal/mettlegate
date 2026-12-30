// node scripts/facilities.mjs : prints every command, rule and setting of the gate, one per line, for the README check.
import { readFileSync } from 'node:fs';
import { CONFIG_KEYS, RULE_IDS } from '../gate.mjs';

// Other spellings of a command, and the one the git hooks call; nobody needs to look these up.
const NOT_FOR_READERS = new Set(['addons', 'routines', 'version', '-v', 'githook']);
const source = readFileSync(new URL('../gate.mjs', import.meta.url), 'utf8');
const start = source.indexOf('export function main(');
if (start < 0) throw new Error('main() was not found in gate.mjs, so its commands cannot be listed');
const handled = [...source.slice(start).matchAll(/\bcase '([\w-]+)'|\bcmd === '([\w-]+)'/g)].map((found) => found[1] || found[2]);
const commands = [...new Set(handled)].filter((command) => !NOT_FOR_READERS.has(command)).map((command) => `gate ${command}`);
console.log([...commands, ...RULE_IDS, ...CONFIG_KEYS.map((setting) => `\`${setting}\``)].join('\n'));
