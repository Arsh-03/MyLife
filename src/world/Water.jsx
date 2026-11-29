import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { shared } from '../store';
import { NOISE } from '../lib/shaders';
import { segZ, pathX, elevAt, TERRAIN_GLSL, terrainUniforms } from './layout';
import { currentEnv } from './Atmosphere';

/*
  Water that reflects the world. three's Reflector only re-renders its mirror
  image when the pool is actually on screen (onBeforeRender is skipped for
  culled meshes) and it skips the shadow pass while doing so, so the cost is
  paid only while you stand at the falls. The mirror image is small and gets
  rippled, tinted and foamed in the shader, so low resolution never shows.
*/
const POOL_SHADER = {
  name: 'PoolReflector',
  uniforms: {
    ...THREE.UniformsLib.fog,
    color: { value: null },
    tDiffuse: { value: null },
    textureMatrix: { value: null },
    uTime: { value: 0 },
    uRadius: { value: 14 },
  },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix;
    varying vec4 vUv;
    varying vec2 vP;
    varying vec3 vWorld;
    #include <fog_pars_vertex>
    void main(){
      vUv = textureMatrix * vec4(position, 1.0);
      vP = position.xy;
      vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
      vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime, uRadius;
    varying vec4 vUv;
    varying vec2 vP;
    varying vec3 vWorld;
    #include <fog_pars_fragment>
    ${NOISE}
    void main(){
      vec2 c = vP - vec2(0.0, 10.5);          // where the falls hit the pool
      float r = length(c);
      float rip = snoise(vec3(vP * 0.55, uTime * 0.5));
      float rip2 = snoise(vec3(vP * 1.8, uTime * 0.9 + 3.0));
      float rings = sin(r * 1.9 - uTime * 2.6) * 0.5 + 0.5;
      // ripples bend the reflection, more so near the churning water
      float churn = 0.35 + 0.65 * smoothstep(9.0, 1.5, r);
      vec4 uv = vUv;
      float ripB = snoise(vec3(vP * 0.7 + 9.0, uTime * 0.55));
      uv.xy += vec2(rip, ripB) * (0.012 + 0.03 * churn) * uv.w;
      vec3 refl = texture2DProj(tDiffuse, uv).rgb;

      vec3 V = normalize(cameraPosition - vWorld);
      float fres = 0.28 + 0.62 * pow(1.0 - clamp(V.y, 0.0, 1.0), 3.0);
      float R = length(vP) / uRadius;
      vec3 deep = vec3(0.04, 0.18, 0.2);
      vec3 shallow = vec3(0.16, 0.38, 0.34);
      vec3 body = mix(deep, shallow, smoothstep(0.55, 1.0, R) * 0.8 + (rip * 0.5 + 0.5) * 0.2);
      vec3 col = mix(body, refl * vec3(0.86, 0.95, 0.96), fres);

      float foam = smoothstep(4.5, 0.4, r) * (0.5 + 0.4 * rings) * (0.75 + 0.25 * rip2);
      foam += smoothstep(0.84, 0.97, rip2 * 0.5 + 0.5) * 0.16 * smoothstep(9.0, 2.0, r);
      foam += smoothstep(0.9, 1.0, R) * 0.25 * (0.6 + 0.4 * rip2);   // lapping at the rocks
      col = mix(col, vec3(0.93, 0.96, 0.97), clamp(foam, 0.0, 1.0));
      gl_FragColor = vec4(col, 1.0);
      #include <fog_fragment>
    }
  `,
};

/** The plunge pool: a rippling mirror. */
export function ReflectivePool({ radius = 14, position }) {
  const pool = useMemo(() => {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const size = Math.round(320 * dpr);
    const m = new Reflector(new THREE.CircleGeometry(radius, 64), {
      shader: POOL_SHADER,
      textureWidth: size,
      textureHeight: size,
      clipBias: 0.02,
      multisample: 0,
    });
    m.material.fog = true;
    m.material.uniforms.uRadius.value = radius;
    m.rotation.x = -Math.PI / 2;
    return m;
  }, [radius]);
  useEffect(() => () => pool.dispose(), [pool]);
  useFrame(({ clock }) => (pool.material.uniforms.uTime.value = clock.elapsedTime));
  return <primitive object={pool} position={position} />;
}

/**
 * The underside of the sea in the reef year: a bright, shifting ceiling of
 * light far above, so you feel you're under water instead of in blue fog.
 */
export function WaterSurface({ s, height = 15 }) {
  const zc = segZ(s, 0.5);
  const len = Math.abs(s.z1 - s.z0) + 60;
  const y = elevAt(zc) + height;
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: true,
        uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime: shared.uTime },
        vertexShader: /* glsl */ `
          varying vec2 vP;
          #include <fog_pars_vertex>
          void main(){
            vP = (modelMatrix * vec4(position, 1.0)).xz;
            vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
            gl_Position = projectionMatrix * mvPosition;
            #include <fog_vertex>
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          varying vec2 vP;
          #include <fog_pars_fragment>
          ${NOISE}
          void main(){
            float a = snoise(vec3(vP * 0.09, uTime * 0.18));
            float b = snoise(vec3(vP * 0.21 + 7.0, uTime * 0.27));
            float web = pow(1.0 - abs(a * 0.6 + b * 0.4), 7.0);
            vec3 col = mix(vec3(0.33, 0.64, 0.72), vec3(0.88, 0.98, 1.0), web);
            gl_FragColor = vec4(col, 0.42 + 0.45 * web);
            #include <fog_fragment>
          }
        `,
      }),
    []
  );
  return (
    <mesh position={[pathX(zc), y, zc]} rotation={[-Math.PI / 2, 0, 0]} material={material} renderOrder={2}>
      <planeGeometry args={[220, len, 1, 1]} />
    </mesh>
  );
}

/**
 * The sea at the end of the land. From the beach it's open water reaching to
 * the horizon (waves, sun glints, foam where it meets the sand); after the
 * dive, the same surface seen from below is a bright, rippling ceiling.
 */
export function Sea({ sea }) {
  const mesh = useRef();
  const len = sea.z0 - sea.z1;
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        fog: true,
        uniforms: {
          ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
          ...terrainUniforms(),
          uTime: shared.uTime,
          uSeaY: { value: sea.y },
          uSun: { value: new THREE.Vector3() },
          uSunCol: { value: new THREE.Color() },
          uSky: { value: new THREE.Color() },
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
          uniform float uTime, uSeaY;
          uniform vec3 uSun, uSunCol, uSky;
          varying vec3 vW;
          #include <fog_pars_fragment>
          ${NOISE}
          void main(){
            float a = snoise(vec3(vW.xz * 0.09, uTime * 0.18));
            float b = snoise(vec3(vW.xz * 0.23 + 7.0, uTime * 0.3));
            vec3 col;
            if (gl_FrontFacing) {
              // seen from the beach
              vec3 V = normalize(cameraPosition - vW);
              vec3 N = normalize(vec3(a * 0.18 + b * 0.08, 1.0, a * 0.1 - b * 0.12));
              float fres = pow(1.0 - max(dot(V, N), 0.0), 4.0);
              vec3 deep = vec3(0.12, 0.33, 0.4);
              vec3 shallow = vec3(0.36, 0.62, 0.6);
              float depth = clamp((uSeaY - terrainH(vW.x, vW.z)) / 4.0, 0.0, 1.0);
              col = mix(shallow, deep, depth);
              col = mix(col, uSky, 0.15 + fres * 0.6);
              vec3 R = reflect(-V, N);
              col += uSunCol * pow(max(dot(R, normalize(uSun)), 0.0), 220.0) * 2.2;   // sun glints
              col += vec3(0.9) * smoothstep(0.78, 0.95, b * 0.5 + 0.5) * 0.08;          // small whitecaps
              // foam where the water laps the sand
              float shore = 1.0 - smoothstep(0.0, 0.9, depth * 4.0);
              float lap = 0.5 + 0.5 * sin(depth * 30.0 - uTime * 1.6 + a * 2.0);
              col = mix(col, vec3(0.95, 0.97, 0.96), shore * (0.55 + 0.45 * lap) * 0.85);
            } else {
              // seen from below: light pouring through the waves
              float web = pow(1.0 - abs(a * 0.6 + b * 0.4), 7.0);
              col = mix(vec3(0.3, 0.6, 0.68), vec3(0.88, 0.98, 1.0), web);
            }
            gl_FragColor = vec4(col, 1.0);
            #include <fog_fragment>
          }
        `,
      }),
    [sea.y]
  );
  useFrame(({ camera }) => {
    const z = camera.position.z;
    // in view from well before the shore until the year under the sea is over
    mesh.current.visible = z < sea.z0 + 520 && z > sea.z1 - 20;
    if (!mesh.current.visible) return;
    material.uniforms.uSun.value.copy(currentEnv.sunDir);
    material.uniforms.uSunCol.value.copy(currentEnv.sun).multiplyScalar(Math.min(currentEnv.sunI, 1.5));
    material.uniforms.uSky.value.copy(currentEnv.hor);
  });
  return (
    <mesh ref={mesh} position={[pathX(sea.z0), sea.y, sea.z0 - len / 2]} rotation={[-Math.PI / 2, 0, 0]} material={material} frustumCulled={false}>
      <planeGeometry args={[900, len + 40, 1, 1]} />
    </mesh>
  );
}
