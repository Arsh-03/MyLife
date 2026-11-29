/*
  WATCH IT AS A FILM
  ------------------
  Glides through the whole story on its own: an unhurried pace through the
  prologue, then from photograph to photograph, resting longer where there is
  a real photo (and a little longer still where it has words), barely pausing
  at months still waiting for one. It ends at the beating heart.

  The viewer can take over at any moment: any wheel, swipe or key pauses it.
*/
import { scroll, smooth, qToPage, lakeToPage } from '../store';
import { FRAMES, ROAD, qAtCamZ } from '../world/layout';

const state = { playing: false, raf: 0, plan: null, step: 0, t0: 0, listeners: new Set() };

const emit = () => state.listeners.forEach((f) => f(state.playing));
export const onFilm = (fn) => (state.listeners.add(fn), () => state.listeners.delete(fn));
export const isFilmPlaying = () => state.playing;

const ease = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
/**
 * How far along a glide of length T seconds we are at time t. Short glides ease
 * in and out; long ones (the prologue, the outro) speed up and settle within about
 * a second and a half, and move at a steady pace in between.
 */
function progress(t, T) {
  if (T < 8) return ease(t / T);
  const r = 1.5;
  const v = 1 / (T - r); // steady speed, so that the ramps plus the cruise cover exactly 1
  if (t < r) return (0.5 * v * t * t) / r;
  if (t > T - r) {
    const u = T - t;
    return 1 - (0.5 * v * u * u) / r;
  }
  return 0.5 * v * r + v * (t - r);
}

/** Every photograph is a stop: where the camera stands as it comes up beside you. */
export function stops() {
  return FRAMES.map((f) => {
    const hold = f.future ? 0.8 : f.src ? 3.6 + Math.min(f.images.length - 1, 3) * 1.4 + (f.caption ? 1.2 : 0) : f.title ? 1.6 : 0.45;
    return { q: qAtCamZ(f.pos[2] + 9), hold };
  }).sort((a, b) => a.q - b.q);
}

/** Legs of the film, in page fractions, from page position `start`. */
function buildPlan(start) {
  const legs = [];
  let at = start;
  const goPage = (to, glide, hold = 0) => {
    if (to <= at + 1e-6) return;
    legs.push({ from: at, to, glide, hold });
    at = to;
  };
  const go = (q, glide, hold) => goPage(qToPage(q), glide, hold);
  // the prologue: about a minute from heaven to birth, time to read every line
  const birth = qToPage(ROAD.q0 + 0.004);
  if (at < birth) goPage(birth, ((birth - at) / birth) * 62, 0.6);
  // the years: photo to photo, a gentle walking pace between them
  for (const st of stops()) {
    const pg = qToPage(st.q);
    if (pg <= at + 1e-6) continue;
    const pace = st.hold > 1 ? 1500 : 1050;
    go(st.q, Math.min(Math.max((st.q - Math.max(ROAD.q0, Math.min(st.q, scroll.target))) * pace, 1.3), 4), st.hold);
  }
  go(ROAD.q1, 3.5, 0.4);
  // across the lantern lake, slowly: there are messages to read
  goPage(lakeToPage(1), 46, 1);
  // to the heart, and the counter
  go(1, 24, 0);
  return legs;
}

function scrollToPage(f) {
  const max = document.documentElement.scrollHeight - innerHeight;
  const y = Math.min(Math.max(f, 0), 1) * max;
  if (smooth.lenis) smooth.lenis.scrollTo(y, { immediate: true, force: true });
  else window.scrollTo(0, y);
}
const scrollToQ = (q) => scrollToPage(qToPage(Math.min(Math.max(q, 0), 1)));

function frame(now) {
  if (!state.playing) return;
  const leg = state.plan[state.step];
  if (!leg) return stopFilm();
  const t = (now - state.t0) / 1000;
  if (t < leg.glide) {
    scrollToPage(leg.from + (leg.to - leg.from) * progress(t, leg.glide));
  } else {
    scrollToPage(leg.to);
    if (t >= leg.glide + leg.hold) {
      state.step++;
      state.t0 = now;
    }
  }
  state.raf = requestAnimationFrame(frame);
}

// the viewer taking over: any deliberate input pauses the film
const TAKEOVER = ['wheel', 'touchstart', 'keydown'];
function onTakeover(e) {
  if (e.type === 'keydown' && !['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', ' ', 'Home', 'End'].includes(e.key)) return;
  if (e.target?.closest?.('.film-btn')) return;
  stopFilm();
}

export function playFilm() {
  if (state.playing) return;
  // start from wherever the viewer is now (the end restarts from the top)
  const max = document.documentElement.scrollHeight - innerHeight;
  let f = max > 0 ? scrollY / max : 0;
  if (f > 0.995) {
    f = 0;
    scrollToQ(0);
  }
  state.plan = buildPlan(f);
  state.step = 0;
  state.t0 = performance.now();
  state.playing = true;
  TAKEOVER.forEach((t) => window.addEventListener(t, onTakeover, { passive: true }));
  state.raf = requestAnimationFrame(frame);
  emit();
}

export function stopFilm() {
  if (!state.playing) return;
  state.playing = false;
  cancelAnimationFrame(state.raf);
  TAKEOVER.forEach((t) => window.removeEventListener(t, onTakeover));
  emit();
}

export const toggleFilm = () => (state.playing ? stopFilm() : playFilm());

/** Total running time in seconds from progress q (for the debug/test hook). */
export const filmLength = (q = 0) => buildPlan(qToPage(q)).reduce((a, l) => a + l.glide + l.hold, 0);
if (typeof location !== 'undefined' && location.search.includes('debug')) window.__filmLength = filmLength;
