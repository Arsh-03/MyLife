/*
  LETTERS — now stored in public/content/letters.json and written from
  developer mode. A letter is either open, or locked behind a personal
  question: locked letters are encrypted with the answer, so their words
  can't be read without it.
*/
import { content } from './content';

export const LETTERS = content.letters;

/** A personal link (…/#for=<id>) points at one person's letter. */
export function linkedLetter() {
  const m = /[#&]for=([a-z0-9_-]+)/i.exec(location.hash);
  return m ? LETTERS.find((l) => l.id === m[1]) || null : null;
}
