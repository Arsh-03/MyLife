import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { scroll, shared } from '../store';
import { currentEnv } from './Atmosphere';

/*
  Birds far off in the daytime sky: a few flocks in loose V-formations crossing
  the road ahead, flapping, gliding, flapping again. Only by day, and never under the sea.
*/
const FLOCKS = 4;
const PER_FLOCK = 11;

export function Birds() {
  const ref = useRef();
  const geometry = useMemo(() => {
    // one bird pointing along +x: a slim body and two wings (wing tips carry the flap)
    const pos = [
      // body
      0.55, 0, 0, -0.5, 0.04, 0, -0.5, -0.04, 0,
      // left wing
      0.12, 0, 0, -0.18, 0, 0, -0.1, 0, 1.1,
      // right wing
      0.12, 0, 0, -0.1, 0, -1.1, -0.18, 0, 0,
    ];
    const tip = [0, 0, 0, 0, 0, 1, 0, 1, 0];
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aTip', new THREE.Float32BufferAttribute(tip, 1));
    const flock = new Float32Array(FLOCKS * PER_FLOCK);
    const slot = new Float32Array(FLOCKS * PER_FLOCK * 2);
    for (let f = 0; f < FLOCKS; f++)
      for (let k = 0; k < PER_FLOCK; k++) {
        const i = f * PER_FLOCK + k;
        flock[i] = f;
        // a V: the leader first, then alternating arms trailing back
        const rank = Math.ceil(k / 2);
        const arm = k === 0 ? 0 : k % 2 ? 1 : -1;
        slot[i * 2] = -rank * 2.4 + Math.sin(i * 12.9) * 0.6;
        slot[i * 2 + 1] = arm * rank * 2.2 + Math.cos(i * 7.3) * 0.5;
      }
    g.setAttribute('aFlock', new THREE.InstancedBufferAttribute(flock, 1));
    g.setAttribute('aSlot', new THREE.InstancedBufferAttribute(slot, 2));
    g.instanceCount = FLOCKS * PER_FLOCK;
    return g;
  }, []);
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: {
          uTime: shared.uTime,
          uCam: { value: new THREE.Vector3() },
          uShow: { value: 0 },
          uCol: { value: new THREE.Color('#2e2c33') },
        },
        vertexShader: /* glsl */ `
          attribute float aTip, aFlock;
          attribute vec2 aSlot;
          uniform float uTime;
          uniform vec3 uCam;
          varying float vFade;
          void main(){
            float f = aFlock;
            float speed = 7.0 + f * 1.3;
            float dir = mod(f, 2.0) < 0.5 ? 1.0 : -1.0; // some flocks fly left, some right
            float span = 520.0;
            float x = mod(uTime * speed + f * 137.0, span) - span * 0.5;
            vec3 centre = vec3(uCam.x + dir * x, uCam.y + 28.0 + f * 7.0 + sin(uTime * 0.2 + f) * 3.0, uCam.z - 150.0 - f * 45.0);
            // flap for a while, glide for a while, each bird a little out of step
            float ph = uTime * 7.5 + aSlot.x * 0.9 + aSlot.y * 0.7;
            float glide = smoothstep(0.2, 0.6, sin(uTime * 0.6 + f * 2.0 + aSlot.y * 0.1));
            float flap = sin(ph) * mix(0.9, 0.12, glide);
            vec3 p = position;
            p.y += aTip * flap;
            p.x *= dir;
            vec3 w = centre + vec3(aSlot.x * dir, sin(uTime * 0.9 + aSlot.y) * 0.4, aSlot.y) + p * 1.25;
            vFade = 1.0 - smoothstep(span * 0.32, span * 0.5, abs(x));
            gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uShow;
          uniform vec3 uCol;
          varying float vFade;
          void main(){
            gl_FragColor = vec4(uCol, 0.85 * uShow * vFade);
          }
        `,
      }),
    []
  );
  useFrame(({ camera }) => {
    const q = scroll.current;
    // by day only: the sun must be up and glowing, the stars out of sight
    const day = THREE.MathUtils.clamp((currentEnv.glow - 0.15) / 0.3, 0, 1) * THREE.MathUtils.clamp(1 - currentEnv.stars * 2, 0, 1) * THREE.MathUtils.clamp(currentEnv.sunDir.y * 6, 0, 1);
    const inJourney = q > 0.325 && q < 0.84 && scroll.lake < 0.02 ? 1 : 0;
    material.uniforms.uShow.value = day * inJourney;
    ref.current.visible = material.uniforms.uShow.value > 0.01;
    material.uniforms.uCam.value.copy(camera.position);
    // a little darker against a bright sky, softer at dusk
    material.uniforms.uCol.value.copy(currentEnv.fog).multiplyScalar(0.35);
  });
  return <mesh ref={ref} geometry={geometry} material={material} frustumCulled={false} />;
}
