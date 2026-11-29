import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rng } from '../lib/math';
import { shared } from '../store';
import { segZ, pathX, terrainH, frameTs, blocksFrame, TERRAIN_GLSL, terrainUniforms } from './layout';
import { isMobile } from '../lib/device';

/*
  Small living things along the road:
  - wind: cherry petals swirling through the air, autumn leaves skittering across the path in gusts
  - fallen petals and leaves lying on the footpath
  - flower gardens beside the road in some of the open grassland
*/

// ------------------------------------------------------------------ the wind
const BOX = new THREE.Vector3(44, 0, 70); // the volume of air around you that the wind fills

/** Petals or leaves carried by the wind, only within [zFrom, zTo] (world z) of the road. */
export function WindDrift({ kind, zFrom, zTo }) {
  const ref = useRef();
  const leaves = kind === 'autumn';
  const geometry = useMemo(() => {
    const N = Math.round((leaves ? 900 : 1100) * (isMobile ? 0.45 : 1));
    const r = rng(leaves ? 7 : 5);
    const seed = new Float32Array(N * 4);
    for (let i = 0; i < N * 4; i++) seed[i] = r();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
    return g;
  }, [leaves]);
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        fog: true,
        uniforms: {
          ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
          ...terrainUniforms(),
          uTime: shared.uTime,
          uScale: shared.uPointScale,
          uCenter: { value: new THREE.Vector2() },
          uBox: { value: new THREE.Vector2(BOX.x, BOX.z) },
          uRange: { value: new THREE.Vector2(zFrom, zTo) },
          uLeaves: { value: leaves ? 1 : 0 },
        },
        vertexShader: /* glsl */ `
          ${TERRAIN_GLSL}
          attribute vec4 aSeed;
          uniform float uTime, uScale, uLeaves;
          uniform vec2 uCenter, uBox, uRange;
          varying float vA, vSpin, vTone;
          #include <fog_pars_vertex>
          void main(){
            float t = uTime;
            // gusts come and go; each piece rides them a little differently
            float gust = 0.45 + 0.55 * smoothstep(-0.2, 1.0, sin(t * 0.35 + aSeed.z * 1.5) * 0.6 + sin(t * 0.13) * 0.4);
            float speed = mix(1.2, 3.4, aSeed.z) * (uLeaves > 0.5 ? 1.4 : 1.0);
            vec2 travel = vec2(t * speed * gust, t * 0.25 * (aSeed.w - 0.5));
            vec2 base = vec2(aSeed.x, aSeed.y) * uBox;
            vec2 rel = mod(base + travel - uCenter + 0.5 * uBox, uBox) - 0.5 * uBox; // wraps around you
            vec2 p = uCenter + rel;
            float y;
            if (uLeaves > 0.5) {
              // most leaves skitter along the ground in little hops; some are lifted higher
              float lifted = step(0.72, aSeed.w);
              float hop = abs(sin(t * (2.0 + aSeed.z * 2.0) + aSeed.x * 40.0)) * (0.15 + 0.6 * gust);
              y = 0.06 + hop * (1.0 - lifted) + lifted * (1.0 + aSeed.y * 4.0 + sin(t * 0.9 + aSeed.x * 30.0) * 0.8);
            } else {
              // petals drift and swirl, sinking slowly and lifting again on the wind
              y = 0.4 + aSeed.w * 6.5 + sin(t * 0.8 + aSeed.x * 50.0) * 0.9 + sin(t * 2.3 + aSeed.y * 20.0) * 0.25 * gust;
              p.y += sin(t * 0.6 + aSeed.y * 30.0) * 1.2;
            }
            vec3 w = vec3(p.x, terrainH(p.x, p.y) + y, p.y);
            float inRange = smoothstep(uRange.x + 6.0, uRange.x - 10.0, w.z) * smoothstep(uRange.y - 6.0, uRange.y + 10.0, w.z);
            float edge = 1.0 - smoothstep(0.38, 0.5, max(abs(rel.x) / uBox.x, abs(rel.y) / uBox.y));
            vA = inRange * edge;
            vSpin = t * (1.5 + aSeed.z * 4.0) + aSeed.x * 6.28;
            vTone = aSeed.y;
            vec4 mvPosition = viewMatrix * vec4(w, 1.0);
            gl_PointSize = (uLeaves > 0.5 ? 0.42 : 0.3) * (0.7 + aSeed.w * 0.6) * uScale / -mvPosition.z;
            gl_Position = projectionMatrix * mvPosition;
            #include <fog_vertex>
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uLeaves;
          varying float vA, vSpin, vTone;
          #include <fog_pars_fragment>
          void main(){
            if (vA < 0.01) discard;
            // tumble: turn the shape, and flatten it as it spins edge-on
            vec2 c = gl_PointCoord - 0.5;
            float cs = cos(vSpin), sn = sin(vSpin);
            c = vec2(c.x * cs - c.y * sn, c.x * sn + c.y * cs);
            c.x /= max(abs(cos(vSpin * 0.7)), 0.25);
            float shape;
            vec3 col;
            if (uLeaves > 0.5) {
              shape = 1.0 - smoothstep(0.18, 0.24, length(c * vec2(1.0, 1.9)) + abs(c.y) * 0.4); // a pointed leaf
              col = mix(mix(vec3(0.85, 0.42, 0.16), vec3(0.75, 0.22, 0.14), step(0.5, vTone)), vec3(0.92, 0.7, 0.25), step(0.78, vTone));
            } else {
              float notch = smoothstep(0.03, 0.0, abs(c.x)) * step(0.12, c.y);
              shape = (1.0 - smoothstep(0.16, 0.22, length(c * vec2(1.4, 1.0)))) * (1.0 - notch); // a petal with its little notch
              col = mix(vec3(1.0, 0.72, 0.82), vec3(0.98, 0.56, 0.72), vTone);
            }
            if (shape < 0.05) discard;
            gl_FragColor = vec4(col, shape * vA);
            #include <fog_fragment>
          }
        `,
      }),
    [leaves, zFrom, zTo]
  );
  useFrame(({ camera }) => {
    const z = camera.position.z;
    ref.current.visible = z < zFrom + 60 && z > zTo - 40;
    if (ref.current.visible) material.uniforms.uCenter.value.set(camera.position.x, z - 18);
  });
  return <points ref={ref} geometry={geometry} material={material} frustumCulled={false} />;
}

// ------------------------------------------------------------------ litter on the footpath
const coloured = (g, hex) => {
  g = g.index ? g.toNonIndexed() : g;
  if (g.attributes.uv) g.deleteAttribute('uv');
  const c = new THREE.Color(hex);
  const col = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < col.length; i += 3) col.set([c.r, c.g, c.b], i);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
};

/** Fallen petals or leaves lying on the path and its edges. */
export function PathLitter({ s, kind, t0, t1, pathW }) {
  const geometry = useMemo(() => {
    const r = rng(s.year * 13 + (kind === 'autumn' ? 3 : 4));
    const cols = kind === 'autumn' ? ['#c9662f', '#d98a3a', '#b8452c', '#e0b04a', '#8a5a2e'] : ['#f7b3c8', '#f39ab7', '#fbd0dc'];
    const n = Math.round((t1 - t0) * 2600);
    const parts = [];
    for (let i = 0; i < n; i++) {
      const z = segZ(s, t0 + r() * (t1 - t0));
      const x = pathX(z) + (r() - 0.5) * 2 * (pathW + 1.2);
      const size = kind === 'autumn' ? 0.12 + r() * 0.1 : 0.07 + r() * 0.05;
      const g = new THREE.CircleGeometry(size, 5).scale(1, 0.55, 1).rotateZ(r() * 6.28).rotateX(-Math.PI / 2);
      g.translate(x, terrainH(x, z) + 0.035 + r() * 0.01, z);
      parts.push(coloured(g, cols[Math.floor(r() * cols.length)]));
    }
    return mergeGeometries(parts);
  }, [s, kind, t0, t1, pathW]);
  return (
    <mesh geometry={geometry} receiveShadow>
      <meshStandardMaterial vertexColors roughness={0.9} side={THREE.DoubleSide} />
    </mesh>
  );
}

// ------------------------------------------------------------------ gardens
/** Where gardens sit: year → [{ month, side }]. Used here and to keep grass out of the flower beds. */
export const GARDENS = {
  2006: [{ month: 7, side: 1 }],
  2008: [{ month: 4, side: -1 }, { month: 10, side: 1 }],
  2009: [{ month: 2, side: 1 }],
  2011: [{ month: 6, side: -1 }],
  2013: [{ month: 3, side: 1 }, { month: 9, side: -1 }],
  2015: [{ month: 7, side: -1 }],
  2018: [{ month: 2, side: -1 }],
  2022: [{ month: 5, side: -1 }],
  2023: [{ month: 6, side: -1 }],
};
/** A garden's footprint: z range and its distance from the road (for the grass). */
export function gardenArea(s, g) {
  const ts = frameTs(s);
  const dt = ts[1] - ts[0];
  const zc = segZ(s, ts[g.month] + dt * 0.5);
  return { z0: zc + 11, z1: zc - 11, d0: 6.2, d1: 22, side: g.side, zc };
}

const FLOWERS = ['#e84a5f', '#f7b32b', '#ffffff', '#b07cd8', '#f78fb3', '#ff7f50', '#ffd93d', '#6ec1e4'];

/** Flower beds with low hedges, a bench and a path of stepping stones. */
export function Garden({ s, g }) {
  const geometry = useMemo(() => {
    const r = rng(s.year * 29 + g.month);
    const { zc, side } = gardenArea(s, g);
    const parts = [];
    const add = (geo, hex, x, y, z, ry = 0) => parts.push(coloured(geo.rotateY(ry).translate(x, y, z), hex));
    // five beds, the nearest just beyond the photographs, a big one at the back
    const beds = [
      { dz: -6.5, d: 8.2, w: 3.4, h: 6.5 },
      { dz: 0, d: 9.6, w: 4.2, h: 5.2 },
      { dz: 6.2, d: 8.2, w: 3.6, h: 6.5 },
      { dz: -2.5, d: 15.5, w: 5.2, h: 9.5 },
      { dz: 7.5, d: 15, w: 3.4, h: 5.5 },
    ];
    beds.forEach((b, bi) => {
      const z = zc + b.dz;
      const x = pathX(z) + side * b.d;
      if (blocksFrame(x, z, Math.max(b.w, b.h) / 2 + 0.5, -1, 1.5)) return;
      const y = terrainH(x, z);
      // the bed: dark soil, raised a little, edged with pale stones
      add(new THREE.CylinderGeometry(1, 1, 0.3, 20).scale(b.w / 2, 1, b.h / 2), '#4a3626', x, y + 0.1, z);
      for (let k = 0; k < 18; k++) {
        const a = (k / 18) * Math.PI * 2;
        add(new THREE.SphereGeometry(0.16, 6, 4).scale(1, 0.6, 1), '#cfc6b4', x + Math.cos(a) * (b.w / 2 + 0.1), y + 0.12, z + Math.sin(a) * (b.h / 2 + 0.1));
      }
      // flowers: in drifts of a colour, the way gardeners plant them
      const count = Math.round(b.w * b.h * 6.5);
      for (let k = 0; k < count; k++) {
        const a = r() * Math.PI * 2;
        const rr = Math.sqrt(r()) * 0.92;
        const fx = x + Math.cos(a) * rr * (b.w / 2);
        const fz = z + Math.sin(a) * rr * (b.h / 2);
        const hgt = 0.35 + r() * 0.35;
        const col = FLOWERS[(bi * 3 + Math.floor((a / (Math.PI * 2)) * 3 + r() * 0.6)) % FLOWERS.length];
        add(new THREE.CylinderGeometry(0.018, 0.022, hgt, 4), '#4f7d3a', fx, y + 0.25 + hgt / 2, fz);
        add(new THREE.IcosahedronGeometry(0.09 + r() * 0.05, 0), col, fx, y + 0.27 + hgt, fz);
        if (r() > 0.6) add(new THREE.SphereGeometry(0.12, 5, 4).scale(1, 0.5, 1), '#5f9447', fx + 0.08, y + 0.3, fz); // leaves
      }
    });
    // low clipped hedges at the back, a bench facing the road
    for (let k = -1; k <= 1; k++) {
      const z = zc + k * 5.4;
      const x = pathX(z) + side * 21;
      add(new THREE.BoxGeometry(1.1, 0.9, 4.8), '#4c7a40', x, terrainH(x, z) + 0.45, z);
    }
    {
      const z = zc + 2.8;
      const x = pathX(z) + side * 12.4;
      if (!blocksFrame(x, z, 1.4, -1, 1.5)) {
        const y = terrainH(x, z);
        add(new THREE.BoxGeometry(0.5, 0.08, 1.9), '#8a6a48', x, y + 0.5, z);
        add(new THREE.BoxGeometry(0.08, 0.5, 1.9), '#8a6a48', x + side * 0.25, y + 0.78, z);
        for (const dz of [-0.8, 0.8]) add(new THREE.BoxGeometry(0.45, 0.5, 0.08), '#5a4632', x, y + 0.25, z + dz);
      }
    }
    // stepping stones from the road into the garden
    for (let k = 0; k < 5; k++) {
      const z = zc - 1.6 + (k % 2) * 0.5;
      const x = pathX(z) + side * (3.8 + k * 1.1);
      add(new THREE.CylinderGeometry(0.42, 0.45, 0.06, 8), '#bdb5a5', x, terrainH(x, z) + 0.04, z);
    }
    return mergeGeometries(parts);
  }, [s, g]);
  return (
    <mesh geometry={geometry} castShadow receiveShadow>
      <meshStandardMaterial vertexColors roughness={0.85} />
    </mesh>
  );
}

/* ------------------------------------------------------------------ showers from a tapped tree */
const SHOWER_N = 900;
const showers = { list: [], next: 0 };
/** Shake a tree: petals (pink) or leaves (autumn) fall from its crown at `pos` (the tree's foot). */
export function shakeTree(pos, kind, height = 4.5) {
  const r = Math.random;
  for (let i = 0; i < 110; i++) {
    const k = showers.next++ % SHOWER_N;
    const a = r() * Math.PI * 2;
    const d = Math.sqrt(r()) * 2.2;
    showers.list[k] = {
      t0: performance.now() / 1000 + r() * 0.6,
      p: [pos[0] + Math.cos(a) * d, pos[1] + height * (0.7 + r() * 0.5), pos[2] + Math.sin(a) * d],
      v: [(r() - 0.5) * 1.2, -0.6 - r() * 0.8, (r() - 0.5) * 1.2],
      ph: r() * 6.28,
      leaf: kind === 'autumn',
      tone: r(),
    };
  }
}

/** A burst of bubbles where a fish darted away. */
export function bubbleBurst(at) {
  const r = Math.random;
  for (let i = 0; i < 45; i++) {
    const k = showers.next++ % SHOWER_N;
    showers.list[k] = {
      t0: performance.now() / 1000 + r() * 0.35,
      p: [at.x + (r() - 0.5) * 1.6, at.y + (r() - 0.5) * 1.2, at.z + (r() - 0.5) * 1.6],
      v: [(r() - 0.5) * 0.6, 1.0 + r() * 1.4, (r() - 0.5) * 0.6],
      ph: r() * 6.28,
      bubble: true,
      tone: r(),
    };
  }
}

export function Showers() {
  const ref = useRef();
  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SHOWER_N * 3), 3));
    g.setAttribute('aInfo', new THREE.BufferAttribute(new Float32Array(SHOWER_N * 3), 3)); // alpha, leaf, tone
    return g;
  }, []);
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { uScale: shared.uPointScale, uTime: shared.uTime },
        vertexShader: /* glsl */ `
          attribute vec3 aInfo;
          uniform float uScale, uTime;
          varying vec3 vInfo;
          varying float vSpin;
          void main(){
            vInfo = aInfo;
            vSpin = uTime * 3.0 + aInfo.z * 20.0;
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            gl_PointSize = (aInfo.y > 1.5 ? 0.26 + (aInfo.y - 2.0) * 0.4 : aInfo.y > 0.5 ? 0.38 : 0.28) * uScale / -mv.z;
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: /* glsl */ `
          varying vec3 vInfo;
          varying float vSpin;
          void main(){
            if (vInfo.x < 0.01) discard;
            vec2 c = gl_PointCoord - 0.5;
            if (vInfo.y > 1.5) {
              // a bubble: a clear sphere with a bright rim and a glint
              float r = length(c);
              float rim = smoothstep(0.34, 0.45, r) * (1.0 - smoothstep(0.45, 0.5, r));
              float glint = 1.0 - smoothstep(0.0, 0.09, length(c - vec2(-0.15, -0.15)));
              float a = (rim * 0.85 + glint + 0.08 * step(r, 0.45)) * vInfo.x;
              if (a < 0.02) discard;
              gl_FragColor = vec4(vec3(0.85, 0.97, 1.0), a);
              return;
            }
            float cs = cos(vSpin), sn = sin(vSpin);
            c = vec2(c.x * cs - c.y * sn, c.x * sn + c.y * cs);
            c.x /= max(abs(cos(vSpin * 0.7)), 0.3);
            float shape = 1.0 - smoothstep(0.15, 0.21, length(c * vec2(1.3, 1.0)));
            if (shape < 0.05) discard;
            vec3 col = vInfo.y > 0.5
              ? mix(vec3(0.85, 0.42, 0.16), vec3(0.92, 0.7, 0.25), vInfo.z)
              : mix(vec3(1.0, 0.72, 0.82), vec3(0.98, 0.52, 0.7), vInfo.z);
            gl_FragColor = vec4(col, shape * vInfo.x);
          }
        `,
      }),
    []
  );
  useFrame(() => {
    const now = performance.now() / 1000;
    const pos = geometry.attributes.position;
    const info = geometry.attributes.aInfo;
    let any = false;
    for (let k = 0; k < SHOWER_N; k++) {
      const p = showers.list[k];
      const age = p ? now - p.t0 : -1;
      if (!p || age < 0 || age > (p.bubble ? 2.6 : 6)) {
        info.setX(k, 0);
        continue;
      }
      any = true;
      // falling slowly, fluttering side to side
      if (p.bubble) {
        // rising and wobbling, growing a little, gone at the top
        pos.setXYZ(k, p.p[0] + p.v[0] * age + Math.sin(age * 9 + p.ph) * 0.12, p.p[1] + p.v[1] * age, p.p[2] + p.v[2] * age + Math.cos(age * 8 + p.ph) * 0.12);
        info.setXYZ(k, Math.min(1, age * 6) * (1 - Math.max(0, (age - 1.8) / 0.8)), 2 + p.tone * 0.9, p.tone);
        continue;
      }
      const sway = Math.sin(age * 2.6 + p.ph) * 0.6;
      pos.setXYZ(k, p.p[0] + p.v[0] * age + sway, Math.max(p.p[1] + p.v[1] * age, p.p[1] - 12), p.p[2] + p.v[2] * age + Math.cos(age * 2.1 + p.ph) * 0.4);
      info.setXYZ(k, Math.min(1, age * 4) * (1 - Math.max(0, (age - 4.5) / 1.5)), p.leaf ? 1 : 0, p.tone);
    }
    pos.needsUpdate = true;
    info.needsUpdate = true;
    ref.current.visible = any;
  });
  return <points ref={ref} geometry={geometry} material={material} frustumCulled={false} />;
}
