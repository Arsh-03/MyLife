/*
  ONE FLICK = ONE MONTH
  ---------------------
  Through the years, the walk settles at the photographs. When you stop
  scrolling, it glides on to the next photo in the direction you were going
  (or back to the last one), so a single flick or swipe moves you one month.
  A long scroll still goes as far as you push it. The arrow keys and
  Page Up / Page Down step month by month. The prologue and the ending
  scroll freely, as before.
*/
import { scroll, smooth, qToPage } from '../store';
import { ROAD } from '../world/layout';
import { stops } from './film';
import { isFilmPlaying } from './film';
import { isMobile } from './device';

let list = null;
const stopList = () => list || (list = stops().map((s) => s.q));
const inYears = (q) => q > ROAD.q0 + 0.002 && q < ROAD.q1 - 0.002;

let settledAt = null;
let idle = 0;
let gliding = false;
let paused = false;

function glideTo(q) {
  const l = smooth.lenis;
  if (!l) return;
  const max = document.documentElement.scrollHeight - innerHeight;
  gliding = true;
  l.scrollTo(qToPage(q) * max, {
    duration: isMobile ? 0.65 : 1.15,
    force: true,
    onComplete: () => {
      gliding = false;
      settledAt = q;
    },
  });
  setTimeout(() => (gliding = false), isMobile ? 800 : 1500);
}

/** The photo to settle on, from where the scroll stopped and the way it was going. */
function target(q, from) {
  const s = stopList();
  const forward = from == null || q >= from;
  if (forward) return s.find((x) => x >= q - 0.0003) ?? null;
  for (let i = s.length - 1; i >= 0; i--) if (s[i] <= q + 0.0003) return s[i];
  return null;
}

function onScroll() {
  if (smooth.jumpedTo != null) {
    settledAt = smooth.jumpedTo; // arrived from the chapter rail: this is where you are now
    smooth.jumpedTo = null;
    return;
  }
  if (gliding || paused || smooth.jumping || isFilmPlaying()) return;
  clearTimeout(idle);
  idle = setTimeout(() => {
    if (smooth.jumping) return;
    const q = scroll.target;
    if (!inYears(q)) {
      settledAt = null;
      return;
    }
    const t = target(q, settledAt);
    if (t != null && Math.abs(t - q) > 0.00005 && inYears(t)) glideTo(t);
    else settledAt = q;
  }, isMobile ? 260 : 160);
}

function onKey(e) {
  if (smooth.jumpedTo != null) {
    settledAt = smooth.jumpedTo;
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
  const l = smooth.lenis;
  if (!l) return () => {};
  l.on('scroll', onScroll);
  addEventListener('keydown', onKey);
  return () => {
    l.off?.('scroll', onScroll);
    removeEventListener('keydown', onKey);
  };
}

/** While a photo, the letters or the editor is open, don't move the walk. */
export const pauseSnap = (p) => (paused = p);
