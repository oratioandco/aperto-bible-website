// Navigation inside the reader: previous/next passage and the language switch.
// Everything is derived from the pericope metadata and from src/data/readerSelection.json.
import selection from '../data/readerSelection.json';
import { TEXT_LANGUAGES } from '../data/textLanguages';

export type Book = 'luke' | 'psalms' | 'acts';
export const BOOKS: Book[] = ['luke', 'psalms', 'acts'];

const metaModules = import.meta.glob('../content/{luke,psalms,acts}-*-pericopes-*.json', { eager: true });

// meta[book][lang][chapter] = pericope metadata object
const meta: Record<string, Record<string, Record<number, any>>> = {};
for (const [path, mod] of Object.entries(metaModules)) {
  const m = path.match(/\/(luke|psalms|acts)-(\d+)-pericopes-([a-z]+)\.json$/);
  if (!m) continue;
  const [, book, ch, lg] = m;
  ((meta[book] ??= {})[lg] ??= {})[parseInt(ch, 10)] = (mod as any).default ?? mod;
}

/** Chapters of the book that the reader shows, or null when the book shows every chapter it has. */
export function visibleChapterList(book: string): number[] | null {
  return (selection.visibleChapters as Record<string, number[]>)[book] ?? null;
}

export function isChapterVisible(book: string, chapter: number): boolean {
  const list = visibleChapterList(book);
  return !list || list.includes(chapter);
}

function chaptersOf(book: string, lang: string): number[] {
  return Object.keys(meta[book]?.[lang] ?? {}).map(Number).sort((a, b) => a - b);
}

export function firstVerse(verses: string): number {
  return parseInt(String(verses), 10);
}

function lastVerse(verses: string): number {
  const parts = String(verses).split('-');
  return parseInt(parts[parts.length - 1], 10);
}

export type PassageRef = { chapter: number; id: string; verses: string; title: string };

function flatList(book: string, lang: string, chapters: number[]): PassageRef[] {
  const out: PassageRef[] = [];
  for (const ch of chapters) {
    for (const p of meta[book]?.[lang]?.[ch]?.pericopes ?? []) {
      out.push({ chapter: ch, id: p.id, verses: p.verses, title: p.title });
    }
  }
  return out;
}

/**
 * Previous and next passage. A visible chapter walks the visible chapters only (the selection);
 * a hidden chapter walks only its own passages.
 */
export function neighbours(book: string, lang: string, chapter: number, id: string) {
  const chapters = isChapterVisible(book, chapter)
    ? chaptersOf(book, lang).filter((c) => isChapterVisible(book, c))
    : [chapter];
  const flat = flatList(book, lang, chapters);
  const i = flat.findIndex((p) => p.chapter === chapter && p.id === id);
  return {
    prev: i > 0 ? flat[i - 1] : null,
    next: i >= 0 && i < flat.length - 1 ? flat[i + 1] : null,
  };
}

/** The passage in `lang` that contains `verse`, or null. */
export function passageContaining(book: string, lang: string, chapter: number, verse: number): PassageRef | null {
  const flat = flatList(book, lang, [chapter]);
  return flat.find((p) => firstVerse(p.verses) <= verse && verse <= lastVerse(p.verses)) ?? null;
}

export type ReaderPlace = { book: Book; chapter: number | null; passageId: string | null };

/** Reads book, chapter and passage from a reader URL path like /de/luke/15/der-verlorene-sohn. */
export function parseReaderPath(pathname: string, lang: string): ReaderPlace | null {
  const parts = pathname.split('/').filter(Boolean).map((s) => decodeURIComponent(s));
  const at = parts.indexOf(lang);
  if (at < 0) return null;
  const [book, ch, id] = parts.slice(at + 1);
  if (!BOOKS.includes(book as Book)) return null;
  const chapter = ch && /^\d+$/.test(ch) ? parseInt(ch, 10) : null;
  if (ch && chapter === null) return null;
  return { book: book as Book, chapter, passageId: id ?? null };
}

/**
 * Where the language links of a reader page go. Passage page: the passage in the other language that
 * contains the first verse of this one. Chapter page: the same chapter. Fallback: the book overview.
 * Paths are site-absolute without the base.
 */
export function languageHrefs(place: ReaderPlace, fromLang: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const code of TEXT_LANGUAGES) {
    const overview = `/${code}/${place.book}/`;
    let href = overview;
    if (place.chapter !== null && meta[place.book]?.[code]?.[place.chapter]) {
      href = `/${code}/${place.book}/${place.chapter}`;
      if (place.passageId) {
        const here = meta[place.book]?.[fromLang]?.[place.chapter]?.pericopes?.find((p: any) => p.id === place.passageId);
        const target = here ? passageContaining(place.book, code, place.chapter, firstVerse(here.verses)) : null;
        href = target ? `/${code}/${place.book}/${place.chapter}/${target.id}` : overview;
      }
    }
    out[code] = href;
  }
  return out;
}
