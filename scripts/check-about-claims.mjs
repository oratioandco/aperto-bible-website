#!/usr/bin/env node
// Checks the built About and passage pages against what is actually published (run `npm run build` first).
//  - About (DE, EN, PL): the sentence that lists the readable chapters names exactly the published selection
//    (src/data/readerSelection.json for Luke; Acts and Psalms: the chapters that have passage pages), and no
//    sentence claims a whole Gospel or notes on every verse.
//  - Methodology (DE, EN, PL): no sentence says a human read happens before publication as a fact.
//  - Every DE, EN and PL passage page in Luke, Psalms and Acts carries the draft line, linking to Methodology.
// Usage: node scripts/check-about-claims.mjs [dist-dir]   (exit 1 on any finding)
import fs from 'node:fs';
import path from 'node:path';

const dist = path.resolve(process.argv[2] ?? 'dist');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const LANGS = ['de', 'en', 'pl'];
const BOOKS = ['luke', 'psalms', 'acts'];
const selection = JSON.parse(fs.readFileSync(path.join(root, 'src/data/readerSelection.json'), 'utf8')).visibleChapters;
const visible = (book, ch) => !selection[book] || selection[book].includes(ch);
const findings = [];
const fail = (m) => findings.push(m);

const read = (rel) => {
  const f = path.join(dist, rel, 'index.html');
  return fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null;
};
const textOf = (html) => html.replace(/<(script|style)[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&#x27;/g, "'").replace(/\s+/g, ' ');

// Published chapters per book = chapters with passage pages in every language, inside the reader selection.
const published = {};
for (const book of BOOKS) {
  const per = LANGS.map((l) => {
    const d = path.join(dist, l, book);
    if (!fs.existsSync(d)) return [];
    return fs.readdirSync(d).filter((x) => /^\d+$/.test(x) && fs.statSync(path.join(d, x)).isDirectory()).map(Number);
  });
  published[book] = per[0].filter((c) => per.every((p) => p.includes(c)) && visible(book, c)).sort((a, b) => a - b);
}

const BOOK_NAMES = {
  luke: /Luke|Lukas(?!evang)|Łukasza?/gu,
  acts: /Acts|Apostelgeschichte|Dziej\p{L}*\s+Apostolski\p{L}*|Dzieje\s+Apostolskie/gu,
  psalms: /Psalms|Psalmen|Psalm\p{L}*/gu,
};
const NUMS = /\)?[\s,:(]*(?:chapters?\s+|rozdzia\p{L}+\s+)?(\d+(?:(?:\s*,\s*(?:and\s+|und\s+|i\s+|oraz\s+)?|\s+(?:and|und|i|oraz)\s+)\d+)*)/yu;

function chaptersAfter(sentence, re) {
  re.lastIndex = 0;
  const m = re.exec(sentence);
  if (!m) return null;
  NUMS.lastIndex = m.index + m[0].length;
  const n = NUMS.exec(sentence);
  return n ? n[1].split(/\D+/).filter(Boolean).map(Number) : null;
}

const BAD_ABOUT = [
  /whole Gospel/i, /entire Gospel/i, /ganze Lukasevangelium/i, /ganzes Lukasevangelium/i, /cał\w+ Ewangeli/i,
  /every verse (already )?carries/i, /jeder Vers trägt/i, /każd\w+ wers\w* (ma|zawiera)/i,
];
const BAD_METHOD = [
  /a human reads it before it[’']s published/i, /dann liest ein Mensch sie, bevor sie veröffentlicht wird/i,
  /potem człowiek czyta go, zanim zostanie opublikowany/i,
];

for (const lang of LANGS) {
  const aboutHtml = read(`${lang}/about`);
  if (!aboutHtml) { fail(`${lang}/about: page missing in dist`); continue; }
  const about = textOf(aboutHtml);
  for (const re of BAD_ABOUT) if (re.test(about)) fail(`${lang}/about: contains a claim that is not true: ${re}`);
  const sentences = about.split(/(?<=[.!?])\s+(?=[A-ZĄĆĘŁŃÓŚŹŻÄÖÜ])/);
  const sel = sentences.find((s) => Object.values(BOOK_NAMES).every((re) => { re.lastIndex = 0; return re.test(s); }));
  if (!sel) { fail(`${lang}/about: no sentence names Luke, Psalms and Acts`); }
  else for (const book of BOOKS) {
    const got = chaptersAfter(sel, BOOK_NAMES[book]);
    const want = published[book];
    if (!got || got.join() !== want.join()) fail(`${lang}/about: ${book} lists [${got ?? 'none'}], published is [${want}]`);
  }
  const m = read(`${lang}/methodology`);
  if (!m) fail(`${lang}/methodology: page missing in dist`);
  else for (const re of BAD_METHOD) if (re.test(textOf(m))) fail(`${lang}/methodology: states a finished human read as fact: ${re}`);
}

// Draft line on every passage page.
let pages = 0;
for (const lang of LANGS) for (const book of BOOKS) {
  const bdir = path.join(dist, lang, book);
  if (!fs.existsSync(bdir)) continue;
  for (const ch of fs.readdirSync(bdir).filter((x) => /^\d+$/.test(x))) {
    for (const p of fs.readdirSync(path.join(bdir, ch))) {
      const html = read(`${lang}/${book}/${ch}/${p}`);
      if (!html) continue;
      pages++;
      const m = html.match(/<p class="draft-notice"[^>]*data-draft-notice[^>]*>([\s\S]*?)<\/p>/);
      if (!m) { fail(`${lang}/${book}/${ch}/${p}: no draft line`); continue; }
      if (!new RegExp(`href="/${lang}/methodology/?"`).test(m[1])) fail(`${lang}/${book}/${ch}/${p}: draft line does not link to Methodology`);
    }
  }
}

if (findings.length) {
  console.error(`check-about-claims: ${findings.length} finding(s)`);
  for (const f of findings.slice(0, 40)) console.error(' - ' + f);
  process.exit(1);
}
console.log(`check-about-claims: OK. About/Methodology DE, EN, PL match the published selection ${JSON.stringify(published)}; draft line on ${pages} passage pages.`);
