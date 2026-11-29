import * as THREE from 'three';
import { YEARS } from './story';

// Mutable, non-React state. Everything per-frame reads from here so that
// scrolling never triggers a React re-render.
//
// The world runs on progress "q" (0..1): prologue 0–0.32, the year chapters
// 0.32–0.84, the heart 0.84–1. The page scroll is mapped onto q piecewise so
// that each year gets YEAR_VH of scrolling no matter how many years there are.
export const scroll = {
  target: 0, // q the page is asking for
  current: 0, // damped q the world actually uses
  velocity: 0, // q units / second
  // the lantern lake, between the last year and the heart: its own stretch of
  // the page, during which q rests at the road's end and this runs 0 → 1
  lakeTarget: 0,
  lake: 0,
};

export const pointer = { x: 0, y: 0 };

const INTRO_VH = 700;
const YEAR_VH = 720; // twelve months, twelve photographs: each year is a long walk
const LAKE_VH = 560;
const OUTRO_VH = 300;
export const STORY_VH = INTRO_VH + YEARS.length * YEAR_VH + LAKE_VH + OUTRO_VH;

const R0 = INTRO_VH / STORY_VH; // page fraction where the journey starts
const R1 = 1 - (LAKE_VH + OUTRO_VH) / STORY_VH; // where the road ends
const RL = 1 - OUTRO_VH / STORY_VH; // where the lake ends
const Q0 = 0.32;
const Q1 = 0.84;

export function pageToQ(f) {
  if (f <= R0) return (f / R0) * Q0;
  if (f <= R1) return Q0 + ((f - R0) / (R1 - R0)) * (Q1 - Q0);
  if (f <= RL) return Q1;
  return Q1 + ((f - RL) / (1 - RL)) * (1 - Q1);
}
/** How far across the lantern lake (0..1) a page position is. */
export const pageToLake = (f) => Math.min(1, Math.max(0, (f - R1) / (RL - R1)));
export const lakeToPage = (t) => R1 + Math.min(1, Math.max(0, t)) * (RL - R1);

export function qToPage(q) {
  if (q <= Q0) return (q / Q0) * R0;
  if (q <= Q1) return R0 + ((q - Q0) / (Q1 - Q0)) * (R1 - R0);
  return RL + ((q - Q1) / (1 - Q1)) * (1 - RL);
}

// Uniforms shared by many materials. Mutating .value updates all of them.
export const shared = {
  uTime: { value: 0 },
  uBeat: { value: 0 },
  uPointScale: { value: 400 },
  cloudLit: { value: new THREE.Color('#ffffff') },
  cloudShade: { value: new THREE.Color('#aabbdd') },
};

/** The Lenis smooth-scroll instance (set by App). */
export const smooth = { lenis: null, jumping: false, jumpedTo: null };

export function jumpTo(q, glide = true) {
  const max = document.documentElement.scrollHeight - window.innerHeight;
  const top = qToPage(q) * max;
  if (smooth.lenis) {
    // while it glides there, the month-snapping keeps out of the way, and treats this as where you are
    smooth.jumping = true;
    const done = () => {
      if (!smooth.jumping) return;
      smooth.jumping = false;
      smooth.jumpedTo = q;
    };
    smooth.lenis.scrollTo(top, { immediate: !glide, duration: 2.2, force: true, onComplete: done });
    setTimeout(done, glide ? 2600 : 50);
  }
  else window.scrollTo({ top, behavior: glide ? 'smooth' : 'auto' });
}
