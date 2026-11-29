import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { scroll, shared } from '../store';
import { sampleVec3, smoothstep, win, clamp } from '../lib/math';
import { glowTexture } from '../lib/textures';
import { glowPointsMaterial } from '../lib/shaders';
import { SOUL_KEYS } from './layout';
import { StableLight } from './StableLight';

function ghostMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uOpacity: { value: 0 }, uBeat: shared.uBeat },
    vertexShader: /* glsl */ `
      varying vec3 vN; varying vec3 vV;
      void main(){
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity; uniform float uBeat;
      varying vec3 vN; varying vec3 vV;
      void main(){
        float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.2);
        vec3 col = mix(vec3(1.0, 0.55, 0.45), vec3(1.0, 0.9, 0.7), f) * (0.25 + f * 2.2) * (1.0 + uBeat*0.25);
        gl_FragColor = vec4(col, uOpacity * (0.15 + f));
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

/** A curled newborn, drawn only as light. */
function Baby({ material }) {
  return (
    <group rotation={[0.2, 0, -0.5]} scale={1.35}>
      <mesh material={material} position={[0.38, 0.62, 0]}>
        <sphereGeometry args={[0.55, 32, 24]} />
      </mesh>
      <mesh material={material} position={[0, -0.15, 0]} scale={[0.6, 0.78, 0.5]} rotation={[0, 0, 0.35]}>
        <sphereGeometry args={[1, 32, 24]} />
      </mesh>
      <mesh material={material} position={[-0.15, -0.62, 0.32]} rotation={[1.2, 0, 0.9]}>
        <capsuleGeometry args={[0.2, 0.55, 6, 12]} />
      </mesh>
      <mesh material={material} position={[0.1, -0.7, -0.2]} rotation={[1.0, 0.3, 1.1]}>
        <capsuleGeometry args={[0.19, 0.5, 6, 12]} />
      </mesh>
      <mesh material={material} position={[0.42, 0.05, 0.36]} rotation={[0.4, 0, -0.6]}>
        <capsuleGeometry args={[0.12, 0.42, 6, 12]} />
      </mesh>
    </group>
  );
}

const TRAIL = 160;

/** The first word of the story: a light that lifts off the page and falls into a life. */
export function Soul() {
  const root = useRef();
  const glowA = useRef();
  const glowB = useRef();
  const core = useRef();
  const pos = useMemo(() => new THREE.Vector3(), []);
  const ghost = useMemo(() => ghostMaterial(), []);

  const trail = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TRAIL * 3).fill(9999), 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(TRAIL), 1));
    g.setAttribute('aSeed', new THREE.BufferAttribute(Float32Array.from({ length: TRAIL }, Math.random), 1));
    return g;
  }, []);
  const trailMat = useMemo(() => glowPointsMaterial({ color: '#ffd7a0', opacity: 1, drift: 0.15 }), []);
  const trailHead = useRef(0);

  useFrame((state, delta) => {
    const p = scroll.current;
    const t = state.clock.elapsedTime;
    const dt = Math.min(delta, 0.05);
    root.current.visible = p < 0.315;
    if (!root.current.visible) return;

    sampleVec3(SOUL_KEYS, p, pos);
    root.current.position.copy(pos);

    const light = smoothstep(0.06, 0.16, p);
    const beat = shared.uBeat.value * win(p, 0.17, 0.3, 0.01);
    const babyAmt = win(p, 0.205, 0.25, 0.012);
    const resting = 1 - smoothstep(0.065, 0.085, p); // a soft shimmer while still on the page
    const coreS = (0.14 + light * 0.46 + resting * Math.sin(t * 2.4) * 0.03) * (1 + beat * 0.15) * (1 - babyAmt * 0.6);
    core.current.scale.setScalar(Math.max(coreS, 0.001));
    glowA.current.scale.setScalar(2.2 + light * 7.5 + beat * 2);
    glowA.current.material.opacity = 0.45 + light * 0.55;
    glowB.current.scale.setScalar(7 + light * 25 + beat * 6);
    glowB.current.material.opacity = 0.12 + light * 0.3;
    ghost.uniforms.uOpacity.value = babyAmt;

    const tp = trail.attributes.position;
    const ts = trail.attributes.aSize;
    const emitting = win(p, 0.075, 0.3, 0.01) * clamp(Math.abs(scroll.velocity) * 40);
    if (emitting > 0.05) {
      for (let k = 0; k < 2; k++) {
        const i = trailHead.current++ % TRAIL;
        tp.setXYZ(i, pos.x + (Math.random() - 0.5) * 1.2, pos.y + (Math.random() - 0.5) * 1.2, pos.z + (Math.random() - 0.5) * 1.2);
        ts.setX(i, 0.4 + Math.random() * 0.8);
      }
    }
    for (let i = 0; i < TRAIL; i++) ts.setX(i, ts.getX(i) * (1 - dt * 0.9));
    tp.needsUpdate = true;
    ts.needsUpdate = true;
  });

  return (
    <>
      <group ref={root}>
        <mesh ref={core}>
          <sphereGeometry args={[1, 24, 16]} />
          <meshBasicMaterial color={[4, 3.2, 2.4]} toneMapped={false} />
        </mesh>
        <Baby material={ghost} />
        <sprite ref={glowA}>
          <spriteMaterial map={glowTexture()} color="#ffe2b0" transparent blending={THREE.AdditiveBlending} depthWrite={false} fog={false} />
        </sprite>
        <sprite ref={glowB}>
          <spriteMaterial map={glowTexture()} color="#ff9a7a" transparent blending={THREE.AdditiveBlending} depthWrite={false} fog={false} />
        </sprite>
        <StableLight color="#ffd0a0" intensity={30} distance={40} decay={2} />
      </group>
      <points geometry={trail} material={trailMat} frustumCulled={false} />
    </>
  );
}
