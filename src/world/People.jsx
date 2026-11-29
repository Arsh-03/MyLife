import React, { useContext, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { scroll } from '../store';
import { rng, smoothstep, clamp } from '../lib/math';
import { glowTexture } from '../lib/textures';
import { segZ, pathX, elevAt, terrainH } from './layout';

/* =====================================================================
   PEOPLE — a small posable figure, and the story moments built with it.
   Figures are deliberately faceless and simple (like gallery mannequins)
   so that anyone can see themselves in them.
   ===================================================================== */

const GEO = {
  torso: new THREE.CapsuleGeometry(0.16, 0.36, 6, 14).translate(0, 0.3, 0),
  head: new THREE.SphereGeometry(0.12, 20, 16),
  hair: new THREE.SphereGeometry(0.128, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
  upper: new THREE.CapsuleGeometry(0.052, 0.22, 4, 10).translate(0, -0.15, 0),
  lower: new THREE.CapsuleGeometry(0.045, 0.2, 4, 10).translate(0, -0.13, 0),
  hand: new THREE.SphereGeometry(0.05, 10, 8),
  thigh: new THREE.CapsuleGeometry(0.068, 0.3, 4, 10).translate(0, -0.21, 0),
  shin: new THREE.CapsuleGeometry(0.056, 0.3, 4, 10).translate(0, -0.21, 0),
  foot: new THREE.BoxGeometry(0.1, 0.06, 0.22).translate(0, -0.45, 0.05),
  shadow: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
};

const matCache = {};
const mat = (color) =>
  matCache[color] || (matCache[color] = new THREE.MeshStandardMaterial({ color, roughness: 0.82, metalness: 0 }));
const shadowMat = new THREE.MeshBasicMaterial({ map: null, color: '#000000', transparent: true, opacity: 0.32, depthWrite: false });

const KEYS = ['spineX', 'headX', 'lsx', 'lsz', 'rsx', 'rsz', 'lex', 'rex', 'lhx', 'rhx', 'lkx', 'rkx', 'bob'];

function poseTarget(name, t, ph) {
  const o = { spineX: 0, headX: 0, lsx: 0, lsz: 0.1, rsx: 0, rsz: -0.1, lex: -0.1, rex: -0.1, lhx: 0, rhx: 0, lkx: 0, rkx: 0, bob: 0 };
  const s = Math.sin(t * 1.3 + ph);
  switch (name) {
    case 'idle':
      o.lsz = 0.1 + 0.02 * s;
      o.rsz = -0.1 - 0.02 * s;
      o.bob = 0.008 * s;
      break;
    case 'sad':
      o.spineX = 0.16;
      o.headX = 0.5;
      o.lsz = 0.05;
      o.rsz = -0.05;
      o.bob = 0.004 * s;
      break;
    case 'walk':
    case 'trudge': {
      const slow = name === 'trudge';
      const w = Math.sin(t * (slow ? 3.4 : 5.5) + ph);
      const a = slow ? 0.38 : 0.5;
      o.lhx = -a * w;
      o.rhx = a * w;
      o.lkx = Math.max(0, w) * 0.8 + 0.12;
      o.rkx = Math.max(0, -w) * 0.8 + 0.12;
      o.lsx = (slow ? 0.25 : 0.45) * w;
      o.rsx = -(slow ? 0.25 : 0.45) * w;
      o.lex = -0.35;
      o.rex = -0.35;
      o.bob = Math.abs(w) * 0.03;
      o.spineX = slow ? 0.32 : 0.06;
      o.headX = slow ? 0.28 : 0;
      break;
    }
    case 'wave':
      o.rsz = -2.55 + 0.28 * Math.sin(t * 7 + ph);
      o.rex = -0.35;
      o.lsz = 0.12;
      o.bob = 0.01 * s;
      o.headX = -0.08;
      break;
    case 'cheer': {
      const c = Math.sin(t * 6 + ph);
      o.lsz = 2.6 + 0.15 * c;
      o.rsz = -2.6 - 0.15 * c;
      o.lex = -0.2;
      o.rex = -0.2;
      o.bob = Math.abs(Math.sin(t * 3 + ph)) * 0.07;
      o.headX = -0.15;
      break;
    }
    case 'talk':
      o.rsx = -0.7 + 0.25 * Math.sin(t * 2.2 + ph);
      o.rex = -1.3;
      o.lsz = 0.12;
      o.headX = 0.06 * Math.sin(t * 1.5 + ph);
      o.bob = 0.006 * s;
      break;
    case 'swing':
      o.rsz = -2.95;
      o.rsx = -0.15;
      o.rex = 0;
      o.lsz = 1.15;
      o.lsx = -0.5;
      o.lex = -0.6;
      o.lhx = -1.0;
      o.rhx = -0.45;
      o.lkx = 1.5;
      o.rkx = 0.8;
      o.spineX = -0.12;
      o.headX = -0.2;
      break;
    case 'hero':
      o.lsz = 0.75;
      o.rsz = -0.75;
      o.lsx = 0.25;
      o.rsx = 0.25;
      o.lex = -1.9;
      o.rex = -1.9;
      o.headX = -0.18;
      o.spineX = -0.05;
      o.bob = 0.004 * s;
      break;
    case 'release':
      o.lsx = -2.35;
      o.rsx = -2.35;
      o.lsz = 0.18;
      o.rsz = -0.18;
      o.lex = -0.25;
      o.rex = -0.25;
      o.headX = -0.45;
      o.bob = 0.005 * s;
      break;
    default:
      break;
  }
  return o;
}

/**
 * A figure. `pose` is a ref whose .current = { name, phase } can change any time;
 * the figure blends smoothly into the new pose.
 */
export function Person({ pose, colors = {}, child = false, shadow = true, ...props }) {
  const c = { skin: '#e2bf9e', hair: '#2b211c', top: '#4f6d8f', bottom: '#2f3640', shoe: '#2a2522', ...colors };
  const r = {
    hips: useRef(), spine: useRef(), head: useRef(), ls: useRef(), rs: useRef(), le: useRef(), re: useRef(),
    lh: useRef(), rh: useRef(), lk: useRef(), rk: useRef(),
  };
  const cur = useRef(Object.fromEntries(KEYS.map((k) => [k, 0])));
  useFrame(({ clock }, delta) => {
    const p = pose?.current || { name: 'idle', phase: 0 };
    const tgt = poseTarget(p.name, clock.elapsedTime, p.phase || 0);
    const k = 1 - Math.exp(-Math.min(delta, 0.05) * 7);
    KEYS.forEach((key) => (cur.current[key] += (tgt[key] - cur.current[key]) * k));
    const v = cur.current;
    if (!r.hips.current) return;
    r.hips.current.position.y = 0.92 + v.bob;
    r.spine.current.rotation.x = v.spineX;
    r.head.current.rotation.x = v.headX;
    r.ls.current.rotation.set(v.lsx, 0, v.lsz);
    r.rs.current.rotation.set(v.rsx, 0, v.rsz);
    r.le.current.rotation.x = v.lex;
    r.re.current.rotation.x = v.rex;
    r.lh.current.rotation.x = v.lhx;
    r.rh.current.rotation.x = v.rhx;
    r.lk.current.rotation.x = v.lkx;
    r.rk.current.rotation.x = v.rkx;
  });
  const headScale = child ? 1.25 : 1;
  return (
    <group {...props}>
      <group scale={child ? 0.62 : 1}>
        <group ref={r.hips} position={[0, 0.92, 0]}>
          <group ref={r.spine}>
            <mesh geometry={GEO.torso} material={mat(c.top)} />
            <group ref={r.head} position={[0, 0.72, 0]} scale={headScale}>
              <mesh geometry={GEO.head} material={mat(c.skin)} />
              <mesh geometry={GEO.hair} material={mat(c.hair)} position={[0, 0.012, -0.012]} />
            </group>
            {[
              [r.ls, r.le, 0.215],
              [r.rs, r.re, -0.215],
            ].map(([sh, el, x], i) => (
              <group key={i} ref={sh} position={[x, 0.56, 0]}>
                <mesh geometry={GEO.upper} material={mat(c.top)} />
                <group ref={el} position={[0, -0.3, 0]}>
                  <mesh geometry={GEO.lower} material={mat(c.top)} />
                  <mesh geometry={GEO.hand} material={mat(c.skin)} position={[0, -0.28, 0]} />
                </group>
              </group>
            ))}
          </group>
          {[
            [r.lh, r.lk, 0.09],
            [r.rh, r.rk, -0.09],
          ].map(([hp, kn, x], i) => (
            <group key={i} ref={hp} position={[x, 0, 0]}>
              <mesh geometry={GEO.thigh} material={mat(c.bottom)} />
              <group ref={kn} position={[0, -0.43, 0]}>
                <mesh geometry={GEO.shin} material={mat(c.bottom)} />
                <mesh geometry={GEO.foot} material={mat(c.shoe)} />
              </group>
            </group>
          ))}
        </group>
      </group>
      {shadow && <mesh geometry={GEO.shadow} material={shadowMat} position={[0, 0.02, 0]} scale={child ? 0.6 : 0.95} />}
    </group>
  );
}
shadowMat.map = null;
// a soft round shadow
setTimeout(() => {
  shadowMat.map = glowTexture();
  shadowMat.needsUpdate = true;
}, 0);

const usePose = (name, phase = 0) => useRef({ name, phase });

/** The side of the road the camera is turning toward at z (so things placed there are in view). */
const inside = (z) => (pathX(z) - pathX(z + 30) >= 0 ? 1 : -1);
/** A spot beside the road at year-progress t, on the inside of the bend. */
function spotAt(s, t, off) {
  const z = segZ(s, t);
  const side = inside(z);
  const x = pathX(z) + side * off;
  return { x, z, y: terrainH(x, z), side };
}

/* ============================================================ the moments */

const OUTFITS = [
  { top: '#c0564a', bottom: '#2f3a4a', hair: '#1f1814' },
  { top: '#e0b44c', bottom: '#384152', hair: '#3a2a20' },
  { top: '#5a8f6a', bottom: '#2c2c34', hair: '#141110' },
  { top: '#7b6bb0', bottom: '#3b3f4a', hair: '#2b1d16' },
  { top: '#e8e2d4', bottom: '#4a5a72', hair: '#20180f' },
  { top: '#3f6fa8', bottom: '#2a2f38', hair: '#382418' },
  { top: '#d98a5a', bottom: '#33363e', hair: '#1a1410' },
  { top: '#9fb5c9', bottom: '#45403a', hair: '#2e2018' },
  { top: '#b8495f', bottom: '#2d3442', hair: '#17110d' },
];

/**
 * 2012 — Spider-Man swinging through the city skyscrapers.
 * Authentic classic comic suit: vibrant red & deep navy blue, black spider chest emblem,
 * high red boots, red gloves with web-shooters, and luminous angled white mask eyes with black rims.
 * Fluid double-pendulum physics, forward momentum, dynamic bank angles, and zero teleportation.
 */
const eyeShape = (() => {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.quadraticCurveTo(0.032, -0.016, 0.062, 0.012);
  s.lineTo(0.055, 0.046);
  s.quadraticCurveTo(0.024, 0.034, 0, 0.006);
  s.closePath();
  return s;
})();

const eyeBorderShape = (() => {
  const s = new THREE.Shape();
  const k = 1.35;
  s.moveTo(-0.006, -0.004);
  s.quadraticCurveTo(0.034 * k, -0.02 * k, 0.065 * k, 0.012 * k);
  s.lineTo(0.058 * k, 0.05 * k);
  s.quadraticCurveTo(0.024 * k, 0.038 * k, -0.006, 0.008);
  s.closePath();
  return s;
})();

const spiderShape = (() => {
  const s = new THREE.Shape();
  s.moveTo(0, 0.04);
  s.lineTo(0.01, 0.02);
  s.lineTo(0.04, 0.05); s.lineTo(0.065, 0.045); s.lineTo(0.045, 0.035); s.lineTo(0.015, 0.015);
  s.lineTo(0.05, 0.02); s.lineTo(0.075, 0.005); s.lineTo(0.05, -0.005); s.lineTo(0.015, 0.00);
  s.lineTo(0.055, -0.02); s.lineTo(0.07, -0.045); s.lineTo(0.05, -0.04); s.lineTo(0.012, -0.02);
  s.lineTo(0.04, -0.05); s.lineTo(0.05, -0.08); s.lineTo(0.035, -0.075); s.lineTo(0.008, -0.04);
  s.lineTo(0, -0.06);
  s.lineTo(-0.008, -0.04); s.lineTo(-0.035, -0.075); s.lineTo(-0.05, -0.08); s.lineTo(-0.04, -0.05);
  s.lineTo(-0.012, -0.02); s.lineTo(-0.05, -0.04); s.lineTo(-0.07, -0.045); s.lineTo(-0.055, -0.02);
  s.lineTo(-0.015, 0.00); s.lineTo(-0.05, -0.005); s.lineTo(-0.075, 0.005); s.lineTo(-0.05, 0.02);
  s.lineTo(-0.015, 0.015); s.lineTo(-0.045, 0.035); s.lineTo(-0.065, 0.045); s.lineTo(-0.04, 0.05);
  s.lineTo(-0.01, 0.02);
  s.closePath();
  return s;
})();

const SPIDER_GEO = {
  head: new THREE.SphereGeometry(0.125, 24, 20),
  eyeLens: new THREE.ShapeGeometry(eyeShape),
  eyeBorder: new THREE.ShapeGeometry(eyeBorderShape),
  spiderChest: new THREE.ShapeGeometry(spiderShape),
  torso: new THREE.CapsuleGeometry(0.162, 0.36, 8, 16).translate(0, 0.3, 0),
  flank: new THREE.CapsuleGeometry(0.08, 0.3, 6, 12),
  belt: new THREE.CylinderGeometry(0.165, 0.165, 0.06, 16),
  upperArm: new THREE.CapsuleGeometry(0.052, 0.22, 6, 12).translate(0, -0.15, 0),
  shoulderCap: new THREE.SphereGeometry(0.065, 12, 10),
  forearmGlove: new THREE.CapsuleGeometry(0.048, 0.2, 6, 12).translate(0, -0.13, 0),
  webShooter: new THREE.CylinderGeometry(0.054, 0.054, 0.035, 12),
  hand: new THREE.SphereGeometry(0.048, 12, 10),
  thigh: new THREE.CapsuleGeometry(0.068, 0.3, 6, 12).translate(0, -0.21, 0),
  knee: new THREE.SphereGeometry(0.065, 10, 8),
  shin: new THREE.CapsuleGeometry(0.056, 0.16, 6, 12).translate(0, -0.12, 0),
  boot: new THREE.CapsuleGeometry(0.058, 0.18, 6, 12).translate(0, -0.26, 0),
  foot: new THREE.BoxGeometry(0.1, 0.06, 0.22).translate(0, -0.45, 0.05),
};

const SPIDER_MATS = {
  red: new THREE.MeshStandardMaterial({ color: '#cc1624', roughness: 0.55, metalness: 0.05 }),
  blue: new THREE.MeshStandardMaterial({ color: '#163772', roughness: 0.6, metalness: 0.05 }),
  black: new THREE.MeshStandardMaterial({ color: '#090a0e', roughness: 0.7, metalness: 0.1 }),
  eyes: new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.15,
    emissive: new THREE.Color('#ffffff'),
    emissiveIntensity: 0.65,
    toneMapped: false,
  }),
  metal: new THREE.MeshStandardMaterial({ color: '#383e47', roughness: 0.35, metalness: 0.6 }),
};

function SpiderManFigure({ poseRef, ...props }) {
  const r = {
    hips: useRef(),
    spine: useRef(),
    head: useRef(),
    ls: useRef(),
    rs: useRef(),
    le: useRef(),
    re: useRef(),
    lh: useRef(),
    rh: useRef(),
    lk: useRef(),
    rk: useRef(),
  };
  const cur = useRef({
    spineX: 0, headX: 0,
    lsx: 0, lsz: 0.1, rsx: 0, rsz: -0.1, lex: -0.1, rex: -0.1,
    lhx: 0, lhz: 0, rhx: 0, rhz: 0, lkx: 0, rkx: 0,
  });

  useFrame((_, delta) => {
    const tgt = poseRef.current || {};
    const k = 1 - Math.exp(-Math.min(delta, 0.05) * 12);
    const v = cur.current;
    for (const key in tgt) {
      if (v[key] !== undefined) {
        v[key] += (tgt[key] - v[key]) * k;
      }
    }
    if (!r.hips.current) return;
    r.spine.current.rotation.x = v.spineX;
    r.head.current.rotation.x = v.headX;
    r.ls.current.rotation.set(v.lsx, 0, v.lsz);
    r.rs.current.rotation.set(v.rsx, 0, v.rsz);
    r.le.current.rotation.x = v.lex;
    r.re.current.rotation.x = v.rex;
    r.lh.current.rotation.set(v.lhx, 0, v.lhz || 0);
    r.rh.current.rotation.set(v.rhx, 0, v.rhz || 0);
    r.lk.current.rotation.x = v.lkx;
    r.rk.current.rotation.x = v.rkx;
  });

  return (
    <group {...props}>
      <group position={[0, 0.92, 0]} ref={r.hips}>
        {/* Hips / Pelvis in Blue */}
        <mesh geometry={SPIDER_GEO.thigh} material={SPIDER_MATS.blue} scale={[1.2, 0.45, 1.1]} position={[0, 0.06, 0]} />
        <mesh geometry={SPIDER_GEO.belt} material={SPIDER_MATS.red} position={[0, 0.14, 0]} />

        {/* Torso & Head */}
        <group ref={r.spine}>
          {/* Main Red Torso */}
          <mesh geometry={SPIDER_GEO.torso} material={SPIDER_MATS.red} />

          {/* Blue Side Panels */}
          <mesh geometry={SPIDER_GEO.flank} material={SPIDER_MATS.blue} position={[0.12, 0.28, -0.01]} scale={[0.55, 0.85, 0.8]} />
          <mesh geometry={SPIDER_GEO.flank} material={SPIDER_MATS.blue} position={[-0.12, 0.28, -0.01]} scale={[0.55, 0.85, 0.8]} />

          {/* Chest Black Spider Emblem */}
          <mesh geometry={SPIDER_GEO.spiderChest} material={SPIDER_MATS.black} position={[0, 0.33, 0.165]} scale={1.3} />

          {/* Back Red Spider Emblem */}
          <mesh geometry={SPIDER_GEO.spiderChest} material={SPIDER_MATS.red} position={[0, 0.33, -0.165]} rotation={[0, Math.PI, 0]} scale={1.35} />

          {/* Head & Mask */}
          <group ref={r.head} position={[0, 0.72, 0]}>
            <mesh geometry={SPIDER_GEO.head} material={SPIDER_MATS.red} />
            {/* Left Eye */}
            <group position={[-0.046, 0.015, 0.11]} rotation={[0.08, -0.32, 0.22]}>
              <mesh geometry={SPIDER_GEO.eyeBorder} material={SPIDER_MATS.black} position={[0, 0, -0.002]} />
              <mesh geometry={SPIDER_GEO.eyeLens} material={SPIDER_MATS.eyes} />
            </group>
            {/* Right Eye (Mirrored) */}
            <group position={[0.046, 0.015, 0.11]} rotation={[0.08, 0.32, -0.22]} scale={[-1, 1, 1]}>
              <mesh geometry={SPIDER_GEO.eyeBorder} material={SPIDER_MATS.black} position={[0, 0, -0.002]} />
              <mesh geometry={SPIDER_GEO.eyeLens} material={SPIDER_MATS.eyes} />
            </group>
          </group>

          {/* Left Arm */}
          <group ref={r.ls} position={[0.215, 0.56, 0]}>
            <mesh geometry={SPIDER_GEO.shoulderCap} material={SPIDER_MATS.red} />
            <mesh geometry={SPIDER_GEO.upperArm} material={SPIDER_MATS.blue} />
            <group ref={r.le} position={[0, -0.3, 0]}>
              <mesh geometry={SPIDER_GEO.forearmGlove} material={SPIDER_MATS.red} />
              <mesh geometry={SPIDER_GEO.webShooter} material={SPIDER_MATS.metal} position={[0, -0.23, 0]} />
              <mesh geometry={SPIDER_GEO.hand} material={SPIDER_MATS.red} position={[0, -0.28, 0]} />
            </group>
          </group>

          {/* Right Arm */}
          <group ref={r.rs} position={[-0.215, 0.56, 0]}>
            <mesh geometry={SPIDER_GEO.shoulderCap} material={SPIDER_MATS.red} />
            <mesh geometry={SPIDER_GEO.upperArm} material={SPIDER_MATS.blue} />
            <group ref={r.re} position={[0, -0.3, 0]}>
              <mesh geometry={SPIDER_GEO.forearmGlove} material={SPIDER_MATS.red} />
              <mesh geometry={SPIDER_GEO.webShooter} material={SPIDER_MATS.metal} position={[0, -0.23, 0]} />
              <mesh geometry={SPIDER_GEO.hand} material={SPIDER_MATS.red} position={[0, -0.28, 0]} />
            </group>
          </group>
        </group>

        {/* Left Leg */}
        <group ref={r.lh} position={[0.09, 0, 0]}>
          <mesh geometry={SPIDER_GEO.thigh} material={SPIDER_MATS.blue} />
          <group ref={r.lk} position={[0, -0.43, 0]}>
            <mesh geometry={SPIDER_GEO.knee} material={SPIDER_MATS.blue} position={[0, 0, 0.02]} />
            <mesh geometry={SPIDER_GEO.shin} material={SPIDER_MATS.blue} />
            <mesh geometry={SPIDER_GEO.boot} material={SPIDER_MATS.red} />
            <mesh geometry={SPIDER_GEO.foot} material={SPIDER_MATS.red} />
          </group>
        </group>

        {/* Right Leg */}
        <group ref={r.rh} position={[-0.09, 0, 0]}>
          <mesh geometry={SPIDER_GEO.thigh} material={SPIDER_MATS.blue} />
          <group ref={r.rk} position={[0, -0.43, 0]}>
            <mesh geometry={SPIDER_GEO.knee} material={SPIDER_MATS.blue} position={[0, 0, 0.02]} />
            <mesh geometry={SPIDER_GEO.shin} material={SPIDER_MATS.blue} />
            <mesh geometry={SPIDER_GEO.boot} material={SPIDER_MATS.red} />
            <mesh geometry={SPIDER_GEO.foot} material={SPIDER_MATS.red} />
          </group>
        </group>
      </group>
    </group>
  );
}

const T_SWING_LOOP = 6.4;

function evaluateSwingPath(t) {
  const tau = (((t % T_SWING_LOOP) + T_SWING_LOOP) % T_SWING_LOOP) / T_SWING_LOOP;
  let x, y, dz, webActive, anchor, bank, handSide, pose;

  if (tau < 0.35) {
    // Phase 1: Street swing anchored to right skyscraper
    const u = tau / 0.35;
    const h = Math.sin((u - 0.5) * Math.PI);
    dz = -18.0 - u * 12.0;
    x = h * 4.5 + 1.0;
    y = 4.8 + h * h * 9.5;
    webActive = u < 0.85;
    anchor = { x: 11.5, y: 25.0, dz: -25.0 };
    bank = -h * 0.38;
    handSide = -1; // right arm (mirrored on X=-0.215)
    pose = {
      spineX: -0.22, headX: -0.3,
      rsx: -0.3, rsz: -2.85, rex: -0.05,
      lsx: 0.65, lsz: 1.1, lex: -0.9,
      lhx: -1.2, lhz: 0.25, lkx: 1.6,
      rhx: 0.45, rhz: -0.15, rkx: 0.35,
    };
  } else if (tau < 0.42) {
    // Transition 1: Free flight acrobatic glide across the avenue
    const v = (tau - 0.35) / 0.07;
    dz = -30.0 - v * 2.5;
    x = 5.5 - v * 1.0;
    y = 14.3 + Math.sin(v * Math.PI) * 1.5;
    webActive = false;
    anchor = { x: 0, y: 0, dz: 0 };
    bank = -0.22 * (1 - v);
    handSide = 1;
    pose = {
      spineX: 0.1, headX: -0.35,
      lsx: -1.4, lsz: 0.3, lex: -0.2,
      rsx: 0.75, rsz: -0.6, rex: -0.3,
      lhx: 0.3, lhz: 0.1, lkx: 0.4,
      rhx: 0.35, rhz: -0.1, rkx: 0.4,
    };
  } else if (tau < 0.77) {
    // Phase 2: Street swing anchored to left skyscraper
    const u = (tau - 0.42) / 0.35;
    const h = Math.sin((u - 0.5) * Math.PI);
    dz = -32.5 - u * 12.0;
    x = -(h * 5.0 + 0.5);
    y = 4.8 + h * h * 9.5;
    webActive = u < 0.85;
    anchor = { x: -11.5, y: 25.0, dz: -38.5 };
    bank = h * 0.38;
    handSide = 1; // left arm
    pose = {
      spineX: -0.22, headX: -0.3,
      lsx: -0.3, lsz: 2.85, lex: -0.05,
      rsx: 0.65, rsz: -1.1, rex: -0.9,
      rhx: -1.2, rhz: -0.25, rkx: 1.6,
      lhx: 0.45, lhz: 0.15, lkx: 0.35,
    };
  } else {
    // Phase 3: High rooftop slingshot vault & swan dive over the skyline
    const u = (tau - 0.77) / 0.23;
    const smoothU = u * u * (3 - 2 * u);
    dz = -44.5 + smoothU * 26.5;
    y = 14.3 + Math.sin(u * Math.PI) * 11.0;
    x = -5.5 + u * 2.0 + Math.sin(u * Math.PI) * 2.5;
    webActive = u > 0.05 && u < 0.55;
    anchor = { x: 0, y: 34.0, dz: -31.0 };
    bank = Math.sin(u * Math.PI) * 0.45;
    handSide = -1;
    pose = {
      spineX: 0.2, headX: -0.3,
      lsx: 0.55, lsz: 0.95, lex: -0.35,
      rsx: 0.55, rsz: -0.95, rex: -0.35,
      lhx: -0.5, lhz: 0.2, lkx: 1.0,
      rhx: -0.3, rhz: -0.2, rkx: 0.8,
    };
  }

  return { x, y, dz, webActive, anchor, bank, handSide, pose };
}

export function SwingingHero({ s }) {
  const g = useRef();
  const poseRef = useRef({
    spineX: 0, headX: 0,
    lsx: 0, lsz: 0, rsx: 0, rsz: 0, lex: 0, rex: 0,
    lhx: 0, lhz: 0, rhx: 0, rhz: 0, lkx: 0, rkx: 0,
  });

  const line = useMemo(() => {
    const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 1, 0)]);
    return new THREE.Line(
      geo,
      new THREE.LineBasicMaterial({
        color: new THREE.Color('#ffffff'),
        transparent: true,
        opacity: 0.95,
      })
    );
  }, []);

  useFrame(({ camera, clock }) => {
    const q = scroll.current;
    const on = q > s.q0 - 0.005 && q < s.q1 + 0.003;
    if (g.current) g.current.visible = on;
    if (line) line.visible = on;
    if (!on || !g.current) return;

    const t = clock.elapsedTime;
    const cur = evaluateSwingPath(t);
    const nxt = evaluateSwingPath(t + 0.04);

    poseRef.current = cur.pose;

    // Center motion on visible city avenue ahead of the camera
    const camZ = camera.position.z;
    const zHero = clamp(camZ + cur.dz, s.z1 + 5, s.z0 - 5);
    const xHero = pathX(zHero) + cur.x;
    const yHero = elevAt(zHero) + cur.y;

    const zAhead = clamp(camZ + nxt.dz, s.z1 + 5, s.z0 - 5);
    const xAhead = pathX(zAhead) + nxt.x;
    const yAhead = elevAt(zAhead) + nxt.y;

    g.current.position.set(xHero, yHero, zHero);

    // Dynamic rotation: align facing direction with velocity vector + bank roll
    const vx = xAhead - xHero;
    const vy = yAhead - yHero;
    const vz = zAhead - zHero;
    const yaw = Math.atan2(vx, vz);
    const groundDist = Math.max(1e-4, Math.sqrt(vx * vx + vz * vz));
    const pitch = -Math.atan2(vy, groundDist);

    g.current.rotation.set(pitch, yaw, cur.bank);

    // Web line connection directly from Spider-Man's wrist to the building anchor
    if (cur.webActive && line) {
      line.visible = true;

      const zAnchor = clamp(camZ + cur.anchor.dz, s.z1 + 3, s.z0 - 3);
      const xAnchor = pathX(zAnchor) + cur.anchor.x;
      const yAnchor = elevAt(zAnchor) + cur.anchor.y;

      // Local wrist offset on Spider-Man (wrist in raised arm pose)
      const wristLocal = new THREE.Vector3(cur.handSide * 0.28, 2.05, 0.05);
      wristLocal.applyMatrix4(g.current.matrixWorld);

      const pos = line.geometry.attributes.position;
      pos.setXYZ(0, wristLocal.x, wristLocal.y, wristLocal.z);
      pos.setXYZ(1, xAnchor, yAnchor, zAnchor);
      pos.needsUpdate = true;
      line.geometry.computeBoundingSphere();
    } else {
      if (line) line.visible = false;
    }
  });

  return (
    <>
      <group ref={g} scale={1.55}>
        <SpiderManFigure poseRef={poseRef} />
      </group>
      <primitive object={line} />
    </>
  );
}

