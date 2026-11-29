import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
// painted look: no ink outlines
const Outlines = () => null;
import { scroll } from '../store';
import { rng } from '../lib/math';
import { glowTexture, rayTexture, toonRamp } from '../lib/textures';
import { glowPointsMaterial, pointsGeometry } from '../lib/shaders';
import { CloudField } from './Clouds';

function pageTexture(side) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 340;
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(side > 0 ? 0 : 256, 0, side > 0 ? 256 : 0, 0);
  grd.addColorStop(0, '#e8dcc0');
  grd.addColorStop(0.12, '#fbf4e2');
  grd.addColorStop(1, '#fffaf0');
  g.fillStyle = grd;
  g.fillRect(0, 0, 256, 340);
  g.strokeStyle = 'rgba(200,160,90,0.35)';
  g.lineWidth = 1.5;
  g.strokeRect(22, 22, 212, 296);
  if (side > 0) {
    g.fillStyle = 'rgba(150,110,60,0.55)';
    g.textAlign = 'center';
    g.font = 'italic 500 22px "Cormorant Garamond", serif';
    g.fillText('Chapter One', 128, 70);
    g.fillRect(98, 84, 60, 1);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** The book of a life, open on its first blank page, pages turning by themselves. */
function BookOfLife() {
  const ramp = toonRamp();
  const flips = useRef([]);
  const texL = useMemo(() => pageTexture(-1), []);
  const texR = useMemo(() => pageTexture(1), []);
  const texFlip = useMemo(() => pageTexture(0), []);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const settle = scroll.current > 0.07 ? 0 : 1; // pages stop once the word lifts
    flips.current.forEach((f, i) => {
      if (!f) return;
      const ph = ((t * 0.22 + i / 3) % 1);
      const k = settle ? Math.min(1, Math.max(0, (ph - 0.25) / 0.5)) : 0;
      const e = k * k * (3 - 2 * k);
      f.rotation.y = -0.06 - e * (Math.PI - 0.12);
      f.visible = settle > 0 && k > 0 && k < 1;
    });
  });
  return (
    <group position={[0, 198.6, -0.5]} rotation={[-1.05, 0, 0]}>
      {[-1, 1].map((sd) => (
        <group key={sd} rotation={[0, sd * 0.1, 0]}>
          <mesh position={[sd * 2.3, 0, -0.32]}>
            <boxGeometry args={[4.7, 6.1, 0.2]} />
            <meshToonMaterial color="#7a1f2b" gradientMap={ramp} />
            <Outlines thickness={0.05} color="#d9a441" />
          </mesh>
          <mesh position={[sd * 2.15, 0, 0]}>
            <boxGeometry args={[4.2, 5.7, 0.42]} />
            <meshToonMaterial color="#f3e8cf" gradientMap={ramp} />
            <Outlines thickness={0.03} color="#8a6a3a" />
          </mesh>
          <mesh position={[sd * 2.15, 0, 0.215]}>
            <planeGeometry args={[4.2, 5.7]} />
            <meshBasicMaterial map={sd > 0 ? texR : texL} color={[0.86, 0.84, 0.78]} toneMapped={false} />
          </mesh>
        </group>
      ))}
      {[0, 1, 2].map((i) => (
        <group key={i} ref={(el) => (flips.current[i] = el)} position={[0, 0, 0.24 + i * 0.01]}>
          <mesh position={[2.1, 0, 0]}>
            <planeGeometry args={[4.2, 5.7]} />
            <meshBasicMaterial map={texFlip} color={[0.86, 0.84, 0.78]} side={THREE.DoubleSide} toneMapped={false} />
          </mesh>
        </group>
      ))}
      {/* ribbon bookmark */}
      <mesh position={[0.25, -3.6, 0.25]} rotation={[0, 0, 0.08]}>
        <planeGeometry args={[0.32, 2.6]} />
        <meshToonMaterial color="#c4243c" gradientMap={ramp} side={THREE.DoubleSide} />
      </mesh>
      <sprite position={[2.1, 0, 1.2]} scale={[9, 9, 1]}>
        <spriteMaterial map={glowTexture()} color="#ffe2a8" transparent opacity={0.3} blending={THREE.AdditiveBlending} depthWrite={false} fog={false} />
      </sprite>
    </group>
  );
}

function GodRays() {
  const group = useRef();
  const rays = useMemo(() => {
    const r = rng(11);
    return Array.from({ length: 9 }, (_, i) => ({
      x: (i - 4) * 9 + (r() - 0.5) * 6,
      w: 5 + r() * 9,
      rz: (i - 4) * 0.09,
      phase: r() * 6.28,
      o: 0.06 + r() * 0.08,
    }));
  }, []);
  const map = rayTexture();
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    group.current.children.forEach((m, i) => {
      m.material.opacity = rays[i].o * (0.6 + 0.4 * Math.sin(t * 0.5 + rays[i].phase));
    });
  });
  return (
    <group ref={group} position={[0, 236, -40]}>
      {rays.map((r, i) => (
        <mesh key={i} position={[r.x, -60, 0]} rotation={[0, 0, r.rz]}>
          <planeGeometry args={[r.w, 150]} />
          <meshBasicMaterial
            map={map}
            color="#fff1c8"
            transparent
            opacity={r.o}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            fog={false}
          />
        </mesh>
      ))}
    </group>
  );
}

export function Heaven() {
  const group = useRef();
  const motes = useMemo(() => {
    const r = rng(5);
    return pointsGeometry(
      500,
      () => [(r() - 0.5) * 90, 182 + r() * 50, -50 + r() * 75],
      () => 0.25 + r() * 0.5
    );
  }, []);
  const moteMat = useMemo(() => glowPointsMaterial({ color: '#ffd98a', opacity: 0.9, drift: 0.8 }), []);

  const seaClouds = useMemo(() => {
    const r = rng(21);
    const items = [];
    for (let i = 0; i < 110; i++) {
      const a = r() * Math.PI * 2;
      const d = 18 + r() * 230;
      items.push({ pos: [Math.cos(a) * d, 176 + r() * 16, Math.sin(a) * d - 20], scale: 30 + r() * 55 });
    }
    for (let i = 0; i < 28; i++) {
      const a = r() * Math.PI * 2;
      const d = 90 + r() * 200;
      items.push({ pos: [Math.cos(a) * d, 205 + r() * 40, Math.sin(a) * d - 60], scale: 40 + r() * 50, alpha: 0.85 });
    }
    return items;
  }, []);

  const fallClouds = useMemo(() => {
    const r = rng(23);
    return Array.from({ length: 150 }, () => {
      const a = r() * Math.PI * 2;
      const d = 7 + Math.pow(r(), 1.6) * 80;
      return { pos: [Math.cos(a) * d, 36 + r() * 136, Math.sin(a) * d], scale: 12 + r() * 30, alpha: 0.95 };
    });
  }, []);

  useFrame(() => {
    group.current.visible = scroll.current < 0.13;
  });

  return (
    <>
      <group ref={group}>
        <BookOfLife />
        <GodRays />
        <sprite position={[0, 232, -150]} scale={[150, 150, 1]}>
          <spriteMaterial
            map={glowTexture()}
            color="#fff0c4"
            transparent
            opacity={0.5}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            fog={false}
          />
        </sprite>
        <points geometry={motes} material={moteMat} />
      </group>
      <CloudField items={seaClouds} from={0} to={0.13} />
      <CloudField items={fallClouds} from={0.07} to={0.19} />
    </>
  );
}
