/*
  What kind of device is this? Phones and tablets get a lighter world:
  no real-time shadows, no ambient occlusion or sunbeams, less grass, and a
  lower render resolution, so the journey stays smooth instead of flashing
  white while the GPU struggles.
*/
const mq = (q) => typeof matchMedia !== 'undefined' && matchMedia(q).matches;

export const isMobile =
  mq('(pointer: coarse)') || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || Math.min(innerWidth, innerHeight) < 600;

/** Weak hardware even if it's a desktop. */
export const isLowEnd = isMobile || (navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 4;

/** Render resolution: start at, and never drop below (anything under the screen's real pixels looks blurred). */
const native = typeof devicePixelRatio !== 'undefined' ? devicePixelRatio : 1;
export const MAX_DPR = isMobile ? Math.min(native, 2.0) : Math.min(native, 2.0);
export const MIN_DPR = isMobile ? Math.min(native, 1.5) : Math.min(native, 1.0);
/** Photo prints are painted at this multiple of 512×640. Sharper on phones for crystal clear reading. */
export const PRINT_SCALE = isMobile ? 1.6 : 1.5;

/** Becomes true once every shader has been compiled ahead of time (see Warmup in World.jsx). */
export const warm = { ready: false, listeners: new Set() };
export function onWarm(fn) {
  if (warm.ready) fn();
  else warm.listeners.add(fn);
  return () => warm.listeners.delete(fn);
}
export function setWarm() {
  if (warm.ready) return;
  warm.ready = true;
  warm.listeners.forEach((f) => f());
  warm.listeners.clear();
}

/**
 * Vertical field of view for this screen. Portrait phones get a tailored angle
 * so the road, the scenery and the photographs are clear, cinematic and not stretched wide.
 */
export function baseFov(aspect) {
  if (aspect >= 1) return 55;
  const want = 45; // horizontal degrees for portrait phones
  const v = (2 * Math.atan(Math.tan((want * Math.PI) / 360) / aspect) * 180) / Math.PI;
  return Math.min(Math.max(v, 55), 68);
}
