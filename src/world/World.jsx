import React, { useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { EffectComposer, Bloom, Noise, Vignette, SMAA, HueSaturation, Sepia, N8AO, GodRays } from '@react-three/postprocessing';
import { BlendFunction } from 'postprocessing';
import { scroll } from '../store';
import { clamp } from '../lib/math';
import { glowTexture } from '../lib/textures';
import { isMobile, setWarm } from '../lib/device';
import { CameraRig, EnvDriver, Sky, SpeedLines, currentEnv } from './Atmosphere';
import { Grass, WildFlowers } from './Grass';
import { Birds } from './Birds';
import { LanternLake } from './Lake';
import { Showers } from './Nature';
import { sampleEnv, createEnv } from './layout';
import { Heaven } from './Heaven';
import { Soul } from './Soul';
import { Womb, Tunnel } from './Womb';
import { Ground } from './Ground';
import { Journey } from './Journey';
import { Memories } from './MemoryFrame';
import { Heart } from './Heart';

/** A quiet film finish: soft glow, gently muted colour, a warm tone, fine grain. */
function Effects({ lowFx, sun }) {
  // On mobile, run a streamlined color-grading pass: soft Bloom, Sepia warmth,
  // and muted saturation. This restores the warm, nostalgic film palette and softens contrast,
  // while omitting heavy GPU passes (N8AO, GodRays, Noise, SMAA) for fluid 60fps performance.
  if (isMobile) {
    return (
      <EffectComposer multisampling={0} disableNormalPass>
        <Bloom mipmapBlur luminanceThreshold={0.84} luminanceSmoothing={0.25} intensity={0.55} radius={0.65} />
        <HueSaturation saturation={-0.08} />
        <Sepia intensity={0.08} />
        <Vignette offset={0.32} darkness={0.46} />
      </EffectComposer>
    );
  }
  return (
    <EffectComposer multisampling={0} disableNormalPass>
      {/* soft contact shadows where things meet the ground and each other */}
      {!lowFx && <N8AO halfRes quality="performance" aoRadius={2.0} distanceFalloff={1.3} intensity={2.2} color="#2a1d14" />}
      {/* sunbeams through trees, buildings and clouds (half resolution) */}
      {!lowFx && sun && (
        <GodRays sun={sun} blendFunction={BlendFunction.SCREEN} samples={32} density={0.94} decay={0.93} weight={0.42} exposure={0.36} clampMax={1} resolutionScale={0.5} blur />
      )}
      <Bloom mipmapBlur luminanceThreshold={0.82} luminanceSmoothing={0.25} intensity={0.72} radius={0.68} />
      <HueSaturation saturation={-0.08} />
      <Sepia intensity={0.08} />
      <Noise opacity={0.026} />
      <Vignette offset={0.32} darkness={0.52} />
      <SMAA />
    </EffectComposer>
  );
}

/**
 * The light source the sunbeams stream from: a small disc far out along the
 * sun's direction. Its brightness follows the time of day, so the beams fade
 * at dusk, under the sea, in the storm and at night, and vanish outside the journey.
 */
const SunDisc = React.forwardRef(function SunDisc(_, ref) {
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ color: 0x000000, map: glowTexture(), fog: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), []);
  useFrame(({ camera }) => {
    const m = ref.current;
    if (!m) return;
    const q = scroll.current;
    const inJourney = clamp((q - 0.31) / 0.02, 0, 1) * clamp((0.86 - q) / 0.02, 0, 1);
    // a steady light source for the sunbeams: no bigger at sunset than at noon, gone when the sun is
    const k = inJourney * clamp(currentEnv.glow / 0.3, 0, 1) * clamp(currentEnv.sunDir.y * 8 + 0.3, 0, 1);
    mat.color.copy(currentEnv.sun).multiplyScalar(k * 0.32);
    m.position.copy(camera.position).addScaledVector(currentEnv.sunDir, 700);
    m.lookAt(camera.position);
  });
  return (
    <mesh ref={ref} material={mat} frustumCulled={false}>
      <planeGeometry args={[40, 40]} />
    </mesh>
  );
});

/**
 * Compile every shader in the world while the title screen is up (and, on
 * computers, upload every mesh once), so nothing stalls the first time it
 * comes into view: not the birth, not the first year, not any year after.
 */
function Warmup() {
  const { gl, scene, camera } = useThree();
  const n = useRef(0);
  useFrame(() => {
    if (n.current < 0 || ++n.current < 3) return; // let everything mount first
    n.current = -1;
    const hidden = [];
    scene.traverse((o) => {
      if (!o.visible) {
        hidden.push(o);
        o.visible = true;
      }
    });
    // compile for the same target the composer draws into (not the screen)
    const rt = new THREE.WebGLRenderTarget(4, 4);
    const prev = gl.getRenderTarget();
    let job = Promise.resolve();
    try {
      gl.setRenderTarget(rt);
      job = gl.compileAsync ? gl.compileAsync(scene, camera) : Promise.resolve(gl.compile(scene, camera));
      if (!isMobile) {
        const culled = [];
        scene.traverse((o) => o.frustumCulled && (culled.push(o), (o.frustumCulled = false)));
        gl.render(scene, camera);
        culled.forEach((o) => (o.frustumCulled = true));
      }
    } catch (e) {
      console.warn('warm-up skipped', e);
    } finally {
      gl.setRenderTarget(prev);
      hidden.forEach((o) => (o.visible = false));
    }
    job.catch(() => {}).finally(() => {
      rt.dispose();
      setWarm();
    });
  });
  return null;
}

/** Test hook: with ?debug in the URL, expose the scene and camera. */
function DebugHook() {
  const { scene, camera, gl } = useThree();
  if (typeof location !== 'undefined' && location.search.includes('debug')) {
    window.__gl = gl;
    window.__sky = (q) => { const e = sampleEnv(q, createEnv()); return { day: e.day, sun: e.sunDir.toArray().map((v) => +v.toFixed(3)), moonY: +e.moonDir.y.toFixed(3), moon: +e.moon.toFixed(2), glow: +e.glow.toFixed(2), aurora: +e.aurora.toFixed(2) }; };
    window.__scene = scene;
    window.__cam = camera;
  }
  return null;
}

export function World({ onOpenMemory, lowFx = false }) {
  const [sun, setSun] = useState(null);
  return (
    <>
      {/* order matters: the rig advances scroll damping before anything reads it */}
      <CameraRig />
      <DebugHook />
      <Warmup />
      <EnvDriver />
      <Sky />
      <Heaven />
      <Soul />
      <SpeedLines axis="y" from={0.088} to={0.175} />
      <Womb />
      <Tunnel />
      <SpeedLines axis="z" from={0.255} to={0.305} color="#ffe2c0" />
      <Ground />
      <Grass lowFx={lowFx} />
      <WildFlowers />
      <Birds />
      <LanternLake />
      <Showers />
      <Journey />
      <Memories onOpen={onOpenMemory} />
      <Heart />
      <SunDisc ref={setSun} />
      <Effects lowFx={lowFx} sun={sun} />
    </>
  );
}
