// Study notes are plain text with *italic* pairs (the converter turns \it and \em into them).
// noteHtml escapes everything first and only then adds <em>, so note text can never inject markup.
export function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// A pair is *word* with no space just inside the stars. A lone asterisk (for example before a
// reconstructed word form, "*abhar") has no partner and stays as it is.
const PAIR = /\*(?=\S)([^*\n]*?\S)\*/g;

export function noteHtml(text) {
  return escapeHtml(text).replace(PAIR, '<em>$1</em>');
}
