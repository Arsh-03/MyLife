import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { scroll, shared } from '../store';
import { rng, smoothstep, win } from '../lib/math';
import { NOISE, glowPointsMaterial, pointsGeometry } from '../lib/shaders';
import { StableLight } from './StableLight';

export function Womb() {
  const group = useRef();
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { uTime: shared.uTime, uBeat: shared.uBeat, uOpacity: { value: 0 } },
        side: THREE.BackSide,
        transparent: true,
        vertexShader: /* glsl */ `
          varying vec3 vPos;
          void main(){ vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
        `,
        fragmentShader: /* glsl */ `
          uniform float uTime, uBeat, uOpacity;
          varying vec3 vPos;
          ${NOISE}
          void main(){
            vec3 d = normalize(vPos);
            vec3 p = d * 2.2;
            float n = snoise(p * 1.4 + vec3(0.0, uTime * 0.05, 0.0));
            float r1 = 1.0 - abs(snoise(p * 2.3 + n * 0.45));
            float r2 = 1.0 - abs(snoise(p * 5.5 + 10.0 + n * 0.3));
            float veins = pow(r1, 9.0) + pow(r2, 14.0) * 0.6;
            vec3 base = mix(vec3(0.09, 0.004, 0.012), vec3(0.4, 0.03, 0.06), n * 0.5 + 0.5);
            vec3 col = base + vec3(1.0, 0.2, 0.24) * veins * (0.3 + 1.0 * uBeat);
            col += vec3(1.0, 0.5, 0.4) * pow(max(d.y, 0.0), 6.0) * 0.3;
            col *= 0.85 + 0.25 * uBeat;
            gl_FragColor = vec4(col, uOpacity);
          }
        `,
      }),
    []
  );

  const fluid = useMemo(() => {
    const r = rng(41);
    return pointsGeometry(
      600,
      () => {
        const v = new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize().multiplyScalar(3 + r() * 24);
        return [v.x, v.y, v.z];
      },
      () => 0.08 + r() * 0.25
    );
  }, []);
  const fluidMat = useMemo(() => glowPointsMaterial({ color: '#ff8a9a', opacity: 0.8, drift: 0.6 }), []);
  const fluidRef = useRef();

  useFrame((_, dt) => {
    const p = scroll.current;
    group.current.visible = p > 0.105 && p < 0.29;
    material.uniforms.uOpacity.value = smoothstep(0.11, 0.155, p);
    fluidMat.uniforms.uOpacity.value = 0.8 * win(p, 0.175, 0.27, 0.01);
    fluidRef.current.rotation.y += dt * 0.03;
  });

  return (
    <group ref={group}>
      <mesh material={material} renderOrder={-5}>
        <sphereGeometry args={[30, 96, 64]} />
      </mesh>
      <points ref={fluidRef} geometry={fluid} material={fluidMat} />
      <StableLight color="#ff4d5e" intensity={60} distance={60} decay={1.5} />
    </group>
  );
}

export function Tunnel() {
  const group = useRef();
  const rings = useMemo(() => {
    const a = new THREE.Color('#ff3d64');
    const b = new THREE.Color('#ffc46b');
    const c = new THREE.Color('#ffffff');
    return Array.from({ length: 38 }, (_, i) => {
      const t = i / 37;
      const col = t < 0.6 ? a.clone().lerp(b, t / 0.6) : b.clone().lerp(c, (t - 0.6) / 0.4);
      return { z: -30 - i * 3, color: col.multiplyScalar(2.2 + t * 1.5), r: 5.2 - t * 1.2 };
    });
  }, []);
  const spiral = useMemo(() => {
    const r = rng(17);
    return pointsGeometry(
      700,
      (i) => {
        const z = -30 - (i / 700) * 112;
        const a = i * 0.35 + r() * 0.3;
        const rad = 3 + r() * 2.5;
        return [Math.cos(a) * rad, 0.8 + Math.sin(a) * rad, z];
      },
      () => 0.1 + r() * 0.2
    );
  }, []);
  const spiralMat = useMemo(() => glowPointsMaterial({ color: '#ffd9b0', opacity: 1, drift: 0.1 }), []);

  useFrame(({ clock }) => {
    const p = scroll.current;
    group.current.visible = p > 0.24 && p < 0.32;
    if (!group.current.visible) return;
    const t = clock.elapsedTime;
    group.current.children.forEach((m, i) => {
      if (!m.userData.ring) return;
      const s = 1 + 0.12 * Math.sin(t * 5 - i * 0.55);
      m.scale.set(s, s, 1);
      m.rotation.z = t * 0.2 * (i % 2 ? 1 : -1);
    });
  });

  return (
    <group ref={group}>
      {rings.map((r, i) => (
        <mesh key={i} position={[0, 0.8, r.z]} userData={{ ring: true }}>
          <torusGeometry args={[r.r, 0.045, 8, 96]} />
          <meshBasicMaterial color={r.color} toneMapped={false} fog={false} />
        </mesh>
      ))}
      <points geometry={spiral} material={spiralMat} />
    </group>
  );
}
