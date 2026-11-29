import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rng } from '../lib/math';
import { glowTexture } from '../lib/textures';
import { shared } from '../store';
import { segZ, pathX, terrainH, frameTs, blocksFrame } from './layout';
import { currentEnv } from './Atmosphere';
import { sfx } from '../lib/audio';

/*
  Childhood set pieces placed beside a month's photograph (see Visits.jsx):
  the preschool yard, walking in through St. Mary's gate, and December.
  Everything is merged into a handful of meshes per material.
*/

// ------------------------------------------------------------------ helpers
const at = (s, v, dm = 0) => {
  const ts = frameTs(s);
  const m = Math.min(Math.max(v.month, 0), ts.length - 1);
  const dt = ts[1] - ts[0];
  return segZ(s, ts[m] + dt * dm);
};
/** Collects pieces by colour, then merges each colour into one mesh. */
function kit() {
  const parts = {};
  const add = (color, g, x, y, z, ry = 0, rx = 0, rz = 0) => {
    if (g.index) g = g.toNonIndexed();
    if (g.attributes.uv) g.deleteAttribute('uv');
    g.rotateX(rx).rotateZ(rz).rotateY(ry).translate(x, y, z);
    (parts[color] = parts[color] || []).push(g);
  };
  const build = () => Object.entries(parts).map(([color, gs]) => ({ color, geometry: mergeGeometries(gs) }));
  return { add, build };
}
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (r0, r1, h, n = 10) => new THREE.CylinderGeometry(r0, r1, h, n);
const sphere = (r, w = 12, h = 8) => new THREE.SphereGeometry(r, w, h);

function Pieces({ pieces, emissive = {} }) {
  return pieces.map(({ color, geometry }) => (
    <mesh key={color} geometry={geometry} castShadow receiveShadow>
      {emissive[color] ? (
        <meshBasicMaterial color={color} toneMapped={false} />
      ) : (
        <meshStandardMaterial color={color} roughness={0.85} />
      )}
    </mesh>
  ));
}

/** A sign painted on canvas (gate names). */
function signTexture(text, sub) {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#1f3a6b';
  g.fillRect(0, 0, 1024, 256);
  g.strokeStyle = '#e9c46a';
  g.lineWidth = 10;
  g.strokeRect(14, 14, 996, 228);
  g.fillStyle = '#f6e7c1';
  g.textAlign = 'center';
  g.font = '600 92px "Cormorant Garamond", serif';
  g.fillText(text, 512, 132);
  if (sub) {
    g.font = '500 34px "JetBrains Mono", monospace';
    g.fillStyle = '#e9c46a';
    g.fillText(sub, 512, 200);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// ------------------------------------------------------------- palm trees
/** One coconut palm: a gently curved trunk, a crown of drooping fronds, a few coconuts. */
export function palmParts(add, x, y, z, h = 7, lean = 0.25, ry = 0) {
  const segs = 7;
  for (let i = 0; i < segs; i++) {
    const t = i / segs;
    const bend = lean * t * t * h;
    add('#8a6a48', cyl(0.2 - t * 0.06, 0.24 - t * 0.06, h / segs + 0.05, 7), x + Math.sin(ry) * bend, y + (t + 0.5 / segs) * h, z + Math.cos(ry) * bend, 0, Math.cos(ry) * lean * t * 1.4, -Math.sin(ry) * lean * t * 1.4);
  }
  const tx = x + Math.sin(ry) * lean * h;
  const tz = z + Math.cos(ry) * lean * h;
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    const f = new THREE.ConeGeometry(0.42, 3.4, 4, 1);
    f.scale(1, 1, 0.15);
    f.translate(0, 1.7, 0);
    add('#4f7a3e', f, tx, y + h, tz, a, 0, 1.15 + (k % 2) * 0.25);
  }
  for (let k = 0; k < 3; k++) add('#6b5232', sphere(0.22, 8, 6), tx + Math.cos(k * 2.1) * 0.3, y + h - 0.3, tz + Math.sin(k * 2.1) * 0.3);
}

// ------------------------------------------------------------ preschool yard
/** Maratha Mandal: a small preschool, tricycles lined up for the race, clay work under the coconut trees. */
function Preschool({ s, v }) {
  const pieces = useMemo(() => {
    const { add, build } = kit();
    const r = rng(s.year * 3 + 1);
    const z0 = at(s, v, -0.2);
    const side = 1;
    // the little school building
    {
      const z = z0 - 4;
      const x = pathX(z) + side * 17;
      const y = terrainH(x, z);
      add('#f0dcb4', box(12, 4.2, 6), x, y + 2.1, z, Math.PI / 2);
      add('#c0563c', new THREE.ConeGeometry(7.6, 2.6, 4), x, y + 5.5, z, Math.PI / 4 + Math.PI / 2);
      for (let k = -1; k <= 1; k++) add('#3e6aa8', box(0.1, 1.4, 1.2), x - side * 3.02, y + 2.2, z + k * 3.2, 0);
      add('#7a4a2a', box(0.1, 2.4, 1.3), x - side * 3.02, y + 1.2, z + 4.6);
    }
    // tricycles at the start line (one of them yellow, of course)
    const tri = (color, x, y, z, ry) => {
      add('#2b2b2b', new THREE.TorusGeometry(0.38, 0.07, 6, 16), x, y + 0.42, z - 0.55, ry + Math.PI / 2);
      for (const sx of [-0.4, 0.4]) add('#2b2b2b', new THREE.TorusGeometry(0.24, 0.06, 6, 12), x + sx * Math.cos(ry), y + 0.27, z + 0.45 - sx * Math.sin(ry), ry + Math.PI / 2);
      add(color, box(0.12, 0.12, 1.1), x, y + 0.5, z, ry, 0.25);
      add(color, box(0.9, 0.1, 0.12), x, y + 0.3, z + 0.45, ry);
      add(color, box(0.45, 0.12, 0.4), x, y + 0.72, z + 0.12, ry);
      add(color, cyl(0.04, 0.04, 0.9, 6), x, y + 0.95, z - 0.55, ry, 0, Math.PI / 2);
    };
    const colors = ['#f2c230', '#d9534f', '#4f86c6', '#5aa469', '#f2c230'];
    const zs = at(s, v, 0.25);
    for (let k = 0; k < 5; k++) {
      const x = pathX(zs) - side * (6.5 + k * 1.6);
      if (!blocksFrame(x, zs, 0.8)) tri(colors[k], x, terrainH(x, zs), zs, Math.PI);
    }
    // the race lane: chalk start line and little flags
    for (let k = 0; k < 9; k++) {
      const x = pathX(zs) - side * (5.6 + k * 1.1);
      add('#f4f1e8', box(0.9, 0.02, 0.12), x, terrainH(x, zs + 1.2) + 0.02, zs + 1.2);
    }
    for (let k = 0; k < 6; k++) {
      const z = zs - k * 2.4;
      const x = pathX(z) - side * 14.5;
      const y = terrainH(x, z);
      add('#d8d0c0', cyl(0.04, 0.04, 1.4, 5), x, y + 0.7, z);
      add(colors[k % 4], new THREE.ConeGeometry(0.3, 0.6, 3), x, y + 1.25, z + 0.2, 0, Math.PI / 2);
    }
    // clay work under the coconut trees: mats, lumps of clay, little pots
    const zc = at(s, v, 0.75);
    for (let k = 0; k < 4; k++) {
      const z = zc - k * 2.2;
      const x = pathX(z) + side * (8 + (k % 2) * 3);
      const y = terrainH(x, z);
      if (blocksFrame(x, z, 1.4)) continue;
      add('#c9a86a', box(2.2, 0.04, 1.4), x, y + 0.03, z, r() * 0.4);
      add('#9a5b3a', sphere(0.2, 8, 6), x - 0.4, y + 0.15, z);
      add('#b0694a', cyl(0.18, 0.12, 0.3, 10), x + 0.3, y + 0.18, z + 0.2);
      add('#a35f3f', cyl(0.12, 0.2, 0.26, 10), x + 0.6, y + 0.16, z - 0.3);
    }
    for (let k = 0; k < 4; k++) {
      const z = zc + 2 - k * 3.4;
      const x = pathX(z) + side * (11 + (k % 2) * 4);
      if (!blocksFrame(x, z, 1.5, -1, 9)) palmParts(add, x, terrainH(x, z), z, 6.5 + r() * 2, 0.22 + r() * 0.15, r() * 6);
    }
    return build();
  }, [s, v]);
  return <Pieces pieces={pieces} />;
}

// ------------------------------------------------------------- St. Mary's
/** The gate, the name over it, and a courtyard of classrooms you walk into. */
function StMarys({ s, v }) {
  const zGate = at(s, v, -0.5);
  const { pieces, signPos, bellAt: bell } = useMemo(() => {
    const { add, build } = kit();
    let bellAt = null;
    const x = pathX(zGate);
    const y = terrainH(x, zGate);
    // gate posts, a beam carrying the name, boundary walls running off both ways
    for (const sd of [-1, 1]) {
      add('#efe6d2', box(1.4, 6, 1.4), x + sd * 4.6, y + 3, zGate);
      add('#b4472f', new THREE.ConeGeometry(1.15, 1.2, 4), x + sd * 4.6, y + 6.6, zGate, Math.PI / 4);
      add('#e6dcc6', box(30, 2.2, 0.5), x + sd * (5.3 + 15), y + 1.1, zGate);
      add('#b4472f', box(30, 0.2, 0.7), x + sd * (5.3 + 15), y + 2.3, zGate);
      // iron gates swung open
      for (let k = 0; k < 6; k++) add('#3a3a40', box(0.06, 2.6, 0.06), x + sd * (3.9 - 0.02) , y + 1.4, zGate + 0.35 + k * 0.32);
    }
    add('#efe6d2', box(10.6, 1.6, 0.9), x, y + 6.2, zGate);
    // two classroom blocks facing each other across the courtyard
    const zq = at(s, v, 0.45);
    for (const sd of [-1, 1]) {
      const cz = zq;
      const cx = pathX(cz) + sd * 16;
      const cy = terrainH(cx, cz);
      add('#f1e6cc', box(7, 7.6, 24), cx, cy + 3.8, cz);
      add('#b4472f', box(8.4, 0.5, 25.2), cx, cy + 7.85, cz);
      add('#d9cdb3', box(1.6, 0.25, 24), cx - sd * 4.2, cy + 3.9, cz); // the first-floor corridor
      for (let k = 0; k < 7; k++) {
        const zk = cz - 10.5 + k * 3.5;
        add('#efe6d2', box(0.35, 7.6, 0.35), cx - sd * 4.9, cy + 3.8, zk); // corridor pillars
        add('#3e6aa8', box(0.08, 2.2, 1.3), cx - sd * 3.52, cy + 1.2, zk + 1.7); // classroom doors
        add('#3e6aa8', box(0.08, 1.4, 1.3), cx - sd * 3.52, cy + 5.4, zk + 1.7);
      }
      add('#e6dcc6', box(0.9, 0.12, 24), cx - sd * 4.9, cy + 4.1, cz); // corridor railing
    }
    // the assembly ground: flagpole, the school bell, a globe, a blackboard, school bags on a bench
    const zf = at(s, v, 0.15);
    {
      const fx = pathX(zf) - 7.5;
      const fy = terrainH(fx, zf);
      add('#cfcfcf', cyl(0.07, 0.09, 9, 8), fx, fy + 4.5, zf);
      add('#e9c46a', box(1.6, 1, 0.05), fx + 0.8, fy + 8.3, zf);
      add('#b0a690', cyl(1.2, 1.4, 0.4, 16), fx, fy + 0.2, zf);
    }
    {
      const z = at(s, v, 0.7);
      const bx = pathX(z) + 7.5;
      const by = terrainH(bx, z);
      add('#6f4b2e', box(0.25, 3.2, 0.25), bx - 0.9, by + 1.6, z);
      add('#6f4b2e', box(0.25, 3.2, 0.25), bx + 0.9, by + 1.6, z);
      add('#6f4b2e', box(2.3, 0.25, 0.3), bx, by + 3.2, z);
      add('#b08d2a', sphere(0.45, 12, 10), bx, by + 2.6, z); // the brass bell
      bellAt = [bx, by + 2.4, z];
    }
    {
      const z = at(s, v, 0.95);
      const gx = pathX(z) - 6.5;
      const gy = terrainH(gx, z);
      if (!blocksFrame(gx, z, 1.4)) {
        // a classroom globe on a little table
        add('#8a6a48', box(1.2, 0.08, 1.2), gx, gy + 0.9, z);
        for (const [px, pz] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) add('#8a6a48', box(0.07, 0.9, 0.07), gx + px, gy + 0.45, z + pz);
        add('#7a5a3a', cyl(0.03, 0.14, 0.3, 8), gx, gy + 1.08, z);
        add('#4f86c6', sphere(0.34, 20, 14), gx, gy + 1.55, z);
        add('#c9a463', new THREE.TorusGeometry(0.4, 0.02, 6, 24, Math.PI * 1.4), gx, gy + 1.55, z, 0.4, 0, 0.4);
        add('#2f3b2f', box(0.08, 1.6, 2.4), gx - 1.6, gy + 1.5, z + 1.8, 0.3); // a blackboard on its easel
        add('#7a5a3a', box(0.12, 2.4, 0.12), gx - 1.55, gy + 1.2, z + 0.6, 0.3, 0.2);
        add('#7a5a3a', box(0.12, 2.4, 0.12), gx - 1.55, gy + 1.2, z + 3.0, 0.3, -0.2);
      }
    }
    {
      const z = at(s, v, 1.15);
      const bx = pathX(z) + 6.5;
      const by = terrainH(bx, z);
      if (!blocksFrame(bx, z, 1.6)) {
        add('#8a6a48', box(3, 0.14, 0.8), bx, by + 0.6, z);
        add('#8a6a48', box(0.12, 0.6, 0.7), bx - 1.3, by + 0.3, z);
        add('#8a6a48', box(0.12, 0.6, 0.7), bx + 1.3, by + 0.3, z);
        ['#d9534f', '#4f86c6', '#f2c230'].forEach((c, k) => add(c, box(0.55, 0.65, 0.3), bx - 0.9 + k * 0.9, by + 1.0, z, (k - 1) * 0.2));
      }
    }
    // giant crayons along the path into school: a little welcome for the youngest
    const crayon = ['#d9534f', '#f2c230', '#4f86c6', '#5aa469', '#e07b39', '#8e6bbf'];
    for (let k = 0; k < 12; k++) {
      const z = zGate - 1.5 - k * 1.1;
      for (const sd of [-1, 1]) {
        const cx = pathX(z) + sd * 3.4;
        if (blocksFrame(cx, z, 0.3, -1, 2)) continue;
        const cy = terrainH(cx, z);
        const c = crayon[(k + (sd > 0 ? 3 : 0)) % crayon.length];
        add(c, cyl(0.16, 0.16, 1.1, 8), cx, cy + 0.55, z);
        add(c, new THREE.ConeGeometry(0.16, 0.35, 8), cx, cy + 1.27, z);
      }
    }
    return { pieces: build(), signPos: [x, y + 6.2, zGate + 0.46], bellAt };
  }, [s, v, zGate]);
  const sign = useMemo(() => signTexture("St. Mary’s High School", 'CAMP · BELAGAVI'), []);
  return (
    <>
      <Pieces pieces={pieces} />
      {bell && (
        <mesh
          position={bell}
          onClick={(e) => {
            e.stopPropagation();
            sfx('bell');
          }}
          onPointerOver={(e) => {
            e.stopPropagation();
            document.body.style.cursor = 'pointer';
          }}
          onPointerOut={() => (document.body.style.cursor = '')}
        >
          <boxGeometry args={[2.6, 3.6, 1.2]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      )}
      <mesh position={signPos}>
        <planeGeometry args={[10.2, 1.5]} />
        <meshStandardMaterial map={sign} roughness={0.8} />
      </mesh>
      <mesh position={[signPos[0], signPos[1], signPos[2] - 0.92]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[10.2, 1.5]} />
        <meshStandardMaterial map={sign} roughness={0.8} />
      </mesh>
    </>
  );
}

// ---------------------------------------------------------------- December
/**
 * December: the school's Christmas (the crib under its star, the tree, gifts and
 * fruit cake), then New Year's Eve, the old man burning and fireworks overhead.
 */
function December({ s, v }) {
  const fire = useRef();
  const { pieces, star, treeLights, oldMan, fireworks, tree } = useMemo(() => {
    const { add, build } = kit();
    const r = rng(s.year * 5 + 12);
    // the crib: a little thatched shed with a star above
    const zc = at(s, v, -0.4);
    const cx = pathX(zc) + 9;
    const cy = terrainH(cx, zc);
    for (const [px, pz] of [[-1.8, -1.2], [1.8, -1.2], [-1.8, 1.2], [1.8, 1.2]]) add('#6b4a2e', box(0.22, 2.8, 0.22), cx + px, cy + 1.4, zc + pz);
    add('#c9a463', box(4.4, 0.3, 3.2), cx, cy + 2.95, zc, 0, 0, 0.12);
    add('#b8924f', box(4.4, 0.3, 3.2), cx, cy + 2.9, zc, 0, 0, -0.12);
    add('#d8c49a', box(3.6, 0.15, 2.4), cx, cy + 0.08, zc); // straw on the floor
    add('#8a6a48', box(1, 0.45, 0.6), cx, cy + 0.38, zc); // the manger
    // the tree, its lights and the gifts under it
    const zt = at(s, v, 0.1);
    const tx = pathX(zt) - 8.5;
    const ty = terrainH(tx, zt);
    add('#5b3d27', cyl(0.25, 0.3, 1, 8), tx, ty + 0.5, zt);
    [[2.2, 2.4, 1.6], [1.75, 2.1, 2.9], [1.25, 1.8, 4.0], [0.75, 1.4, 5.0]].forEach(([rad, h, yy]) => add('#2f5d3a', new THREE.ConeGeometry(rad, h, 12), tx, ty + yy, zt));
    const lights = [];
    for (let k = 0; k < 46; k++) {
      const yy = 1.2 + r() * 4.2;
      const rad = (1 - (yy - 1) / 5) * 2.0 + 0.05;
      const a = r() * Math.PI * 2;
      lights.push([tx + Math.cos(a) * rad, ty + yy, zt + Math.sin(a) * rad]);
    }
    ['#d9534f', '#e9c46a', '#4f86c6', '#f2f2f2', '#5aa469'].forEach((c, k) => {
      const a = k * 1.3;
      add(c, box(0.6 + r() * 0.3, 0.5, 0.6), tx + Math.cos(a) * 1.7, ty + 0.25, zt + Math.sin(a) * 1.7, r());
      add('#f5e6b8', box(0.08, 0.52, 0.62), tx + Math.cos(a) * 1.7, ty + 0.26, zt + Math.sin(a) * 1.7, r());
    });
    // a table of fruit cake for everyone
    const zk = at(s, v, 0.45);
    const kx = pathX(zk) + 7.5;
    const ky = terrainH(kx, zk);
    if (!blocksFrame(kx, zk, 1.8)) {
      add('#efe6d2', box(3.4, 0.08, 1.2), kx, ky + 0.9, zk);
      for (const [px, pz] of [[-1.5, -0.5], [1.5, -0.5], [-1.5, 0.5], [1.5, 0.5]]) add('#8a6a48', box(0.08, 0.9, 0.08), kx + px, ky + 0.45, zk + pz);
      for (let k = 0; k < 5; k++) add('#7a3f22', box(0.45, 0.22, 0.3), kx - 1.2 + k * 0.6, ky + 1.05, zk);
      add('#d9534f', box(0.3, 0.3, 0.3), kx + 1.4, ky + 1.1, zk + 0.3); // a box of chocolates
    }
    // New Year's Eve: the old man (straw and old clothes) on his pyre
    const zo = at(s, v, 1.25);
    const ox = pathX(zo) - 9;
    const oy = terrainH(ox, zo);
    for (let k = 0; k < 9; k++) add('#5b3d27', cyl(0.12, 0.12, 2.4, 6), ox, oy + 0.35, zo, (k / 9) * Math.PI, 0, Math.PI / 2 - 0.15);
    add('#7a6a55', cyl(0.06, 0.06, 4, 6), ox, oy + 2, zo); // the post
    add('#3e4a6a', box(1.1, 1.3, 0.5), ox, oy + 2.4, zo); // old shirt
    add('#4a3a2a', box(0.9, 1.1, 0.45), ox, oy + 1.3, zo); // trousers
    add('#d8c49a', sphere(0.42, 10, 8), ox, oy + 3.4, zo); // straw head
    add('#2b2b2b', cyl(0.55, 0.55, 0.06, 12), ox, oy + 3.72, zo); // hat brim
    add('#2b2b2b', cyl(0.32, 0.36, 0.4, 12), ox, oy + 3.95, zo);
    add('#d8c49a', box(2.4, 0.18, 0.18), ox, oy + 2.7, zo); // straw arms
    // hanabi over the road ahead: shells of different kinds, launched one after another
    const kinds = [0, 1, 2, 0, 3, 1, 0, 2, 3, 0];
    const palettes = [
      ['#ffd27a', '#ff6a5a'], // gold turning red
      ['#9fd3ff', '#ffffff'], // blue turning white
      ['#ff8fc8', '#ffe28a'], // pink turning gold
      ['#c7a6ff', '#7affc4'], // violet turning green
      ['#ffcc66', '#ffb347'], // willow gold
    ];
    const fw = kinds.map((kind, k) => {
      const z = zo - 40 - k * 9 - r() * 10;
      const pal = kind === 3 ? palettes[4] : palettes[k % 4];
      return {
        c: [pathX(z) + (r() - 0.5) * 40, oy + 19 + r() * 11, z - 30],
        launch: [pathX(z) + (r() - 0.5) * 20, oy, z - 30],
        kind,
        col1: pal[0],
        col2: pal[1],
        ph: k * 1.35 + r() * 0.6, // staggered, like a real show
        period: 7 + r() * 3,
        radius: kind === 3 ? 10 : 11 + r() * 5,
      };
    });
    return { pieces: build(), star: [cx, cy + 4.3, zc], treeLights: lights, oldMan: [ox, oy, zo], fireworks: fw, tree: [tx, ty, zt] };
  }, [s, v]);

  const lightsGeo = useMemo(() => new THREE.BufferGeometry().setFromPoints(treeLights.map((p) => new THREE.Vector3(...p))), [treeLights]);
  // Hanabi: every shell rises on a trail, then opens into a near-perfect sphere of stars.
  // Each star is drawn as a short streak (TRAIL points, each a moment earlier in its flight).
  const fwGeo = useMemo(() => {
    const TRAIL = 4;
    const pos = [];
    const dir = [];
    const meta = [];
    const kind = [];
    const col1 = [];
    const col2 = [];
    const launch = [];
    const c = new THREE.Color();
    const r = rng(77);
    fireworks.forEach((f) => {
      const stars = f.kind === 2 ? 240 : f.kind === 3 ? 150 : 200;
      for (let k = 0; k < stars; k++) {
        // evenly spread directions (golden spiral): Japanese shells are famously round
        const y = 1 - (2 * (k + 0.5)) / stars;
        const rad = Math.sqrt(1 - y * y);
        const a = k * 2.399963;
        const ring = f.kind === 2 && k % 2 ? 0.55 : 1; // double-ring peony: an inner sphere
        const speed = f.radius * ring * (0.94 + r() * 0.12);
        for (let t = 0; t < TRAIL; t++) {
          pos.push(...f.c);
          launch.push(...f.launch);
          dir.push(Math.cos(a) * rad, y, Math.sin(a) * rad);
          meta.push(f.ph, f.period, speed, t);
          kind.push(f.kind + (ring < 1 ? 10 : 0), r());
          c.set(ring < 1 ? f.col2 : f.col1);
          col1.push(c.r, c.g, c.b);
          c.set(ring < 1 ? '#ffffff' : f.col2);
          col2.push(c.r, c.g, c.b);
        }
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aLaunch', new THREE.Float32BufferAttribute(launch, 3));
    g.setAttribute('aDir', new THREE.Float32BufferAttribute(dir, 3));
    g.setAttribute('aMeta', new THREE.Float32BufferAttribute(meta, 4));
    g.setAttribute('aKind', new THREE.Float32BufferAttribute(kind, 2));
    g.setAttribute('aCol1', new THREE.Float32BufferAttribute(col1, 3));
    g.setAttribute('aCol2', new THREE.Float32BufferAttribute(col2, 3));
    return g;
  }, [fireworks]);
  const fwMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: { uTime: shared.uTime, uScale: shared.uPointScale, uShow: { value: 0 } },
        vertexShader: /* glsl */ `
          attribute vec3 aLaunch, aDir, aCol1, aCol2;
          attribute vec4 aMeta;   // phase, period, speed, trail index
          attribute vec2 aKind;   // kind (+10 = inner ring), random
          uniform float uTime, uScale, uShow;
          varying vec3 vCol;
          varying float vA;
          void main(){
            float kind = mod(aKind.x, 10.0);
            bool willow = kind > 2.5;
            float rise = 1.3;
            float life = willow ? 4.2 : 2.6;
            float t = mod(uTime + aMeta.x, aMeta.y);
            float lag = aMeta.w * (willow ? 0.09 : 0.045);   // each trail point is a moment behind
            vec3 p;
            float a;
            vec3 col;
            float size;
            if (t < rise) {
              // the shell climbing on its trail
              float k = clamp((t - aMeta.w * 0.05) / rise, 0.0, 1.0);
              float e = 1.0 - (1.0 - k) * (1.0 - k);
              p = mix(aLaunch, position, e);
              p.x += sin(k * 20.0) * 0.08;
              a = (aMeta.w < 0.5 ? 1.0 : 0.55 - aMeta.w * 0.12) * step(aKind.y, 0.12); // only a few stars carry the trail
              col = vec3(1.0, 0.82, 0.55);
              size = 0.5;
            } else {
              float tau = max(t - rise - lag, 0.0);
              float drag = willow ? 1.25 : 2.1;
              float spread = (1.0 - exp(-tau * drag)) / drag * 2.2;   // fast out, then slowing in the air
              float grav = willow ? 2.4 : 1.25;
              p = position + aDir * aMeta.z * min(spread, 1.0) - vec3(0.0, grav * tau * tau, 0.0);
              float k = tau / life;
              a = pow(clamp(1.0 - k, 0.0, 1.0), willow ? 0.8 : 1.4) * (1.0 - aMeta.w * 0.22);
              // the colour change (henka) partway through, and a crackle of sparkle at the end
              col = mix(aCol1, aCol2, smoothstep(0.38, 0.55, k));
              float crackle = step(0.5, fract(sin(aKind.y * 917.0 + floor(uTime * 24.0)) * 43758.5));
              a *= mix(1.0, crackle * 1.6, smoothstep(0.7, 0.82, k) * step(kind, 1.5));
              size = willow ? 0.62 : 0.85;
              a *= step(0.0, t - rise - lag);
            }
            vCol = col;
            vA = a * uShow;
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            gl_PointSize = (size * uScale) / -mv.z;
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: /* glsl */ `
          varying vec3 vCol;
          varying float vA;
          void main(){
            float d = length(gl_PointCoord - 0.5);
            if (d > 0.5 || vA < 0.01) discard;
            float core = smoothstep(0.5, 0.0, d);
            gl_FragColor = vec4(mix(vCol, vec3(1.0), core * core * 0.5) * 1.8, vA * core);
          }
        `,
      }),
    []
  );
  const lightMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: { uTime: shared.uTime, uScale: shared.uPointScale, uFlare: { value: 0 } },
        vertexShader: /* glsl */ `
          uniform float uTime, uScale, uFlare; varying vec3 vCol;
          void main(){
            float i = float(gl_VertexID);
            vCol = mix(vec3(1.0, 0.85, 0.45), vec3(1.0, 0.45, 0.4), step(0.5, fract(i * 0.37))) * (0.6 + 0.4 * sin(uTime * 2.0 + i) + uFlare * 1.6);
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            gl_PointSize = ((0.22 + uFlare * 0.18) * uScale) / -mv.z;
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: /* glsl */ `
          varying vec3 vCol;
          void main(){ float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard; gl_FragColor = vec4(vCol * 1.5, smoothstep(0.5, 0.0, d)); }
        `,
      }),
    []
  );
  const fwPoints = useRef();
  useFrame(({ clock, camera }) => {
    lightMat.uniforms.uFlare.value *= 0.96; // the flare from a tap fades
    // the show starts once the night has come (from the Christmas tree onward)
    const near = camera.position.z - (oldMan[2] + 40);
    // fireworks belong to the night: they appear only as the sky darkens
    const dark = THREE.MathUtils.clamp((currentEnv.stars - 0.4) / 0.5, 0, 1);
    const show = THREE.MathUtils.clamp(1 - (near - 20) / 60, 0, 1) * dark;
    fwMat.uniforms.uShow.value = show;
    if (fwPoints.current) fwPoints.current.visible = show > 0.01;
    if (!fire.current) return;
    const t = clock.elapsedTime;
    fire.current.children.forEach((sp, i) => {
      const f = 0.85 + 0.25 * Math.sin(t * (9 + i * 3) + i) + 0.1 * Math.sin(t * 23 + i * 7);
      sp.scale.set(3.6 * f, 5.2 * f, 1);
    });
  });

  return (
    <>
      <Pieces pieces={pieces} />
      <sprite position={star} scale={[3.4, 3.4, 1]}>
        <spriteMaterial map={glowTexture()} color="#ffe6a0" transparent blending={THREE.AdditiveBlending} depthWrite={false} />
      </sprite>
      <points geometry={lightsGeo} material={lightMat} />
      <mesh
        position={[tree[0], tree[1] + 3, tree[2]]}
        onClick={(e) => {
          e.stopPropagation();
          sfx('chime');
          lightMat.uniforms.uFlare.value = 1;
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => (document.body.style.cursor = '')}
      >
        <cylinderGeometry args={[2.2, 2.2, 6, 10]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      <group ref={fire} position={[oldMan[0], oldMan[1] + 1.4, oldMan[2]]}>
        {[0, 1, 2].map((i) => (
          <sprite key={i} position={[(i - 1) * 0.5, i * 0.3, 0]}>
            <spriteMaterial map={glowTexture()} color={['#ff8a3a', '#ffb347', '#ff5a2a'][i]} transparent blending={THREE.AdditiveBlending} depthWrite={false} />
          </sprite>
        ))}
      </group>
      <points ref={fwPoints} geometry={fwGeo} material={fwMat} frustumCulled={false} />
    </>
  );
}

export const CHILDHOOD_SCENES = { preschool: Preschool, stmarys: StMarys, december: December };
export const CHILDHOOD_NAMES = {
  preschool: 'Preschool yard (tricycles, clay, coconut trees)',
  stmarys: 'Walking into St. Mary’s',
  december: 'December: Christmas and New Year’s Eve',
};
/** Scenes with a gate across the road (photos step clear of it). */
export const GATED = ['jaipur', 'stmarys'];
