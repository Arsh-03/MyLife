/*
  KEYBOARD STEPPING & SMOOTH NATURAL RESTING
  -------------------------------------------
  Through the years, the arrow keys and Page Up / Page Down step month by month
  from photograph to photograph.
  Page scroll (mouse wheel, trackpad, touch swipe) glides naturally and comes to rest
  exactly where you stop, without scroll-jacking, pulling back, or jumping to random photos.
*/
import { scroll, smooth, qToPage } from '../store';
import { ROAD } from '../world/layout';
import { stops } from './film';
import { isFilmPlaying } from './film';
import { isMobile } from './device';

let list = null;
const stopList = () => list || (list = stops().map((s) => s.q));
const inYears = (q) => q > ROAD.q0 + 0.002 && q < ROAD.q1 - 0.002;

let gliding = false;
let paused = false;

function glideTo(q) {
  const l = smooth.lenis;
  if (!l) return;
  const max = document.documentElement.scrollHeight - innerHeight;
  gliding = true;
  l.scrollTo(qToPage(q) * max, {
    duration: isMobile ? 0.75 : 0.95,
    force: true,
    onComplete: () => {
      gliding = false;
    },
  });
  setTimeout(() => (gliding = false), isMobile ? 850 : 1100);
}

function onKey(e) {
  if (smooth.jumpedTo != null) {
    smooth.jumpedTo = null;
  }
  if (smooth.jumping || paused || isFilmPlaying() || e.target?.closest?.('input, textarea, .letters, .admin, .lightbox')) return;
  const q = scroll.target;
  if (!inYears(q)) return;
  const fwd = ['ArrowDown', 'PageDown', 'ArrowRight', ' '].includes(e.key);
  const back = ['ArrowUp', 'PageUp', 'ArrowLeft'].includes(e.key);
  if (!fwd && !back) return;
  e.preventDefault();
  const s = stopList();
  const t = fwd ? s.find((x) => x > q + 0.0004) : [...s].reverse().find((x) => x < q - 0.0004);
  if (t != null) glideTo(t);
}

/** Turn it on (once Lenis exists). Returns a function that turns it off. */
export function startSnap() {
  addEventListener('keydown', onKey);
  return () => {
    removeEventListener('keydown', onKey);
  };
}

/** While a photo, the letters or the editor is open, don't move the walk. */
export const pauseSnap = (p) => (paused = p);
