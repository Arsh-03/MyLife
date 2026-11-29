export const clamp = (x, a = 0, b = 1) => Math.min(Math.max(x, a), b);
export const lerp = (a, b, t) => a + (b - a) * t;

export function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

/** 1 inside [a,b], with soft fades of width f at both ends. */
export function win(p, a, b, f = 0.01) {
  return smoothstep(a - f, a + f, p) * (1 - smoothstep(b - f, b + f, p));
}

export const bump = (p, c, w) => Math.exp(-(((p - c) / w) ** 2));

/** Deterministic PRNG so layouts are identical on every load. */
export function rng(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

function segment(keys, p) {
  const n = keys.length;
  if (p <= keys[0].p) return [0, 0];
  if (p >= keys[n - 1].p) return [n - 2, 1];
  let i = 0;
  while (i < n - 2 && p > keys[i + 1].p) i++;
  return [i, (p - keys[i].p) / (keys[i + 1].p - keys[i].p)];
}

/** Catmull-Rom through keyframes [{p, [field]: [x,y,z]}] — smooth camera paths. */
export function sampleVec3(keys, p, out, field = 'v') {
  const [i, t] = segment(keys, p);
  const p0 = keys[Math.max(i - 1, 0)][field];
  const p1 = keys[i][field];
  const p2 = keys[i + 1][field];
  const p3 = keys[Math.min(i + 2, keys.length - 1)][field];
  const t2 = t * t;
  const t3 = t2 * t;
  for (let k = 0; k < 3; k++) {
    out.setComponent(
      k,
      0.5 *
        (2 * p1[k] +
          (-p0[k] + p2[k]) * t +
          (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 +
          (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3)
    );
  }
  return out;
}

/** Eased linear blend between neighbouring keys; returns [i, t]. */
export function segmentEased(keys, p) {
  const [i, t] = segment(keys, p);
  return [i, t * t * (3 - 2 * t)];
}
