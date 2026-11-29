import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { scroll, shared } from '../store';
import { NOISE } from '../lib/shaders';
import { ROAD, SEGMENTS, TERRAIN_GLSL, terrainUniforms } from './layout';

// the reef year's sea floor gets dancing caustics
const OCEAN = SEGMENTS.find((s) => s.biome === 'ocean');
import { currentEnv } from './Atmosphere';

/** The whole journey's land: a displaced, cel-shaded heightfield. */
export function Ground() {
  const mesh = useRef();
  // a strip of land that travels with you (snapped to its own grid so the hills
  // never swim), instead of one giant mesh for the whole, very long road
  const length = 720;
  const rows = Math.round(length / 2.2);
  const step = length / rows;
  const geometry = useMemo(() => {
    const g = new THREE.PlaneGeometry(440, length, 150, rows);
    g.rotateX(-Math.PI / 2);
    return g;
  }, [rows]);

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
          ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights),
          ...terrainUniforms(),
          uTime: shared.uTime,
          uFade: { value: new THREE.Vector2(-ROAD.z1 + 30, -ROAD.z1 + 75) },
          uTint: { value: new THREE.Color(1, 1, 1) },
          uSun: { value: new THREE.Vector3(-0.4, 0.8, -0.4).normalize() },
          uOcean: { value: new THREE.Vector2(OCEAN ? OCEAN.z0 + 20 : 1e5, OCEAN ? OCEAN.z1 - 20 : 1e5) },
        },
        vertexShader: /* glsl */ `
          ${TERRAIN_GLSL}
          varying vec3 vW;
          varying float vShade;
          #include <common>
          #include <fog_pars_vertex>
          #include <shadowmap_pars_vertex>
          void main(){
            vec4 wp = modelMatrix * vec4(position, 1.0);
            float h = terrainH(wp.x, wp.z);
            // slope shading from finite differences
            float hx = terrainH(wp.x + 1.5, wp.z) - h;
            float hz = terrainH(wp.x, wp.z + 1.5) - h;
            vec3 n = normalize(vec3(-hx, 1.5, -hz));
            vShade = dot(n, normalize(vec3(-0.4, 0.8, 0.45)));
            wp.y += h;
            vW = wp.xyz;
            vec4 mvPosition = viewMatrix * wp;
            gl_Position = projectionMatrix * mvPosition;
            vec4 worldPosition = wp;
            vec3 transformedNormal = (viewMatrix * vec4(n, 0.0)).xyz;
            #include <shadowmap_vertex>
            #include <fog_vertex>
          }
        `,
        fragmentShader: /* glsl */ `
          ${TERRAIN_GLSL}
          uniform float uTime;
          uniform vec2 uFade;
          uniform vec3 uTint;
          uniform vec2 uOcean;
          varying vec3 vW;
          varying float vShade;
          #include <common>
          #include <packing>
          #include <fog_pars_fragment>
          #include <lights_pars_begin>
          #include <shadowmap_pars_fragment>
          #include <shadowmask_pars_fragment>
          ${NOISE}
          void main(){
            vec4 P = yearParams(vW.z); // hill, grid, pathW, flowers
            vec3 g = yearGround(vW.z);
            float e = -vW.z;

            // cel-shaded patches + 2-step slope light
            float real = yearReal(vW.z);
            float n = snoise(vec3(vW.xz * 0.06, 1.0)) + 0.5 * snoise(vec3(vW.xz * 0.18, 4.0));
            float fine = snoise(vec3(vW.xz * 0.7, 2.0)) * 0.5 + snoise(vec3(vW.xz * 2.1, 5.0)) * 0.25;
            g *= mix(mix(0.86, 1.06, step(0.15, n)), 0.9 + 0.12 * n + 0.08 * fine, real);
            g *= mix(mix(0.72, 1.0, step(0.55, vShade)), 0.55 + 0.5 * clamp(vShade, 0.0, 1.0), real);
            // rock on steep / high ground (mountains)
            float dRoad = abs(vW.x - pathX(vW.z));
            float rock = step(0.45, 1.0 - vShade) * step(1.5, abs(P.x)) * smoothstep(8.0, 14.0, dRoad);
            g = mix(g, vec3(0.55, 0.52, 0.5) * mix(0.8, 1.0, step(0.0, n)), rock);
            // a sandy beach where the land slopes down to the sea, muddy banks around ponds
            for (int i = 0; i < 2; i++) {
              vec4 sh = uShores[i];
              if (sh.w <= 0.0) continue;
              float along = smoothstep(sh.x + 30.0, sh.x - 10.0, vW.z) * smoothstep(sh.y - 30.0, sh.y + 10.0, vW.z);
              float beach = smoothstep(abs(sh.z) - 4.0, abs(sh.z) + 3.0, sign(sh.z) * (vW.x - pathX(vW.z)));
              g = mix(g, vec3(0.87, 0.8, 0.63) * (0.95 + 0.08 * n), beach * along);
            }
            for (int i = 0; i < 8; i++) {
              vec4 p = uPonds[i];
              if (p.w <= 0.0) continue;
              float bank = 1.0 - smoothstep(p.z * 0.95, p.z * 1.2, length(vW.xz - p.xy));
              g = mix(g, vec3(0.45, 0.42, 0.33), bank * 0.7);
            }
            float flowers = step(0.82, snoise(vec3(vW.xz * 0.9, 7.0))) * P.w * (1.0 - real * 0.75);
            g = mix(g, vec3(1.0, 0.95, 0.85), flowers * 0.55);

            // the road of life
            float d = abs(vW.x - pathX(vW.z));
            float width = P.z;
            float soft = mix(0.12, 0.6, real * (1.0 - yearAsphalt(vW.z)));
            float road = 1.0 - smoothstep(width, width + soft, d);
            float edge = (1.0 - smoothstep(width + 0.12, width + 0.3, d)) - road;
            vec3 col = mix(g, g * 0.7, edge);
            vec3 roadCol = yearPath(vW.z);
            // a real street: worn asphalt, dashed centre line, sidewalks and a curb
            float asphalt = yearAsphalt(vW.z);
            float grain = snoise(vec3(vW.xz * 3.0, 11.0)) * 0.5 + 0.5;
            roadCol *= mix(1.0, 0.86 + 0.22 * grain + 0.08 * fine, max(asphalt, real));
            float dash = (1.0 - smoothstep(0.07, 0.11, d)) * step(0.5, fract(vW.z * 0.11));
            float laneL = (1.0 - smoothstep(0.06, 0.1, abs(d - width + 0.45)));
            roadCol = mix(roadCol, vec3(0.92, 0.82, 0.45), dash * asphalt * 0.9);
            roadCol = mix(roadCol, vec3(0.88), laneL * asphalt * 0.75);
            float walk = (1.0 - smoothstep(width + 1.9, width + 2.0, d)) * (1.0 - road);
            float curb = (1.0 - smoothstep(0.0, 0.12, abs(d - width - 0.06))) ;
            vec2 tiles = abs(fract(vW.xz * 0.6) - 0.5);
            vec3 pave = vec3(0.68, 0.66, 0.62) * (0.9 + 0.1 * step(0.46, max(tiles.x, tiles.y)) * -1.0 + 0.08 * grain);
            float neon = step(0.9, P.y); // night city: the road glows
            roadCol *= 1.0 + neon * (1.5 + 2.0 * smoothstep(0.85, 1.0, sin(vW.z * 0.25 + uTime * 4.0)));
            col = mix(col, pave, walk * asphalt);
            col = mix(col, vec3(0.78, 0.77, 0.74), curb * asphalt);
            col = mix(col, roadCol, road);

            // street tiles / neon grid
            vec2 gr = abs(fract(vW.xz * 0.125) - 0.5);
            float grid = (1.0 - smoothstep(0.0, 0.03, min(gr.x, gr.y))) * P.y;
            col = mix(col, mix(col * 0.85, vec3(0.1, 0.45, 0.9), neon), grid * (0.5 + 0.3 * neon));

            // sunlight focused by the waves above, rippling over the reef floor
            float sea = smoothstep(uOcean.x, uOcean.x - 25.0, vW.z) * smoothstep(uOcean.y, uOcean.y + 25.0, vW.z);
            if (sea > 0.0) {
              float c1 = snoise(vec3(vW.xz * 0.32, uTime * 0.45));
              float c2 = snoise(vec3(vW.xz * 0.32 + 5.2, uTime * 0.45 + 1.7));
              float caustic = pow(1.0 - abs(c1), 6.0) * 0.6 + pow(1.0 - abs(c2), 6.0) * 0.6;
              col += vec3(0.62, 0.92, 1.0) * caustic * 0.42 * sea;
            }

            col *= uTint;
            #ifdef USE_SHADOWMAP
              // soft sun shadows from everything standing on the land
              col *= mix(0.6, 1.0, getShadowMask());
            #endif

            // dissolve into darkness before the heart
            col *= 1.0 - smoothstep(uFade.x, uFade.y, e);

            gl_FragColor = vec4(col, 1.0);
            #include <fog_fragment>
          }
        `,
        fog: true,
        lights: true,
      }),
    []
  );
  const white = useMemo(() => new THREE.Color(1, 1, 1), []);
  useFrame(({ camera }) => {
    const p = scroll.current;
    // gone once the lake is crossed: the heart floats in the dark, nothing in front of it
    mesh.current.visible = p > 0.28 && p < 0.9 && !(p > 0.8406 && scroll.lake > 0.98);
    const c = Math.min(camera.position.z - 190, ROAD.z0 + 50 - length / 2);
    mesh.current.position.z = Math.round(c / step) * step;
    // the land takes on the light of the moment (so a sunlit meadow ahead doesn't glow at night)
    const t = material.uniforms.uTint.value;
    t.copy(currentEnv.amb).multiplyScalar(Math.min(currentEnv.ambI * 1.15, 1.0));
    t.lerp(white, 0.08);
  });
  return <mesh ref={mesh} geometry={geometry} material={material} frustumCulled={false} receiveShadow />;
}
