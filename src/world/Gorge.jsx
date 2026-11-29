import React, { useMemo } from 'react';
import * as THREE from 'three';
import { segZ, pathX, terrainH, frameTs } from './layout';

/*
  A pass between two mountain ranges in the monsoon, like the Western Ghats:
  each side is a broad mass of land that rises out of foothills long before you
  reach it, climbs to a ridge of peaks and falls away behind. Where it is steep
  (the cliffs that face the road) the rock shows, layered red and ochre; every
  gentler slope and summit is green after the rain.
*/

// smooth noise from sines at odd angles (enough for mountains)
const n2 = (x, y) =>
  Math.sin(x * 1.7 + y * 0.6) * 0.5 + Math.sin(x * 0.53 - y * 1.31 + 1.7) * 0.35 + Math.sin(x * 3.1 + y * 2.3 + 4.1) * 0.15;
const fbm = (x, y) => n2(x, y) + 0.5 * n2(x * 2.1 + 3.3, y * 2.1 - 1.7) + 0.25 * n2(x * 4.3 - 5.1, y * 4.3 + 2.9);
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const STRATA = ['#8f4a36', '#a85d44', '#c07a54', '#d39a6c', '#b2694a', '#9a543e'].map((c) => new THREE.Color(c));
const GREENS = ['#4c7a3c', '#5a8846', '#6a9650', '#43703a', '#77a15a'].map((c) => new THREE.Color(c));
const FOREST = new THREE.Color('#35602f');

const NEAR = 10.5; // where the cliff foot meets the canyon floor, from the road
const FAR = 150; // how far out the range reaches

function rangeGeometry(side, zA, zB) {
  const L = zA - zB;
  const nu = Math.round(L / 1.6);
  const nd = 46;
  const pos = new Float32Array((nu + 1) * (nd + 1) * 3);
  const idx = [];
  for (let i = 0; i <= nu; i++) {
    const u = i / nu;
    const z = zA - u * L;
    // the range grows out of low foothills and sinks back into them at the far end
    const swell = smooth(0, 0.34, u) * smooth(1, 0.66, u);
    const ridge = (34 + 16 * fbm(z * 0.012 + side * 5, 0.7)) * (0.12 + 0.88 * swell);
    const bend = 2.5 * Math.sin(z * 0.035 + side) + 1.5 * fbm(z * 0.05, side * 3); // the pass winds a little
    const floor = terrainH(pathX(z) + side * NEAR, z) - 0.8;
    for (let j = 0; j <= nd; j++) {
      // denser near the cliff, where the detail is
      const f = j / nd;
      const t = (FAR - NEAR) * f * f;
      const d = NEAR + t;
      // across the range: a steep cliff from the canyon floor, then up to the ridge, then down the far side
      const cliff = 0.6 * smooth(0, 9 * (0.5 + 0.5 * swell), t);
      const climb = 0.4 * smooth(8, 40, t);
      const behind = 1 - 0.7 * smooth(55, FAR, t);
      const peaks = 0.85 + 0.3 * fbm(z * 0.025, d * 0.04 + side);
      // terraces on the cliff: a few rock steps, the way laterite cliffs break
      const steps = Math.floor(cliff * 6) / 6;
      const face = cliff * 0.55 + steps * 0.45;
      let h = ridge * (face + climb) * behind * peaks;
      h += (fbm(z * 0.08, d * 0.08) * 1.6 + fbm(z * 0.3, d * 0.3) * 0.4) * smooth(0, 6, t);
      const k = (i * (nd + 1) + j) * 3;
      pos[k] = pathX(z) + side * (d + bend);
      pos[k + 1] = floor + Math.max(h, 0);
      pos[k + 2] = z;
    }
  }
  for (let i = 0; i < nu; i++)
    for (let j = 0; j < nd; j++) {
      const a = i * (nd + 1) + j;
      const b = a + nd + 1;
      if (side > 0) idx.push(a, b, a + 1, a + 1, b, b + 1);
      else idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // colour: bare layered rock where it's steep, green where it's gentle, darker woods in the folds
  const nrm = g.attributes.normal;
  const col = new Float32Array(nrm.count * 3);
  const c = new THREE.Color();
  const green = new THREE.Color();
  for (let k = 0; k < nrm.count; k++) {
    const x = pos[k * 3];
    const y = pos[k * 3 + 1];
    const z = pos[k * 3 + 2];
    const up = Math.abs(nrm.getY(k));
    const band = y * 0.38 + fbm(z * 0.04, 2.0) * 1.4;
    const bi = Math.floor(Math.abs(band)) % STRATA.length;
    c.copy(STRATA[bi]).lerp(STRATA[(bi + 1) % STRATA.length], (Math.abs(band) % 1) * 0.35);
    const gi = Math.floor((fbm(x * 0.05, z * 0.05) * 0.5 + 0.5) * GREENS.length) % GREENS.length;
    green.copy(GREENS[Math.max(0, gi)]).lerp(FOREST, smooth(0.2, 0.9, fbm(x * 0.11, z * 0.11)));
    c.lerp(green, smooth(0.52, 0.72, up));
    c.multiplyScalar(0.86 + 0.14 * (fbm(x * 0.3, z * 0.3) * 0.5 + 0.5));
    col.set([c.r, c.g, c.b], k * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

function Canyon({ s, v }) {
  const ts = frameTs(s);
  const m = Math.min(Math.max(v.month, 0), 11);
  const dt = ts[1] - ts[0];
  // the ranges begin as foothills well before the pass and fade out well after it
  const zA = segZ(s, ts[m] - dt * 3.8);
  const zB = segZ(s, ts[m] + dt * 7.4);
  const ranges = useMemo(() => [-1, 1].map((sd) => rangeGeometry(sd, zA, zB)), [zA, zB]);
  return ranges.map((g, i) => (
    <mesh key={i} geometry={g} castShadow receiveShadow>
      <meshStandardMaterial vertexColors roughness={0.95} side={THREE.DoubleSide} />
    </mesh>
  ));
}

export const GORGE_SCENES = { canyon: Canyon };
export const GORGE_NAMES = { canyon: 'Canyon pass between mountain ranges' };
