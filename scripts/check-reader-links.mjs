#!/usr/bin/env node
// Checks the reader pages in dist/ (run `npm run build` first).
// For every DE, EN and PL page of Luke, Psalms and Acts:
//  - each language link (desktop menu, mobile menu, footer) points to a page that exists, and to the passage
//    that contains the first verse of this one (chapter page: same chapter; no such page: the book overview);
//  - each previous/next link points to a page that exists; from a visible chapter it leads to a visible chapter;
//    from a hidden chapter it stays in its own chapter.
// Usage: node scripts/check-reader-links.mjs [dist-dir]   (exit 1 on any finding)
import fs from 'node:fs';
import path from 'node:path';

const dist = path.resolve(process.argv[2] ?? 'dist');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const LANGS = ['de', 'en', 'pl'];
const BOOKS = ['luke', 'psalms', 'acts'];
const LANG_NAMES = { Deutsch: 'de', English: 'en', Polski: 'pl' };
const selection = JSON.parse(fs.readFileSync(path.join(root, 'src/data/readerSelection.json'), 'utf8')).visibleChapters;
const visible = (book, ch) => !selection[book] || selection[book].includes(ch);

// Source of truth for "which passage holds verse v": the pericope metadata.
const meta = {};
for (const f of fs.readdirSync(path.join(root, 'src/content'))) {
  const m = f.match(/^(luke|psalms|acts)-(\d+)-pericopes-([a-z]+)\.json$/);
  if (m) ((meta[m[1]] ??= {})[m[3]] ??= {})[+m[2]] = JSON.parse(fs.readFileSync(path.join(root, 'src/content', f), 'utf8')).pericopes;
}
const span = (v) => { const p = String(v).split('-').map(Number); return [p[0], p[p.length - 1]]; };

const pageExists = (href) => {
  const clean = decodeURIComponent(href.split('#')[0].split('?')[0]).replace(/^\/+|\/+$/g, '');
  return fs.existsSync(path.join(dist, clean, 'index.html')) || fs.existsSync(path.join(dist, clean + '.html'));
};
const norm = (href) => decodeURIComponent(href.split('#')[0]).replace(/\/+$/, '');

function anchors(html) {
  const out = [];
  for (const m of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)) {
    const attr = (n) => (m[1].match(new RegExp(`\\s${n}="([^"]*)"`)) ?? [])[1];
    out.push({ href: attr('href'), cls: attr('class') ?? '', text: m[2].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim() });
  }
  return out.filter((a) => a.href);
}

const findings = [];
let pages = 0, langLinks = 0, stepLinks = 0;
const bad = (page, what) => findings.push(`${page}: ${what}`);

for (const lang of LANGS) for (const book of BOOKS) {
  const bookDir = path.join(dist, lang, book);
  if (!fs.existsSync(bookDir)) continue;
  const files = [];
  (function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) e.isDirectory() ? walk(path.join(d, e.name)) : e.name === 'index.html' && files.push(path.join(d, e.name)); })(bookDir);
  for (const file of files) {
    const rel = '/' + path.relative(dist, path.dirname(file)).split(path.sep).join('/');
    const [, , , ch, id] = rel.split('/');
    const chapter = ch && /^\d+$/.test(ch) ? +ch : null;
    const page = rel;
    pages++;
    const html = fs.readFileSync(file, 'utf8');
    const links = anchors(html);

    // ---- language links
    const here = chapter && id ? (meta[book]?.[lang]?.[chapter] ?? []).find((p) => decodeURIComponent(id) === p.id) : null;
    const verse = here ? span(here.verses)[0] : null;
    const seen = new Set();
    for (const a of links) {
      const code = LANG_NAMES[a.text];
      if (!code) continue;
      langLinks++;
      seen.add(code);
      if (!pageExists(a.href)) { bad(page, `${a.text} link ${a.href} does not exist`); continue; }
      const overview = `/${code}/${book}`;
      let expect = overview;
      if (chapter !== null && meta[book]?.[code]?.[chapter]) {
        expect = `/${code}/${book}/${chapter}`;
        if (id) {
          const t = verse === null ? null : meta[book][code][chapter].find((p) => span(p.verses)[0] <= verse && verse <= span(p.verses)[1]);
          expect = t ? `${expect}/${t.id}` : overview;
        }
      }
      if (norm(a.href) !== expect) bad(page, `${a.text} link goes to ${a.href}, expected ${expect}`);
    }
    for (const code of LANGS) if (!seen.has(code)) bad(page, `no ${code} language link found`);

    // ---- previous/next
    for (const a of links) {
      if (!/\b(topbar-arrow|pericope-nav-btn)\b/.test(a.cls)) continue;
      stepLinks++;
      if (!pageExists(a.href)) { bad(page, `previous/next link ${a.href} does not exist`); continue; }
      const m = norm(a.href).match(new RegExp(`^/${lang}/${book}(?:/(\\d+)(?:/[^/]+)?)?$`));
      if (!m) { bad(page, `previous/next link ${a.href} leaves ${lang}/${book}`); continue; }
      const target = m[1] ? +m[1] : null;
      if (target === null) continue; // book overview: allowed
      if (chapter !== null && visible(book, chapter) && !visible(book, target)) bad(page, `next/previous ${a.href} leaves the selection (${book} ${target} is hidden)`);
      if (chapter !== null && !visible(book, chapter) && target !== chapter) bad(page, `hidden chapter ${chapter}: previous/next ${a.href} leaves its chapter`);
    }
  }
}

console.log(`Checked ${pages} reader pages, ${langLinks} language links, ${stepLinks} previous/next links.`);
if (findings.length) {
  // The same link appears in the desktop menu, the mobile menu and the footer: report each once.
  const unique = [...new Set(findings)];
  const group = (re) => unique.filter((f) => re.test(f));
  const kinds = [
    ['Language links that lose the passage or point nowhere', /link (goes to|\S+ does not exist)|no \w+ language link/],
    ['Previous/next links that leave the selection or their chapter', /leaves|previous\/next link/],
  ];
  console.log(`\n${findings.length} findings (${unique.length} distinct):`);
  for (const [title, re] of kinds) {
    const g = group(re);
    console.log(`\n${title}: ${g.length}`);
    for (const f of g.slice(0, 12)) console.log(' - ' + f);
    if (g.length > 12) console.log(` ... and ${g.length - 12} more`);
  }
  process.exit(1);
}
console.log('OK: no findings.');
