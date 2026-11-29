import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { shared } from '../store';
import { rng } from '../lib/math';
import { NOISE } from '../lib/shaders';
import { pathX, TERRAIN_GLSL, terrainUniforms, terrainBase, riverWander } from './layout';
import { currentEnv } from './Atmosphere';

/*
  Ponds and lakes in hollows beside the road, and the sea where the land falls
  away to a beach. The water reads the land beneath it, so it is shallow and
  pale at the edge, with a little foam, and deep further out.
*/
function stillWaterMaterial(level, waves, useY = false) {
  return new THREE.ShaderMaterial({
    fog: true,
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      ...terrainUniforms(),
      uTime: shared.uTime,
      uLevel: { value: level },
      uWaves: { value: waves },
      uUseY: { value: useY ? 1 : 0 },
      uSky: { value: new THREE.Color() },
      uSun: { value: new THREE.Vector3() },
      uSunCol: { value: new THREE.Color() },
      uTint: { value: new THREE.Color(1, 1, 1) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vW;
      #include <fog_pars_vertex>
      void main(){
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vW = wp.xyz;
        vec4 mvPosition = viewMatrix * wp;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      ${TERRAIN_GLSL}
      uniform float uTime, uLevel, uWaves, uUseY;
      uniform vec3 uSky, uSun, uSunCol, uTint;
      varying vec3 vW;
      #include <fog_pars_fragment>
      ${NOISE}
      void main(){
        float depth = (uUseY > 0.5 ? vW.y : uLevel) - terrainH(vW.x, vW.z);
        if (depth < -0.05) discard; // dry land
        float a = snoise(vec3(vW.xz * 0.18, uTime * 0.22));
        float b = snoise(vec3(vW.xz * 0.5 + 3.0, uTime * 0.4));
        vec3 N = normalize(vec3(a * 0.08 + b * 0.05, 1.0, b * 0.06));
        vec3 V = normalize(cameraPosition - vW);
        float fres = pow(1.0 - max(dot(V, N), 0.0), 3.0);
        vec3 deep = mix(vec3(0.1, 0.3, 0.32), vec3(0.07, 0.27, 0.42), uWaves);
        vec3 shallow = mix(vec3(0.32, 0.55, 0.5), vec3(0.4, 0.68, 0.66), uWaves);
        vec3 col = mix(shallow, deep, clamp(depth / (1.6 + uWaves * 2.5), 0.0, 1.0));
        col = mix(col, uSky * 0.95, 0.22 + fres * 0.55);
        col += uSunCol * pow(max(dot(reflect(-V, N), normalize(uSun)), 0.0), 160.0) * 1.6;
        // a lace of foam where the water meets the land; breaking waves on the sea
        float edge = 1.0 - smoothstep(0.0, 0.18 + uWaves * 0.6, depth);
        float lap = 0.5 + 0.5 * sin(depth * (30.0 - uWaves * 20.0) - uTime * (1.4 + uWaves) + a * 2.0);
        col = mix(col, vec3(0.94, 0.96, 0.95), edge * (0.45 + 0.4 * lap) * (0.6 + uWaves * 0.4));
        gl_FragColor = vec4(col * uTint, 1.0);
        #include <fog_fragment>
      }
    `,
  });
}

function useStillWater(level, waves, ref, near, useY = false) {
  const material = useMemo(() => stillWaterMaterial(level, waves, useY), [level, waves, useY]);
  const white = useMemo(() => new THREE.Color(1, 1, 1), []);
  useFrame(({ camera }) => {
    const m = ref.current;
    if (!m) return;
    m.visible = near(camera.position.z);
    if (!m.visible) return;
    material.uniforms.uSun.value.copy(currentEnv.sunDir);
    material.uniforms.uSunCol.value.copy(currentEnv.sun).multiplyScalar(Math.min(currentEnv.glow, 1));
    material.uniforms.uSky.value.copy(currentEnv.hor).lerp(currentEnv.top, 0.35);
    material.uniforms.uTint.value.copy(currentEnv.amb).multiplyScalar(Math.min(currentEnv.ambI * 1.1, 1)).lerp(white, 0.3);
  });
  return material;
}

const coloured = (parts) => (g, hex) => {
  g = g.index ? g.toNonIndexed() : g;
  if (g.attributes.uv) g.deleteAttribute('uv');
  const c = new THREE.Color(hex);
  const a = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < a.length; i += 3) a.set([c.r, c.g, c.b], i);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  parts.push(g);
};

/** A pond or a lake in a hollow beside the road, with reeds, lily pads and stones around it. */
export function Pond({ pond }) {
  const ref = useRef();
  const material = useStillWater(pond.y, 0, ref, (z) => z < pond.z + 220 && z > pond.z - 60);
  const deco = useMemo(() => {
    const r = rng(Math.round(Math.abs(pond.x * 13 + pond.z)));
    const parts = [];
    const col = coloured(parts);
    // reeds and bulrushes in clumps around the bank
    for (let k = 0; k < 16; k++) {
      const a = r() * Math.PI * 2;
      const d = pond.r * (0.88 + r() * 0.18);
      const cx = pond.x + Math.cos(a) * d;
      const cz = pond.z + Math.sin(a) * d;
      for (let j = 0; j < 7; j++) {
        const h = 0.8 + r() * 1.1;
        const ox = (r() - 0.5) * 0.7;
        const oz = (r() - 0.5) * 0.7;
        col(new THREE.CylinderGeometry(0.015, 0.03, h, 3).rotateZ((r() - 0.5) * 0.3).translate(cx + ox, pond.y + h / 2 - 0.1, cz + oz), j % 3 ? '#5f8a46' : '#7a9a52');
        if (j % 3 === 0) col(new THREE.CylinderGeometry(0.05, 0.05, 0.25, 6).translate(cx + ox, pond.y + h - 0.05, cz + oz), '#6b4a2e');
      }
    }
    // lily pads, some with a flower
    for (let k = 0; k < 16; k++) {
      const a = r() * Math.PI * 2;
      const d = pond.r * (0.2 + r() * 0.55);
      const x = pond.x + Math.cos(a) * d;
      const z = pond.z + Math.sin(a) * d;
      col(new THREE.CircleGeometry(0.35 + r() * 0.25, 10, 0.3, Math.PI * 1.8).rotateX(-Math.PI / 2).rotateY(r() * 6).translate(x, pond.y + 0.03, z), '#4f8a45');
      if (r() > 0.55) col(new THREE.IcosahedronGeometry(0.12, 0).scale(1, 0.6, 1).translate(x, pond.y + 0.1, z), r() > 0.5 ? '#f7c6d6' : '#fff6f2');
    }
    // stones on the bank
    for (let k = 0; k < 10; k++) {
      const a = r() * Math.PI * 2;
      const d = pond.r * (1.0 + r() * 0.12);
      col(new THREE.IcosahedronGeometry(0.3 + r() * 0.5, 0).scale(1, 0.6, 1).translate(pond.x + Math.cos(a) * d, pond.y + 0.05, pond.z + Math.sin(a) * d), '#a39d92');
    }
    return mergeGeometries(parts);
  }, [pond]);
  return (
    <group>
      <mesh ref={ref} position={[pond.x, pond.y, pond.z]} rotation={[-Math.PI / 2, 0, 0]} material={material} frustumCulled={false}>
        <circleGeometry args={[pond.r * 1.18, 48]} />
      </mesh>
      <mesh geometry={deco} castShadow>
        <meshStandardMaterial vertexColors roughness={0.85} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

/** The sea beside the road: the land falls away to a beach, and waves break on the sand. */
export function ShoreSea({ shore }) {
  const ref = useRef();
  const material = useStillWater(shore.y, 1, ref, (z) => z < shore.z0 + 260 && z > shore.z1 - 40);
  const zc = (shore.z0 + shore.z1) / 2;
  const len = shore.z0 - shore.z1 + 80;
  const x = pathX(zc) + shore.side * (shore.from + 200);
  return (
    <mesh ref={ref} position={[x, shore.y, zc]} rotation={[-Math.PI / 2, 0, 0]} material={material} frustumCulled={false}>
      <planeGeometry args={[400, len, 1, 1]} />
    </mesh>
  );
}

/** A river winding along its own valley, away off to one side of the road. */
export function River({ river }) {
  const ref = useRef();
  const material = useStillWater(0, 0.25, ref, (z) => z < river.z0 + 300 && z > river.z1 - 60, true);
  const geometry = useMemo(() => {
    const pos = [];
    const idx = [];
    let n = 0;
    for (let z = river.z0 + 30; z >= river.z1 - 30; z -= 2.5) {
      const cx = pathX(z) + river.side * riverWander(river, z);
      const y = terrainBase(cx, z) - 0.6;
      pos.push(cx - river.w * 1.4, y, z, cx + river.w * 1.4, y, z);
      if (n > 0) {
        const a = (n - 1) * 2;
        idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
      n++;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    return g;
  }, [river]);
  material.side = THREE.DoubleSide;
  return <mesh ref={ref} geometry={geometry} material={material} frustumCulled={false} />;
}
