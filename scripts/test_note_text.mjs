// Run: node --test scripts/test_note_text.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { noteHtml } from '../src/lib/noteText.mjs';

test('a pair becomes italics', () => {
  assert.equal(noteHtml('The Hebrew name is *YHWH*.'), 'The Hebrew name is <em>YHWH</em>.');
});
test('two pairs side by side', () => {
  assert.equal(noteHtml('*a**b*'), '<em>a</em><em>b</em>');
  assert.equal(noteHtml('*a* and *b*'), '<em>a</em> and <em>b</em>');
});
test('a lone asterisk stays', () => {
  assert.equal(noteHtml('the root *abhar means'), 'the root *abhar means');
  assert.equal(noteHtml('*abhar and *abhir'), '*abhar and *abhir');
});
test('stars with spaces inside are not a pair', () => {
  assert.equal(noteHtml('5 * 3 * 2'), '5 * 3 * 2');
});
test('<script> and <b> show as text', () => {
  assert.equal(noteHtml('<script>alert(1)</script>'), '&lt;script&gt;alert(1)&lt;/script&gt;');
  assert.equal(noteHtml('<b>bold</b> & "q"'), '&lt;b&gt;bold&lt;/b&gt; &amp; &quot;q&quot;');
});
test('markup inside italics stays escaped', () => {
  assert.equal(noteHtml('*<b>x</b>*'), '<em>&lt;b&gt;x&lt;/b&gt;</em>');
});
