// Run: node --test scripts/test_check_privacy_claims.mjs
// Builds a tiny fake dist/ (fabricated pages) and runs the check on it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const SCRIPT = path.resolve(path.dirname(new URL(import.meta.url).pathname), 'check-privacy-claims.mjs');
const FORM = '<form class="sendfox-form" action="https://sendfox.com/form/x/y"></form>';

function run({ privacy = 'Nothing loads.', home = '<p>Home</p>', css = 'body{font-family:Local}', privacyDe = null }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-priv-'));
  try {
    const put = (rel, body) => { const f = path.join(dir, 'dist', rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, body); };
    put('en/index.html', `<html><head><link rel="stylesheet" href="/fonts/google/fonts.css"></head><body>${home}</body></html>`);
    put('fonts/google/fonts.css', css);
    put('en/privacy/index.html', `<html><body><p>${privacy}</p></body></html>`);
    put('de/privacy/index.html', `<html><body><p>${privacyDe ?? privacy}</p></body></html>`);
    put('pl/privacy/index.html', '<html><body><p>Polityka.</p></body></html>');
    const r = spawnSync('node', [SCRIPT, path.join(dir, 'dist')], { encoding: 'utf8' });
    return { code: r.status, out: r.stdout + r.stderr };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('clean site and a policy without Google Fonts pass', () => {
  assert.equal(run({}).code, 0);
});

test('policy names Google Fonts while fonts are local: fails', () => {
  const r = run({ privacy: 'Fonts are loaded from Google Fonts.' });
  assert.equal(r.code, 1);
  assert.match(r.out, /en\/privacy.*Google Fonts/);
});

test('policy names Google Fonts is not reported when Google font hosts are still loaded (the load itself is)', () => {
  const r = run({ privacy: 'Fonts are loaded from Google Fonts.', css: '@import url("https://fonts.googleapis.com/css2?family=X");' });
  assert.equal(r.code, 1, 'the third-party load on page load is still reported');
  assert.doesNotMatch(r.out, /names Google Fonts/);
});

test('newsletter form on a page but policy does not name reCAPTCHA: fails', () => {
  const r = run({ home: FORM });
  assert.equal(r.code, 1);
  assert.match(r.out, /reCAPTCHA/);
});

test('newsletter form and both policies name reCAPTCHA: passes', () => {
  assert.equal(run({ home: FORM, privacy: 'SendFox brings Google reCAPTCHA.' }).code, 0);
});

test('policy names reCAPTCHA but no page has the form: fails', () => {
  const r = run({ privacy: 'Google reCAPTCHA is loaded.' });
  assert.equal(r.code, 1);
  assert.match(r.out, /no built page has the SendFox form/);
});

test('a third-party script on page load fails', () => {
  const r = run({ home: '<script src="https://cdn.example.com/x.js"></script>' });
  assert.equal(r.code, 1);
  assert.match(r.out, /cdn\.example\.com/);
});
