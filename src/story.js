/*
  THE SCRIPT — the book of a life, one chapter per year.
  -------------------------------------------------------
  The words and photos now live in public/content/story.json, editable from
  developer mode (Ctrl + Shift + D while the site runs on your computer).
  This file turns that content into what the world uses.
*/
import { content } from './content';

const S = content.story;

const [by, bm, bd] = (S.birth || '2005-12-03').split('-').map(Number);
export const BIRTH = new Date(by, bm - 1, bd, 0, 0, 0);
export const HOMETOWN = S.hometown || '';

const BIG = new Set([1, 5]); // which prologue lines are shown large

/** Prologue → birth lines, in "q" progress units (see store.js). Timing is fixed; words come from the content. */
const INTRO_TIMES = [
  [0.004, 0.036], [0.038, 0.066], [0.068, 0.092], [0.094, 0.124], [0.126, 0.158],
  [0.16, 0.192], [0.196, 0.226], [0.228, 0.258], [0.262, 0.298],
];
export const INTRO_LINES = [
  ...INTRO_TIMES.map(([a, b], i) => ({ a, b, kind: BIG.has(i) ? 'big' : 'sub', text: (S.intro || [])[i] || '' })).filter((l) => l.text),
  { a: 0.306, b: 0.3235, kind: 'date', text: `${bd} · ${bm} · ${by}`, sub: S.hello || 'Hello, world.', place: HOMETOWN },
];

export const OUTRO_LINES = [
  { a: 0.848, b: 0.878, kind: 'sub', text: (S.outro || [])[0] || '' },
  { a: 0.88, b: 0.912, kind: 'big', text: (S.outro || [])[1] || '' },
].filter((l) => l.text);

export const YEARS = S.years;

/** Shown with the live counter at the very end. */
export const DEDICATION = S.dedication || [];

const KANJI = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
export function kanjiNumber(n) {
  if (n <= 10) return KANJI[n];
  const tens = Math.floor(n / 10);
  const ones = n % 10;
  return (tens > 1 ? KANJI[tens] : '') + '十' + (ones ? KANJI[ones] : '');
}
