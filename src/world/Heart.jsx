import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { scroll, shared } from '../store';
import { rng, smoothstep } from '../lib/math';
import { beatPhase, now } from '../lib/beat';
import { glowTexture, toonRamp } from '../lib/textures';
import { NOISE, glowPointsMaterial, pointsGeometry } from '../lib/shaders';
import { HEART_POS } from './layout';
import { StableLight } from './StableLight';

/** Project a sphere onto the implicit heart surface (x²+9/4z²+y²−1)³ − x²y³ − 9/80·z²y³ = 0. */
function buildHeartGeometry() {
  const g = new THREE.SphereGeometry(1, 160, 120);
  const pos = g.attributes.position;
  const v = new THREE.Vector3();
  const f = (x, y, z) => {
    const a = x * x + 2.25 * z * z + y * y - 1;
    return a * a * a - x * x * y * y * y - 0.1125 * z * z * y * y * y;
  };
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    let r = 0.02;
    while (r < 2 && f(v.x * r, v.y * r, v.z * r) < 0) r += 0.02;
    let lo = r - 0.02;
    let hi = r;
    for (let k = 0; k < 12; k++) {
      const m = (lo + hi) / 2;
      if (f(v.x * m, v.y * m, v.z * m) < 0) lo = m;
      else hi = m;
    }
    const rr = (lo + hi) / 2;
    pos.setXYZ(i, v.x * rr, v.y * rr, v.z * rr);
  }
  g.computeVertexNormals();
  return g;
}

function heartMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: shared.uTime, uBeat: shared.uBeat },
    vertexShader: /* glsl */ `
      uniform float uTime, uBeat;
      varying vec3 vN, vPos, vView;
      ${NOISE}
      void main(){
        vec3 p = position;
        float n = snoise(p * 2.0 + uTime * 0.15);
        p += normal * (n * 0.03);
        vPos = position;
        vN = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vView = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime, uBeat;
      varying vec3 vN, vPos, vView;
      ${NOISE}
      void main(){
        vec3 N = normalize(vN);
        vec3 V = normalize(vView);
        float fres = pow(1.0 - max(dot(N, V), 0.0), 2.4);
        float v1 = pow(1.0 - abs(snoise(vPos * 2.6)), 12.0);
        float v2 = pow(1.0 - abs(snoise(vPos * 6.5 + 3.0)), 18.0);
        float veins = v1 + 0.6 * v2;
        float mott = snoise(vPos * 5.0) * 0.5 + 0.5;
        vec3 base = mix(vec3(0.28, 0.015, 0.03), vec3(0.72, 0.05, 0.07), mott);
        vec3 L = normalize(vec3(0.5, 0.7, 0.6));
        float diff = max(dot(N, L), 0.0) * 0.75 + 0.25;
        vec3 col = base * diff;
        col += vec3(1.0, 0.75, 0.7) * pow(max(dot(reflect(-L, N), V), 0.0), 36.0) * 0.55;
        col += vec3(1.0, 0.22, 0.14) * veins * (0.35 + 1.8 * uBeat);
        col += vec3(1.0, 0.32, 0.2) * fres * (0.7 + 1.6 * uBeat);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

function vessel(points, radius) {
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), 40, radius, 14, false);
}

function Ribcage() {
  const ramp = toonRamp();
  const ribs = useMemo(() => {
    const out = [];
    const N = 9;
    for (let i = 0; i < N; i++) {
      const y = 4.4 - i * 0.98;
      const k = Math.sin((Math.PI * (i + 1)) / (N + 1));
      const rx = 7.6 + 2.4 * k;
      const rz = rx * 0.92;
      [-1, 1].forEach((s) => {
        const pts = [];
        for (let j = 0; j <= 16; j++) {
          const phi = 0.15 + (j / 16) * (Math.PI - 0.5);
          pts.push(new THREE.Vector3(s * rx * Math.sin(phi), y - 1.2 * (phi / Math.PI), -rz * Math.cos(phi)));
        }
        out.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 0.22 - i * 0.008, 8, false));
      });
    }
    return out;
  }, []);
  return (
    <group>
      {ribs.map((g, i) => (
        <mesh key={i} geometry={g}>
          <meshToonMaterial color="#a88a86" gradientMap={ramp} />
        </mesh>
      ))}
      {Array.from({ length: 13 }, (_, i) => (
        <mesh key={`v${i}`} position={[0, 5 - i * 0.85, -9.4]} rotation={[0.1, 0, 0]}>
          <boxGeometry args={[0.9, 0.55, 0.8]} />
          <meshToonMaterial color="#d8c4b8" gradientMap={ramp} />
        </mesh>
      ))}
    </group>
  );
}

export function Heart() {
  const root = useRef();
  const beatGroup = useRef();
  const ring1 = useRef();
  const ring2 = useRef();
  const light = useRef();
  const halo = useRef();
  const geo = useMemo(() => buildHeartGeometry(), []);
  const mat = useMemo(() => heartMaterial(), []);
  const vessels = useMemo(
    () => [
      vessel([[0.35, 0.85, -0.15], [0.3, 1.6, -0.2], [-0.2, 2.05, -0.45], [-0.9, 1.9, -0.7], [-1.1, 1.1, -0.8]], 0.2),
      vessel([[-0.3, 0.75, 0.25], [-0.45, 1.45, 0.35], [-0.95, 1.7, 0.25], [-1.5, 1.6, 0.1]], 0.17),
      vessel([[0.7, 0.5, -0.3], [0.85, 1.3, -0.35], [0.9, 2.1, -0.4]], 0.15),
    ],
    []
  );
  const blood = useMemo(() => {
    const r = rng(77);
    return pointsGeometry(
      420,
      () => {
        const v = new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize().multiplyScalar(4 + r() * 14);
        return [v.x, v.y, v.z];
      },
      () => 0.06 + r() * 0.2
    );
  }, []);
  const bloodMat = useMemo(() => glowPointsMaterial({ color: '#ff3b4a', opacity: 0.9, drift: 0.5 }), []);

  useFrame(({ clock }) => {
    const p = scroll.current;
    root.current.visible = p > 0.848;
    if (!root.current.visible) return;
    const b = shared.uBeat.value;
    const t = clock.elapsedTime;
    const s = 1 + 0.07 * b;
    beatGroup.current.scale.set(s * 1.0, s * 1.02, s);
    beatGroup.current.rotation.y = Math.sin(t * 0.3) * 0.15;
    light.current.intensity = 40 + 90 * b;
    halo.current.material.opacity = (0.35 + 0.4 * b) * smoothstep(0.83, 0.9, p);
    halo.current.scale.setScalar(26 + b * 6);
    const ph = beatPhase(now());
    [ring1.current, ring2.current].forEach((r, i) => {
      const age = (ph - (i ? 0.2 : 0.02) + 1) % 1;
      r.scale.setScalar(3 + age * 12);
      r.material.opacity = Math.max(0, 1 - age * 1.4) * 0.6 * (i ? 0.6 : 1);
    });
  });

  return (
    <group ref={root} position={HEART_POS}>
      <group ref={beatGroup}>
        <group rotation={[0.18, 0.2, -0.38]} scale={[2.3, 2.55, 1.95]}>
          <mesh geometry={geo} material={mat} />
          {vessels.map((g, i) => (
            <mesh key={i} geometry={g} material={mat} />
          ))}
        </group>
      </group>
      <Ribcage />
      <mesh ref={ring1}>
        <torusGeometry args={[1, 0.012, 6, 96]} />
        <meshBasicMaterial color={[2.5, 0.4, 0.4]} transparent toneMapped={false} depthWrite={false} blending={THREE.AdditiveBlending} />
      </mesh>
      <mesh ref={ring2}>
        <torusGeometry args={[1, 0.01, 6, 96]} />
        <meshBasicMaterial color={[2.5, 0.5, 0.4]} transparent toneMapped={false} depthWrite={false} blending={THREE.AdditiveBlending} />
      </mesh>
      <sprite ref={halo} position={[0, 0, -4]}>
        <spriteMaterial map={glowTexture()} color="#ff2038" transparent blending={THREE.AdditiveBlending} depthWrite={false} fog={false} />
      </sprite>
      <points geometry={blood} material={bloodMat} />
      <StableLight ref={light} position={[0, 0.5, 3]} color="#ff3040" distance={30} decay={1.6} />
    </group>
  );
}
