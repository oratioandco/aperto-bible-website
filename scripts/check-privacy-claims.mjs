#!/usr/bin/env node
// Checks the built privacy pages against what the built site actually loads (run `npm run build` first).
//  - A privacy page may name Google Fonts only if some built page or stylesheet still loads from Google's font hosts.
//  - If a built page has the SendFox form (which brings Google reCAPTCHA), the DE and EN privacy pages name reCAPTCHA;
//    if no page has that form, they must not.
//  - No built page loads a third-party script, stylesheet or font on page load (only on use: Tally, SendFox).
// Usage: node scripts/check-privacy-claims.mjs [dist-dir]   (exit 1 on any finding)
import fs from 'node:fs';
import path from 'node:path';

const dist = path.resolve(process.argv[2] ?? 'dist');
const findings = [];

const walk = (dir, out = []) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out); else out.push(p);
  }
  return out;
};
const files = walk(dist);
const pages = files.filter((f) => f.endsWith('.html'));
const sheets = files.filter((f) => f.endsWith('.css'));
const isPrivacy = (f) => /[\\/][a-z]{2}[\\/]privacy[\\/]index\.html$/.test(f);
const textOf = (html) => html.replace(/<(script|style)[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ');

const GOOGLE_FONT_HOSTS = /fonts\.googleapis\.com|fonts\.gstatic\.com/;
// Static third-party loads in markup or CSS: link/script/img src or href, @import, url(...)
const EXTERNAL = /(?:<(?:link|script|img|source|iframe)\b[^>]*?\b(?:href|src)=["']|@import\s+(?:url\()?["']?|url\(["']?)(https?:)?\/\/([^/"')\s]+)/gi;

let loadsGoogleFonts = false;
const thirdPartyOnLoad = new Set();
const sources = [...pages.filter((f) => !isPrivacy(f)), ...sheets];
for (const f of sources) {
  const src = fs.readFileSync(f, 'utf8');
  const stripped = f.endsWith('.html') ? src.replace(/<!--[\s\S]*?-->/g, '') : src;
  for (const m of stripped.matchAll(EXTERNAL)) {
    const host = m[2];
    if (GOOGLE_FONT_HOSTS.test(host)) loadsGoogleFonts = true;
    if (/^(?:www\.)?(aperto\.bible)$/.test(host)) continue;
    thirdPartyOnLoad.add(host);
  }
}
// Hosts that appear only inside inline scripts that run on use (Tally, SendFox) are not static loads and are not matched above.
// A form that posts to SendFox is a link target, not a load; it is also not matched.

const hasSendfoxForm = pages.some((f) => !isPrivacy(f) && /class="sendfox-form"/.test(fs.readFileSync(f, 'utf8')));

const privacyPages = pages.filter(isPrivacy);
if (!privacyPages.length) findings.push('no built privacy pages found: run `npm run build` first');

for (const f of privacyPages) {
  const rel = path.relative(dist, f);
  const text = textOf(fs.readFileSync(f, 'utf8'));
  if (/Google\s+Fonts/i.test(text) && !loadsGoogleFonts) {
    findings.push(`${rel}: names Google Fonts, but no built page or stylesheet loads from Google's font hosts`);
  }
  // Only DE and EN carry the full text; the other languages are checked for the font claim above.
  if (/[\\/](de|en)[\\/]privacy[\\/]/.test(f)) {
    const names = /reCAPTCHA/i.test(text);
    if (hasSendfoxForm && !names) findings.push(`${rel}: the newsletter form loads Google reCAPTCHA, but the page does not name it`);
    if (!hasSendfoxForm && names) findings.push(`${rel}: names reCAPTCHA, but no built page has the SendFox form`);
  }
}
for (const h of thirdPartyOnLoad) findings.push(`a built page or stylesheet loads from ${h} on page load; report it, the policy says nothing loads`);

if (findings.length) {
  console.error(`check:privacy found ${findings.length} problem(s):`);
  for (const m of findings) console.error(' - ' + m);
  process.exit(1);
}
console.log(`check:privacy ok: ${privacyPages.length} privacy pages; Google Fonts loaded: ${loadsGoogleFonts}; SendFox form: ${hasSendfoxForm}`);
