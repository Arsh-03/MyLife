import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rng } from '../lib/math';
import { NOISE, glowPointsMaterial, pointsGeometry } from '../lib/shaders';
import { glowTexture } from '../lib/textures';
import { ReflectivePool } from './Water';

/*
  A natural waterfall — painted-realistic rather than cel-shaded:
  a lit, displaced rock amphitheatre with moss on the ledges, layered water
  sheets that whiten as they fall, a churning plunge pool, mist and spray.
*/

// ------------------------------------------------------------- tiny noise
const hash = (x, y) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
function vnoise(x, y) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi);
  const b = hash(xi + 1, yi);
  const c = hash(xi, yi + 1);
  const d = hash(xi + 1, yi + 1);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
}
export function fbm(x, y, oct = 5) {
  let s = 0;
  let a = 0.5;
  let f = 1;
  for (let i = 0; i < oct; i++) {
    s += a * vnoise(x * f, y * f);
    f *= 2.03;
    a *= 0.5;
  }
  return s;
}

const ROCK_A = new THREE.Color('#6f665c');
const ROCK_B = new THREE.Color('#9a8f80');
const ROCK_WET = new THREE.Color('#3b3a36');
const MOSS = new THREE.Color('#58743c');
const MOSS_B = new THREE.Color('#7d9a4c');

/** Rock wall curved into an amphitheatre with an alcove where the water falls. */
function cliffGeometry(W, H) {
  const g = new THREE.PlaneGeometry(W, H, 110, 90);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    let d = fbm(x * 0.07, y * 0.07) * 6 + fbm(x * 0.28 + 9, y * 0.28) * 1.6;
    d += Math.sin(y * 0.85 + fbm(x * 0.05, y * 0.05) * 3) * 0.7; // strata ledges
    const alcove = Math.exp(-(x * x) / (2 * 6 * 6)) * 6;
    pos.setZ(i, d - alcove - x * x * 0.014);
  }
  g.computeVertexNormals();
  const nrm = g.attributes.normal;
  const col = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const t = fbm(x * 0.12 + 3, y * 0.4) * 0.5 + 0.5;
    c.copy(ROCK_A).lerp(ROCK_B, t);
    // darker in crevices
    c.multiplyScalar(0.75 + 0.35 * Math.min(1, Math.max(0, (pos.getZ(i) + 6) / 10)));
    // moss where the rock faces the sky
    const up = nrm.getY(i);
    const moss = Math.min(1, Math.max(0, (up - 0.25) * 3)) * (0.6 + 0.4 * fbm(x * 0.3, y * 0.3));
    c.lerp(MOSS.clone().lerp(MOSS_B, t), moss);
    // wet, dark rock beside the water
    const wet = Math.exp(-(x * x) / (2 * 8 * 8));
    c.lerp(ROCK_WET, wet * 0.75);
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/** Rounded, lumpy boulder with mossy tops. */
export function boulderGeometry(seed) {
  let g = new THREE.IcosahedronGeometry(1, 3);
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  g = mergeVertices(g);
  const pos = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const k = 1 + fbm(v.x * 1.4 + seed, v.y * 1.4 + v.z * 0.7, 4) * 0.35;
    v.multiplyScalar(k);
    v.y *= 0.72;
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  const nrm = g.attributes.normal;
  const col = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    c.copy(ROCK_A).lerp(ROCK_B, fbm(pos.getX(i) * 2 + seed, pos.getZ(i) * 2) * 0.5 + 0.5);
    c.lerp(MOSS, Math.min(1, Math.max(0, (nrm.getY(i) - 0.45) * 2.2)));
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

// --------------------------------------------------------------- water
function sheetMaterial({ speed, bright, opacity }) {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      uTime: { value: 0 },
      uSpeed: { value: speed },
      uBright: { value: bright },
      uOpacity: { value: opacity },
      uSun: { value: new THREE.Color('#ffe2b8') },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: true,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      #include <fog_pars_vertex>
      void main(){
        vUv = uv;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime, uSpeed, uBright, uOpacity;
      uniform vec3 uSun;
      varying vec2 vUv;
      #include <fog_pars_fragment>
      ${NOISE}
      void main(){
        float x = vUv.x, y = vUv.y;              // y = 1 at the lip
        float f = uTime * uSpeed;
        // long vertical streaks, falling faster lower down
        float fall = (1.0 - y);
        float n1 = snoise(vec3(x * 16.0, y * 1.4 + f, 0.0));
        float n2 = snoise(vec3(x * 42.0, y * 3.0 + f * 1.7, 4.0));
        float n3 = snoise(vec3(x * 7.0, y * 0.7 + f * 0.6, 9.0));
        float streak = 0.5 + 0.5 * (0.55 * n1 + 0.3 * n2 + 0.15 * n3);
        // glassy green water at the lip, aerating to white as it falls
        float aer = smoothstep(0.0, 0.35, fall);
        vec3 glass = vec3(0.16, 0.33, 0.33);
        vec3 white = vec3(0.93, 0.96, 0.98);
        vec3 col = mix(glass, white, clamp(streak * aer * 1.25 + fall * 0.22, 0.0, 1.0));
        col *= 0.82 + 0.3 * streak;
        col += uSun * pow(streak, 6.0) * 0.25;   // sun glints
        col *= uBright;
        // ragged, wandering edges
        float e = snoise(vec3(x * 2.5, y * 5.0 + f, 2.0)) * 0.1;
        float edge = smoothstep(0.0, 0.16 + e, x) * smoothstep(1.0, 0.84 - e, x);
        float a = edge * mix(0.55, 1.0, streak) * uOpacity;
        a *= smoothstep(0.0, 0.07, y);           // dissolves into the mist at the base
        gl_FragColor = vec4(col, a);
        #include <fog_fragment>
      }
    `,
  });
}

/** A water sheet that leaves the lip, curves outward and drops. */
function sheetGeometry(w, h, throwOut) {
  const g = new THREE.PlaneGeometry(w, h, 24, 48);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const fall = 0.5 - y / h; // 0 at the lip, 1 at the base
    pos.setZ(i, throwOut * Math.sqrt(Math.max(fall, 0)) + Math.sin(pos.getX(i) * 0.6) * 0.15);
  }
  g.computeVertexNormals();
  return g;
}

function riverMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime: { value: 0 } },
    transparent: true,
    depthWrite: false,
    fog: true,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      #include <fog_pars_vertex>
      void main(){
        vUv = uv;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      #include <fog_pars_fragment>
      ${NOISE}
      void main(){
        float n = snoise(vec3(vUv.x * 6.0, vUv.y * 10.0 - uTime * 1.4, 0.0)) * 0.5 + 0.5;
        vec3 col = mix(vec3(0.12, 0.3, 0.3), vec3(0.75, 0.86, 0.85), smoothstep(0.62, 0.9, n) + smoothstep(0.85, 1.0, vUv.y) * 0.4);
        float edge = smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x);
        gl_FragColor = vec4(col, edge * 0.9);
        #include <fog_fragment>
      }
    `,
  });
}

// --------------------------------------------------------------- scene
export function Falls({ position, rotationY = 0, height = 44, seed = 1 }) {
  const W = 70;
  const H = height;
  const cliff = useMemo(() => cliffGeometry(W, H + 9), [H]);
  const cliffMat = useMemo(() => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 }), []);
  const top = useMemo(() => {
    const g = new THREE.PlaneGeometry(W, 60, 60, 40);
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setY(i, fbm(pos.getX(i) * 0.06, pos.getZ(i) * 0.06) * 3);
    g.computeVertexNormals();
    return g;
  }, []);
  const sheets = useMemo(
    () => [
      { g: sheetGeometry(7.5, H, 2.2), m: sheetMaterial({ speed: 0.75, bright: 0.85, opacity: 0.95 }), x: 0, z: -8.6 },
      { g: sheetGeometry(9.5, H, 3.0), m: sheetMaterial({ speed: 1.05, bright: 1.0, opacity: 0.8 }), x: 0.4, z: -8.1 },
      { g: sheetGeometry(14, H * 0.96, 4.2), m: sheetMaterial({ speed: 1.4, bright: 1.05, opacity: 0.28 }), x: -0.3, z: -7.6 },
      // a thinner secondary cascade off to the side
      { g: sheetGeometry(3.2, H * 0.82, 1.4), m: sheetMaterial({ speed: 0.9, bright: 0.95, opacity: 0.85 }), x: 13, z: -8.2, y: -H * 0.09 },
    ],
    [H]
  );
  const river = useMemo(() => riverMaterial(), []);
  const spray = useMemo(() => {
    const r = rng(seed + 7);
    return pointsGeometry(320, () => [(r() - 0.5) * 18, r() * 9, -8 + r() * 10], () => 0.3 + r() * 0.9);
  }, [seed]);
  const sprayMat = useMemo(() => glowPointsMaterial({ color: '#ffffff', opacity: 0.3, drift: 1.4 }), []);
  const mist = useRef([]);
  const mistData = useMemo(() => {
    const r = rng(seed + 11);
    return Array.from({ length: 14 }, () => ({ x: (r() - 0.5) * 20, z: -8 + r() * 10, ph: r() * 10, s: 10 + r() * 12, sp: 0.15 + r() * 0.2 }));
  }, [seed]);
  const boulders = useMemo(() => [0, 1, 2].map((k) => boulderGeometry(seed * 3 + k)), [seed]);
  const rocks = useMemo(() => {
    const r = rng(seed + 21);
    return Array.from({ length: 14 }, (_, i) => {
      const a = (i / 14) * Math.PI * 1.15 - 0.08;
      const rad = 12.5 + r() * 3;
      return { g: boulders[i % 3], pos: [Math.cos(a) * rad, 0.2, 6 + Math.sin(a) * rad * 0.9], s: 1.2 + r() * 2.4, rot: r() * 6 };
    });
  }, [boulders, seed]);
  const rockMat = useMemo(() => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), []);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    sheets.forEach((s) => (s.m.uniforms.uTime.value = t));
    river.uniforms.uTime.value = t;
    mistData.forEach((m, i) => {
      const sp = mist.current[i];
      if (!sp) return;
      const k = (t * m.sp + m.ph) % 1;
      sp.position.set(m.x, 1 + k * 14, m.z);
      sp.scale.setScalar(m.s * (0.6 + k * 0.8));
      sp.material.opacity = 0.13 * Math.sin(k * Math.PI);
    });
  });

  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      {/* rock amphitheatre */}
      <mesh geometry={cliff} material={cliffMat} position={[0, (H + 9) / 2 - 9, -6]} />
      {/* the plateau above, and the river feeding the falls */}
      <mesh geometry={top} position={[0, H - 0.6, -39]}>
        <meshStandardMaterial color="#6f8f4c" roughness={1} />
      </mesh>
      <mesh position={[0, H - 0.2, -33]} rotation={[-Math.PI / 2, 0, 0]} material={river}>
        <planeGeometry args={[8, 50]} />
      </mesh>
      {/* falling water */}
      {sheets.map((s, i) => (
        <mesh key={i} geometry={s.g} material={s.m} position={[s.x, H / 2 + (s.y || 0), s.z]} />
      ))}
      {/* plunge pool */}
      <ReflectivePool radius={14} position={[0, 0.25, 6]} />
      {rocks.map((r, i) => (
        <mesh key={i} geometry={r.g} material={rockMat} position={r.pos} scale={r.s} rotation={[0, r.rot, 0]} />
      ))}
      {/* mist & spray */}
      {mistData.map((m, i) => (
        <sprite key={i} ref={(el) => (mist.current[i] = el)}>
          <spriteMaterial map={glowTexture()} color="#ffffff" transparent depthWrite={false} opacity={0.2} />
        </sprite>
      ))}
      <points geometry={spray} material={sprayMat} />
    </group>
  );
}
