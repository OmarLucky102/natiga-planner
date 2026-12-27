import { type SQL, type SQLWrapper, sql } from 'drizzle-orm';

/**
 * Letters that people write in more than one way, and what they count as in a search: «أحمد» is found by «احمد», «مكتبة»
 * by «مكتبه», «١٢» by «12». Marks above and below letters, and the line that stretches a word, count as nothing.
 * Always one UTF-16 unit for one or none, which `excerptOf` relies on.
 */
const SAME = new Map<string, string>([
  ...[...'أإآٱ'].map((letter) => [letter, 'ا'] as const),
  ['ى', 'ي'], ['ئ', 'ي'], ['ؤ', 'و'], ['ة', 'ه'], ['ـ', ''],
  ...[...'\u064B\u064C\u064D\u064E\u064F\u0650\u0651\u0652\u0670'].map((mark) => [mark, ''] as const),
  ...[...'٠١٢٣٤٥٦٧٨٩'].map((digit, value) => [digit, String(value)] as const),
]);

// Only A to Z, because that is all that `lower` changes in SQLite. The two have to agree.
const plainUnit = (unit: string) => SAME.get(unit) ?? (unit >= 'A' && unit <= 'Z' ? unit.toLowerCase() : unit);
export const plain = (text: string) => text.split('').map(plainUnit).join('');

/** SQLite refuses a query when calls stand too deep inside each other, and all of these would. */
const CALLS_IN_ONE = 6;

/** The same as `plain`, inside the database. A few letters at a time, each step reading from the one before. */
export function plainSql(text: SQLWrapper): SQL {
  const pairs = [...SAME];
  let from = sql`(select lower(${text}) as t)`;
  for (let i = 0; i < pairs.length; i += CALLS_IN_ONE) {
    const calls = pairs.slice(i, i + CALLS_IN_ONE).reduce((inner, [letter, same]) => `replace(${inner}, '${letter}', '${same}')`, 't');
    from = sql`(select ${sql.raw(calls)} as t from ${from})`;
  }
  return from;
}

/** What to look for. Empty when nothing is left of what was typed. */
export const wordsOf = (typed: string): string[] => [...new Set(plain(typed.normalize('NFC')).split(/\s+/).filter(Boolean))];

const BEFORE = 40;
const AFTER = 90;

/** The words around the first one that only the note has, on one line. Null when the title has them all. */
export function excerptOf(words: string[], title: string, note: string | null): string | null {
  const inTitle = plain(title);
  const missing = words.filter((word) => !inTitle.includes(word));
  if (!note || missing.length === 0) return null;
  const units = note.split('').map(plainUnit);
  const found = units.join('');
  const at = Math.min(...missing.map((word) => found.indexOf(word)).filter((index) => index >= 0));
  if (!Number.isFinite(at)) return null;
  // Back from a place in the plain text to the same place in the note, where marks still take room.
  let place = 0;
  for (let passed = 0; passed < at || units[place] === ''; place++) passed += units[place]?.length ?? 1;

  let start = Math.max(0, place - BEFORE);
  let end = Math.min(note.length, place + AFTER);
  // Whole words only, unless one is longer than the excerpt itself.
  if (start > 0) start += Math.max(0, note.slice(start, place).search(/\s/));
  const lastSpace = note.slice(0, end).search(/\s\S*$/);
  if (end < note.length && lastSpace > place) end = lastSpace;
  const text = note.slice(start, end).replace(/\s+/g, ' ').trim();
  return `${start > 0 ? '… ' : ''}${text}${end < note.length ? ' …' : ''}`;
}
