#!/usr/bin/env node
// Checks the built pages of the published chapters in dist/ (run `npm run build` first).
// For every DE, EN and PL page of a published chapter it reads the verse text and the study notes
// (inline tooltip, notes list, study panel) and fails on:
//  - a raw USFM marker (\it, \nd, \add*, ...);
//  - a paired *...* in a note (it should show as italics, not as stars);
//  - a letter directly after a comma, as in "grzesznicy,ludzie" (a space was lost).
// Poetry and song lines are separate spans: a line may end in a comma and the next one starts
// with a letter, so line spans count as white space. Inline spans (additions, note triggers) do not.
// Usage: node scripts/check-notes-and-verses.mjs [dist-dir]   (exit 1 on any finding)
import fs from 'node:fs';
import path from 'node:path';

const dist = path.resolve(process.argv[2] ?? 'dist');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const LANGS = ['de', 'en', 'pl'];
const selection = JSON.parse(fs.readFileSync(path.join(root, 'src/data/readerSelection.json'), 'utf8')).visibleChapters;

const RAW_MARKER = /\\[a-z]+\d*\*?/g;
const STAR_PAIR = /\*(?=\S)[^*\n]*?\S\*/g;
const COMMA_LETTER = /,\p{L}/gu;
// The divine name is written \nd ... \nd* in the source; when the space after it is lost the name
// fuses with the next word ("Wiekuistyjest"). A word that starts with the name and is not one of its
// inflected forms is such a fusion. Only the renderings the published chapters use are listed.
const NAMES = [
  { start: /^Wiekuist/u, whole: /^Wiekuist(?:y|ego|emu|ym|ymi|ych|a|ą|ej|e|i)$/u },
  { start: /^Ewige/u, whole: /^Ewige[nrms]?$/u },
];
const NAME_WORD = /\p{L}+/gu;
function nameFusions(text) {
  return [...text.matchAll(NAME_WORD)].filter((m) => NAMES.some((n) => n.start.test(m[0]) && !n.whole.test(m[0])));
}

const decode = (s) => s
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&amp;/g, '&');

// Text of an HTML fragment. Line-like elements become a space, inline tags vanish.
function textOf(html) {
  return decode(html
    .replace(/<span class="(?:poetry-line-\d|poetry-break|paragraph-break|verse-anchor)"[^>]*>/g, ' ')
    .replace(/<\/?(?:p|div|li|br|ul|summary|details|header|h\d)\b[^>]*>/g, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')).trim();
}

// Elements are found by balancing <span> and </span>, so nested spans cannot cut a match short.
function spanAt(html, from) {
  let depth = 0;
  const tag = /<(\/?)span\b[^>]*>/g;
  tag.lastIndex = from;
  for (let m; (m = tag.exec(html)); ) {
    depth += m[1] ? -1 : 1;
    if (depth === 0) return { end: tag.lastIndex, inner: html.slice(html.indexOf('>', from) + 1, m.index) };
  }
  return { end: html.length, inner: html.slice(from) };
}
// Splits html into the tooltip spans (with their position) and what remains.
function takeTooltips(html) {
  const opener = /<span class="footnote-tooltip"[^>]*>/g;
  const tooltips = [];
  let rest = '', last = 0;
  for (let m; (m = opener.exec(html)); ) {
    const { end } = spanAt(html, m.index);
    const content = /<span class="footnote-tooltip-content"[^>]*>/.exec(html.slice(m.index, end));
    const at = m.index + content.index;
    tooltips.push({ index: m.index, content: spanAt(html, at).inner });
    rest += html.slice(last, m.index);
    last = end;
    opener.lastIndex = end;
  }
  return { tooltips, rest: rest + html.slice(last) };
}

function pageFindings(html) {
  const found = [];
  const add = (where, kind, text, re) => {
    // One finding per place and kind: the first hit, and how many there are.
    const hits = [...text.matchAll(re)];
    if (!hits.length) return;
    const i = hits[0].index;
    found.push({ where, kind, count: hits.length, snippet: text.slice(Math.max(0, i - 25), i + hits[0][0].length + 25).trim() });
  };
  const scan = (where, text, isNote) => {
    add(where, 'raw USFM marker', text, RAW_MARKER);
    if (isNote) add(where, 'paired *...* in a note', text, STAR_PAIR);
    add(where, 'letter right after a comma', text, COMMA_LETTER);
    const fused = nameFusions(text);
    if (fused.length) {
      const i = fused[0].index;
      found.push({ where, kind: 'divine name run together with the next word', count: fused.length, snippet: text.slice(Math.max(0, i - 25), i + fused[0][0].length + 25).trim() });
    }
  };

  // Verses: from the first verse anchor to the notes list or the study panel.
  const start = html.indexOf('data-verse-anchor=');
  if (start >= 0) {
    const ends = ['class="additional-notes', '<aside class="study-panel', '</section>']
      .map((s) => html.indexOf(s, start)).filter((i) => i > 0);
    const region = html.slice(start, ends.length ? Math.min(...ends) : undefined);
    // Tooltips sit inside the verse; they are notes, checked below, and not verse text.
    const { tooltips, rest: verseHtml } = takeTooltips(region);
    const parts = ('<span ' + verseHtml).split(/<span [^>]*data-verse-anchor="([^"]+)"[^>]*><\/span>/);
    for (let i = 1; i < parts.length; i += 2) scan(`verse ${parts[i]}`, textOf(parts[i + 1]), false);
    for (const t of tooltips) {
      const before = region.slice(0, t.index);
      const verse = [...before.matchAll(/data-verse-anchor="([^"]+)"/g)].pop()?.[1];
      scan(`note tooltip in verse ${verse}`, textOf(t.content), true);
    }
  }
  // Notes list: <p class="footnote-text"> after a <span class="footnote-keyword">.
  for (const m of html.matchAll(/<span class="footnote-keyword[^"]*"[^>]*>([\s\S]*?)<\/span>[\s\S]*?<p class="footnote-text[^"]*"[^>]*>([\s\S]*?)<\/p>/g)) {
    scan(`note "${textOf(m[1])}" in the notes list`, textOf(m[2]), true);
  }
  // Study panel: <li class="study-note" data-verse="N"> ... <p class="study-note-content">.
  for (const m of html.matchAll(/<li[^>]*class="study-note"[^>]*data-verse="([^"]+)"[\s\S]*?<p class="study-note-content"[^>]*>([\s\S]*?)<\/p>/g)) {
    scan(`study note of verse ${m[1]}`, textOf(m[2]), true);
  }
  return found;
}

function pagesOf(lang, book) {
  const dir = path.join(dist, lang, book);
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const ch of fs.readdirSync(dir)) {
    if (!/^\d+$/.test(ch)) continue;
    if (selection[book] && !selection[book].includes(+ch)) continue;
    const walk = (d) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, e.name);
        if (e.isDirectory()) walk(p);
        else if (e.name === 'index.html') out.push(p);
      }
    };
    walk(path.join(dir, ch));
  }
  return out;
}

let pages = 0;
const lines = new Set();
for (const lang of LANGS) {
  for (const book of ['luke', 'psalms', 'acts']) {
    for (const file of pagesOf(lang, book)) {
      pages++;
      const url = '/' + path.relative(dist, path.dirname(file)).split(path.sep).join('/') + '/';
      for (const f of pageFindings(fs.readFileSync(file, 'utf8'))) lines.add(`${url}  ${f.where}: ${f.kind}${f.count > 1 ? ` (${f.count}x)` : ''}: …${f.snippet}…`);
    }
  }
}
if (lines.size) {
  console.error([...lines].join('\n'));
  console.error(`\n${lines.size} finding(s) on ${pages} page(s) of the published chapters.`);
  process.exit(1);
}
console.log(`notes and verses: ${pages} page(s) of the published chapters checked, no raw markup, no paired stars, no letter after a comma.`);
