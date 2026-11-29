import React, { useMemo } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rng } from '../lib/math';
import { glowTexture } from '../lib/textures';
import { segZ, pathX, terrainH, frameTs, blocksFrame } from './layout';
import { CHILDHOOD_SCENES, CHILDHOOD_NAMES } from './Scenes';
import { HOBBY_SCENES, HOBBY_NAMES } from './Hobbies';
import { GORGE_SCENES, GORGE_NAMES } from './Gorge';

/*
  Places visited during a year. A year can list visits in its content, e.g.
  "visits": [{ "month": 10, "scene": "jaipur" }], and the scene appears on the
  road beside that month's photograph.
*/

/** The z-range a visit occupies (used to keep grass off its streets). */
export function visitRange(s, v) {
  const ts = frameTs(s);
  const m = Math.min(Math.max(v.month, 0), ts.length - 1);
  const dt = ts[1] - ts[0];
  const after = v.scene === 'jaipur' ? 2.1 : v.scene === 'canyon' ? 7.6 : 1.4;
  return [segZ(s, ts[m] - dt * 1.6), segZ(s, ts[m] + dt * after)];
}

/* ---------------------------------------------------------------- textures */
const PINK = '#d98e7d';
let facadeTex = null;
/** Pink sandstone with rows of small arched windows outlined in white. */
function facade() {
  if (facadeTex) return facadeTex;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = PINK;
  g.fillRect(0, 0, 256, 256);
  const r = rng(5);
  for (let i = 0; i < 900; i++) {
    g.fillStyle = `rgba(${r() > 0.5 ? '255,235,220' : '120,60,50'},${r() * 0.06})`;
    g.fillRect(r() * 256, r() * 256, 3, 3);
  }
  // floor band
  g.fillStyle = 'rgba(255,240,228,0.75)';
  g.fillRect(0, 0, 256, 6);
  g.fillRect(0, 128, 256, 5);
  for (let row = 0; row < 2; row++) {
    for (let i = 0; i < 4; i++) {
      const x = 14 + i * 62;
      const y = 26 + row * 128;
      // white outline, a little jharokha balcony, a dark arched opening
      g.fillStyle = 'rgba(255,244,236,0.92)';
      g.beginPath();
      g.moveTo(x - 4, y + 84);
      g.lineTo(x - 4, y + 22);
      g.quadraticCurveTo(x + 17, y - 10, x + 38, y + 22);
      g.lineTo(x + 38, y + 84);
      g.fill();
      g.fillStyle = '#5b2f2b';
      g.beginPath();
      g.moveTo(x, y + 80);
      g.lineTo(x, y + 24);
      g.quadraticCurveTo(x + 17, y - 2, x + 34, y + 24);
      g.lineTo(x + 34, y + 80);
      g.fill();
      g.fillStyle = 'rgba(255,214,150,0.25)';
      g.fillRect(x + 4, y + 50, 26, 28);
      g.fillStyle = 'rgba(255,244,236,0.95)';
      g.fillRect(x - 8, y + 84, 50, 7);
      g.fillStyle = 'rgba(160,90,80,0.9)';
      for (let k = 0; k < 6; k++) g.fillRect(x - 6 + k * 8, y + 91, 3, 10);
    }
  }
  facadeTex = new THREE.CanvasTexture(c);
  facadeTex.colorSpace = THREE.SRGBColorSpace;
  facadeTex.wrapS = facadeTex.wrapT = THREE.RepeatWrapping;
  facadeTex.anisotropy = 8;
  return facadeTex;
}

/** Box whose side UVs are in world units / tile, so windows keep their size on any building. */
function wallBox(w, h, d, tile = 7) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  const n = g.attributes.normal;
  for (let i = 0; i < uv.count; i++) {
    const ax = Math.abs(n.getX(i));
    const ay = Math.abs(n.getY(i));
    const across = ax > 0.5 ? d : w;
    if (ay > 0.5) uv.setXY(i, 0.02, 0.02); // roofs: plain stone
    else uv.setXY(i, (uv.getX(i) * across) / tile, (uv.getY(i) * h) / tile);
  }
  return g;
}

/** A chhatri: four slim pillars, a ledge and a little dome. */
function chhatri(scale = 1) {
  const parts = [];
  for (const [x, z] of [[-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.6, 0.6]]) parts.push(new THREE.CylinderGeometry(0.08, 0.08, 1.2, 6).translate(x, 0.6, z));
  parts.push(new THREE.BoxGeometry(1.7, 0.16, 1.7).translate(0, 1.25, 0));
  parts.push(new THREE.SphereGeometry(0.78, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 1.33, 0));
  parts.push(new THREE.ConeGeometry(0.08, 0.5, 6).translate(0, 2.3, 0));
  const g = mergeGeometries(parts.map((p) => (p.deleteAttribute('uv'), p.index ? p.toNonIndexed() : p)));
  return g.scale(scale, scale, scale);
}

const place = (g, x, y, z, ry = 0) => g.rotateY(ry).translate(x, y, z);

/* ------------------------------------------------------------------ Jaipur */
function Jaipur({ s, v }) {
  const { walls, trim, fort, bazaar, lanterns } = useMemo(() => {
    const r = rng(s.year * 31 + 7);
    const ts = frameTs(s);
    const m = Math.min(Math.max(v.month, 0), ts.length - 1);
    const dt = ts[1] - ts[0];
    const W = [];
    const T = [];

    // the city gate across the road, just before the month begins
    {
      const z = segZ(s, ts[m] - dt * 0.5); // halfway between October's photo and November's
      const x = pathX(z);
      const y = terrainH(x, z);
      for (const side of [-1, 1]) {
        W.push(place(wallBox(3.2, 10, 3.2), x + side * 6.2, y + 4.4, z));
        T.push(place(chhatri(1.1), x + side * 6.2, y + 9.4, z));
      }
      W.push(place(wallBox(15.6, 3.2, 3), x, y + 8.4, z));
      // the arch: a white band tracing the opening
      const arch = () => new THREE.TorusGeometry(4.6, 0.32, 8, 24, Math.PI).toNonIndexed().deleteAttribute('uv');
      T.push(place(arch(), x, y + 6.2, z + 1.55));
      T.push(place(arch(), x, y + 6.2, z - 1.55));
      for (let k = -3; k <= 3; k++) T.push(place(chhatri(0.55), x + k * 2.1, y + 10, z));
    }

    // streets of pink buildings on both sides
    const z0 = segZ(s, ts[m] - dt * 0.35);
    const z1 = segZ(s, ts[m] + dt * 1.9);
    for (const side of [-1, 1]) {
      let z = z0;
      while (z > z1) {
        const w = 6 + r() * 5;
        const h = 6 + r() * 7;
        const d = 6 + r() * 4;
        const zc = z - w / 2;
        const off = 10 + d / 2 + r() * 2;
        const x = pathX(zc) + side * off;
        const y = Math.min(terrainH(x, zc), terrainH(x - side * d * 0.5, zc));
        const ry = Math.PI / 2;
        if (blocksFrame(x, zc, Math.hypot(w, d) / 2, y - 3, y + h)) {
          z -= w + 0.6;
          continue;
        }
        W.push(place(wallBox(w, h + 3, d), x, y + (h + 3) / 2 - 3, zc, ry));
        if (r() > 0.35) T.push(place(chhatri(0.9 + r() * 0.5), x - side * (d / 2 - 1.2), y + h, zc + (r() - 0.5) * (w - 2)));
        z -= w + 0.6;
      }
    }

    // a tall, honeycombed palace front, five tiers stepping back
    {
      const zc = segZ(s, ts[m] + dt * 0.45);
      const side = (m + s.index) % 2 ? 1 : -1; // across the road from November's photo
      const xb = pathX(zc) - side * 13;
      const y = terrainH(xb, zc);
      for (let k = 0; k < 5; k++) {
        const w = 18 - k * 3;
        const h = 3.6;
        const d = 4;
        W.push(place(wallBox(w, h, d, 3.6), xb - side * k * 0.9, y + 1.8 + k * h - 1, zc, Math.PI / 2));
        for (let c = 0; c < Math.max(1, 4 - k); c++) T.push(place(chhatri(0.6), xb - side * (k * 0.9 + 1.2), y + (k + 1) * h - 1, zc + (c - (3 - k) / 2) * (w / 4)));
      }
    }

    // a second row of taller houses behind, some crowned with domes
    for (const side of [-1, 1]) {
      let z = z0 + 4;
      while (z > z1 - 6) {
        const w = 7 + r() * 6;
        const h = 11 + r() * 8;
        const d = 7;
        const zc = z - w / 2;
        const x = pathX(zc) + side * (25 + r() * 4);
        const y = terrainH(x, zc);
        W.push(place(wallBox(w, h + 3, d), x, y + (h + 3) / 2 - 3, zc, Math.PI / 2));
        if (r() > 0.45) {
          const dome = new THREE.SphereGeometry(2.1, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.62).toNonIndexed();
          dome.deleteAttribute('uv');
          T.push(place(dome, x, y + h - 0.4, zc));
          T.push(place(new THREE.ConeGeometry(0.22, 1.1, 8).toNonIndexed().deleteAttribute('uv'), x, y + h + 2.1, zc));
        } else if (r() > 0.4) T.push(place(chhatri(1.2), x, y + h, zc + (r() - 0.5) * 2));
        z -= w + 1.2;
      }
    }

    // the old fort walls along the hills, with round bastions
    const F = [];
    {
      const side = -((m + s.index) % 2 ? 1 : -1);
      const zA = segZ(s, ts[m] - dt * 1.4);
      const zB = segZ(s, ts[m] + dt * 2.6);
      for (let z = zA; z > zB; z -= 4) {
        const x = pathX(z) + side * (78 + Math.sin(z * 0.05) * 10);
        const y = terrainH(x, z);
        F.push(place(new THREE.BoxGeometry(2.2, 6, 4.2).toNonIndexed().deleteAttribute('uv'), x, y + 2.5, z));
        if (Math.round(z / 4) % 2) F.push(place(new THREE.BoxGeometry(2.2, 1, 1.4).toNonIndexed().deleteAttribute('uv'), x, y + 6, z));
        if (Math.round(z / 4) % 7 === 0) {
          F.push(place(new THREE.CylinderGeometry(3.2, 3.6, 8.5, 16).toNonIndexed().deleteAttribute('uv'), x, y + 3.8, z));
          F.push(place(chhatri(1.3), x, y + 8, z));
        }
      }
    }

    // the bazaar: stalls under striped awnings, between the road and the houses
    const B = {};
    const add = (col, g, x, y, z, ry = 0, rx = 0, rz = 0) => {
      if (g.index) g = g.toNonIndexed();
      if (g.attributes.uv) g.deleteAttribute('uv');
      g.rotateX(rx).rotateZ(rz).rotateY(ry).translate(x, y, z);
      (B[col] = B[col] || []).push(g);
    };
    const awnings = ['#c2185b', '#f57c00', '#7b1fa2', '#00897b', '#d81b60', '#fbc02d'];
    const goods = ['#e53935', '#fb8c00', '#fdd835', '#8e24aa', '#1e88e5', '#43a047', '#f06292'];
    for (const side of [-1, 1]) {
      for (let k = 0; k < 9; k++) {
        const z = segZ(s, ts[m] - dt * 0.25 + k * dt * 0.24);
        const x = pathX(z) + side * 7.4;
        if (blocksFrame(x, z, 1.6, -1, 3.5)) continue;
        const y = terrainH(x, z);
        const col = awnings[(k + (side > 0 ? 2 : 0)) % awnings.length];
        for (const [px, pz] of [[-0.9, -1.1], [0.9, -1.1], [-0.9, 1.1], [0.9, 1.1]]) add('#6d4c33', new THREE.BoxGeometry(0.08, 2.5, 0.08), x + px, y + 1.25, z + pz);
        // an awning sloping down toward the street, in stripes
        for (let st = 0; st < 5; st++) add(st % 2 ? '#f5efe0' : col, new THREE.BoxGeometry(0.44, 0.05, 2.5), x - 0.88 + st * 0.44, y + 2.55 - side * (st - 2) * 0.1, z, 0, 0, side * 0.22);
        add('#8d6e52', new THREE.BoxGeometry(1.8, 0.9, 2.2), x, y + 0.45, z); // the counter
        for (let g = 0; g < 6; g++) {
          const gx = x - 0.6 + (g % 3) * 0.6;
          const gz = z - 0.7 + Math.floor(g / 3) * 1.1;
          const c = goods[(k * 3 + g) % goods.length];
          if (g % 2) add(c, new THREE.CylinderGeometry(0.16, 0.16, 0.7, 10), gx, y + 1.06, gz, 0, Math.PI / 2); // rolls of fabric
          else add(c, new THREE.SphereGeometry(0.2, 10, 8), gx, y + 1.08, gz); // pots of spice and colour
        }
      }
    }

    // royal decorations across the street: bunting, marigold garlands, lanterns
    const lanterns = [];
    const flagCols = ['#e91e63', '#ff9800', '#ffeb3b', '#9c27b0', '#00bcd4', '#f44336'];
    for (let k = 0; k < 8; k++) {
      const z = segZ(s, ts[m] - dt * 0.3 + k * dt * 0.28);
      const cx = pathX(z);
      const y0 = terrainH(cx, z) + 8.2;
      const span = 9.5;
      const N = 18;
      for (let i = 0; i <= N; i++) {
        const u = i / N;
        const x = cx - span + u * span * 2;
        const sag = Math.sin(u * Math.PI) * 1.4;
        if (i < N) {
          const flag = new THREE.ConeGeometry(0.26, 0.6, 3);
          add(flagCols[(i + k) % flagCols.length], flag, x + span / N, y0 - sag - 0.35, z, 0, 0, Math.PI);
        }
        // a marigold garland hanging a little lower, every other string
        if (k % 2 === 0) add(i % 3 ? '#ff9800' : '#ffc107', new THREE.SphereGeometry(0.17, 7, 5), x, y0 - 1.1 - Math.sin(u * Math.PI) * 1.9, z + 0.6);
      }
      if (k % 2) lanterns.push([cx - 3.5, y0 - 2.6, z], [cx + 3.5, y0 - 2.6, z], [cx, y0 - 3.1, z]);
    }

    const fix = (arr) => mergeGeometries(arr.map((g) => (g.index ? g.toNonIndexed() : g)));
    return {
      walls: fix(W),
      trim: fix(T),
      fort: fix(F),
      bazaar: Object.entries(B).map(([color, gs]) => ({ color, geometry: mergeGeometries(gs) })),
      lanterns,
    };
  }, [s, v]);

  const wallMat = useMemo(() => new THREE.MeshStandardMaterial({ map: facade(), roughness: 0.9 }), []);
  const trimMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#f0c7b4', roughness: 0.85 }), []);
  return (
    <group>
      <mesh geometry={walls} material={wallMat} castShadow receiveShadow />
      <mesh geometry={trim} material={trimMat} castShadow receiveShadow />
      <mesh geometry={fort} castShadow receiveShadow>
        <meshStandardMaterial color="#c9956b" roughness={0.95} />
      </mesh>
      {bazaar.map(({ color, geometry }) => (
        <mesh key={color} geometry={geometry} castShadow receiveShadow>
          <meshStandardMaterial color={color} roughness={0.8} />
        </mesh>
      ))}
      {/* paper lanterns: they glow as the sky turns pink */}
      {lanterns.map((p, i) => (
        <group key={i} position={p}>
          <mesh>
            <sphereGeometry args={[0.32, 12, 10]} />
            <meshBasicMaterial color={[2.2, 1.2, 0.5]} toneMapped={false} />
          </mesh>
          <sprite scale={[1.8, 1.8, 1]}>
            <spriteMaterial map={glowTexture()} color="#ffb060" transparent opacity={0.6} blending={THREE.AdditiveBlending} depthWrite={false} />
          </sprite>
        </group>
      ))}
    </group>
  );
}

const SCENES = { jaipur: Jaipur, ...CHILDHOOD_SCENES, ...HOBBY_SCENES, ...GORGE_SCENES };
/** Scenes that can be chosen for a visit in developer mode. */
export const SCENE_NAMES = { jaipur: 'Jaipur, the Pink City', ...CHILDHOOD_NAMES, ...HOBBY_NAMES, ...GORGE_NAMES };

/** Every visit listed for this year. */
export function Visits({ s }) {
  return (s.visits || []).map((v, i) => {
    const Scene = SCENES[v.scene];
    return Scene ? <Scene key={i} s={s} v={v} /> : null;
  });
}
