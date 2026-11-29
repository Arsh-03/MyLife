import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { scroll, pointer, shared } from '../store';
import { sampleVec3, smoothstep, bump, win, clamp } from '../lib/math';
import { beatValue, now } from '../lib/beat';
import { CAM_KEYS, createEnv, sampleEnv, pathX, lakeCam, lakeEnv, blendEnv, ROAD } from './layout';
import { baseFov, isMobile } from '../lib/device';

const env = createEnv();
/** The environment as of this frame (read-only for other components). */
export const currentEnv = env;
export const skyUniforms = {
  uTop: { value: new THREE.Color() },
  uHor: { value: new THREE.Color() },
  uBot: { value: new THREE.Color() },
  uSun: { value: new THREE.Color() },
  uSunDir: { value: new THREE.Vector3(0, 0.1, -1) },
  uGlow: { value: 1 },
  uStars: { value: 0 },
  uMoon: { value: 0 },
  uMoonDir: { value: new THREE.Vector3(-0.45, 0.32, -1).normalize() },
  uAurora: { value: 0 },
  uFog: { value: new THREE.Color() },
  uTime: shared.uTime,
};

/** Drives the scroll damping and the camera. Must be mounted first. */
const lakeTmp = { pos: [0, 0, 0], look: [0, 0, 0] };
export function CameraRig() {
  const pos = useMemo(() => new THREE.Vector3(), []);
  const look = useMemo(() => new THREE.Vector3(), []);
  const par = useRef({ x: 0, y: 0 });
  const lookS = useRef({ v: new THREE.Vector3(), ready: false });

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const prev = scroll.current;
    // Faster damping on mobile so touch gestures feel direct and responsive rather than lagging behind
    const dampRate = isMobile ? 16 : 8;
    scroll.current = THREE.MathUtils.damp(scroll.current, scroll.target, dampRate, dt);
    if (Math.abs(scroll.current - scroll.target) < 1e-5) scroll.current = scroll.target;
    scroll.velocity = (scroll.current - prev) / Math.max(dt, 1e-4);
    const p = scroll.current;
    const t = state.clock.elapsedTime;

    scroll.lake = THREE.MathUtils.damp(scroll.lake, scroll.lakeTarget, dampRate, dt);
    if (Math.abs(scroll.lake - scroll.lakeTarget) < 1e-5) scroll.lake = scroll.lakeTarget;

    if (scroll.lake > 0 && p <= ROAD.q1 + 0.0005) {
      // on the lake: the boat's own path
      const c = lakeCam(scroll.lake, lakeTmp);
      pos.set(...c.pos);
      look.set(...c.look);
    } else {
      sampleVec3(CAM_KEYS, p, pos, 'pos');
      sampleVec3(CAM_KEYS, p, look, 'look');
    }

    // No mouse parallax (it tilted the view) and no lagging gaze (it made the
    // camera glance backwards on fast scrolls): the view stays steady and level.

    // frame the heart beside the counter (right third on wide screens, upper half on tall ones)
    const frame = smoothstep(0.9, 0.95, p);
    if (state.size.width >= state.size.height) look.x -= 2.6 * frame;
    else {
      // portrait: step back so the whole heart fits above the counter
      pos.z += 7 * frame;
      look.y -= 3.2 * frame;
    }

    // breathing + a slow orbit around the heart at the very end
    pos.y += Math.sin(t * 0.7) * 0.06;
    const end = smoothstep(0.935, 1, p);
    pos.x += Math.sin(t * 0.22) * 1.6 * end;
    pos.y += Math.cos(t * 0.17) * 0.5 * end;

    const cam = state.camera;
    cam.position.copy(pos);
    cam.lookAt(look);

    // anime "falling" roll + FOV kick while diving and in the tunnel
    const fall = win(p, 0.09, 0.17, 0.015);
    const tunnel = win(p, 0.255, 0.305, 0.01);
    const speed = clamp(Math.abs(scroll.velocity) * 8);
    const fov = baseFov(state.size.width / state.size.height) + (fall + tunnel) * (6 + 14 * speed) + bump(p, 0.306, 0.01) * 20;
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
  });
  return null;
}

/** Fog, lights, sky colours and shared uniforms — all keyed by progress. */
const SHADOW_RES = isMobile ? 1024 : 2048;
const SHADOW_EXTENT = 42;
const fwd = new THREE.Vector3();
const aim = new THREE.Vector3();
const lightDir = new THREE.Vector3();

export function EnvDriver() {
  const { scene } = useThree();
  const fog = useMemo(() => new THREE.Fog('#ffe9cf', 40, 300), []);
  const amb = useRef();
  const sun = useRef();
  const hemi = useRef();

  useEffect(() => {
    scene.fog = fog;
    return () => (scene.fog = null);
  }, [scene, fog]);

  useFrame((state) => {
    const p = scroll.current;
    sampleEnv(p, env);
    // night falls as the boat sets off across the lake
    if (scroll.lake > 0 && p <= ROAD.q1 + 0.0005) blendEnv(env, lakeEnv, THREE.MathUtils.smoothstep(scroll.lake, 0, 0.12));
    // past the lake the moon goes with the lanterns: only the heart is left in the dark
    if (p > ROAD.q1 + 0.0005) env.moon *= 1 - THREE.MathUtils.smoothstep(p, ROAD.q1 + 0.0005, 0.85);
    fog.color.copy(env.fog);
    fog.near = env.near;
    fog.far = env.far;
    scene.background = env.fog;

    amb.current.color.copy(env.amb);
    amb.current.intensity = env.ambI * 0.55;
    hemi.current.color.copy(env.top).lerp(env.amb, 0.5);
    hemi.current.groundColor.copy(env.bot).multiplyScalar(0.6);
    hemi.current.intensity = env.ambI * 0.9;
    sun.current.color.copy(env.sun);
    sun.current.intensity = env.sunI;
    const cp = state.camera.position;
    // the sun's shadow map follows you: centred a little ahead on the road,
    // snapped to its own texel grid so shadow edges don't shimmer as you move
    state.camera.getWorldDirection(fwd);
    fwd.y = 0;
    fwd.normalize();
    aim.copy(cp).addScaledVector(fwd, 20);
    const texel = (SHADOW_EXTENT * 2) / SHADOW_RES;
    aim.x = Math.round(aim.x / texel) * texel;
    aim.z = Math.round(aim.z / texel) * texel;
    lightDir.copy(env.sunDir.y > 0.06 || env.moonDir.y < 0.06 ? env.sunDir : env.moonDir);
    if (lightDir.y < 0.12) lightDir.y = 0.12;
    lightDir.normalize();
    sun.current.position.copy(aim).addScaledVector(lightDir, 90);
    sun.current.target.position.copy(aim);
    sun.current.target.updateMatrixWorld();

    skyUniforms.uTop.value.copy(env.top);
    skyUniforms.uHor.value.copy(env.hor);
    skyUniforms.uBot.value.copy(env.bot);
    skyUniforms.uSun.value.copy(env.sun);
    skyUniforms.uSunDir.value.copy(env.sunDir);
    skyUniforms.uGlow.value = env.glow;
    skyUniforms.uStars.value = env.stars;
    skyUniforms.uMoon.value = env.moon;
    skyUniforms.uMoonDir.value.copy(env.moonDir);
    skyUniforms.uAurora.value = env.aurora;
    skyUniforms.uFog.value.copy(env.fog);

    shared.cloudLit.value.copy(env.cloudLit);
    shared.cloudShade.value.copy(env.cloudShade);
    shared.uTime.value = state.clock.elapsedTime;
    shared.uBeat.value = beatValue(now());
    shared.uPointScale.value = state.size.height * state.viewport.dpr * 0.5;
  });

  return (
    <>
      <ambientLight ref={amb} />
      <hemisphereLight ref={hemi} />
      <directionalLight
        ref={sun}
        castShadow
        shadow-mapSize={[SHADOW_RES, SHADOW_RES]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.05}
        shadow-radius={4}
        shadow-camera-left={-SHADOW_EXTENT}
        shadow-camera-right={SHADOW_EXTENT}
        shadow-camera-top={SHADOW_EXTENT}
        shadow-camera-bottom={-SHADOW_EXTENT}
        shadow-camera-near={10}
        shadow-camera-far={200}
      />
    </>
  );
}

/** Painted gradient dome with sun glow, stars and a moon. Follows the camera. */
export function Sky() {
  const mesh = useRef();
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: skyUniforms,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        vertexShader: /* glsl */ `
          varying vec3 vDir;
          void main(){
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uTop, uHor, uBot, uSun, uSunDir, uFog;
          uniform float uGlow, uStars, uMoon, uTime, uAurora;
          uniform vec3 uMoonDir;
          varying vec3 vDir;
          float hash(vec3 p){ p = fract(p*0.3183099+0.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
          void main(){
            vec3 d = normalize(vDir);
            float h = d.y;
            vec3 col = h > 0.0 ? mix(uHor, uTop, pow(h, 0.55)) : mix(uHor, uBot, pow(-h, 0.45));
            // melt the horizon into the fog so the ground's far edge disappears
            col = mix(col, uFog, exp(-abs(h) * 14.0) * 0.85);
            float s = max(dot(d, normalize(uSunDir)), 0.0);
            // the disc is always the same size; only the haze around it changes with the light
            float disc = smoothstep(0.99875, 0.99915, s) * smoothstep(0.0, 0.25, uGlow);
            col += uSun * ((pow(s, 6.0) * 0.3 + pow(s, 48.0) * 0.45) * uGlow + disc * 1.25);
            // stars
            vec3 sp = d * 220.0;
            vec3 cell = floor(sp);
            float r = hash(cell);
            float dense = clamp(uStars - 1.0, 0.0, 1.0);
            float star = step(mix(0.986, 0.955, dense), r) * smoothstep(0.35, 0.0, length(fract(sp) - 0.5));
            star *= 0.55 + 0.45*sin(uTime*1.7 + r*90.0);
            col += vec3(star) * min(uStars, 1.4) * smoothstep(-0.05, 0.25, h) * 1.4;
            // a second, finer layer of faint stars, and the Milky Way across the sky
            if (dense > 0.0) {
              vec3 sp2 = d * 520.0;
              float r2 = hash(floor(sp2) + 17.0);
              col += vec3(0.85, 0.88, 1.0) * step(0.975, r2) * smoothstep(0.4, 0.0, length(fract(sp2) - 0.5)) * dense * 0.7 * smoothstep(0.0, 0.2, h);
              float band = exp(-pow((d.y * 0.9 - d.x * 0.55 + 0.05) / 0.16, 2.0));
              float clumps = 0.6 + 0.4 * sin(d.x * 23.0 + d.z * 17.0) * sin(d.y * 31.0 - d.z * 11.0);
              col += vec3(0.42, 0.4, 0.62) * band * clumps * dense * 0.22 * smoothstep(0.0, 0.25, h);
              col += vec3(1.0) * step(0.992, r2) * band * dense * 0.8;
            }
            // moon
            vec3 md = normalize(uMoonDir);
            float m = dot(d, md);
            col += vec3(0.95, 0.93, 1.0) * smoothstep(0.99935, 0.9996, m) * 1.6 * uMoon;
            col += vec3(0.5, 0.55, 0.9) * pow(max(m, 0.0), 220.0) * 0.6 * uMoon;
            // auroras: slow curtains of green light, violet at their tops
            if (uAurora > 0.001 && h > 0.0) {
              float az = atan(d.x, -d.z);
              float band = 0.0;
              for (int i = 0; i < 3; i++) {
                float fi = float(i);
                float y0 = 0.16 + fi * 0.08 + 0.05 * sin(az * 2.3 + uTime * 0.12 + fi * 1.7);
                float wave = 0.05 * sin(az * 6.0 + uTime * 0.25 + fi * 2.1);
                float curtain = exp(-pow((h - y0 - wave) / (0.05 + 0.02 * fi), 2.0));
                float rays = 0.55 + 0.45 * sin(az * 70.0 + 3.0 * sin(az * 11.0 + uTime * 0.4) + fi * 4.0);
                band += curtain * rays * (0.75 - fi * 0.18);
              }
              float edge = smoothstep(0.02, 0.12, h);
              vec3 ac = mix(vec3(0.2, 1.0, 0.6), vec3(0.6, 0.4, 1.0), smoothstep(0.12, 0.42, h));
              col += ac * band * edge * uAurora * 0.85;
            }
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      }),
    []
  );
  useFrame(({ camera }) => mesh.current.position.copy(camera.position));
  return (
    <mesh ref={mesh} material={material} frustumCulled={false} renderOrder={-10}>
      <sphereGeometry args={[1000, 48, 32]} />
    </mesh>
  );
}

/**
 * Anime speed lines that stream past the camera while falling (axis 'y')
 * or rushing through the tunnel (axis 'z').
 */
export function SpeedLines({ axis = 'y', from, to, count = 140, color = '#ffffff' }) {
  const group = useRef();
  const mesh = useRef();
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const L = 60;
  const lines = useMemo(
    () =>
      Array.from({ length: count }, () => {
        const a = Math.random() * Math.PI * 2;
        const r = 2.5 + Math.random() * 14;
        return { a, r, o: (Math.random() - 0.5) * 2 * L, s: 0.6 + Math.random() * 0.8, len: 2 + Math.random() * 6 };
      }),
    [count]
  );
  const material = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      }),
    [color]
  );

  useFrame((state, delta) => {
    const p = scroll.current;
    const w = win(p, from, to, 0.012);
    group.current.visible = w > 0.001;
    if (!group.current.visible) return;
    const speed = clamp(Math.abs(scroll.velocity) * 10);
    material.opacity = w * (0.18 + 0.6 * speed);
    group.current.position.copy(state.camera.position);
    const dt = Math.min(delta, 0.05);
    lines.forEach((l, i) => {
      // streams opposite to the direction of travel (up while falling, toward us in the tunnel)
      l.o += dt * 70 * l.s;
      if (l.o > L) l.o -= 2 * L;
      const x = Math.cos(l.a) * l.r;
      const q = Math.sin(l.a) * l.r;
      if (axis === 'y') dummy.position.set(x, l.o, q);
      else dummy.position.set(x, q, l.o);
      dummy.scale.set(1, l.len, 1);
      dummy.rotation.set(axis === 'y' ? 0 : Math.PI / 2, 0, 0);
      dummy.updateMatrix();
      mesh.current.setMatrixAt(i, dummy.matrix);
    });
    mesh.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <group ref={group}>
      <instancedMesh ref={mesh} args={[null, material, count]} frustumCulled={false}>
        <boxGeometry args={[0.025, 1, 0.025]} />
      </instancedMesh>
    </group>
  );
}
