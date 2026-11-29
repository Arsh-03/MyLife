import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rng } from '../lib/math';
import { segZ, pathX, terrainH, frameTs, blocksFrame } from './layout';
import { sfx } from '../lib/audio';

/*
  The things that filled the school years, placed beside a month's photo:
  football from seventh standard on, puzzle cubes against the timer, the
  drawing competition before passing out, and the chess fever of PU college.
  Original, generic shapes only (no game or brand art).
*/

const at = (s, v, dm = 0) => {
  const ts = frameTs(s);
  const m = Math.min(Math.max(v.month, 0), ts.length - 1);
  return segZ(s, ts[m] + (ts[1] - ts[0]) * dm);
};
function kit() {
  const parts = {};
  const add = (color, g, x, y, z, ry = 0, rx = 0, rz = 0) => {
    if (g.index) g = g.toNonIndexed();
    if (g.attributes.uv) g.deleteAttribute('uv');
    g.rotateX(rx).rotateZ(rz).rotateY(ry).translate(x, y, z);
    (parts[color] = parts[color] || []).push(g);
  };
  return { add, build: () => Object.entries(parts).map(([color, gs]) => ({ color, geometry: mergeGeometries(gs) })) };
}
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (a, b, h, n = 12) => new THREE.CylinderGeometry(a, b, h, n);
function Pieces({ pieces, rough = 0.85 }) {
  return pieces.map(({ color, geometry }) => (
    <mesh key={color} geometry={geometry} castShadow receiveShadow>
      <meshStandardMaterial color={color} roughness={rough} />
    </mesh>
  ));
}
const canvasTex = (w, h, draw) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
};
/** Flat ground for a pitch or a board, even where the land beside the road rolls. */
const levelAt = (pts) => pts.reduce((a, [x, z]) => a + terrainH(x, z), 0) / pts.length; // sits into the land, not on a slab

// ------------------------------------------------------------------ football
let ballTex = null;
const footballTexture = () =>
  ballTex ||
  (ballTex = canvasTex(256, 128, (g, w, h) => {
    g.fillStyle = '#f5f5f2';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#1d1d1f';
    for (let y = 0; y < 3; y++)
      for (let x = 0; x < 6; x++) {
        const cx = x * 44 + (y % 2) * 22 + 10;
        const cy = 20 + y * 44;
        g.beginPath();
        for (let k = 0; k < 5; k++) {
          const a = (k / 5) * Math.PI * 2 - Math.PI / 2;
          g.lineTo(cx + Math.cos(a) * 11, cy + Math.sin(a) * 11);
        }
        g.fill();
      }
  }));

let pitchTex = null;
/** Mown stripes and white markings for a 26 × 42 pitch. */
const pitchTexture = () =>
  pitchTex ||
  (pitchTex = canvasTex(520, 840, (g, w, h) => {
    for (let k = 0; k < 12; k++) {
      g.fillStyle = k % 2 ? '#6a9a4c' : '#5f8f45';
      g.fillRect(0, (k * h) / 12, w, h / 12 + 1);
    }
    g.strokeStyle = 'rgba(245,245,238,0.92)';
    g.lineWidth = 5;
    const m = 20;
    g.strokeRect(m, m, w - 2 * m, h - 2 * m);
    g.beginPath();
    g.moveTo(m, h / 2);
    g.lineTo(w - m, h / 2);
    g.stroke();
    g.beginPath();
    g.arc(w / 2, h / 2, 80, 0, Math.PI * 2);
    g.stroke();
    g.strokeRect(w / 2 - 100, m, 200, 120);
    g.strokeRect(w / 2 - 100, h - m - 120, 200, 120);
    g.strokeRect(w / 2 - 45, m, 90, 45);
    g.strokeRect(w / 2 - 45, h - m - 45, 90, 45);
  }));

const hand = {
  onPointerOver: (e) => {
    e.stopPropagation();
    document.body.style.cursor = 'pointer';
  },
  onPointerOut: () => (document.body.style.cursor = ''),
};

function Football({ s, v }) {
  const ball = useRef();
  const kicked = useRef(-99);
  const { pieces, lines, centre, ballBase, yAt } = useMemo(() => {
    const { add, build } = kit();
    const zc = at(s, v, 0.3);
    const side = 1;
    const L = 40; // along the road
    const W = 24;
    const cx = pathX(zc) + side * (12 + W / 2);
    const yAt = (x, z) => terrainH(x, z) + 0.06;
    const y = yAt(cx, zc);
    const white = [];
    const line = () => {}; // the markings are painted onto the turf (see pitchTexture)
    for (const e of [-1, 1]) {
      line(10, 0.16, cx, zc + e * (L / 2 - 6));
      line(0.16, 6, cx - 5, zc + e * (L / 2 - 3));
      line(0.16, 6, cx + 5, zc + e * (L / 2 - 3));
      // goals: posts, crossbar and a hint of net
      const gz = zc + e * (L / 2);
      const gy = yAt(cx, gz);
      add('#f4f4f0', cyl(0.1, 0.1, 2.4, 8), cx - 3.6, gy + 1.2, gz);
      add('#f4f4f0', cyl(0.1, 0.1, 2.4, 8), cx + 3.6, gy + 1.2, gz);
      add('#f4f4f0', cyl(0.1, 0.1, 7.3, 8), cx, gy + 2.4, gz, 0, 0, Math.PI / 2);
      for (let k = 0; k <= 8; k++) add('#d9d9d4', box(0.03, 2.4, 0.03), cx - 3.6 + k * 0.9, gy + 1.2, gz + e * 1.4);
      for (let k = 0; k <= 4; k++) add('#d9d9d4', box(7.2, 0.03, 0.03), cx, gy + k * 0.6, gz + e * 1.4);
      // corner flags
      for (const fx of [-1, 1]) {
        const fy = yAt(cx + fx * W / 2, gz);
        add('#e8e2d0', cyl(0.04, 0.04, 1.5, 5), cx + fx * W / 2, fy + 0.75, gz);
        add('#e0573f', box(0.03, 0.4, 0.55), cx + fx * W / 2, fy + 1.3, gz - e * 0.28);
      }
    }
    // school bags dropped as goalposts at the near end, the way we always played
    ['#3e6aa8', '#d9534f'].forEach((c, k) => add(c, box(0.6, 0.45, 0.35), pathX(zc + 8) + side * (6.5 + k * 2.6), terrainH(pathX(zc + 8) + side * 6.5, zc + 8) + 0.22, zc + 8, 0.3 * k));
    // the turf: a grid draped over the land, so it lies on the ground like real grass
    const turf = new THREE.PlaneGeometry(W + 2, L + 2, 24, 40);
    turf.rotateX(-Math.PI / 2);
    const tp = turf.attributes.position;
    for (let i = 0; i < tp.count; i++) {
      const x = cx + tp.getX(i);
      const z = zc + tp.getZ(i);
      tp.setXYZ(i, x, yAt(x, z), z);
    }
    turf.computeVertexNormals();
    return { pieces: build(), lines: turf, centre: [cx, y, zc], ballBase: y, yAt };
  }, [s, v]);

  const clockRef = useRef(0);
  useFrame(({ clock }) => {
    clockRef.current = clock.elapsedTime;
    if (!ball.current) return;
    // a ball rolling between the boxes, bouncing now and then
    const t = clock.elapsedTime * 0.45;
    const k = Math.sin(t);
    const bx = centre[0] + Math.sin(t * 0.7) * 6;
    const bz = centre[2] + k * 14;
    // a kick sends it high, and it comes down bouncing
    const since = clock.elapsedTime - kicked.current;
    const lift = since < 1.6 ? Math.sin((since / 1.6) * Math.PI) * 7 : since < 2.4 ? Math.abs(Math.sin(((since - 1.6) / 0.8) * Math.PI)) * 1.2 : 0;
    ball.current.position.set(bx, yAt(bx, bz) + 0.35 + Math.abs(Math.sin(t * 3.1)) * 1.4 + lift, bz);
    ball.current.rotation.x = clock.elapsedTime * 3;
    ball.current.rotation.z = clock.elapsedTime * 1.3;
  });
  return (
    <>
      <Pieces pieces={pieces} />
      <mesh geometry={lines} receiveShadow>
        <meshStandardMaterial map={pitchTexture()} roughness={0.95} />
      </mesh>
      <mesh
        ref={ball}
        castShadow
        {...hand}
        onClick={(e) => {
          e.stopPropagation();
          kicked.current = clockRef.current;
          sfx('kick');
        }}
      >
        <sphereGeometry args={[0.35, 24, 16]} />
        <meshStandardMaterial map={footballTexture()} roughness={0.6} />
      </mesh>
    </>
  );
}

// ------------------------------------------------------------------ puzzle cubes
const FACE = { px: '#d63a2f', nx: '#f28c28', py: '#f5f5f0', ny: '#f2d230', pz: '#2f9e4f', nz: '#2c5fb8' };
/** A 3×3 puzzle cube as one coloured geometry. `layer` picks only the cubies of one row (y index) or all but it. */
function cubeGeometry(size, pick = () => true) {
  const parts = [];
  const c = new THREE.Color();
  const s = size / 3;
  for (let x = -1; x <= 1; x++)
    for (let y = -1; y <= 1; y++)
      for (let z = -1; z <= 1; z++) {
        if (!pick(x, y, z)) continue;
        const g = new THREE.BoxGeometry(s * 0.94, s * 0.94, s * 0.94).toNonIndexed();
        g.deleteAttribute('uv');
        const n = g.attributes.normal;
        const col = new Float32Array(n.count * 3);
        for (let i = 0; i < n.count; i++) {
          const nx = n.getX(i);
          const ny = n.getY(i);
          const nz = n.getZ(i);
          let hex = '#151515'; // the plastic between the stickers
          if (nx > 0.5 && x === 1) hex = FACE.px;
          else if (nx < -0.5 && x === -1) hex = FACE.nx;
          else if (ny > 0.5 && y === 1) hex = FACE.py;
          else if (ny < -0.5 && y === -1) hex = FACE.ny;
          else if (nz > 0.5 && z === 1) hex = FACE.pz;
          else if (nz < -0.5 && z === -1) hex = FACE.nz;
          c.set(hex);
          col.set([c.r, c.g, c.b], i * 3);
        }
        g.setAttribute('color', new THREE.BufferAttribute(col, 3));
        g.translate(x * s, y * s, z * s);
        parts.push(g);
      }
  return mergeGeometries(parts);
}

function Cubes({ s, v }) {
  const turning = useRef([]);
  const spinning = useRef([]);
  const extra = useRef([]); // quarter-turns added by taps
  const { cubes, desks, timerPos } = useMemo(() => {
    const r = rng(s.year * 11 + 3);
    const list = [];
    for (let k = 0; k < 6; k++) {
      const z = at(s, v, -0.6 + k * 0.35);
      const side = k % 2 ? 1 : -1;
      const x = pathX(z) + side * (6.5 + r() * 3);
      if (blocksFrame(x, z, 1.2, -2, 6)) continue;
      list.push({ pos: [x, terrainH(x, z) + 2.4 + r() * 2.2, z], size: 1 + r() * 0.5, ph: r() * 6, tilt: [r() * 0.6, r() * 6, r() * 0.4] });
    }
    // a desk with a cube and the speed timer
    const { add, build } = kit();
    const z = at(s, v, 0.55);
    const x = pathX(z) - 6;
    const y = terrainH(x, z);
    let timer = null;
    if (!blocksFrame(x, z, 1.6)) {
      add('#8a6a48', box(2.4, 0.1, 1.2), x, y + 0.85, z);
      for (const [px, pz] of [[-1.1, -0.5], [1.1, -0.5], [-1.1, 0.5], [1.1, 0.5]]) add('#6f5338', box(0.08, 0.85, 0.08), x + px, y + 0.42, z + pz);
      add('#1e1e24', box(1.2, 0.08, 0.5), x + 0.3, y + 0.94, z);
      timer = [x + 0.3, y + 1.0, z + 0.06];
    }
    return { cubes: list, desks: build(), timerPos: timer };
  }, [s, v]);
  const restGeo = useMemo(() => cubeGeometry(1, (x, y) => y < 1), []);
  const topGeo = useMemo(() => cubeGeometry(1, (x, y) => y === 1), []);
  const timerTex = useMemo(
    () =>
      canvasTex(256, 96, (g, w, h) => {
        g.fillStyle = '#0d0f12';
        g.fillRect(0, 0, w, h);
        g.fillStyle = '#7dffb0';
        g.font = '700 58px monospace';
        g.textAlign = 'center';
        g.fillText('12.84', w / 2, 68);
      }),
    []
  );
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    cubes.forEach((c, i) => {
      const top = turning.current[i];
      const all = spinning.current[i];
      if (all) {
        all.position.y = c.pos[1] + Math.sin(t * 0.8 + c.ph) * 0.25;
        all.rotation.y = c.tilt[1] + t * 0.25;
      }
      // the top layer turns a quarter at a time, as if someone is solving it
      if (top) {
        const k = (t * 0.7 + c.ph) % 2;
        const q = Math.floor((t * 0.7 + c.ph) / 2);
        const e = k < 1 ? k * k * (3 - 2 * k) : 1;
        const want = extra.current[i] || 0;
        top.userData.x = THREE.MathUtils.damp(top.userData.x || 0, want, 9, 1 / 60);
        top.rotation.y = (q + e + top.userData.x) * (Math.PI / 2);
      }
    });
  });
  return (
    <>
      {cubes.map((c, i) => (
        <group
          key={i}
          ref={(el) => (spinning.current[i] = el)}
          position={c.pos}
          rotation={[c.tilt[0], c.tilt[1], c.tilt[2]]}
          scale={c.size}
          {...hand}
          onClick={(e) => {
            e.stopPropagation();
            extra.current[i] = (extra.current[i] || 0) + 2;
            sfx('click');
          }}
        >
          <mesh geometry={restGeo} castShadow>
            <meshStandardMaterial vertexColors roughness={0.35} />
          </mesh>
          <mesh ref={(el) => (turning.current[i] = el)} geometry={topGeo} castShadow>
            <meshStandardMaterial vertexColors roughness={0.35} />
          </mesh>
        </group>
      ))}
      <Pieces pieces={desks} />
      {timerPos && (
        <mesh position={timerPos} rotation={[-Math.PI / 2 + 0.25, 0, 0]}>
          <planeGeometry args={[0.9, 0.34]} />
          <meshBasicMaterial map={timerTex} toneMapped={false} />
        </mesh>
      )}
    </>
  );
}

// ------------------------------------------------------------------ drawing competition
/** A pencil sketch on paper: wobbly, sincere, a little wrong in places. */
function sketchTexture(kind, seed) {
  const r = rng(seed);
  return canvasTex(256, 320, (g, w, h) => {
    g.fillStyle = '#f7f3ea';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(40,40,48,0.85)';
    g.lineCap = 'round';
    const wob = (pts, width = 2) => {
      g.lineWidth = width;
      g.beginPath();
      pts.forEach(([x, y], i) => (i ? g.lineTo(x + (r() - 0.5) * 3, y + (r() - 0.5) * 3) : g.moveTo(x, y)));
      g.stroke();
    };
    if (kind === 0) {
      // a house under the sun, with a slightly crooked roof
      wob([[60, 200], [60, 130], [190, 130], [190, 200], [60, 200]]);
      wob([[50, 132], [128, 70], [200, 135]]);
      wob([[110, 200], [110, 160], [140, 160], [140, 200]]);
      g.beginPath();
      g.arc(210, 50, 20, 0, Math.PI * 2);
      g.stroke();
      for (let k = 0; k < 8; k++) wob([[210 + Math.cos(k) * 26, 50 + Math.sin(k) * 26], [210 + Math.cos(k) * 38, 50 + Math.sin(k) * 38]], 1.5);
      wob([[0, 230], [80, 220], [160, 232], [256, 222]]);
    } else if (kind === 1) {
      // a tree and some birds, carefully shaded
      wob([[120, 260], [122, 170], [128, 170], [132, 260]], 3);
      for (let k = 0; k < 40; k++) {
        const a = r() * Math.PI * 2;
        const d = r() * 60;
        g.lineWidth = 1;
        g.beginPath();
        g.arc(126 + Math.cos(a) * d, 130 + Math.sin(a) * d * 0.8, 6 + r() * 8, 0, Math.PI * 2);
        g.stroke();
      }
      for (let k = 0; k < 3; k++) wob([[40 + k * 30, 50 + k * 10], [48 + k * 30, 44 + k * 10], [56 + k * 30, 50 + k * 10]], 1.5);
    } else {
      // mountains, a river, and a sun that came out a bit too big
      wob([[0, 200], [60, 110], [110, 170], [170, 80], [256, 190]]);
      wob([[100, 320], [120, 250], [150, 210], [170, 180]], 2.5);
      wob([[150, 320], [160, 250], [180, 210], [176, 180]], 2.5);
      g.beginPath();
      g.arc(128, 70, 44, 0, Math.PI * 2);
      g.stroke();
    }
    g.fillStyle = 'rgba(40,40,48,0.6)';
    g.font = 'italic 16px serif';
    g.fillText(['entry no. 12', 'entry no. 27', 'entry no. 31'][kind], 150, 305);
  });
}

function Drawing({ s, v }) {
  const { pieces, canvases } = useMemo(() => {
    const { add, build } = kit();
    const list = [];
    for (let k = 0; k < 5; k++) {
      const z = at(s, v, -0.5 + k * 0.32);
      const side = k % 2 ? 1 : -1;
      const x = pathX(z) + side * 6.8;
      if (blocksFrame(x, z, 1.4, -1, 4)) continue;
      const y = terrainH(x, z);
      const ry = side > 0 ? -Math.PI / 2 + 0.5 : Math.PI / 2 - 0.5;
      // an easel: three legs, a ledge
      const fx = Math.sin(ry);
      const fz = Math.cos(ry);
      add('#8a6a48', box(0.08, 2.6, 0.08), x - fz * 0.55, y + 1.25, z + fx * 0.55, ry, -0.12);
      add('#8a6a48', box(0.08, 2.6, 0.08), x + fz * 0.55, y + 1.25, z - fx * 0.55, ry, -0.12);
      add('#8a6a48', box(0.08, 2.6, 0.08), x - fx * 0.5, y + 1.2, z - fz * 0.5, ry, 0.35);
      add('#8a6a48', box(1.4, 0.08, 0.18), x + fx * 0.12, y + 1.0, z + fz * 0.12, ry);
      // a box of colour pencils at its feet
      add('#d9534f', box(0.5, 0.06, 0.25), x + fx * 0.6, y + 0.04, z + fz * 0.6, ry);
      list.push({ pos: [x + fx * 0.16, y + 1.75, z + fz * 0.16], ry, tex: sketchTexture(k % 3, s.year * 7 + k) });
    }
    // the competition banner between two poles, across from the photos
    const zb = at(s, v, -0.9);
    const bx = pathX(zb) + 9;
    const by = terrainH(bx, zb);
    add('#cfcfcf', cyl(0.06, 0.06, 4.4, 6), bx, by + 2.2, zb - 3);
    add('#cfcfcf', cyl(0.06, 0.06, 4.4, 6), bx, by + 2.2, zb + 3);
    return { pieces: build(), canvases: list, banner: [bx, by + 3.6, zb] };
  }, [s, v]);
  const banner = useMemo(() => {
    const zb = at(s, v, -0.9);
    const bx = pathX(zb) + 9;
    return [bx, terrainH(bx, zb) + 3.6, zb];
  }, [s, v]);
  const bannerTex = useMemo(
    () =>
      canvasTex(768, 160, (g, w, h) => {
        g.fillStyle = '#f2e6c8';
        g.fillRect(0, 0, w, h);
        g.fillStyle = '#7a2f5a';
        g.font = '600 64px "Cormorant Garamond", serif';
        g.textAlign = 'center';
        g.fillText('Drawing Competition', w / 2, 92);
        g.font = '500 24px "JetBrains Mono", monospace';
        g.fillText('ALL STANDARDS · BRING YOUR OWN PENCILS', w / 2, 136);
      }),
    []
  );
  return (
    <>
      <Pieces pieces={pieces} />
      {canvases.map((c, i) => (
        <mesh key={i} position={c.pos} rotation={[-0.12, c.ry, 0]}>
          <planeGeometry args={[1.25, 1.55]} />
          <meshStandardMaterial map={c.tex} roughness={0.95} side={THREE.DoubleSide} />
        </mesh>
      ))}
      <mesh position={banner} rotation={[0, -Math.PI / 2, 0]}>
        <planeGeometry args={[6, 1.25]} />
        <meshStandardMaterial map={bannerTex} roughness={0.9} side={THREE.DoubleSide} />
      </mesh>
    </>
  );
}

// ------------------------------------------------------------------ chess
/** Turned chess pieces from simple profiles. */
function pieceGeometry(type) {
  const prof = {
    pawn: [[0, 0], [0.42, 0], [0.42, 0.1], [0.3, 0.18], [0.16, 0.55], [0.12, 0.7], [0.24, 0.74], [0.12, 0.8], [0.2, 0.92], [0.2, 1.06], [0.1, 1.16], [0, 1.18]],
    rook: [[0, 0], [0.46, 0], [0.46, 0.12], [0.32, 0.22], [0.26, 0.9], [0.36, 0.96], [0.36, 1.25], [0.2, 1.25], [0.2, 1.15], [0, 1.15]],
    bishop: [[0, 0], [0.44, 0], [0.44, 0.12], [0.3, 0.22], [0.15, 0.9], [0.28, 0.98], [0.14, 1.04], [0.24, 1.3], [0.12, 1.55], [0.06, 1.62], [0, 1.66]],
    queen: [[0, 0], [0.48, 0], [0.48, 0.12], [0.32, 0.24], [0.17, 1.1], [0.32, 1.18], [0.18, 1.26], [0.34, 1.6], [0.2, 1.66], [0.1, 1.78], [0, 1.8]],
    king: [[0, 0], [0.5, 0], [0.5, 0.12], [0.33, 0.24], [0.18, 1.2], [0.34, 1.28], [0.2, 1.36], [0.3, 1.7], [0.08, 1.74], [0, 1.74]],
  }[type];
  const g = new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x, y)), 18);
  if (type === 'king') {
    const a = new THREE.BoxGeometry(0.08, 0.36, 0.08).translate(0, 1.92, 0);
    const b = new THREE.BoxGeometry(0.26, 0.08, 0.08).translate(0, 1.96, 0);
    return mergeGeometries([g.toNonIndexed(), a.toNonIndexed(), b.toNonIndexed()].map((q) => (q.deleteAttribute('uv'), q)));
  }
  return g;
}
function knightGeometry() {
  const base = new THREE.LatheGeometry([[0, 0], [0.46, 0], [0.46, 0.12], [0.3, 0.22], [0.3, 0.4], [0, 0.4]].map(([x, y]) => new THREE.Vector2(x, y)), 18).toNonIndexed();
  const sh = new THREE.Shape();
  sh.moveTo(-0.25, 0.38);
  sh.lineTo(0.28, 0.38);
  sh.bezierCurveTo(0.3, 0.8, 0.12, 1.0, 0.22, 1.25);
  sh.lineTo(0.02, 1.42);
  sh.bezierCurveTo(-0.2, 1.38, -0.38, 1.2, -0.42, 1.0);
  sh.lineTo(-0.2, 0.92);
  sh.bezierCurveTo(-0.12, 0.8, -0.3, 0.62, -0.25, 0.38);
  const head = new THREE.ExtrudeGeometry(sh, { depth: 0.26, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 2 }).translate(0, 0, -0.13).toNonIndexed();
  [base, head].forEach((q) => q.deleteAttribute('uv'));
  return mergeGeometries([base, head]);
}

function Chess({ s, v }) {
  const knight = useRef();
  const { board, pieces, knightPath } = useMemo(() => {
    const { add, build } = kit();
    const zc = at(s, v, 0.2);
    const side = -1;
    const T = 1.5; // square size
    const cx = pathX(zc) + side * (8 + 4 * T);
    const y = levelAt([[cx - 4 * T, zc - 4 * T], [cx + 4 * T, zc - 4 * T], [cx - 4 * T, zc + 4 * T], [cx + 4 * T, zc + 4 * T]]) + 0.05;
    add('#5b3d27', box(8 * T + 0.6, 2.4, 8 * T + 0.6), cx, y - 1.22, zc);
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) add((i + j) % 2 ? '#e8dcc0' : '#6b4a33', box(T, 0.06, T), cx + (i - 3.5) * T, y, zc + (j - 3.5) * T);
    const sq = (file, rank) => [cx + (file - 3.5) * T, y + 0.03, zc + (3.5 - rank) * T];
    // a game in the middlegame, as if someone just left for class
    const W = '#f1e8d6';
    const B = '#2a2420';
    const place = [
      ['king', W, 6, 0], ['rook', W, 5, 0], ['pawn', W, 5, 1], ['pawn', W, 6, 1], ['pawn', W, 7, 2], ['queen', W, 3, 2], ['bishop', W, 2, 3], ['pawn', W, 4, 3], ['pawn', W, 0, 1], ['rook', W, 0, 0],
      ['king', B, 6, 7], ['rook', B, 5, 7], ['pawn', B, 5, 6], ['pawn', B, 6, 6], ['pawn', B, 7, 5], ['queen', B, 3, 6], ['bishop', B, 2, 6], ['pawn', B, 4, 4], ['pawn', B, 0, 6], ['rook', B, 0, 7], ['knight', B, 5, 5],
    ];
    const geos = {};
    const scale = 1.45;
    place.forEach(([type, col, f, r]) => {
      const [x, yy, z] = sq(f, r);
      const g = (type === 'knight' ? knightGeometry() : pieceGeometry(type)).clone().scale(scale, scale, scale);
      add(col, g, x, yy, z, col === B && type === 'knight' ? Math.PI / 2 : 0);
    });
    // the white knight hopping between two squares
    return { board: build(), pieces: geos, knightPath: [sq(1, 0), sq(2, 2), sq(4, 3)] };
  }, [s, v]);
  const knightGeo = useMemo(() => knightGeometry().scale(1.45, 1.45, 1.45), []);
  useFrame(({ clock }) => {
    if (!knight.current) return;
    // jump, pause, jump back
    const t = clock.elapsedTime * 0.5;
    const k = t % 2;
    const leg = Math.floor(t / 2) % 2;
    const [a, b] = leg ? [knightPath[1], knightPath[0]] : [knightPath[0], knightPath[1]];
    const e = Math.min(k, 1);
    const ee = e * e * (3 - 2 * e);
    knight.current.position.set(a[0] + (b[0] - a[0]) * ee, a[1] + Math.sin(e * Math.PI) * 1.6, a[2] + (b[2] - a[2]) * ee);
    knight.current.rotation.y = Math.atan2(b[0] - a[0], b[2] - a[2]) - Math.PI / 2;
  });
  return (
    <>
      <Pieces pieces={board} rough={0.6} />
      <mesh ref={knight} geometry={knightGeo} castShadow>
        <meshStandardMaterial color="#f1e8d6" roughness={0.6} />
      </mesh>
    </>
  );
}

export const HOBBY_SCENES = { football: Football, cubes: Cubes, drawing: Drawing, chess: Chess };
export const HOBBY_NAMES = {
  football: 'Football pitch',
  cubes: 'Puzzle cubes and a speed timer',
  drawing: 'Drawing competition',
  chess: 'Chess fever (giant board)',
};
