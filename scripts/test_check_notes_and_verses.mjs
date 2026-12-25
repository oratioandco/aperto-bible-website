// Run: node --test scripts/test_check_notes_and_verses.mjs
// Builds a tiny fake dist/ (fabricated text) and runs the check on it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const SCRIPT = path.resolve(path.dirname(new URL(import.meta.url).pathname), 'check-notes-and-verses.mjs');

const tooltip = (content) =>
  `<span class="footnote-tooltip"><span class="footnote-tooltip-header"><span class="i">x</span><span class="c">Text</span></span><span class="footnote-tooltip-keyword">Wort</span><span class="footnote-tooltip-content">${content}</span></span>`;

function page({ verse1 = 'Ein Satz.', note = 'Eine Notiz.', verse2 = 'Noch einer.' }) {
  return `<section><div class="verses-container">
<span class="verse-text"><span class="verse-anchor" data-verse-anchor="1"></span><span class="poetry-line-1">${verse1} <span class="footnote-inline"><span class="footnote-trigger">Wort</span>${tooltip(note)}</span></span></span>
<span class="verse-text"><span class="verse-anchor" data-verse-anchor="2"></span><span class="poetry-line-1">${verse2}</span></span>
</div>
<div class="additional-notes"><ul><li class="footnote-item"><details><summary><span class="footnote-keyword font-medium">Schlüssel</span></summary><p class="footnote-text text-sm">${note}</p></details></li></ul></div>
<aside class="study-panel"><ul><li class="study-note" data-category="text" data-verse="1"><p class="study-note-keyword">Wort</p><p class="study-note-content">${note}</p></li></ul></aside></section>`;
}

function run(opts) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-nv-'));
  try {
    const d = path.join(dir, 'dist', 'pl', 'psalms', '23', 'pasterz');
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, 'index.html'), page(opts));
    const r = spawnSync('node', [SCRIPT, path.join(dir, 'dist')], { encoding: 'utf8' });
    return { code: r.status, out: r.stdout + r.stderr };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('clean page passes, also when a poetry line ends in a comma and the next starts with a letter', () => {
  const r = run({ verse1: 'Der Ewige ist mein Hirte,', verse2: 'mir fehlt nichts.', note: 'Das Verb ist <em>yarbîṣēnî</em>.' });
  assert.equal(r.code, 0, r.out);
});

test('a raw USFM marker in a note fails and names page and verse', () => {
  const r = run({ note: 'Das Verb ist \\it yarbîṣēnî\\it*.' });
  assert.equal(r.code, 1);
  assert.match(r.out, /\/pl\/psalms\/23\/pasterz\/ {2}note tooltip in verse 1: raw USFM marker/);
  assert.match(r.out, /study note of verse 1/);
});

test('a paired *...* in a note fails, a lone star does not', () => {
  assert.equal(run({ note: 'The name is *YHWH*.' }).code, 1);
  assert.equal(run({ note: 'the root *abhar means' }).code, 0);
});

test('a letter right after a comma in a verse fails', () => {
  const r = run({ verse1: 'die Sünder und grzesznicy,ludzie kamen' });
  assert.equal(r.code, 1);
  assert.match(r.out, /verse 1: letter right after a comma/);
});

test('a comma before an addition span that lost its space fails', () => {
  const r = run({ verse2: 'szatę,<span class="amplification">ojcowską</span> und' });
  assert.equal(r.code, 1);
  assert.match(r.out, /verse 2: letter right after a comma/);
});

test('a digit after a comma is fine', () => {
  assert.equal(run({ verse1: 'Psalm 23,6 steht' }).code, 0);
});

test('the divine name run together with the next word fails; its inflected forms do not', () => {
  const r = run({ verse1: 'Wiekuistyjest moim pasterzem' });
  assert.equal(r.code, 1);
  assert.match(r.out, /verse 1: divine name run together/);
  assert.equal(run({ verse1: 'dom Wiekuistego i Wiekuistemu' }).code, 0);
});
