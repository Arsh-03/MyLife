import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { scroll, shared } from '../store';
import { rng } from '../lib/math';
import { SEGMENTS, TERRAIN_GLSL, terrainUniforms } from './layout';
import { currentEnv } from './Atmosphere';
import { isMobile } from '../lib/device';
import { visitRange } from './Visits';
import { GARDENS, gardenArea } from './Nature';
import { PONDS, SHORES, RIVERS, ROAD, pathX as px } from './layout';

// places without grass: visited streets (both sides of the road) and garden beds (one side)
const CLEAR = [
  [ROAD.z1 - 4, -1e6, -2000, 2000], // the lantern lake: water from the dock onward
  ...SEGMENTS.flatMap((s) => (s.visits || []).map((v) => [...visitRange(s, v), -28, 28])),
  ...SEGMENTS.flatMap((s) =>
    (GARDENS[s.year] || []).map((g) => {
      const a = gardenArea(s, g);
      return [a.z0, a.z1, a.side > 0 ? a.d0 : -a.d1, a.side > 0 ? a.d1 : -a.d0];
    })
  ),
  // no grass in the water
  ...PONDS.map((p) => {
    const dx = p.x - px(p.z);
    return [p.z + p.r * 1.25, p.z - p.r * 1.25, dx - p.r * 1.25, dx + p.r * 1.25];
  }),
  ...SHORES.map((sh) => [sh.z0 + 20, sh.z1 - 20, sh.side > 0 ? sh.from - 3 : -400, sh.side > 0 ? 400 : -(sh.from - 3)]),
  ...RIVERS.map((rv) => [rv.z0 + 20, rv.z1 - 20, rv.side * rv.c - rv.w * 1.4, rv.side * rv.c + rv.w * 1.4]),
].slice(0, 40);
while (CLEAR.length < 40) CLEAR.push([1e6, 1e6, 0, 0]);

/*
  Wind-blown grass, shader-pack style. One instanced mesh of thin blades in a
  patch that travels with the camera; each blade finds its place on the
  terrain in the vertex shader, so there is no per-frame CPU work at all.
  How much grass each year has depends on where the year happens.
*/
const DENSITY = {
  home: 1, toys: 0.9, preschool: 0.85, park: 1, school: 0.8, computer: 0.85, monsoon: 1, waterfall: 0.9, summit: 1,
  dusk: 0.75, room: 0.5, lanterns: 0.6, farewell: 0.95, campus: 0.7,
};
const AMOUNT = SEGMENTS.map((s) => s.b.grass ?? DENSITY[s.biome] ?? 0);
const BLADES = 22000;
const PATCH = 40;

export function Grass({ lowFx = false }) {
  const mesh = useRef();
  const geometry = useMemo(() => {
    // one tapered blade: three segments
    const pos = [];
    [0, 0.34, 0.68].forEach((y) => pos.push(-0.5, y, 0, 0.5, y, 0));
    pos.push(0, 1, 0);
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex([0, 1, 2, 2, 1, 3, 2, 3, 4, 4, 3, 5, 4, 5, 6]);
    const r = rng(77);
    const off = new Float32Array(BLADES * 2);
    const rnd = new Float32Array(BLADES);
    for (let i = 0; i < BLADES; i++) {
      off[i * 2] = r() * PATCH;
      off[i * 2 + 1] = r() * PATCH;
      rnd[i] = r();
    }
    g.setAttribute('aOffset', new THREE.InstancedBufferAttribute(off, 2));
    g.setAttribute('aRand', new THREE.InstancedBufferAttribute(rnd, 1));
    g.instanceCount = BLADES;
    return g;
  }, []);

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        fog: true,
        uniforms: {
          ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
          ...terrainUniforms(),
          uGrass: { value: AMOUNT },
          uClear: { value: CLEAR.map(([a, b, c, d]) => new THREE.Vector4(a, b, c, d)) },
          uTime: shared.uTime,
          uCenter: { value: new THREE.Vector2() },
          uPatch: { value: PATCH },
          uTint: { value: new THREE.Color(1, 1, 1) },
          uSunCol: { value: new THREE.Color(1, 0.9, 0.7) },
        },
        vertexShader: /* glsl */ `
          ${TERRAIN_GLSL}
          attribute vec2 aOffset;
          attribute float aRand;
          uniform float uTime, uPatch;
          uniform vec2 uCenter;
          uniform float uGrass[N_YEARS];
          uniform vec4 uClear[40];
          varying float vH;
          varying vec3 vCol;
          #include <fog_pars_vertex>
          float yearGrass(float z){ int i = segIndex(z); int j = min(i + 1, N_YEARS - 1); return mix(uGrass[i], uGrass[j], segBlend(z)); }
          void main(){
            // wrap the patch around the camera so blades never pop
            vec2 rel = mod(aOffset - uCenter + 0.5 * uPatch, uPatch) - 0.5 * uPatch;
            vec2 p = uCenter + rel;
            vec4 P = yearParams(p.y);
            float d = abs(p.x - pathX(p.y));
            float keep = step(P.z + 0.35, d) * step(aRand, yearGrass(p.y)) * (1.0 - step(0.5, yearAsphalt(p.y)));
            float dxp = p.x - pathX(p.y);
            for (int k = 0; k < 40; k++) keep *= 1.0 - step(uClear[k].y, p.y) * step(p.y, uClear[k].x) * step(uClear[k].z, dxp) * step(dxp, uClear[k].w);
            float fade = 1.0 - smoothstep(uPatch * 0.32, uPatch * 0.5, length(rel));
            float h = (0.3 + fract(aRand * 7.13) * 0.5) * keep * fade;
            float ground = terrainH(p.x, p.y);
            float ang = fract(aRand * 13.7) * 6.2831;
            float w = 0.06 + fract(aRand * 3.1) * 0.05;
            vec3 local = vec3(position.x * w * (1.0 - position.y * 0.8), position.y * h, 0.0);
            local = vec3(local.x * cos(ang), local.y, local.x * sin(ang));
            // wind: rolling gusts across the field
            float gust = 0.5 + 0.5 * sin(uTime * 0.55 + p.x * 0.05 + p.y * 0.04);
            float wv = sin(uTime * 2.1 + p.x * 0.45 + p.y * 0.35 + aRand * 2.0) * (0.3 + 0.7 * gust);
            float bend = position.y * position.y;
            local.x += wv * bend * h * 0.55;
            local.z += wv * bend * h * 0.28;
            local.y -= abs(wv) * bend * h * 0.12;
            vH = position.y;
            vec3 yg = yearGround(p.y);
            vCol = mix(vec3(dot(yg, vec3(0.3333))), yg, 0.85) * (0.72 + 0.42 * fract(aRand * 5.3));
            vec4 mvPosition = viewMatrix * vec4(vec3(p.x, ground, p.y) + local, 1.0);
            gl_Position = projectionMatrix * mvPosition;
            #include <fog_vertex>
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uTint, uSunCol;
          varying float vH;
          varying vec3 vCol;
          #include <fog_pars_fragment>
          void main(){
            // darker at the root, sun-kissed tips
            vec3 col = vCol * mix(0.62, 1.12, vH);
            col = mix(col, col * uSunCol * 1.25, smoothstep(0.65, 1.0, vH) * 0.45);
            gl_FragColor = vec4(col * uTint, 1.0);
            #include <fog_fragment>
          }
        `,
      }),
    []
  );

  const white = useMemo(() => new THREE.Color(1, 1, 1), []);
  useFrame(({ camera }) => {
    const q = scroll.current;
    mesh.current.visible = q > 0.31 && q < 0.86 && scroll.lake < 0.04;
    if (!mesh.current.visible) return;
    geometry.instanceCount = isMobile ? BLADES * 0.3 : lowFx ? BLADES * 0.45 : BLADES; // fewer blades on slow GPUs
    material.uniforms.uCenter.value.set(camera.position.x, camera.position.z - PATCH * 0.3);
    material.uniforms.uTint.value.copy(currentEnv.amb).multiplyScalar(Math.min(currentEnv.ambI * 1.15, 1.0)).lerp(white, 0.08);
    material.uniforms.uSunCol.value.copy(currentEnv.sun);
  });

  return <mesh ref={mesh} geometry={geometry} material={material} frustumCulled={false} />;
}

/* ------------------------------------------------------------------ wildflowers */
// how thick the wildflowers grow, by place (spring meadows most, schoolyards a little)
const FLOWER_DENSITY = {
  home: 0.45, toys: 0.4, preschool: 0.55, park: 0.55, school: 0.2, computer: 0.25, summit: 0.5,
  farewell: 0.45, campus: 0.2, dusk: 0.15, monsoon: 0.15,
};
const FLOWER_AMOUNT = SEGMENTS.map((s) => FLOWER_DENSITY[s.biome] ?? 0);
const FLOWERS_N = isMobile ? 1800 : 4500;
const FLOWER_COLS = ['#f25f7a', '#ffd23f', '#ffffff', '#b47cff', '#ff9a3c', '#7fc8ff'].map((c) => new THREE.Color(c));

/** Wildflowers growing among the grass: a stem, and a little five-petalled head. */
export function WildFlowers() {
  const mesh = useRef();
  const geometry = useMemo(() => {
    const pos = [];
    const part = [];
    // the stem: a thin vertical blade
    pos.push(-0.5, 0, 0, 0.5, 0, 0, -0.5, 1, 0, 0.5, 1, 0);
    part.push(0, 0, 0, 0);
    // the head: a flat five-petalled star around a centre
    pos.push(0, 1, 0);
    part.push(2);
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2;
      const rr = k % 2 ? 0.45 : 1;
      pos.push(Math.cos(a) * rr, 1, Math.sin(a) * rr);
      part.push(1);
    }
    const idx = [0, 1, 2, 2, 1, 3];
    for (let k = 0; k < 10; k++) idx.push(4, 5 + k, 5 + ((k + 1) % 10));
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1));
    g.setIndex(idx);
    const r = rng(303);
    const off = new Float32Array(FLOWERS_N * 2);
    const rnd = new Float32Array(FLOWERS_N);
    for (let i = 0; i < FLOWERS_N; i++) {
      off[i * 2] = r() * PATCH;
      off[i * 2 + 1] = r() * PATCH;
      rnd[i] = r();
    }
    g.setAttribute('aOffset', new THREE.InstancedBufferAttribute(off, 2));
    g.setAttribute('aRand', new THREE.InstancedBufferAttribute(rnd, 1));
    g.instanceCount = FLOWERS_N;
    return g;
  }, []);
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        fog: true,
        uniforms: {
          ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
          ...terrainUniforms(),
          uAmount: { value: FLOWER_AMOUNT },
          uClear: { value: CLEAR.map(([a, b, c, d]) => new THREE.Vector4(a, b, c, d)) },
          uCols: { value: FLOWER_COLS },
          uTime: shared.uTime,
          uCenter: { value: new THREE.Vector2() },
          uPatch: { value: PATCH },
          uTint: { value: new THREE.Color(1, 1, 1) },
        },
        vertexShader: /* glsl */ `
          ${TERRAIN_GLSL}
          attribute vec2 aOffset;
          attribute float aRand, aPart;
          uniform float uTime, uPatch;
          uniform vec2 uCenter;
          uniform float uAmount[N_YEARS];
          uniform vec4 uClear[40];
          uniform vec3 uCols[6];
          varying vec3 vCol;
          #include <fog_pars_vertex>
          float yearAmount(float z){ int i = segIndex(z); int j = min(i + 1, N_YEARS - 1); return mix(uAmount[i], uAmount[j], segBlend(z)); }
          void main(){
            vec2 rel = mod(aOffset - uCenter + 0.5 * uPatch, uPatch) - 0.5 * uPatch;
            vec2 p = uCenter + rel;
            vec4 P = yearParams(p.y);
            float dxp = p.x - pathX(p.y);
            float keep = step(P.z + 0.6, abs(dxp)) * step(aRand, yearAmount(p.y)) * (1.0 - step(0.5, yearAsphalt(p.y)));
            for (int k = 0; k < 40; k++) keep *= 1.0 - step(uClear[k].y, p.y) * step(p.y, uClear[k].x) * step(uClear[k].z, dxp) * step(dxp, uClear[k].w);
            // flowers come in little patches, not evenly everywhere
            keep *= step(0.45, sin(p.x * 0.21 + sin(p.y * 0.13) * 2.0) * sin(p.y * 0.17 + 1.3) + 0.35);
            // and long stretches of plain grassland with no flowers at all
            keep *= step(0.25, sin(p.y * 0.021 + 1.7) * 0.6 + sin(p.y * 0.0067 - 0.4) * 0.5);
            float fade = 1.0 - smoothstep(uPatch * 0.3, uPatch * 0.5, length(rel));
            float h = (0.24 + fract(aRand * 7.31) * 0.26) * keep * fade; // tucked into the grass
            float ground = terrainH(p.x, p.y);
            vec3 local;
            if (aPart < 0.5) local = vec3(position.x * 0.035, position.y * h, 0.0);
            else local = vec3(position.x * 0.15, h, position.z * 0.15) * step(0.001, h);
            float ang = fract(aRand * 11.3) * 6.2831;
            local = vec3(local.x * cos(ang) - local.z * sin(ang), local.y, local.x * sin(ang) + local.z * cos(ang));
            // the same breeze as the grass
            float gust = 0.5 + 0.5 * sin(uTime * 0.55 + p.x * 0.05 + p.y * 0.04);
            float wv = sin(uTime * 2.1 + p.x * 0.45 + p.y * 0.35 + aRand * 2.0) * (0.3 + 0.7 * gust);
            float bend = (local.y / max(h, 0.01)) * (local.y / max(h, 0.01));
            local.x += wv * bend * h * 0.35;
            local.z += wv * bend * h * 0.18;
            int ci = int(floor(fract(aRand * 3.71 + floor(p.x * 0.05) * 0.37) * 6.0));
            vec3 head = uCols[0];
            for (int c = 0; c < 6; c++) if (c == ci) head = uCols[c];
            vCol = aPart < 0.5 ? vec3(0.32, 0.5, 0.25) : aPart > 1.5 ? vec3(1.0, 0.85, 0.3) : head;
            vec4 mvPosition = viewMatrix * vec4(vec3(p.x, ground, p.y) + local, 1.0);
            gl_Position = projectionMatrix * mvPosition;
            #include <fog_vertex>
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uTint;
          varying vec3 vCol;
          #include <fog_pars_fragment>
          void main(){
            gl_FragColor = vec4(vCol * uTint, 1.0);
            #include <fog_fragment>
          }
        `,
      }),
    []
  );
  const white = useMemo(() => new THREE.Color(1, 1, 1), []);
  useFrame(({ camera }) => {
    const q = scroll.current;
    mesh.current.visible = q > 0.31 && q < 0.86 && scroll.lake < 0.04;
    if (!mesh.current.visible) return;
    material.uniforms.uCenter.value.set(camera.position.x, camera.position.z - PATCH * 0.3);
    material.uniforms.uTint.value.copy(currentEnv.amb).multiplyScalar(Math.min(currentEnv.ambI * 1.15, 1.0)).lerp(white, 0.15);
  });
  return <mesh ref={mesh} geometry={geometry} material={material} frustumCulled={false} />;
}
