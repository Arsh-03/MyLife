import * as THREE from 'three';
import { segmentEased } from '../lib/math';
import { YEARS, INTRO_LINES, OUTRO_LINES, kanjiNumber, BIRTH } from '../story';
import { BIOMES, LAKE_NIGHT, FESTIVE_NIGHT, DECEMBER_SUNSET, PINK_SUNSET, AMBER_SUNSET, VIOLET_SUNSET, CRIMSON_SUNSET, GOLD_PINK_SUNSET, AURORA_NIGHT, FRESH, skyForHour } from './biomes';

/*
  WORLD MAP — progress "q" runs 0 → 1 (store.js maps page scroll onto it so
  the year chapters get most of the scroll length).

  y=200   HEAVEN ── the book of life in a sea of clouds          q 0.00 – 0.09
            │  the fall: the first word falls through the clouds  q 0.09 – 0.17
  y=0     WOMB ── red sphere at the origin, heartbeat            q 0.17 – 0.25
            └─► TUNNEL of light along -z (z -32 → -140)          q 0.25 – 0.31
                 flash ─ birth
  z=-150  THE JOURNEY ── one chapter per year, YEAR_LEN apart    q 0.32 – 0.84
  beyond  HEART ── inside the ribcage, still beating             q 0.85 – 1.00
*/

export const pathX = (z) => {
  const u = z + 150;
  return 9 * Math.sin(u * 0.0095) + 3 * Math.sin(u * 0.023);
};

export const YEAR_LEN = 210;
/** Scenery is spread along each year; counts written for a 90-unit year scale with this. */
export const K_LEN = YEAR_LEN / 90;
export const perYear = (n) => Math.round(n * K_LEN);
/** One photograph per month. */
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const PHOTOS_PER_YEAR = 12;
/** How realistic the journey looks by default (0 = anime cel shading, 1 = painterly-real). */
export const REAL_DEFAULT = 0.85;
export const N_YEARS = YEARS.length;
export const ROAD = { q0: 0.32, q1: 0.84, z0: -150, z1: -150 - N_YEARS * YEAR_LEN };
export const Q_PER_YEAR = (ROAD.q1 - ROAD.q0) / N_YEARS;
export const zAtQ = (q) => ROAD.z0 + ((q - ROAD.q0) / (ROAD.q1 - ROAD.q0)) * (ROAD.z1 - ROAD.z0);
export const qAtZ = (z) => ROAD.q0 + ((ROAD.z0 - z) / (ROAD.z0 - ROAD.z1)) * (ROAD.q1 - ROAD.q0);

export const SEGMENTS = YEARS.map((y, i) => ({
  ...y,
  index: i,
  chapter: i + 1,
  b: BIOMES[y.biome],
  q0: ROAD.q0 + i * Q_PER_YEAR,
  q1: ROAD.q0 + (i + 1) * Q_PER_YEAR,
  z0: ROAD.z0 - i * YEAR_LEN,
  z1: ROAD.z0 - (i + 1) * YEAR_LEN,
}));
/**
 * Sealed years (e.g. the underwater reef) are their own little world: while the
 * camera is inside one, nothing from neighbouring years is drawn, and the sealed
 * year's own things don't appear until you reach it.
 */
const SEALED = new Set(['ocean']);
export function sealedOut(q, index) {
  const cur = Math.floor((q - ROAD.q0) / Q_PER_YEAR);
  if (cur < 0 || cur >= SEGMENTS.length || cur === index) return false;
  const near = (i) => {
    const s = SEGMENTS[i];
    return q > s.q0 - Q_PER_YEAR * 0.06 / K_LEN && q < s.q1 + Q_PER_YEAR * 0.06 / K_LEN;
  };
  // inside a sealed year → hide everyone else; a sealed year hides itself until you arrive
  return (SEALED.has(SEGMENTS[cur].biome) && !near(index)) || (SEALED.has(SEGMENTS[index].biome) && !near(index));
}

export const segZ = (s, t) => s.z0 + t * (s.z1 - s.z0);
export const segQ = (s, t) => s.q0 + t * (s.q1 - s.q0);

// ------------------------------------------------------------ elevation
// The road itself climbs (monsoon hills, the mountain) and drops (the waterfall).
const ELEV_N = 16;
const elevKeys = (() => {
  const k = [[ROAD.z0 + 60, 0]];
  let y = 0;
  SEGMENTS.forEach((s) => {
    if (s.b.climb) {
      k.push([segZ(s, 0.08), y]);
      y += s.b.climb;
      k.push([segZ(s, 0.92), y]);
    } else if (s.b.dive) {
      // down the beach and under the sea, then back up onto land when the year ends
      k.push([segZ(s, -0.02), y]);
      k.push([segZ(s, 0.1), y - s.b.dive]);
      k.push([segZ(s, 0.9), y - s.b.dive]);
      k.push([segZ(s, 1.06), y]);
    } else if (s.b.drop) {
      // a long, gentle descent beside the falls that runs into the next year
      k.push([segZ(s, 0.25), y]);
      y = 0;
      k.push([segZ(s, 1.45), y]);
    }
  });
  while (k.length < ELEV_N) k.push([k[k.length - 1][0] - 5000 * (ELEV_N - k.length), y]);
  return k.slice(0, ELEV_N);
})();

export function elevAt(z) {
  if (z >= elevKeys[0][0]) return elevKeys[0][1];
  for (let i = 0; i < ELEV_N - 1; i++) {
    const [z0, y0] = elevKeys[i];
    const [z1, y1] = elevKeys[i + 1];
    if (z >= z1) {
      const t = (z0 - z) / (z0 - z1);
      return y0 + (y1 - y0) * t * t * (3 - 2 * t);
    }
  }
  return elevKeys[ELEV_N - 1][1];
}

/** The sea in front of each diving year: its surface height and how far it reaches. */
export const SEAS = SEGMENTS.filter((s) => s.b.dive).map((s) => ({ seg: s, y: elevAt(segZ(s, -0.02)) - 0.55, z0: segZ(s, -0.02), z1: segZ(s, 1.06) }));

/* The lantern lake: from the end of the road to the heart, across still water at night. */
export const LAKE_LEN = 260;
export const LAKE = { z0: ROAD.z1 - 6, z1: ROAD.z1 - LAKE_LEN - 40, y: elevAt(ROAD.z1) + 0.25 };
export const HEART_POS = [0, elevAt(ROAD.z1) + 2, ROAD.z1 - 80 - LAKE_LEN];

// ------------------------------------------------------- per-year params
function segIndex(z) {
  return Math.min(N_YEARS - 1, Math.max(0, Math.floor((ROAD.z0 - z) / YEAR_LEN)));
}
/** Blend a numeric biome field, easing into the next year near the end of each. */
export function yearParam(z, field) {
  const i = segIndex(z);
  const t = (ROAD.z0 - z) / YEAR_LEN - i;
  const a = SEGMENTS[i].b[field];
  const b = SEGMENTS[Math.min(i + 1, N_YEARS - 1)].b[field];
  const f = Math.min(1, Math.max(0, (t - 0.85) / 0.15));
  return a + (b - a) * f * f * (3 - 2 * f);
}

const sideNoise = (x, z) =>
  0.5 * Math.sin(x * 0.07 + z * 0.05) + Math.sin(x * 0.023 - z * 0.031) + 0.25 * Math.sin(x * 0.13 + z * 0.11);

/** Ground height anywhere on the journey (mirrors the GLSL in Ground.jsx). */
/*
  Hollows in the land, filled with water: ponds and lakes (round), and the sea
  beside the road somewhere (the land slopes away to it). Filled in further down,
  once the years are laid out; mirrored exactly in TERRAIN_GLSL.
*/
export const PONDS = []; // { x, z, r, depth, y (water level) }
export const SHORES = []; // { z0, z1, side, from, depth, y }
export const RIVERS = []; // { z0, z1, side, c (distance from the road), w (half width), depth }
const MAX_RIVERS = 2;
const MAX_PONDS = 8;
const MAX_SHORES = 2;
const smooth01 = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** A river doesn't follow the road exactly: it wanders a little closer and further. */
export const riverWander = (rv, z) => rv.c + 12 * Math.sin(z * 0.018 + rv.c) + 5 * Math.sin(z * 0.047);

/** The land before any water was dug into it. */
export function terrainBase(x, z) {
  const d = Math.abs(x - pathX(z));
  const t = Math.min(1, Math.max(0, (d - 5) / 21));
  const side = t * t * (3 - 2 * t);
  return elevAt(z) + side * yearParam(z, 'hill') * (1.6 + 1.6 * sideNoise(x, z));
}

export function terrainH(x, z) {
  let h = terrainBase(x, z);
  for (const p of PONDS) {
    const d = Math.hypot(x - p.x, z - p.z);
    if (d < p.r * 1.2) h -= p.depth * (1 - smooth01(p.r * 0.5, p.r * 1.15, d));
  }
  for (const rv of RIVERS) {
    if (z > rv.z0 + 40 || z < rv.z1 - 40) continue;
    const along = smooth01(rv.z0 + 40, rv.z0, z) * smooth01(rv.z1 - 40, rv.z1, z);
    const across = Math.abs(rv.side * (x - pathX(z)) - riverWander(rv, z));
    h -= rv.depth * along * (1 - smooth01(rv.w * 0.6, rv.w * 1.35, across));
  }
  for (const sh of SHORES) {
    if (z > sh.z0 + 30 || z < sh.z1 - 30) continue;
    const along = smooth01(sh.z0 + 30, sh.z0 - 10, z) * smooth01(sh.z1 - 30, sh.z1 + 10, z);
    h -= sh.depth * along * smooth01(sh.from, sh.from + 20, sh.side * (x - pathX(z)));
  }
  return h;
}

export const TERRAIN_GLSL = /* glsl */ `
#define N_YEARS ${N_YEARS}
#define ELEV_N ${ELEV_N}
uniform vec2 uElev[ELEV_N];
uniform vec4 uParams[N_YEARS]; // hill, grid, pathW, flowers
uniform vec3 uGround[N_YEARS];
uniform vec3 uPathCol[N_YEARS];
uniform float uReal[N_YEARS]; // 0 = cel-shaded, 1 = painterly-realistic
uniform float uAsphalt[N_YEARS]; // 1 = a city street
float pathX(float z){ float u = z + 150.0; return 9.0*sin(u*0.0095) + 3.0*sin(u*0.023); }
float elevAt(float z){
  if (z >= uElev[0].x) return uElev[0].y;
  for (int i = 0; i < ELEV_N - 1; i++) {
    vec2 a = uElev[i]; vec2 b = uElev[i + 1];
    if (z >= b.x) { float t = (a.x - z) / (a.x - b.x); return a.y + (b.y - a.y) * t * t * (3.0 - 2.0 * t); }
  }
  return uElev[ELEV_N - 1].y;
}
int segIndex(float z){ return int(clamp(floor((${ROAD.z0.toFixed(1)} - z) / ${YEAR_LEN.toFixed(1)}), 0.0, float(N_YEARS - 1))); }
float segBlend(float z){ int i = segIndex(z); float t = (${ROAD.z0.toFixed(1)} - z) / ${YEAR_LEN.toFixed(1)} - float(i); float f = clamp((t - 0.85) / 0.15, 0.0, 1.0); return f * f * (3.0 - 2.0 * f); }
vec4 yearParams(float z){ int i = segIndex(z); int j = min(i + 1, N_YEARS - 1); return mix(uParams[i], uParams[j], segBlend(z)); }
vec3 yearGround(float z){ int i = segIndex(z); int j = min(i + 1, N_YEARS - 1); return mix(uGround[i], uGround[j], segBlend(z)); }
float yearAsphalt(float z){ int i = segIndex(z); int j = min(i + 1, N_YEARS - 1); return mix(uAsphalt[i], uAsphalt[j], segBlend(z)); }
float yearReal(float z){ int i = segIndex(z); int j = min(i + 1, N_YEARS - 1); return mix(uReal[i], uReal[j], segBlend(z)); }
vec3 yearPath(float z){ int i = segIndex(z); int j = min(i + 1, N_YEARS - 1); return mix(uPathCol[i], uPathCol[j], segBlend(z)); }
float sideNoise(float x, float z){ return 0.5*sin(x*0.07 + z*0.05) + sin(x*0.023 - z*0.031) + 0.25*sin(x*0.13 + z*0.11); }
uniform vec4 uPonds[${MAX_PONDS}];  // x, z, r, depth
uniform vec4 uShores[${MAX_SHORES}]; // z0, z1, side * from, depth
uniform vec4 uRivers[${MAX_RIVERS}]; // z0, z1, side * distance, half width
float terrainH(float x, float z){
  float d = abs(x - pathX(z));
  float side = smoothstep(5.0, 26.0, d);
  float h = elevAt(z) + side * yearParams(z).x * (1.6 + 1.6 * sideNoise(x, z));
  for (int i = 0; i < ${MAX_PONDS}; i++) {
    vec4 p = uPonds[i];
    if (p.w <= 0.0) continue;
    float dd = length(vec2(x, z) - p.xy);
    h -= p.w * (1.0 - smoothstep(p.z * 0.5, p.z * 1.15, dd));
  }
  for (int i = 0; i < ${MAX_RIVERS}; i++) {
    vec4 rv = uRivers[i];
    if (rv.w <= 0.0) continue;
    float along = smoothstep(rv.x + 40.0, rv.x, z) * smoothstep(rv.y - 40.0, rv.y, z);
    float c = abs(rv.z);
    float across = abs(sign(rv.z) * (x - pathX(z)) - (c + 12.0 * sin(z * 0.018 + c) + 5.0 * sin(z * 0.047)));
    h -= 3.2 * along * (1.0 - smoothstep(rv.w * 0.6, rv.w * 1.35, across));
  }
  for (int i = 0; i < ${MAX_SHORES}; i++) {
    vec4 sh = uShores[i];
    if (sh.w <= 0.0) continue;
    float along = smoothstep(sh.x + 30.0, sh.x - 10.0, z) * smoothstep(sh.y - 30.0, sh.y + 10.0, z);
    float sd = sign(sh.z);
    h -= sh.w * along * smoothstep(abs(sh.z), abs(sh.z) + 20.0, sd * (x - pathX(z)));
  }
  return h;
}
`;

export function terrainUniforms() {
  return {
    uElev: { value: elevKeys.map(([z, y]) => new THREE.Vector2(z, y)) },
    uParams: { value: SEGMENTS.map((s) => new THREE.Vector4(s.b.hill, s.b.grid, s.b.pathW, s.b.flowers)) },
    uGround: { value: SEGMENTS.map((s) => new THREE.Color(s.b.ground)) },
    uPathCol: { value: SEGMENTS.map((s) => new THREE.Color(s.b.path)) },
    uReal: { value: SEGMENTS.map((s) => s.b.real ?? REAL_DEFAULT) },
    uAsphalt: { value: SEGMENTS.map((s) => s.b.asphalt || 0) },
    uPonds: { value: Array.from({ length: MAX_PONDS }, (_, i) => (PONDS[i] ? new THREE.Vector4(PONDS[i].x, PONDS[i].z, PONDS[i].r, PONDS[i].depth) : new THREE.Vector4())) },
    uRivers: { value: Array.from({ length: MAX_RIVERS }, (_, i) => (RIVERS[i] ? new THREE.Vector4(RIVERS[i].z0, RIVERS[i].z1, RIVERS[i].side * RIVERS[i].c, RIVERS[i].w) : new THREE.Vector4())) },
    uShores: { value: Array.from({ length: MAX_SHORES }, (_, i) => (SHORES[i] ? new THREE.Vector4(SHORES[i].z0, SHORES[i].z1, SHORES[i].side * SHORES[i].from, SHORES[i].depth) : new THREE.Vector4())) },
  };
}

// ---------------------------------------------------------------- camera
export const CAM_Y = 2.4;

/** Where the waterfall stands (the year whose biome is 'summit'), facing back along the road. */
export const FALLS = (() => {
  const s = SEGMENTS.find((x) => x.biome === 'summit');
  if (!s) return null;
  const z = segZ(s, 0.55); // midsummer (late in the year belongs to other places)
  // stand well clear of the winding road along the whole width of the cliff
  const clearance = (x) => {
    let m = Infinity;
    for (let dz = -50; dz <= 50; dz += 5) m = Math.min(m, Math.abs(x - pathX(z + dz)));
    return m;
  };
  let best = null;
  for (const side of [1, -1]) {
    for (let off = 42; off <= 110; off += 4) {
      const x = pathX(z) + side * off;
      if (clearance(x) >= 40) {
        if (!best || off < best.off) best = { x, off, side };
        break;
      }
    }
  }
  const x = best ? best.x : pathX(z) + 60;
  const vz = segZ(s, 0.4);
  return { seg: s, x, z, side: best ? best.side : 1, y: terrainH(x, z) - 0.5, rotY: Math.atan2(pathX(vz) - x, vz - z) };
})();

/** Extra camera height per biome (cam.lift), rising and settling across the year. */
function camLift(z) {
  const i = Math.min(N_YEARS - 1, Math.max(0, Math.floor((ROAD.z0 - z) / YEAR_LEN)));
  const s = SEGMENTS[i];
  const lift = s.b.cam?.lift || 0;
  if (!lift) return 0;
  const t = (ROAD.z0 - z) / YEAR_LEN - i;
  return lift * Math.pow(Math.sin(Math.PI * t), 0.8);
}

/** Where the twelve monthly photo frames sit along each year (0..1). */
const chapterStart = (s) => (s.index === 0 ? 0.36 / K_LEN : 0.02);
const FRAME_END = 0.985;
export function frameTs(s) {
  const n = Math.max(s.photos.length, PHOTOS_PER_YEAR);
  const t0 = chapterStart(s) + 30 / YEAR_LEN; // room for the chapter title first
  return Array.from({ length: n }, (_, i) => t0 + ((i + 0.5) / n) * (FRAME_END - t0));
}

/** Ponds and lakes (year → month, side, radius) and a sea shore (year → months, side). */
const POND_PLAN = {
  2009: [{ month: 4, side: 1, r: 9 }],
  2013: [{ month: 7, side: -1, r: 13 }],
  2015: [{ month: 9, side: 1, r: 8 }],
  2018: [{ month: 9, side: -1, r: 11 }],
  2023: [{ month: 10, side: 1, r: 10 }],
  2011: [{ month: 9, side: 1, r: 15 }], // a lake
};
const SHORE_PLAN = { 2022: { from: 3, to: 7, side: 1, off: 13 }, 2009: { from: 7, to: 11, side: 1, off: 62 } };
const RIVER_PLAN = { 2014: { from: 0, to: 11, side: -1, c: 62, w: 8 }, 2018: { from: 0, to: 8, side: 1, c: 66, w: 9 } };
SEGMENTS.forEach((s) => {
  const ts = frameTs(s);
  const dt = ts[1] - ts[0];
  (POND_PLAN[s.year] || []).forEach((p) => {
    if (PONDS.length >= MAX_PONDS) return;
    const z = segZ(s, ts[p.month] + dt * 0.5);
    const x = pathX(z) + p.side * (p.r + 8.5);
    const y = terrainBase(x, z) - 0.55;
    PONDS.push({ x, z, r: p.r, depth: 2.6, y, seg: s, side: p.side });
  });
  const sh = SHORE_PLAN[s.year];
  if (sh && SHORES.length < MAX_SHORES) {
    const z0 = segZ(s, ts[sh.from] - dt * 0.6);
    const z1 = segZ(s, ts[sh.to] + dt * 0.6);
    SHORES.push({ z0, z1, side: sh.side, from: sh.off, depth: 7 + (sh.off > 30 ? 3 : 0), y: elevAt((z0 + z1) / 2) - 1.1, seg: s });
  }
  const rv = RIVER_PLAN[s.year];
  if (rv && RIVERS.length < MAX_RIVERS) {
    RIVERS.push({ z0: segZ(s, Math.max(0, ts[rv.from] - dt)), z1: segZ(s, Math.min(1, ts[rv.to] + dt)), side: rv.side, c: rv.c, w: rv.w, depth: 3.2, seg: s });
  }
});

/** Is this spot under water (a pond, a lake or the sea beside the road)? Props use it to stay dry. */
export function inWater(x, z, margin = 1.5) {
  for (const p of PONDS) if (Math.hypot(x - p.x, z - p.z) < p.r * 1.1 + margin) return true;
  for (const sh of SHORES) if (z < sh.z0 + 20 && z > sh.z1 - 20 && sh.side * (x - pathX(z)) > sh.from - margin) return true;
  for (const rv of RIVERS) if (z < rv.z0 + 20 && z > rv.z1 - 20 && Math.abs(rv.side * (x - pathX(z)) - riverWander(rv, z)) < rv.w * 1.4 + margin) return true;
  return false;
}

/** Scroll → distance within a year: the camera slows as each photo comes up, then picks up pace. */
const WARP_N = 360;
const WARP = SEGMENTS.map((s) => {
  const ts = frameTs(s);
  const lead = 5.4 / YEAR_LEN; // slowest a few steps before the frame
  const width = 5 / YEAR_LEN;
  const acc = [0];
  for (let i = 1; i <= WARP_N; i++) {
    const t = (i - 0.5) / WARP_N;
    let slow = 0;
    for (const f of ts) slow = Math.max(slow, Math.exp(-(((t - (f - lead)) / width) ** 2)));
    acc.push(acc[i - 1] + Math.max(0.3, 1 - 0.7 * slow));
  }
  return acc.map((v) => v / acc[WARP_N]);
});
const roadZs = [];
SEGMENTS.forEach((s, si) => {
  for (let i = 0; i < WARP_N; i += 3) roadZs.push({ p: segQ(s, i / WARP_N), z: segZ(s, WARP[si][i]) });
});
roadZs.push({ p: ROAD.q1, z: ROAD.z1 });

const roadKeys = [];
for (const { p: kp, z } of roadZs) {
  // always look straight ahead (no head turns between sections)
  const look = [pathX(z), elevAt(z) + (elevAt(z - 14) - elevAt(z)) * 0.45 + CAM_Y - 0.3, z - 14];
  const lift = camLift(z);
  look[1] += lift * 0.85;
  roadKeys.push({ p: kp, pos: [pathX(z), elevAt(z) + CAM_Y + lift, z], look });
}
const H = HEART_POS;
const smooth01_ = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/**
 * The camera on the lake (t 0..1): from where the road ends, down into the boat,
 * across the water, looking ahead and a little up at the lanterns, turning to the heart at the end.
 */
export function lakeCam(t, out = { pos: [0, 0, 0], look: [0, 0, 0] }) {
  const z = ROAD.z1 - t * LAKE_LEN;
  const x0 = pathX(ROAD.z1);
  const x = x0 + (H[0] - x0) * smooth01_(0.05, 0.9, t);
  const roadY = elevAt(ROAD.z1) + CAM_Y;
  const y = roadY + (LAKE.y + 1.45 - roadY) * smooth01_(0, 0.1, t) + Math.sin(t * 40) * 0.04 * smooth01_(0.1, 0.2, t);
  out.pos = [x, y, z];
  const ahead = [x, y + 1.2 + 2.5 * smooth01_(0.1, 0.4, t) * (1 - smooth01_(0.75, 1, t)), z - 16];
  const k = smooth01_(0.9, 1, t) * 0.6; // only turns toward where the heart will be at the very end
  out.look = [ahead[0] + (H[0] - ahead[0]) * k, ahead[1] + (H[1] - ahead[1]) * k, ahead[2] + (H[2] - ahead[2]) * k];
  return out;
}
const off = (dx, dy, dz) => [H[0] + dx, H[1] + dy, H[2] + dz];

export const CAM_KEYS = [
  { p: 0.0, pos: [0, 204, 34], look: [0, 199.5, 0] },
  { p: 0.045, pos: [3.5, 202.6, 14], look: [0, 199.6, 0] },
  { p: 0.08, pos: [1.6, 203.4, 10.5], look: [0.6, 199.8, 0] },
  { p: 0.1, pos: [0.5, 190, 7], look: [0, 172, 0] },
  { p: 0.13, pos: [0, 125, 5], look: [0, 95, 0] },
  { p: 0.16, pos: [0, 62, 3], look: [0, 25, 0] },
  { p: 0.185, pos: [0, 24, 6], look: [0, 0, 0] },
  { p: 0.215, pos: [0, 6, 15], look: [0, 0, 0] },
  { p: 0.245, pos: [0, 1.2, 8], look: [0, 0.5, 0] },
  { p: 0.27, pos: [0, 0.9, -20], look: [0, 0.8, -40] },
  { p: 0.3, pos: [0, 1.2, -134], look: [0, 1.1, -160] },
  ...roadKeys,
  { p: ROAD.q1 + 0.0005, pos: lakeCam(1).pos, look: lakeCam(1).look },
  { p: 0.852, pos: off(0, 0.4, 70), look: H },
  { p: 0.865, pos: off(0.8, 0.3, 52), look: H },
  { p: 0.9, pos: off(0.2, 0.2, 20), look: H },
  { p: 0.94, pos: off(0, 0.25, 11.5), look: H },
  { p: 1.0, pos: off(0, 0.3, 10), look: H },
];

// The falling light: rises off the book's page, falls, then guides through the tunnel.
export const SOUL_KEYS = [
  { p: 0.0, v: [2.1, 198.95, -0.25] },
  { p: 0.065, v: [2.1, 198.95, -0.25] },
  { p: 0.085, v: [0.8, 202.4, 0.8] },
  { p: 0.1, v: [0, 180, 0] },
  { p: 0.13, v: [0, 103, 0] },
  { p: 0.16, v: [0, 31, 0] },
  { p: 0.19, v: [0, 0, 0] },
  { p: 0.245, v: [0, 0.5, 0] },
  { p: 0.27, v: [0, 0.8, -32] },
  { p: 0.3, v: [0, 1.1, -148] },
  { p: 0.33, v: [0, 2, -260] },
];

// ---------------------------------------------------------- environment
const HEAVEN = {
  top: '#5d93f0', hor: '#ffe6c4', bot: '#fff1dc', fog: '#ffe9cf', near: 40, far: 300,
  amb: '#fff1d6', ambI: 1.15, sun: '#ffd59a', sunI: 2.2, sunDir: [0, 0.12, -1], glow: 1,
  stars: 0, moon: 0, cloudLit: '#fffaf2', cloudShade: '#f0c3a2',
};
const DUSKFALL = {
  ...HEAVEN, top: '#25265f', hor: '#ff8f7a', bot: '#f28aa0', fog: '#d98190', near: 20, far: 220,
  amb: '#ffc0b0', ambI: 0.9, sun: '#ff9a7a', sunI: 1.4, sunDir: [0, -0.05, -1], glow: 0.6,
  cloudLit: '#ffd6c8', cloudShade: '#8f6db8',
};
const WOMB = {
  ...DUSKFALL, top: '#2a030b', hor: '#5c0a17', bot: '#1a0206', fog: '#3d0610', near: 8, far: 90,
  amb: '#ff6070', ambI: 0.6, sun: '#ff4050', sunI: 0.4, glow: 0,
};
const TUNNEL = { ...WOMB, top: '#08030a', hor: '#1a0510', bot: '#05020a', fog: '#12040c', near: 10, far: 110 };
const WHITE = {
  ...TUNNEL, top: '#ffffff', hor: '#ffffff', bot: '#ffffff', fog: '#ffffff', near: 10, far: 120,
  amb: '#ffffff', ambI: 1.2, sun: '#ffffff', sunI: 1.5,
};
const VOID = {
  ...WOMB, top: '#000000', hor: '#0a0104', bot: '#000000', fog: '#050001', near: 5, far: 60,
  amb: '#ff4050', ambI: 0.3, stars: 0.15, moon: 0,
};
const HEART = { ...VOID, top: '#0d0003', hor: '#2a0208', bot: '#080001', fog: '#1a0206', near: 6, far: 60, ambI: 0.4 };

const E = (p, o) => ({ p, ...o });
const NIGHT_SCENES = new Set(['december']);
/** Sunsets scattered through the years: a different month and colour each time. */
const SUNSETS = {
  2008: { month: 7, env: AMBER_SUNSET },
  2012: { month: 8, env: VIOLET_SUNSET },
  2014: { month: 9, env: DECEMBER_SUNSET },
  2017: { month: 6, env: CRIMSON_SUNSET },
  2023: { month: 8, env: GOLD_PINK_SUNSET },
};

/**
 * The light of one year: its own sky, plus special moments placed by month.
 *  - every December (except under the sea): its first two weeks at sunset, orange and gold
 *  - a December with Christmas / New Year's Eve: the sunset deepens into night
 *  - Jaipur: a pink sunset over the pink city
 * Each moment is { a: begins to change, b: fully there, c: holds until, env } in road fractions.
 */
/** Years under a bright, fresh sky-blue sky; the others keep their soft, original skies. */
const FRESH_YEARS = new Set([2006, 2008, 2009, 2013, 2015, 2018, 2023]);
const freshen = (env, year) =>
  !FRESH_YEARS.has(year) ? env : env === FRESH.MORNING ? FRESH.FRESH_MORNING : env === FRESH.MIDDAY ? FRESH.FRESH_MIDDAY : env;

function yearLight(s) {
  // the last chapter is now: its sky follows the visitor's own clock
  const now = new Date();
  const base = s.index === N_YEARS - 1 ? skyForHour(now.getHours() + now.getMinutes() / 60) : freshen(s.b.env, s.year);
  const ts = frameTs(s);
  const dt = ts[1] - ts[0];
  const dec = ts[11];
  const moments = [];
  const night = (s.visits || []).some((v) => NIGHT_SCENES.has(v.scene));
  // Christmas and New Year's Eve: dusk first, then the night
  if (night) {
    moments.push({ a: dec - 3.4 * dt, b: dec - 1.0 * dt, c: dec - 0.45 * dt, env: DECEMBER_SUNSET });
    moments.push({ a: dec - 0.45 * dt, b: dec + 0.2 * dt, c: 1, env: FESTIVE_NIGHT });
  }
  // a sunset now and then, each its own colour
  const sunset = SUNSETS[s.year];
  if (sunset) {
    const m = ts[sunset.month];
    // a long, slow approach (the sun glides down toward the horizon), then about three months of sunset
    moments.push({ a: m - 3.8 * dt, b: m - 1.4 * dt, c: m + 1.9 * dt, env: sunset.env });
  }
  // the canyon: the monsoon mist thins so the walls can be seen from far off
  (s.visits || [])
    .filter((v) => v.scene === 'canyon')
    .forEach((v) => {
      const m = ts[Math.min(Math.max(v.month, 0), 11)];
      moments.push({ a: m - 2.4 * dt, b: m - 1.0 * dt, c: m + 2.4 * dt, env: { ...base, near: 70, far: 360, glow: Math.max(base.glow, 0.15) } });
    });
  // the last weeks of the last year: dusk, then the night the lantern lake waits in
  if (s.index === N_YEARS - 1) moments.push({ a: dec - 0.9 * dt, b: dec + 0.2 * dt, c: 1, env: LAKE_NIGHT });
  // the end of the climb: the storm clears into a night of auroras over the snow
  if (s.biome === 'mountain') moments.push({ a: ts[7] - 1.2 * dt, b: ts[7] - 0.2 * dt, c: 1, env: AURORA_NIGHT });
  (s.visits || [])
    .filter((v) => v.scene === 'jaipur')
    .forEach((v) => {
      const m = ts[Math.min(Math.max(v.month, 0), 11)];
      moments.push({ a: m - 4.2 * dt, b: m - 1.6 * dt, c: m + 1.0 * dt, env: PINK_SUNSET });
    });
  moments.sort((x, y) => x.a - y.a);
  // the year's own light, with the sun moving on a little as the year goes by
  const DRIFT = 0.09;
  const baseAt = (t) => (base.day == null ? base : { ...base, day: base.day + DRIFT * Math.min(Math.max((t - 0.34) / 0.56, 0), 1) });
  // the hand-over from last year's light takes the first quarter of the year (a night may pass in it)
  const keys = [[0.34, base]];
  let held = { c: 0.34, env: base };
  moments.forEach((mo) => {
    // back to the year's own light between moments, unless the next one follows closely
    if (held.env !== base && mo.a - held.c > 2.2 * dt) {
      keys.push([held.c + 1.8 * dt, baseAt(held.c + 1.8 * dt)]);
      held = { c: held.c + 1.8 * dt, env: base };
    }
    // overlapping moments (Jaipur in November, then December's sunset): blend straight from one to the next
    if (mo.a < held.c && keys[keys.length - 1].hold) keys.pop();
    if (mo.a > held.c + 0.002) keys.push([mo.a, held.env === base ? baseAt(mo.a) : held.env]);
    keys.push([Math.max(mo.b, mo.a + 0.002), mo.env]);
    if (mo.c > mo.b + 0.002) keys.push(Object.assign([Math.min(mo.c, 0.995), mo.env], { hold: true }));
    held = { c: mo.c, env: mo.env };
  });
  if (held.env === base) keys.push([0.9, baseAt(0.9)]);
  else if (held.c < 0.7) keys.push([held.c + 1.8 * dt, baseAt(held.c + 1.8 * dt)]);
  // a late sunset simply lasts until the year ends; the next year's morning arrives slowly from there
  else keys.push([0.995, held.env]);
  // strictly increasing, inside the year, as progress q
  const out = [];
  keys.forEach(([t, env]) => {
    const q = qOfT(s, Math.min(Math.max(t, 0.001), 0.995));
    if (!out.length || q > out[out.length - 1].p + 1e-6) out.push(E(q, env));
  });
  return out;
}
/** Progress q at which the camera reaches fraction t of a year's road (undoes the photo slow-downs). */
function qOfT(s, t) {
  const w = WARP[s.index];
  let i = 0;
  while (i < WARP_N && w[i + 1] < t) i++;
  const f = (t - w[i]) / Math.max(w[i + 1] - w[i], 1e-6);
  return segQ(s, (i + Math.min(Math.max(f, 0), 1)) / WARP_N);
}
const RAW_ENV = [
  E(0.0, HEAVEN), E(0.085, HEAVEN), E(0.14, DUSKFALL), E(0.175, WOMB), E(0.245, WOMB),
  E(0.27, TUNNEL), E(0.298, TUNNEL), E(0.312, WHITE),
  ...SEGMENTS.flatMap((s) => yearLight(s)),
  E(ROAD.q1 + 0.0005, LAKE_NIGHT),
  E(0.87, VOID), E(0.91, HEART), E(1.0, HEART),
];

const COLOR_FIELDS = ['top', 'hor', 'bot', 'fog', 'amb', 'sun', 'cloudLit', 'cloudShade'];
const NUM_FIELDS = ['near', 'far', 'ambI', 'sunI', 'glow', 'stars', 'moon', 'aurora'];

/*
  ONE SUN, ONE MOON
  Every palette of the journey has a time of day ("day": 0.25 sunrise, 0.5 noon,
  0.75 sunset, 1 midnight). The sun follows a single arc: it rises on the left of
  the road, climbs ahead of you and sets on the right. Time only moves forward: if
  the next year is earlier in the day, the sun sets, a night passes, and it rises
  again on the left. It never slides backwards. The moon is always opposite the sun.
*/
const TAU = Math.PI * 2;
export function sunFromDay(day, out = new THREE.Vector3()) {
  const a = (day - 0.25) * TAU; // 0 at sunrise, π/2 at noon, π at sunset
  return out.set(-Math.cos(a) * 0.62, Math.sin(a) * 0.9, -1).normalize();
}
export function moonFromDay(day, out = new THREE.Vector3()) {
  const a = (day - 0.25) * TAU + Math.PI; // opposite the sun, on a lower arc so it's in view
  return out.set(-Math.cos(a) * 0.62, Math.sin(a) * 0.42, -1).normalize();
}

const ENV_KEYS = (() => {
  let prev = null;
  return RAW_ENV.map((k) => {
    const o = { p: k.p };
    COLOR_FIELDS.forEach((f) => (o[f] = new THREE.Color(k[f])));
    NUM_FIELDS.forEach((f) => (o[f] = k[f] ?? 0));
    if (k.day != null) {
      // unwrap so time always runs forward (small steps back are allowed, they're just a pause)
      let d = k.day;
      if (prev != null) while (d < prev - 1e-6) d += 1;
      prev = d;
      o.day = d;
      o.sunDir = sunFromDay(d);
      o.moonDir = moonFromDay(d);
    } else {
      o.sunDir = new THREE.Vector3(...k.sunDir).normalize();
      o.moonDir = new THREE.Vector3(-0.45, 0.32, -1).normalize();
    }
    return o;
  });
})();

export function createEnv() {
  const o = { sunDir: new THREE.Vector3(), moonDir: new THREE.Vector3(), day: 0 };
  COLOR_FIELDS.forEach((f) => (o[f] = new THREE.Color()));
  NUM_FIELDS.forEach((f) => (o[f] = 0));
  return o;
}

export function sampleEnv(p, out) {
  const [i, t] = segmentEased(ENV_KEYS, p);
  const a = ENV_KEYS[i];
  const b = ENV_KEYS[i + 1];
  COLOR_FIELDS.forEach((f) => out[f].copy(a[f]).lerp(b[f], t));
  NUM_FIELDS.forEach((f) => (out[f] = a[f] + (b[f] - a[f]) * t));
  if (a.day != null && b.day != null) {
    // along the arc, not straight across the sky
    out.day = a.day + (b.day - a.day) * t;
    sunFromDay(out.day, out.sunDir);
    moonFromDay(out.day, out.moonDir);
    // a sun below the horizon gives no glow; a moon below it isn't drawn
    out.glow *= THREE.MathUtils.smoothstep(out.sunDir.y, -0.04, 0.05);
    out.moon *= THREE.MathUtils.smoothstep(out.moonDir.y, 0.0, 0.08);
  } else {
    out.sunDir.copy(a.sunDir).lerp(b.sunDir, t).normalize();
    out.moonDir.copy(a.moonDir).lerp(b.moonDir, t).normalize();
  }
  return out;
}

/** The lake's own night, for blending in as the boat sets off. */
export const lakeEnv = (() => {
  const o = createEnv();
  sampleEnv(ROAD.q1 + 0.0005, o);
  return o;
})();
/** Mix env `b` into `out` by k (0..1). */
export function blendEnv(out, b, k) {
  if (k <= 0) return out;
  COLOR_FIELDS.forEach((f) => out[f].lerp(b[f], k));
  NUM_FIELDS.forEach((f) => (out[f] += (b[f] - out[f]) * k));
  out.sunDir.lerp(b.sunDir, k).normalize();
  out.moonDir.lerp(b.moonDir, k).normalize();
  return out;
}

// ------------------------------------------------- timeline: text & photos
const monthT = (s, m) => frameTs(s)[Math.min(Math.max(m, 0), PHOTOS_PER_YEAR - 1)];

/**
 * Every on-screen text block with its q window. Lines may be pinned to a month
 * ({ text, month: 10 } shows up beside November's photograph); the others share
 * the rest of the year in order.
 */
export const LINES = [
  ...INTRO_LINES,
  ...SEGMENTS.flatMap((s) => {
    const c0 = chapterStart(s);
    const out = [{ a: segQ(s, c0), b: segQ(s, c0 + 24 / YEAR_LEN), kind: 'chapter', seg: s }];
    const items = s.lines.map((l) => (typeof l === 'string' ? { text: l, kind: 'sub' } : { kind: 'sub', ...l }));
    const half = (FRAME_END - frameTs(s)[0]) / PHOTOS_PER_YEAR / 2;
    // pinned lines claim their month; the unpinned ones fill the gaps between them
    // several lines pinned to the same month take turns beside that photo
    const perMonth = {};
    items.forEach((l) => Number.isInteger(l.month) && (perMonth[l.month] = (perMonth[l.month] || 0) + 1));
    const seen = {};
    const slots = items.map((l) => {
      if (!Number.isInteger(l.month)) return null;
      const n = perMonth[l.month];
      const k = (seen[l.month] = (seen[l.month] ?? -1) + 1);
      const a0 = monthT(s, l.month) - half * 1.6;
      const a1 = Math.min(1, monthT(s, l.month) + half * 2.2 + (n - 1) * half * 1.6);
      const w = (a1 - a0) / n;
      return [a0 + k * w, a0 + (k + 1) * w];
    });
    let i = 0;
    while (i < items.length) {
      if (slots[i]) { i++; continue; }
      let j = i;
      while (j < items.length && !slots[j]) j++;
      const from = i === 0 ? c0 + 28 / YEAR_LEN : slots[i - 1][1] + 0.01;
      const to = j < items.length ? slots[j][0] - 0.01 : FRAME_END;
      const span = (to - from) / (j - i);
      for (let k = i; k < j; k++) slots[k] = [from + (k - i) * span, from + (k - i + 1) * span];
      i = j;
    }
    items.forEach((l, k) => {
      const [a, b] = slots[k];
      const { month, ...rest } = l;
      out.push({ ...rest, a: segQ(s, a), b: segQ(s, Math.max(a + 0.01, b - 0.015)) });
    });
    return out;
  }),
  ...OUTRO_LINES,
];

/** Chapters for the navigation rail. */
export const NAV = [
  { id: 'prologue', kanji: '序章', label: 'Prologue', title: 'The Book', q: 0.0 },
  { id: 'arrival', kanji: '誕生', label: '2005', title: 'Hello, World', q: 0.17 },
  ...SEGMENTS.map((s) => ({
    id: String(s.year),
    kanji: `第${kanjiNumber(s.chapter)}章`,
    label: String(s.year),
    title: s.title,
    q: segQ(s, chapterStart(s) + 0.02),
  })),
  { id: 'still-beating', kanji: '鼓動', label: 'Epilogue', title: 'Still Beating', q: 0.93 },
];

/** Where along the road the camera is at progress q (follows the photo slow-downs). */
export function roadZAt(q) {
  if (q <= roadZs[0].p) return roadZs[0].z;
  let lo = 0;
  let hi = roadZs.length - 1;
  if (q >= roadZs[hi].p) return roadZs[hi].z;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (roadZs[mid].p <= q) lo = mid;
    else hi = mid;
  }
  const a = roadZs[lo];
  const b = roadZs[hi];
  return a.z + ((q - a.p) / (b.p - a.p)) * (b.z - a.z);
}

/** The inverse of roadZAt: progress q at which the camera stands at road position z. */
export function qAtCamZ(z) {
  let lo = 0;
  let hi = roadZs.length - 1;
  if (z >= roadZs[0].z) return roadZs[0].p;
  if (z <= roadZs[hi].z) return roadZs[hi].p;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (roadZs[mid].z >= z) lo = mid;
    else hi = mid;
  }
  const a = roadZs[lo];
  const b = roadZs[hi];
  return a.p + ((z - a.z) / (b.z - a.z)) * (b.p - a.p);
}

/** Months of life at progress q, following the photos (null before birth or after the years). */
export function ageMonthsAt(q) {
  if (q < ROAD.q0 - 0.012 || q > ROAD.q1 + 0.004) return null;
  if (q < ROAD.q0) return 0;
  const z = roadZAt(q);
  const i = Math.min(N_YEARS - 1, Math.max(0, Math.floor((ROAD.z0 - z) / YEAR_LEN)));
  const s = SEGMENTS[i];
  const t = (s.z0 - z) / YEAR_LEN + 10 / YEAR_LEN;
  const ts = frameTs(s);
  let m = 0;
  ts.forEach((f, k) => t >= f && (m = k));
  const months = (s.year - BIRTH.getFullYear()) * 12 + (Math.min(m, 11) - BIRTH.getMonth());
  return Math.max(0, months);
}

/** Which month's photograph the walk has reached ('' outside the years). */
export function monthAt(q) {
  if (q < ROAD.q0 || q > ROAD.q1) return '';
  const z = roadZAt(q);
  const i = Math.min(N_YEARS - 1, Math.max(0, Math.floor((ROAD.z0 - z) / YEAR_LEN)));
  const s = SEGMENTS[i];
  const t = (s.z0 - z) / YEAR_LEN + 10 / YEAR_LEN; // a month begins as its photo comes up beside you (a stop sits 9 units before it)
  const ts = frameTs(s);
  if (t < ts[0]) return '';
  let m = 0;
  ts.forEach((f, k) => t >= f && (m = k));
  return MONTHS[Math.min(m, 11)];
}

export function yearAt(q) {
  if (q < 0.17) return '∞';
  if (q < ROAD.q0 + 0.005) return '2005';
  if (q > 0.85) return 'NOW';
  const i = Math.min(N_YEARS - 1, Math.floor((q - ROAD.q0) / Q_PER_YEAR));
  return String(SEGMENTS[i].year);
}

/**
 * Set pieces that stand right beside the road (t along the year, which side of
 * the road: 1 / -1, or 0 for something spanning it, and half its length in
 * units). A photo that would land inside one moves to the other side, or
 * steps clear along the road.
 */
const GATED = new Set(['jaipur', 'stmarys']);
const RESERVED = {
  computer: [{ t: 0.55, side: -1, half: 6 }],
  room: [{ t: 0.42, side: 1, half: 7 }],
  campus: [{ t: 0.18, side: 0, half: 3 }],
  tech: [{ t: 0.18, side: 0, half: 3 }],
};
function reservedZones(s) {
  const z = (RESERVED[s.biome] || []).map((r) => ({ z: segZ(s, r.t), side: r.side, half: r.half }));
  // places visited that year whose gate spans the road
  (s.visits || []).filter((v) => GATED.has(v.scene)).forEach((v) => {
    const ts = frameTs(s);
    const m = Math.min(Math.max(v.month, 0), ts.length - 1);
    z.push({ z: segZ(s, ts[m] - (ts[1] - ts[0]) * 0.5), side: 0, half: 3.4 });
  });
  return z;
}

/** Twelve photo frames per year, one for each month, alternating sides of the road. */
const TODAY = new Date();
export const FRAMES = SEGMENTS.flatMap((s) => {
  const ts = frameTs(s);
  return ts.map((t, i) => {
    const ph = s.photos[i] || {};
    const future = s.year > TODAY.getFullYear() || (s.year === TODAY.getFullYear() && i > TODAY.getMonth());
    let z = segZ(s, t);
    let side = (i + s.index) % 2 ? -1 : 1;
    if (s.biome === 'summit' && FALLS && Math.abs(z - FALLS.z) < 60) side = -FALLS.side;
    for (const r of reservedZones(s)) {
      if (Math.abs(z - r.z) >= r.half + 2.2) continue;
      if (r.side && r.side === side) side = -side;
      else if (!r.side) z = r.z + Math.sign(z - r.z || -1) * (r.half + 2.4);
    }
    return {
      id: `${s.year}-${i}`,
      year: s.year,
      month: i < 12 ? MONTHS[i] : '',
      chapter: s.chapter,
      chapterTitle: s.title,
      title: ph.title || '',
      caption: ph.caption || '',
      place: ph.place || '',
      src: ph.src || null,
      voice: ph.voice || null,
      // the cover first, then any more photos added to this month
      images: [ph.src ? { src: ph.src, caption: ph.caption || '' } : null, ...(ph.more || []).filter((m) => m && m.src)].filter(Boolean),
      empty: !ph.src,
      future,
      palette: s.b.palette,
      pos: [pathX(z) + side * Math.max(4.4, s.b.pathW + 2.6), elevAt(z) + 3.1, z],
      ground: elevAt(z),
      side,
    };
  });
});

/**
 * Is a thing standing at (x, z), reaching `radius` out and from `bottom` to `top`,
 * in the way of a photograph? Props use this to keep clear of the frames.
 */
const FRAME_BY_Z = [...FRAMES].sort((a, b) => a.pos[2] - b.pos[2]);
export function blocksFrame(x, z, radius, bottom = -Infinity, top = Infinity) {
  const reach = radius + 2.3; // half a print's width, plus breathing room
  let lo = 0;
  let hi = FRAME_BY_Z.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (FRAME_BY_Z[mid].pos[2] < z - reach) lo = mid + 1;
    else hi = mid;
  }
  for (let i = lo; i < FRAME_BY_Z.length && FRAME_BY_Z[i].pos[2] <= z + reach; i++) {
    const f = FRAME_BY_Z[i];
    if (top < f.ground + 0.4 || bottom > f.pos[1] + 2.6) continue; // above or below the print
    if (Math.hypot(f.pos[0] - x, f.pos[2] - z) < reach) return true;
  }
  return false;
}
