// mettlegate docsec: searches markdown documentation by section instead of loading whole files into context.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';

// Splits a markdown document into heading-bounded sections with 1-indexed line numbers.
function parseMarkdownSections(content) {
  const lines = String(content || '').replace(/\r\n/g, '\n').split('\n');
  const sections = [];
  let current = { line: 1, title: '(top)', bodyLines: [] };
  for (let index = 0; index < lines.length; index++) {
    const lineText = lines[index];
    if (/^#{1,4}\s+\S/.test(lineText)) {
      if (current.bodyLines.length) sections.push({ line: current.line, title: current.title, body: current.bodyLines.join('\n') });
      current = { line: index + 1, title: lineText.trim(), bodyLines: [lineText] };
    } else {
      current.bodyLines.push(lineText);
    }
  }
  if (current.bodyLines.length) sections.push({ line: current.line, title: current.title, body: current.bodyLines.join('\n') });
  return sections;
}

// Finds candidate markdown files in docs/ (or the project root when docs/ is absent).
function candidateMarkdownFiles(projectRoot, fileFilters = []) {
  const docsDir = join(projectRoot, 'docs');
  const searchDirs = existsSync(docsDir) ? [docsDir, projectRoot] : [projectRoot];
  const seen = new Set();
  const collected = [];
  const normalizedFilters = fileFilters.map((name) => String(name).toLowerCase().replace(/\.(md|markdown)$/i, ''));
  for (const folder of searchDirs) {
    let entries;
    try { entries = readdirSync(folder); } catch { continue; }
    for (const entry of entries) {
      if (!/\.(md|markdown)$/i.test(entry)) continue;
      const fullPath = join(folder, entry);
      if (seen.has(fullPath)) continue;
      try { if (!statSync(fullPath).isFile()) continue; } catch { continue; }
      const stem = basename(entry).replace(/\.(md|markdown)$/i, '').toLowerCase();
      if (normalizedFilters.length && !normalizedFilters.some((filter) => stem.includes(filter))) continue;
      seen.add(fullPath);
      collected.push(fullPath);
    }
  }
  return collected;
}

// Searches project markdown files and returns only the highest-scoring sections within the character budget.
export function searchDocSections(projectRoot, queryText, options = {}) {
  const words = String(queryText || '').toLowerCase().split(/\s+/).filter((word) => word.length > 1);
  if (!words.length) return 'gate docsec "<words>" [-f NAME] [--list] [-n 3] [-c 3000]';
  const maxSections = Number(options.maxSections) || 3;
  const maxChars = Number(options.maxChars) || 3000;
  const listOnly = Boolean(options.listOnly);
  const files = candidateMarkdownFiles(projectRoot, options.files || []);
  const ranked = [];
  for (const filePath of files) {
    let content;
    try { content = readFileSync(filePath, 'utf8'); } catch { continue; }
    const fileName = basename(filePath);
    for (const section of parseMarkdownSections(content)) {
      const lowerTitle = section.title.toLowerCase();
      const lowerBody = section.body.toLowerCase();
      let matchedWords = 0;
      let weight = 0;
      for (const word of words) {
        if (lowerBody.includes(word)) {
          matchedWords++;
          weight += lowerTitle.includes(word) ? 3 : 1;
        }
      }
      if (!matchedWords) continue;
      const density = weight / Math.sqrt(Math.max(section.body.length, 40));
      ranked.push({ matchedWords, density, length: section.body.length, fileName, line: section.line, title: section.title, body: section.body });
    }
  }
  ranked.sort((first, second) => second.matchedWords - first.matchedWords || second.density - first.density || first.length - second.length);
  if (!ranked.length) return 'no matching section; try other words or --list';
  const outputLines = [];
  let remaining = maxChars;
  for (const hit of ranked.slice(0, maxSections)) {
    if (listOnly) {
      outputLines.push(`${hit.fileName}:${hit.line}  ${hit.title}`);
      continue;
    }
    const header = `--- ${hit.fileName}:${hit.line} (${hit.matchedWords}/${words.length} words)\n`;
    const chunk = (header + hit.body).slice(0, remaining);
    outputLines.push(chunk);
    remaining -= chunk.length;
    if (remaining <= 0) {
      outputLines.push('... (cap reached; narrow the query or pass -c <chars>)');
      break;
    }
  }
  return outputLines.join('\n');
}
