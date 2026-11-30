import React, { createContext, useContext, useLayoutEffect, useMemo, useRef, useState, useCallback } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
// painted look: no cartoon ink outlines anywhere
const Outlines = () => null;
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { scroll, shared } from '../store';
import { rng, win } from '../lib/math';
import {
  toonRamp, letterTexture, codeTexture, windowsTexture, roomWindowTexture, glowTexture, rayTexture, webTexture,
  barkTexture, foliageTexture, blossomTexture, autumnTexture,
} from '../lib/textures';
import { NOISE, glowPointsMaterial, pointsGeometry } from '../lib/shaders';
import { SEGMENTS, Q_PER_YEAR, segZ, pathX, elevAt, terrainH, FALLS, REAL_DEFAULT, sealedOut, perYear, K_LEN, YEAR_LEN, blocksFrame, SEAS, frameTs, inWater, PONDS, SHORES, RIVERS } from './layout';
import { SwingingHero, Person } from './People';
import { CloudField } from './Clouds';
import { Falls, boulderGeometry } from './Falls';
import { Sea } from './Water';
import { Pond, ShoreSea, River } from './Lakes';
import { Visits, visitRange } from './Visits';
import { palmParts } from './Scenes';
import { sfx, playWebThwip } from '../lib/audio';
import { WindDrift, PathLitter, Garden, GARDENS, shakeTree, bubbleBurst } from './Nature';
import { mergeGeometries as mergeG } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { StableLight } from './StableLight';
import {
  PokemonEncounter,
  SchoolFootball,
  NightRoomGaming,
  TributeLanterns,
  FarewellEaselAndShirt,
  ChessFeverTable,
} from './YearInteractables';

/* ====================================================================== core */

const Active = createContext(null);
const Seg = createContext(null);
const ZERO = [0, 0, 0];
const hullCache = {};

/** Inverted-hull outline material (works with instancing, unlike drei <Outlines>). */
function hullMaterial(color, t) {
  const key = color + t;
  if (hullCache[key]) return hullCache[key];
  const m = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\ntransformed += normal * ${t.toFixed(4)};`);
  };
  m.customProgramCacheKey = () => `hull-${t.toFixed(4)}`;
  return (hullCache[key] = m);
}

/** Many copies of one shape, cel shaded and outlined, in two draw calls. */
/** Wind: sway a material's vertices (more toward the top), like shader-pack foliage. */
function windify(material, height = 6, strength = 0.14) {
  const prev = material.onBeforeCompile;
  material.onBeforeCompile = (sh, r) => {
    prev?.(sh, r);
    sh.uniforms.uTime = shared.uTime;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        {
          float hW = clamp((transformed.y - 1.5) / ${height.toFixed(1)}, 0.0, 1.0);
          vec3 base = vec3(0.0);
          #ifdef USE_INSTANCING
            base = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          #endif
          float gust = 0.6 + 0.4 * sin(uTime * 0.5 + base.x * 0.05 + base.z * 0.04);
          transformed.x += sin(uTime * 1.4 + base.x * 0.3 + transformed.y * 0.6) * ${strength.toFixed(3)} * hW * hW * gust;
          transformed.z += cos(uTime * 1.1 + base.z * 0.3 + transformed.x * 0.5) * ${(strength * 0.7).toFixed(3)} * hW * hW * gust;
        }`
      );
  };
  material.customProgramCacheKey = () => `wind-${height}-${strength}-${material.type}`;
  return material;
}

/** Drop static props whose footprint would poke into a photograph. */
function clearOfFrames(items, geometry) {
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  const b = geometry.boundingBox;
  const foot = Math.max(Math.abs(b.min.x), Math.abs(b.max.x), Math.abs(b.min.z), Math.abs(b.max.z));
  return items.filter((it) => {
    const sc = it.scale ?? 1;
    const [sx, sy, sz] = typeof sc === 'number' ? [sc, sc, sc] : sc;
    const y = it.pos[1];
    return !blocksFrame(it.pos[0], it.pos[2], foot * Math.max(sx, sz), y + b.min.y * sy, y + b.max.y * sy);
  });
}

function Instances({ geometry, items: allItems, color = '#ffffff', outline = 0.05, outlineColor = '#2b2018', basic = false, standard = false, facade = null, map = null, animate, side = THREE.FrontSide, wind = null, onPick = null }) {
  // moving things (fish, planes) swim past the photos; still things must not stand in them
  const items = useMemo(() => (animate ? allItems : clearOfFrames(allItems, geometry)), [allItems, geometry]); // eslint-disable-line react-hooks/exhaustive-deps
  const mesh = useRef();
  const hull = useRef();
  const active = useContext(Active);
  const seg = useContext(Seg);
  const realistic = !basic && (standard || (seg?.b.real ?? REAL_DEFAULT) >= 0.7);
  outline = 0; // painted look: no ink outlines
  const material = useMemo(
    () =>
      facade
        ? facadeMaterial(facade, color)
        : basic
        ? new THREE.MeshBasicMaterial({ color, map, side, toneMapped: false })
        : realistic
          ? new THREE.MeshStandardMaterial({ color, map, side, roughness: 0.92, metalness: 0, vertexColors: !!geometry.attributes.color })
          : new THREE.MeshToonMaterial({ color, map, side, gradientMap: toonRamp() }),
    [facade, color, basic, map, side, realistic]
  );
  if (wind && !material.userData.wind) {
    material.userData.wind = true;
    windify(material, wind.height, wind.strength);
  }
  const hm = outline > 0 ? hullMaterial(outlineColor, outline) : null;
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const apply = (i, it) => {
    dummy.position.set(it.pos[0], it.pos[1], it.pos[2]);
    const r = it.rot || ZERO;
    dummy.rotation.set(r[0], r[1], r[2]);
    const s = it.scale ?? 1;
    if (typeof s === 'number') dummy.scale.setScalar(s);
    else dummy.scale.set(s[0], s[1], s[2]);
    dummy.updateMatrix();
    mesh.current.setMatrixAt(i, dummy.matrix);
    if (hull.current) hull.current.setMatrixAt(i, dummy.matrix);
  };
  useLayoutEffect(() => {
    const c = new THREE.Color();
    items.forEach((it, i) => {
      apply(i, it);
      if (it.color) mesh.current.setColorAt(i, c.set(it.color));
    });
    mesh.current.instanceMatrix.needsUpdate = true;
    if (mesh.current.instanceColor) mesh.current.instanceColor.needsUpdate = true;
    if (hull.current) hull.current.instanceMatrix.needsUpdate = true;
    mesh.current.computeBoundingSphere();
    hull.current?.computeBoundingSphere();
  }, [items]); // eslint-disable-line react-hooks/exhaustive-deps
  useFrame(({ clock }) => {
    if (!animate || !active?.current?.visible) return;
    const t = clock.elapsedTime;
    items.forEach((it, i) => apply(i, animate(it, t, i)));
    mesh.current.instanceMatrix.needsUpdate = true;
    if (hull.current) hull.current.instanceMatrix.needsUpdate = true;
    // things you can tap keep their hit area where they actually are now
    if (onPick) mesh.current.boundingSphere = null;
  });
  return (
    <>
      <instancedMesh
        ref={mesh}
        args={[geometry, material, items.length]}
        frustumCulled={!animate}
        {...(onPick
          ? {
              onPointerDown: (e) => {
                e.stopPropagation();
                onPick(e.instanceId, items[e.instanceId], e);
              },
              onClick: (e) => {
                e.stopPropagation();
                onPick(e.instanceId, items[e.instanceId], e);
              },
              onPointerOver: (e) => {
                e.stopPropagation();
                document.body.style.cursor = onPick.cursor || 'pointer';
              },
              onPointerOut: () => (document.body.style.cursor = ''),
            }
          : {})}
      />
      {hm && <instancedMesh ref={hull} args={[geometry, hm, items.length]} frustumCulled={!animate} />}
    </>
  );
}

/** Points of light (pollen, fireflies, bubbles, petals…). */
function Glow({ s, seed, count, color, size = [0.08, 0.2], yRange = [0.5, 9], spread = 36, drift = 0.7, opacity = 0.9, t0 = 0, t1 = 1 }) {
  const geo = useMemo(() => {
    const r = rng(seed);
    return pointsGeometry(
      Math.max(1, Math.round(perYear(count) * (t1 - t0))),
      () => {
        const z = segZ(s, t0 + r() * (t1 - t0));
        const x = pathX(z) + (r() - 0.5) * spread;
        return [x, terrainH(x, z) + yRange[0] + r() * (yRange[1] - yRange[0]), z];
      },
      () => size[0] + r() * (size[1] - size[0])
    );
  }, [s, seed, t0, t1]); // eslint-disable-line react-hooks/exhaustive-deps
  const mat = useMemo(() => glowPointsMaterial({ color, opacity, drift }), [color, opacity, drift]);
  return <points geometry={geo} material={mat} />;
}

/** n spots beside the road in a year: { x, y (ground), z, side }. */
function spots(s, r, n, minOff, maxOff, t0 = 0, t1 = 1) {
  // nothing grows in the streets of a place visited that year
  const clear = (s.visits || []).map((v) => visitRange(s, v));
  return Array.from({ length: perYear(n) }, (_, i) => {
    const z = segZ(s, t0 + r() * (t1 - t0));
    const side = (i + Math.floor(r() * 2)) % 2 ? 1 : -1;
    const x = pathX(z) + side * (minOff + r() * (maxOff - minOff));
    return { x, z, y: terrainH(x, z), side };
  }).filter((p) => !clear.some(([a, b]) => p.z < a + 6 && p.z > b - 6 && Math.abs(p.x - pathX(p.z)) < 34) && !inWater(p.x, p.z));
}

/* ================================================================ facades */
/**
 * A lit, physically-shaded wall whose windows are computed from world
 * position, so every building — any size — gets real floors and window bays.
 * mode: 'day' | 'night' | 'campus'
 */
function facadeMaterial(mode, color) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0.05 });
  const night = mode === 'night' ? 1 : 0;
  const brick = mode === 'campus' ? 1 : 0;
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFP;\nvarying vec3 vFN;')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vec4 fw = vec4(transformed, 1.0);
        vec3 fn = objectNormal;
        #ifdef USE_INSTANCING
          fw = instanceMatrix * fw;
          fn = mat3(instanceMatrix) * fn;
        #endif
        vFP = (modelMatrix * fw).xyz;
        vFN = normalize(mat3(modelMatrix) * fn);`
      );
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFP;\nvarying vec3 vFN;\nfloat fWin; float fLit;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          vec3 N = normalize(vFN);
          float wall = 1.0 - step(0.7, abs(N.y));
          float u = abs(N.x) > abs(N.z) ? vFP.z : vFP.x;
          vec2 cell = vec2(u / ${brick ? '3.2' : '2.5'}, vFP.y / 3.3);
          vec2 f = fract(cell);
          vec2 id = floor(cell);
          float h = fract(sin(dot(id + floor(vFP.xz * 0.02) * 7.31, vec2(12.9898, 78.233))) * 43758.5453);
          fWin = step(0.2, f.x) * step(f.x, 0.8) * step(0.28, f.y) * step(f.y, 0.86) * wall * step(1.0, id.y);
          fLit = step(0.52, h) * ${night.toFixed(1)};
          // floor bands and grime
          float band = (1.0 - step(0.06, f.y)) * wall;
          diffuseColor.rgb *= 1.0 - band * 0.18 - (1.0 - f.y) * 0.04;
          ${brick ? 'diffuseColor.rgb *= 0.92 + 0.08 * step(0.5, fract(vFP.y * 3.0 + step(0.5, fract(vFP.y * 1.5)) * 0.5 + u * 1.5));' : ''}
          vec3 glass = mix(vec3(0.13, 0.17, 0.23), vec3(0.42, 0.55, 0.68), f.y * 0.7 + h * 0.25);
          ${night ? 'glass = vec3(0.04, 0.05, 0.08);' : ''}
          diffuseColor.rgb = mix(diffuseColor.rgb, glass, fWin);
          // rooftops
          diffuseColor.rgb *= 1.0 - step(0.7, N.y) * 0.25;
        }`
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.12, fWin);')
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += mix(vec3(1.0, 0.72, 0.4), vec3(0.6, 0.8, 1.0), step(0.85, fract(fWin * 7.0 + vFP.y))) * fWin * fLit * 1.9;`
      );
  };
  m.customProgramCacheKey = () => `facade-${mode}`;
  return m;
}

/* ================================================================ geometry */
/** Make foliage clumpy: push vertices in and out with layered waves. */
function lumpy(g) {
  // weld the facets together so the foliage shades smoothly (no low-poly look)
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  g = mergeVertices(g, 1e-3);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const k = 1 + 0.09 * Math.sin(x * 4.1 + y * 3.3) + 0.07 * Math.sin(z * 5.3 - y * 4.7) + 0.05 * Math.sin((x + z) * 9.1);
    pos.setXYZ(i, x * k, 3.9 + (y - 3.9) * k, z * k);
  }
  g.computeVertexNormals();
  return g;
}

/** Roughen a cone into a mountain: jitter the silhouette, keep the base. */
function craggy(g, amt) {
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const a = Math.atan2(z, x);
    const k = 1 + (Math.sin(a * 5 + y * 7) * 0.5 + Math.sin(a * 11 - y * 13) * 0.3) * amt * (y > 0.02 ? 1 : 0);
    pos.setXYZ(i, x * k, y, z * k);
  }
  g.computeVertexNormals();
  return g;
}
const G = {
  houseBody: new THREE.BoxGeometry(3.4, 2.8, 3).translate(0, 1.4, 0),
  houseRoof: new THREE.ConeGeometry(3.05, 1.5, 4).rotateY(Math.PI / 4).translate(0, 3.55, 0),
  houseDetail: mergeGeometries([
    new THREE.BoxGeometry(0.75, 1.5, 0.08).translate(0.75, 0.75, 1.52),
    new THREE.BoxGeometry(0.7, 0.75, 0.08).translate(-0.75, 1.6, 1.52),
  ]),
  // Natural wooden tree trunk with root flare, organic curvature, and branches reaching into canopy
  trunk: (() => {
    // 1. Lower base with root flare
    const base = new THREE.CylinderGeometry(0.3, 0.46, 1.2, 8).translate(0, 0.6, 0);
    // 3 flared roots spreading onto soil
    const r1 = new THREE.CylinderGeometry(0.1, 0.22, 0.7, 6).rotateZ(0.55).translate(0.34, 0.22, 0.1);
    const r2 = new THREE.CylinderGeometry(0.09, 0.2, 0.7, 6).rotateX(-0.52).translate(-0.1, 0.22, -0.34);
    const r3 = new THREE.CylinderGeometry(0.09, 0.18, 0.6, 6).rotateZ(-0.48).translate(-0.32, 0.2, 0.18);
    // 2. Middle trunk with natural organic curvature
    const mid = new THREE.CylinderGeometry(0.22, 0.3, 1.6, 8).translate(0.04, 1.9, -0.02);
    // 3. Thick primary branches reaching into and cradling the leaf canopy
    // Branch A (Right & Front)
    const bA = new THREE.CylinderGeometry(0.1, 0.18, 1.6, 6).rotateZ(-0.55).rotateY(0.4).translate(0.55, 3.1, 0.3);
    const bA2 = new THREE.CylinderGeometry(0.05, 0.09, 0.9, 5).rotateZ(-0.75).translate(1.05, 3.75, 0.4);
    // Branch B (Left & Back)
    const bB = new THREE.CylinderGeometry(0.1, 0.17, 1.7, 6).rotateZ(0.6).rotateY(-0.5).translate(-0.6, 3.15, -0.35);
    const bB2 = new THREE.CylinderGeometry(0.05, 0.09, 0.85, 5).rotateZ(0.78).translate(-1.05, 3.75, -0.4);
    // Branch C (Back & Right)
    const bC = new THREE.CylinderGeometry(0.09, 0.16, 1.5, 6).rotateX(-0.58).rotateY(0.2).translate(0.15, 3.2, -0.65);
    // Branch D (Central upward fork)
    const bD = new THREE.CylinderGeometry(0.11, 0.18, 1.7, 6).rotateZ(0.14).translate(-0.05, 3.35, 0.12);
    return mergeGeometries([base, r1, r2, r3, mid, bA, bA2, bB, bB2, bC, bD]);
  })(),
  canopy: mergeGeometries([
    new THREE.IcosahedronGeometry(1.7, 1).translate(0, 4.2, 0),
    new THREE.IcosahedronGeometry(1.3, 1).translate(1.1, 3.6, 0.4),
    new THREE.IcosahedronGeometry(1.2, 1).translate(-1.0, 3.7, -0.3),
  ]),
  // Organically sculpted foliage clusters with faceted leaf-folds and preserved UVs for texture
  canopySoft: (() => {
    const clusters = [
      new THREE.SphereGeometry(1.25, 14, 10).translate(0.0, 4.4, 0.1),
      new THREE.SphereGeometry(1.05, 12, 8).translate(0.1, 5.35, 0.05),
      new THREE.SphereGeometry(1.15, 12, 8).translate(1.25, 4.05, 0.45),
      new THREE.SphereGeometry(1.1, 12, 8).translate(-1.2, 3.95, -0.35),
      new THREE.SphereGeometry(1.05, 12, 8).translate(0.25, 4.25, -0.95),
      new THREE.SphereGeometry(0.95, 12, 8).translate(-0.2, 3.75, 0.85),
      new THREE.SphereGeometry(0.85, 10, 8).translate(1.65, 3.45, 0.0),
      new THREE.SphereGeometry(0.8, 10, 8).translate(-1.45, 3.35, 0.25),
      new THREE.SphereGeometry(0.85, 10, 8).translate(0.8, 4.75, -0.55),
      new THREE.SphereGeometry(0.8, 10, 8).translate(-0.7, 4.95, 0.2),
    ];
    const g = mergeGeometries(clusters);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      // Multi-scale leaf cluster folds: breaks up balloon surface into natural foliage bunches
      const f1 = Math.sin(x * 3.6 + y * 2.8) * 0.11;
      const f2 = Math.sin(z * 4.4 - y * 3.2) * 0.09;
      const f3 = Math.sin((x + z) * 7.2 + y * 4.8) * 0.05;
      const k = 1 + f1 + f2 + f3;
      pos.setXYZ(i, x * k, 4.2 + (y - 4.2) * k, z * k);
    }
    g.computeVertexNormals();
    return g;
  })(),
  pine: mergeGeometries([
    new THREE.ConeGeometry(1.6, 3.2, 7).translate(0, 2.6, 0),
    new THREE.ConeGeometry(1.15, 2.6, 7).translate(0, 4.4, 0),
  ]),
  pineTrunk: new THREE.CylinderGeometry(0.18, 0.25, 1.4, 6).translate(0, 0.7, 0),
  pineSoft: mergeGeometries([
    new THREE.ConeGeometry(1.7, 2.8, 12).translate(0, 2.2, 0),
    new THREE.ConeGeometry(1.35, 2.5, 12).translate(0, 3.6, 0),
    new THREE.ConeGeometry(0.95, 2.2, 12).translate(0, 4.9, 0),
  ]),
  rock: new THREE.IcosahedronGeometry(1, 0),
  peak: new THREE.ConeGeometry(1, 1, 7).translate(0, 0.5, 0),
  snow: new THREE.ConeGeometry(0.34, 0.34, 7).translate(0, 0.83, 0),
  peakSoft: craggy(new THREE.ConeGeometry(1, 1, 24, 10).translate(0, 0.5, 0), 0.08),
  snowSoft: craggy(new THREE.ConeGeometry(0.36, 0.36, 24, 4).translate(0, 0.825, 0), 0.03),
  sphere: new THREE.SphereGeometry(1, 18, 14),
  string: new THREE.CylinderGeometry(0.01, 0.01, 2.2, 3).translate(0, -1.9, 0),
  box: new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0),
  tank: new THREE.CylinderGeometry(0.5, 0.5, 1, 12).translate(0, 0.5, 0),
  pole: new THREE.CylinderGeometry(0.05, 0.07, 3.6, 6).translate(0, 1.8, 0),
  bulb: new THREE.SphereGeometry(0.18, 10, 8).translate(0, 3.65, 0),
  coral: mergeGeometries([
    new THREE.CylinderGeometry(0.34, 0.27, 1.9, 10).translate(0, 0.95, 0),
    new THREE.CylinderGeometry(0.29, 0.23, 1.25, 10).translate(0.6, 0.62, 0.15),
    new THREE.CylinderGeometry(0.26, 0.2, 0.9, 10).translate(-0.5, 0.45, -0.1),
    new THREE.SphereGeometry(0.6, 14, 10).scale(1, 0.55, 1).translate(0.15, 0.2, 0.75),
  ]),
  seaweed: new THREE.ConeGeometry(0.22, 4, 5, 6).translate(0, 2, 0),
  lantern: new THREE.CylinderGeometry(0.42, 0.3, 0.75, 10, 1, true),
};

const GREENS = ['#6f9a5e', '#7ea66b', '#5f8c57', '#8aab71'];
const PINES = ['#2f6b45', '#3b7d4f', '#2a5e3f'];
const WALLS = ['#e6d6bf', '#d8d0c4', '#e7d3c3', '#d5d0c9', '#eee2cf', '#d4d8c9'];
const BRIGHT = ['#ff6b8b', '#ffd166', '#6ec6ff', '#b48cff', '#7be0a8', '#ff9f6b'];
const pick = (r, a) => a[Math.floor(r() * a.length)];

/* ================================================================== props */

function Houses({ s }) {
  const items = useMemo(() => {
    const r = rng(s.year * 7 + 1);
    return spots(s, r, 10, 12, 34).map((p) => ({
      pos: [p.x, p.y, p.z], rot: [0, (p.side > 0 ? -Math.PI / 2 : Math.PI / 2) + (r() - 0.5) * 0.8, 0],
      scale: 0.9 + r() * 0.5, color: pick(r, WALLS),
    }));
  }, [s]);
  return (
    <>
      <Instances geometry={G.houseBody} items={items} outline={0.05} outlineColor="#3a2a22" />
      <Instances geometry={G.houseRoof} items={items} color="#a35a44" outline={0.05} outlineColor="#3a1a12" />
      <Instances geometry={G.houseDetail} items={items} color="#4a3a52" outline={0} />
    </>
  );
}

function Trees({ s, count = 22, min = 7, max = 36 }) {
  const items = useMemo(() => {
    const r = rng(s.year * 7 + 2);
    return spots(s, r, count, min, max).map((p) => ({
      pos: [p.x, p.y - 0.1, p.z], rot: [0, r() * 6.28, 0], scale: 0.8 + r() * 0.7, color: pick(r, GREENS),
    }));
  }, [s, count, min, max]);
  const real = (s.b.real ?? REAL_DEFAULT) >= 0.7;
  return (
    <>
      <Instances geometry={G.trunk} items={items.map((i) => ({ ...i, color: undefined }))} color="#6e4a33" map={barkTexture()} outline={0} />
      <Instances geometry={G.canopySoft} items={items} map={foliageTexture()} outline={0} wind={{ height: 5, strength: 0.16 }} />
    </>
  );
}

function Pines({ s }) {
  const items = useMemo(() => {
    const r = rng(s.year * 7 + 3);
    return spots(s, r, 46, 6, 60).map((p) => ({
      pos: [p.x, p.y - 0.1, p.z], rot: [0, r() * 6.28, 0], scale: 0.9 + r() * 1.1, color: pick(r, PINES),
    }));
  }, [s]);
  const real = (s.b.real || 0) >= 0.7;
  return (
    <>
      <Instances geometry={G.pineTrunk} items={items.map((i) => ({ ...i, color: undefined }))} color="#6b4630" map={barkTexture()} outline={0} standard={real} />
      <Instances geometry={real ? G.pineSoft : G.pine} items={items} outline={real ? 0 : 0.05} outlineColor="#132a1c" standard={real} />
    </>
  );
}

function Rocks({ s }) {
  const items = useMemo(() => {
    const r = rng(s.year * 7 + 4);
    return spots(s, r, 22, 5, 40).map((p) => {
      const k = 0.6 + r() * 2.2;
      return {
        pos: [p.x, p.y + k * 0.3, p.z], rot: [r() * 3, r() * 3, r() * 3], scale: [k * 1.3, k, k * 1.1],
        color: pick(r, ['#9a948c', '#8a857f', '#a8a198']),
      };
    });
  }, [s]);
  return <Instances geometry={G.rock} items={items} outline={0.04} outlineColor="#2a2622" />;
}

function Peaks({ s }) {
  const items = useMemo(() => {
    const r = rng(s.year * 7 + 5);
    return Array.from({ length: perYear(12) }, (_, i) => {
      const z = segZ(s, r() * 1.3 - 0.15);
      const side = i % 2 ? 1 : -1;
      const R = 35 + r() * 45;
      const H = 70 + r() * 90;
      return { pos: [pathX(z) + side * (R + 28 + r() * 110), elevAt(z) - 30, z - 40], scale: [R, H, R], color: pick(r, ['#6d86a8', '#7890b0', '#64799c']) };
    });
  }, [s]);
  const real = (s.b.real || 0) >= 0.7;
  return (
    <>
      <Instances geometry={real ? G.peakSoft : G.peak} items={items} outline={real ? 0 : 0.006} outlineColor="#2a3550" standard={real} />
      <Instances geometry={real ? G.snowSoft : G.snow} items={items.map((i) => ({ ...i, color: undefined }))} color="#f6f9ff" outline={0} standard={real} />
    </>
  );
}

function Balloons({ s }) {
  const items = useMemo(() => {
    const r = rng(s.year * 7 + 6);
    return spots(s, r, 22, 4, 24).map((p) => ({
      pos: [p.x, p.y + 2 + r() * 12, p.z], base: p.y + 2 + r() * 12, scale: [0.7, 0.84, 0.7], color: pick(r, BRIGHT), ph: r() * 6.28, sp: 0.4 + r() * 0.5,
    }));
  }, [s]);
  // tap a balloon: it pops, and a new one drifts back a few seconds later
  const popped = useRef(new Map());
  const life = (it, t) => {
    const tp = popped.current.get(it.ph);
    if (tp === undefined) return 1;
    const d = t - tp;
    if (d > 10) popped.current.delete(it.ph);
    return d < 0.12 ? 1 + d * 3 : d < 7 ? 0.0001 : Math.min(1, (d - 7) / 2) + 0.0001;
  };
  const anim = (it, t) => {
    const k = life(it, t);
    return { ...it, pos: [it.pos[0], it.base + Math.sin(t * it.sp + it.ph) * 0.8, it.pos[2]], rot: [0, 0, Math.sin(t * 0.8 + it.ph) * 0.1], scale: Array.isArray(it.scale) ? it.scale.map((v) => v * k) : it.scale * k };
  };
  const pop = (i, it) => {
    if (!it || popped.current.has(it.ph)) return;
    popped.current.set(it.ph, shared.uTime.value);
    sfx('pop');
  };
  return (
    <>
      <Instances geometry={G.sphere} items={items} outline={0.05} outlineColor="#2c1a2a" animate={anim} onPick={pop} />
      <Instances geometry={G.string} items={items.map((i) => ({ ...i, color: undefined, scale: 1 }))} color="#5a4a50" outline={0} animate={(it, t) => ({ ...anim(it, t), scale: life(it, t) })} />
    </>
  );
}

function Blocks({ s }) {
  const blocks = useMemo(() => {
    const r = rng(s.year * 7 + 7);
    const letters = ['A', 'B', 'C', '1', '2', '3', '★', '♥'];
    return spots(s, r, 14, 4.5, 20).map((p, i) => {
      const col = BRIGHT[i % BRIGHT.length];
      return { pos: [p.x, p.y + 0.8 + r() * 6, p.z], size: 1.1 + r() * 1.5, rot: [r() * 6, r() * 6, r() * 6], spin: (r() - 0.5) * 0.4, tex: letterTexture(letters[i % letters.length], col), ph: r() * 6.28 };
    });
  }, [s]);
  const refs = useRef([]);
  const active = useContext(Active);
  const ramp = toonRamp();
  // a tapped block falls and tumbles end over end along the grass, then rests where it stops
  const rolls = useRef([]);
  const tumble = (i, e) => {
    e.stopPropagation();
    const m = refs.current[i];
    if (!m) return;
    const now = shared.uTime.value;
    const dir = new THREE.Vector3(m.position.x - e.camera.position.x, 0, m.position.z - e.camera.position.z).normalize();
    // roll sideways, away from the road
    const side = Math.sign(m.position.x - pathX(m.position.z)) || 1;
    dir.set(side * 0.9 + dir.x * 0.3, 0, dir.z * 0.3).normalize();
    rolls.current[i] = { t: now, from: m.position.clone(), rot: m.rotation.clone(), dir, dist: 5 + Math.random() * 4 };
    sfx('thud');
  };
  useFrame(({ clock }) => {
    if (!active.current.visible) return;
    const t = clock.elapsedTime;
    blocks.forEach((b, i) => {
      const m = refs.current[i];
      if (!m) return;
      const r = rolls.current[i];
      if (r) {
        const d = Math.min((t - r.t) / 2.2, 1);
        const e = 1 - Math.pow(1 - d, 2.4);
        const x = r.from.x + r.dir.x * r.dist * e;
        const z = r.from.z + r.dir.z * r.dist * e;
        const ground = terrainH(x, z) + b.size * 0.5;
        const fall = Math.min((t - r.t) / 0.45, 1);
        m.position.set(x, r.from.y + (ground - r.from.y) * fall * fall + Math.abs(Math.sin(e * Math.PI * 3)) * 0.35 * (1 - e), z);
        // quarter turns about the axis across its path, settling square on a face
        const turns = Math.round((r.dist / b.size) * 0.9) * (Math.PI / 2);
        m.rotation.set(r.rot.x * (1 - fall), r.rot.y, r.rot.z * (1 - fall));
        m.rotateOnWorldAxis(new THREE.Vector3(r.dir.z, 0, -r.dir.x), -turns * e);
        return;
      }
      m.rotation.x = b.rot[0] + t * b.spin;
      m.rotation.y = b.rot[1] + t * b.spin * 0.7;
      m.position.y = b.pos[1] + Math.sin(t * 0.7 + b.ph) * 0.4;
    });
  });
  return blocks.map((b, i) => (
    <mesh
      key={i}
      ref={(el) => (refs.current[i] = el)}
      position={b.pos}
      rotation={b.rot}
      scale={b.size}
      onClick={(e) => tumble(i, e)}
      onPointerOver={(e) => (e.stopPropagation(), (document.body.style.cursor = 'pointer'))}
      onPointerOut={() => (document.body.style.cursor = '')}
    >
      <boxGeometry args={[1, 1, 1]} />
      <meshToonMaterial map={b.tex} gradientMap={ramp} />
      <Outlines thickness={0.035} color="#3b2030" />
    </mesh>
  ));
}

const planeGeo = (() => {
  const v = new Float32Array([0, 0, 1, -0.65, 0.02, -0.6, 0, 0, -0.6, 0, 0, 1, 0, 0, -0.6, 0.65, 0.02, -0.6, 0, 0, 1, 0, -0.2, -0.6, 0, 0, -0.6]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(v, 3));
  g.computeVertexNormals();
  return g;
})();

/** Things that fly in loops above the road: paper planes, clownfish. */
/**
 * Fish that dart away when tapped: the tapped fish and its neighbours shoot off,
 * away from you, then drift back a few seconds later.
 */
function useFlee() {
  const fled = useRef(new Map());
  const dir = useMemo(() => new THREE.Vector3(), []);
  const flee = (items, e) => {
    if (!e) return;
    const now = shared.uTime.value;
    dir.set(e.point.x - e.camera.position.x, 0, e.point.z - e.camera.position.z).normalize();
    items.forEach((it) => {
      const c = it.c;
      if (Math.hypot(c[0] - e.point.x, c[2] - e.point.z) > 9 + (it.R || 0)) return;
      const spread = (Math.random() - 0.5) * 1.2;
      fled.current.set(it.ph, { t: now, d: [dir.x * Math.cos(spread) - dir.z * Math.sin(spread), 0.25 + Math.random() * 0.3, dir.x * Math.sin(spread) + dir.z * Math.cos(spread)] });
    });
    bubbleBurst(e.point);
    sfx('splash');
  };
  // shift a swimming fish: fast away, a pause, then home again
  const apply = (it, o, t) => {
    const f = fled.current.get(it.ph);
    if (!f) return o;
    const d = t - f.t;
    if (d > 11) {
      fled.current.delete(it.ph);
      return o;
    }
    const out = d < 1.2 ? 1 - Math.pow(1 - d / 1.2, 3) : d < 6 ? 1 : 1 - THREE.MathUtils.smoothstep(d, 6, 11);
    const dist = 26 * out;
    const pos = [o.pos[0] + f.d[0] * dist, o.pos[1] + f.d[1] * dist * 0.4, o.pos[2] + f.d[2] * dist];
    // facing the way it flees while it flees
    const rot = d < 6 ? [0, Math.atan2(f.d[0], f.d[2]), 0] : o.rot;
    return { ...o, pos, rot };
  };
  return [flee, apply];
}

function Flyers({ s, kind }) {
  const fish = kind === 'fish';
  const items = useMemo(() => {
    const r = rng(s.year * 7 + (fish ? 8 : 9));
    return Array.from({ length: fish ? perYear(24) : 6 }, () => {
      const z = segZ(s, 0.1 + r() * 0.85);
      return {
        pos: [0, 0, 0], c: [pathX(z) + (r() - 0.5) * 12, elevAt(z) + (fish ? 2 : 3) + r() * (fish ? 4 : 7), z], R: 3 + r() * (fish ? 4 : 9),
        w: (0.3 + r() * 0.35) * (r() > 0.5 ? 1 : -1), ph: r() * 6.28, scale: fish ? 0.45 + r() * 0.3 : 0.55,
      };
    });
  }, [s, fish]);
  const stripes = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 256;
    const g = c.getContext('2d');
    g.fillStyle = '#ff7a1c';
    g.fillRect(0, 0, 64, 256);
    [0.24, 0.52, 0.8].forEach((v, i) => {
      const bw = i === 1 ? 26 : 20;
      g.fillStyle = '#1b1414';
      g.fillRect(0, v * 256 - bw / 2 - 4, 64, bw + 8);
      g.fillStyle = '#ffffff';
      g.fillRect(0, v * 256 - bw / 2, 64, bw);
    });
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);
  const tmp = useMemo(() => new THREE.Vector3(), []);
  const obj = useMemo(() => new THREE.Object3D(), []);
  const anim = (it, t) => {
    const a = t * it.w + it.ph;
    const y = it.c[1] + Math.sin(t * 1.1 + it.ph) * 0.6;
    obj.position.set(it.c[0] + Math.cos(a) * it.R, y, it.c[2] + Math.sin(a) * it.R);
    const a2 = a + 0.06 * Math.sign(it.w);
    tmp.set(it.c[0] + Math.cos(a2) * it.R, y, it.c[2] + Math.sin(a2) * it.R);
    obj.lookAt(tmp);
    if (!fish) obj.rotateZ(-Math.sign(it.w) * 0.35);
    return { pos: obj.position.toArray(), rot: [obj.rotation.x, obj.rotation.y, obj.rotation.z], scale: it.scale };
  };
  const [flee, applyFlee] = useFlee();
  if (!fish) return <Instances geometry={planeGeo} items={items} color="#fbfaf5" outline={0} side={THREE.DoubleSide} animate={anim} />;
  const swim = (it, t) => applyFlee(it, anim(it, t), t);
  const pick = (i, it, e) => flee(items, e);
  return (
    <>
      <Instances geometry={fishBodyGeo} items={items} map={stripes} outline={0.05} outlineColor="#2a1208" animate={swim} onPick={pick} />
      <Instances geometry={fishFinsGeo} items={items} color="#ff8a2a" outline={0} side={THREE.DoubleSide} animate={swim} onPick={pick} />
    </>
  );
}
const fishBodyGeo = new THREE.SphereGeometry(1, 24, 16).rotateX(Math.PI / 2).scale(0.45, 0.6, 1.1);
const fishFinsGeo = mergeGeometries([
  (() => {
    const sh = new THREE.Shape();
    sh.moveTo(0, 0);
    sh.lineTo(0.75, 0.5);
    sh.lineTo(0.6, 0);
    sh.lineTo(0.75, -0.5);
    sh.closePath();
    return new THREE.ShapeGeometry(sh).rotateY(Math.PI / 2).translate(0, 0, -0.95);
  })().toNonIndexed(),
  new THREE.SphereGeometry(0.09, 8, 6).translate(0.36, 0.16, 0.68).toNonIndexed(),
  new THREE.SphereGeometry(0.09, 8, 6).translate(-0.36, 0.16, 0.68).toNonIndexed(),
].map((g) => {
  g.deleteAttribute('uv');
  return g;
}));

function Kites({ s }) {
  const items = useMemo(() => {
    const r = rng(s.year * 7 + 10);
    return spots(s, r, 6, 8, 30).map((p) => ({ pos: [p.x, p.y + 15 + r() * 9, p.z], base: p.y + 15 + r() * 9, color: pick(r, BRIGHT), ph: r() * 6.28 }));
  }, [s]);
  const kiteGeo = useMemo(() => {
    const sh = new THREE.Shape();
    sh.moveTo(0, 1.2);
    sh.lineTo(0.75, 0.2);
    sh.lineTo(0, -1);
    sh.lineTo(-0.75, 0.2);
    sh.closePath();
    return new THREE.ShapeGeometry(sh);
  }, []);
  return (
    <Instances
      geometry={kiteGeo}
      items={items}
      outline={0}
      side={THREE.DoubleSide}
      animate={(it, t) => ({ ...it, pos: [it.pos[0], it.base + Math.sin(t * 0.9 + it.ph) * 1.2, it.pos[2]], rot: [0, 0.3, Math.sin(t * 0.7 + it.ph) * 0.25] })}
    />
  );
}

function Coral({ s }) {
  const coral = useMemo(() => {
    const r = rng(s.year * 7 + 11);
    return spots(s, r, 34, 4, 26).map((p) => ({ pos: [p.x, p.y, p.z], rot: [0, r() * 6.28, (r() - 0.5) * 0.3], scale: 0.8 + r() * 1.2, color: pick(r, ['#d58c90', '#d6a571', '#a993bf', '#c67e76', '#8fbdad']) }));
  }, [s]);
  const weed = useMemo(() => {
    const r = rng(s.year * 7 + 12);
    return spots(s, r, 44, 3.5, 30).map((p) => ({ pos: [p.x, p.y, p.z], base: [p.x, p.y, p.z], scale: [1, 0.7 + r() * 1.1, 1], color: pick(r, ['#4f9478', '#45876a', '#63a283']), ph: r() * 6.28 }));
  }, [s]);
  return (
    <>
      <Instances geometry={G.coral} items={coral} outline={0.05} outlineColor="#3a1a2a" />
      <Instances geometry={G.seaweed} items={weed} outline={0.03} outlineColor="#0f3a28" animate={(it, t) => ({ ...it, rot: [Math.sin(t * 1.2 + it.ph) * 0.15, 0, Math.cos(t * 0.9 + it.ph) * 0.15] })} />
    </>
  );
}

/* ------------------------------------------------------------ the reef */

function stripeTex(draw) {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  draw(c.getContext('2d'), 64, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
// v runs tail (0) → head (1) along the body
const REEF_SPECIES = {
  blueTang: {
    tex: () =>
      stripeTex((g, w, h) => {
        g.fillStyle = '#1d4fd8';
        g.fillRect(0, 0, w, h);
        g.fillStyle = '#0d1a3a'; // the dark "palette" marking
        g.beginPath();
        g.ellipse(w / 2, h * 0.55, w * 0.32, h * 0.26, 0, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#1d4fd8';
        g.beginPath();
        g.ellipse(w / 2, h * 0.58, w * 0.18, h * 0.14, 0, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#ffd23a';
        g.fillRect(0, 0, w, h * 0.12);
      }),
    fin: '#ffd23a', count: 16, scale: [0.42, 0.62], tall: 1,
  },
  yellowTang: {
    tex: () =>
      stripeTex((g, w, h) => {
        g.fillStyle = '#ffd400';
        g.fillRect(0, 0, w, h);
        g.fillStyle = '#ffffff';
        g.fillRect(0, h * 0.08, w, h * 0.03);
      }),
    fin: '#ffcc00', count: 14, scale: [0.35, 0.5], tall: 1.15,
  },
  idol: {
    tex: () =>
      stripeTex((g, w, h) => {
        g.fillStyle = '#f4efe2';
        g.fillRect(0, 0, w, h);
        g.fillStyle = '#141414';
        g.fillRect(0, h * 0.58, w, h * 0.16);
        g.fillRect(0, h * 0.18, w, h * 0.12);
        g.fillStyle = '#ffd23a';
        g.fillRect(0, h * 0.32, w, h * 0.12);
        g.fillStyle = '#ff9a3a';
        g.fillRect(0, h * 0.86, w, h * 0.06);
      }),
    fin: '#141414', count: 8, scale: [0.4, 0.55], tall: 1.5,
  },
};
// laterally flat reef-fish body (tangs, idols): thin side to side, tall top to bottom
const reefBodyGeo = new THREE.SphereGeometry(1, 24, 16).rotateX(Math.PI / 2).scale(0.22, 0.72, 1.0);
const reefFinGeo = mergeGeometries(
  [
    (() => {
      const sh = new THREE.Shape();
      sh.moveTo(0, 0);
      sh.lineTo(0.7, 0.55);
      sh.lineTo(0.55, 0);
      sh.lineTo(0.7, -0.55);
      sh.closePath();
      return new THREE.ShapeGeometry(sh).rotateY(Math.PI / 2).translate(0, 0, -0.92);
    })(),
    (() => {
      const sh = new THREE.Shape(); // dorsal fin along the back
      sh.moveTo(-0.6, 0);
      sh.quadraticCurveTo(-0.1, 0.5, 0.45, 0);
      sh.closePath();
      return new THREE.ShapeGeometry(sh).rotateY(Math.PI / 2).translate(0, 0.62, 0);
    })(),
    (() => {
      const sh = new THREE.Shape(); // anal fin underneath
      sh.moveTo(-0.5, 0);
      sh.quadraticCurveTo(-0.1, -0.4, 0.35, 0);
      sh.closePath();
      return new THREE.ShapeGeometry(sh).rotateY(Math.PI / 2).translate(0, -0.62, 0);
    })(),
  ].map((g) => {
    g.deleteAttribute('uv');
    return g.toNonIndexed();
  })
);

/** Orbiting swimmers of one species (shared helper for the reef). */
function useSwim(s, seed, n, opts) {
  const items = useMemo(() => {
    const r = rng(s.year * 13 + seed);
    return Array.from({ length: perYear(n) }, () => {
      const z = segZ(s, 0.05 + r() * 0.9);
      return {
        pos: [0, 0, 0],
        c: [pathX(z) + (r() - 0.5) * opts.spread, elevAt(z) + opts.y[0] + r() * (opts.y[1] - opts.y[0]), z],
        R: opts.R[0] + r() * (opts.R[1] - opts.R[0]),
        w: (opts.speed[0] + r() * (opts.speed[1] - opts.speed[0])) * (r() > 0.5 ? 1 : -1),
        ph: r() * 6.28,
        scale: opts.scale[0] + r() * (opts.scale[1] - opts.scale[0]),
        color: opts.color,
      };
    });
  }, [s, seed, n]); // eslint-disable-line react-hooks/exhaustive-deps
  const obj = useMemo(() => new THREE.Object3D(), []);
  const tmp = useMemo(() => new THREE.Vector3(), []);
  const anim = (it, t) => {
    const a = t * it.w + it.ph;
    const y = it.c[1] + Math.sin(t * 0.9 + it.ph) * 0.4;
    obj.position.set(it.c[0] + Math.cos(a) * it.R, y, it.c[2] + Math.sin(a) * it.R);
    const a2 = a + 0.05 * Math.sign(it.w);
    tmp.set(it.c[0] + Math.cos(a2) * it.R, y, it.c[2] + Math.sin(a2) * it.R);
    obj.lookAt(tmp);
    obj.rotateZ(Math.sin(t * 6 + it.ph) * 0.06); // a little wiggle as it swims
    return { pos: obj.position.toArray(), rot: [obj.rotation.x, obj.rotation.y, obj.rotation.z], scale: it.scale };
  };
  return [items, anim];
}

function ReefSpecies({ s, kind, seed }) {
  const sp = REEF_SPECIES[kind];
  const tex = useMemo(() => sp.tex(), [sp]);
  const [items, anim] = useSwim(s, seed, sp.count, { spread: 18, y: [1.5, 7], R: [2.5, 7], speed: [0.25, 0.5], scale: sp.scale, color: sp.fin });
  const bodyItems = useMemo(() => items.map((i) => ({ ...i, color: undefined })), [items]);
  const [flee, applyFlee] = useFlee();
  const scaled = (it, t) => {
    const o = applyFlee(it, anim(it, t), t);
    return { ...o, scale: [o.scale, o.scale * sp.tall, o.scale] };
  };
  const pick = (i, it, e) => flee(items, e);
  return (
    <>
      <Instances geometry={reefBodyGeo} items={bodyItems} map={tex} outline={0.03} outlineColor="#0b1530" animate={scaled} onPick={pick} />
      <Instances geometry={reefFinGeo} items={items} outline={0} side={THREE.DoubleSide} animate={scaled} onPick={pick} />
    </>
  );
}

/** A shimmering school of small silver fish circling over the reef. */
function FishSchool({ s }) {
  const [items, anim] = useSwim(s, 77, Math.round(90 / K_LEN), { spread: 3, y: [4, 8], R: [5, 8], speed: [0.32, 0.4], scale: [0.12, 0.18], color: '#cfd8e0' });
  const tight = useMemo(() => {
    const r = rng(s.year + 7);
    const z = segZ(s, 0.55);
    const cx = pathX(z);
    return items.map((it) => ({ ...it, c: [cx + (r() - 0.5) * 2.5, it.c[1], z + (r() - 0.5) * 2.5], w: 0.36 * (it.w > 0 ? 1 : 1), color: '#cfd8e0' }));
  }, [items, s]);
  return <Instances geometry={fishBodyGeo} items={tight} color="#cfd8e0" outline={0} animate={anim} />;
}

/** Sea turtles gliding slowly above the reef. */
function Turtles({ s }) {
  const [items, anim] = useSwim(s, 91, 3, { spread: 14, y: [6, 9], R: [9, 13], speed: [0.08, 0.12], scale: [1.4, 1.8], color: '#6f8a4a' });
  const t0 = useRef(0);
  const shell = useMemo(() => new THREE.SphereGeometry(1, 20, 12).scale(0.75, 0.28, 1), []);
  const flippers = useMemo(
    () =>
      mergeGeometries(
        [
          new THREE.SphereGeometry(0.28, 12, 8).translate(0, 0.02, 1.05),
          new THREE.BoxGeometry(0.9, 0.05, 0.32).translate(0.95, 0, 0.45),
          new THREE.BoxGeometry(0.9, 0.05, 0.32).translate(-0.95, 0, 0.45),
          new THREE.BoxGeometry(0.45, 0.05, 0.22).translate(0.62, 0, -0.7),
          new THREE.BoxGeometry(0.45, 0.05, 0.22).translate(-0.62, 0, -0.7),
        ].map((g) => {
          g.deleteAttribute('uv');
          return g.toNonIndexed();
        })
      ),
    []
  );
  void t0;
  return (
    <>
      <Instances geometry={shell} items={items.map((i) => ({ ...i, color: '#5e6f3a' }))} outline={0.04} outlineColor="#1f2a12" animate={anim} />
      <Instances geometry={flippers} items={items.map((i) => ({ ...i, color: '#a3b07a' }))} outline={0} animate={anim} />
    </>
  );
}

const brainGeo = (() => {
  const g = new THREE.SphereGeometry(1, 32, 20, 0, Math.PI * 2, 0, Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const k = 1 + 0.06 * Math.sin(x * 14 + Math.sin(z * 9) * 2.5);
    p.setXYZ(i, x * k, y * k * 0.75, z * k);
  }
  g.computeVertexNormals();
  return g;
})();
const staghornGeo = mergeGeometries(
  [
    [0, 0, 0, 0.12, 1.6],
    [0.5, 0.3, 0.6, 0.09, 1.1],
    [-0.45, 0.4, -0.7, 0.09, 1.0],
    [0.15, 0.7, -0.4, 0.07, 0.8],
    [-0.2, 0.9, 0.5, 0.07, 0.8],
  ].map(([rz, y, rx, r, l]) => new THREE.CylinderGeometry(r * 0.6, r, l, 6).translate(0, l / 2, 0).rotateZ(rz).rotateX(rx).translate(0, y, 0))
);
const fanGeo = (() => {
  const sh = new THREE.Shape();
  sh.moveTo(0, 0);
  sh.bezierCurveTo(-1.4, 0.6, -1.3, 2.2, 0, 2.4);
  sh.bezierCurveTo(1.3, 2.2, 1.4, 0.6, 0, 0);
  return new THREE.ShapeGeometry(sh, 16);
})();
const anemoneGeo = mergeGeometries(
  Array.from({ length: 14 }, (_, i) => {
    const a = (i / 14) * Math.PI * 2;
    return new THREE.CylinderGeometry(0.03, 0.07, 0.9, 5).translate(0, 0.45, 0).rotateX(0.5).rotateY(a).translate(Math.cos(a) * 0.15, 0, Math.sin(a) * 0.15);
  }).concat([new THREE.CylinderGeometry(0.3, 0.36, 0.3, 12).translate(0, 0.15, 0)])
);
const fanTex = (() => {
  let t;
  return () => {
    if (t) return t;
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    g.strokeStyle = '#fff';
    g.lineWidth = 2;
    for (let i = 0; i < 26; i++) {
      g.beginPath();
      g.moveTo(64, 128);
      g.quadraticCurveTo(64 + (i - 13) * 3, 70, 64 + (i - 13) * 6, 0);
      g.stroke();
    }
    for (let y = 10; y < 128; y += 9) {
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(128, y + 4);
      g.stroke();
    }
    t = new THREE.CanvasTexture(c);
    return t;
  };
})();

/** Brain coral, staghorn, sea fans and swaying anemones. */
function Reef({ s }) {
  const sets = useMemo(() => {
    const r = rng(s.year * 7 + 51);
    const at = (n, a, b) => spots(s, r, n, a, b);
    return {
      brain: at(16, 4, 24).map((p) => ({ pos: [p.x, p.y - 0.1, p.z], rot: [0, r() * 6, 0], scale: 0.7 + r() * 1.3, color: pick(r, ['#c9a05a', '#b8875a', '#d7b98a', '#9fae6a']) })),
      stag: at(22, 3.5, 22).map((p) => ({ pos: [p.x, p.y, p.z], rot: [0, r() * 6, 0], scale: 0.9 + r() * 1.2, color: pick(r, ['#f2a6c8', '#ffcf8a', '#c6a8ff', '#ff9f8a']) })),
      fan: at(14, 5, 26).map((p) => ({ pos: [p.x, p.y, p.z], base: [p.x, p.y, p.z], rot: [0, r() * 6, 0], scale: 0.9 + r() * 1.1, color: pick(r, ['#c23a6a', '#7a3ac2', '#e0603a']), ph: r() * 6 })),
      anem: at(26, 3.2, 18).map((p) => ({ pos: [p.x, p.y, p.z], rot: [0, r() * 6, 0], scale: 0.9 + r() * 0.8, color: pick(r, ['#ff8fb8', '#b7f07a', '#ffd0e6', '#9fe8ff']), ph: r() * 6 })),
    };
  }, [s]);
  return (
    <>
      <Instances geometry={brainGeo} items={sets.brain} outline={0.03} outlineColor="#3a2a18" />
      <Instances geometry={staghornGeo} items={sets.stag} outline={0.03} outlineColor="#3a1a2a" />
      <Instances
        geometry={fanGeo}
        items={sets.fan}
        map={fanTex()}
        outline={0}
        side={THREE.DoubleSide}
        animate={(it, t) => ({ ...it, rot: [Math.sin(t * 0.8 + it.ph) * 0.12, it.rot[1], 0] })}
      />
      <Instances
        geometry={anemoneGeo}
        items={sets.anem}
        outline={0}
        animate={(it, t) => ({ ...it, rot: [Math.sin(t * 1.6 + it.ph) * 0.12, it.rot[1] + Math.sin(t * 0.7 + it.ph) * 0.2, Math.cos(t * 1.3 + it.ph) * 0.12] })}
      />
    </>
  );
}

function Rays({ s }) {
  const rays = useMemo(() => {
    const r = rng(s.year * 7 + 13);
    return Array.from({ length: perYear(10) }, () => {
      const z = segZ(s, r());
      return { pos: [pathX(z) + (r() - 0.5) * 50, elevAt(z) + 18, z], w: 4 + r() * 8, rz: (r() - 0.5) * 0.4 };
    });
  }, [s]);
  return rays.map((ray, i) => (
    <mesh key={i} position={ray.pos} rotation={[0, 0, ray.rz]}>
      <planeGeometry args={[ray.w, 44]} />
      <meshBasicMaterial map={rayTexture()} color="#d8fbff" transparent opacity={0.16} blending={THREE.AdditiveBlending} depthWrite={false} fog={false} side={THREE.DoubleSide} />
    </mesh>
  ));
}

function Computer({ s }) {
  const ramp = toonRamp();
  const group = useRef();
  const z = segZ(s, 0.55);
  const x = pathX(z) - 7;
  const base = elevAt(z) + 1.6;
  const screen = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 192;
    const g = c.getContext('2d');
    g.fillStyle = '#0b1a4a';
    g.fillRect(0, 0, 256, 192);
    g.font = '600 20px "JetBrains Mono", monospace';
    g.fillStyle = '#9ff0ff';
    ['C:\\> hello', 'HELLO, WORLD', '', 'C:\\> _'].forEach((l, i) => g.fillText(l, 18, 40 + i * 30));
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    group.current.position.y = base + Math.sin(t * 0.8) * 0.25;
    group.current.rotation.y = 0.55 + Math.sin(t * 0.4) * 0.08;
  });
  return (
    <group ref={group} position={[x, base, z]} scale={1.3}>
      <mesh position={[0, 1.1, 0]}>
        <boxGeometry args={[2.2, 1.8, 1.9]} />
        <meshToonMaterial color="#e9dfc8" gradientMap={ramp} />
        <Outlines thickness={0.05} color="#3b3328" />
      </mesh>
      <mesh position={[0, 1.15, 0.96]}>
        <planeGeometry args={[1.7, 1.3]} />
        <meshBasicMaterial map={screen} color={[1.5, 1.5, 1.6]} toneMapped={false} />
      </mesh>
      <mesh position={[0, 0.1, 0]}>
        <boxGeometry args={[1.0, 0.2, 0.8]} />
        <meshToonMaterial color="#d6ccb4" gradientMap={ramp} />
      </mesh>
      <mesh position={[0, -0.05, 1.5]} rotation={[0.12, 0, 0]}>
        <boxGeometry args={[2.4, 0.14, 0.8]} />
        <meshToonMaterial color="#e2d8c0" gradientMap={ramp} />
        <Outlines thickness={0.04} color="#3b3328" />
      </mesh>
    </group>
  );
}

function Screens({ s }) {
  const screens = useMemo(() => {
    const r = rng(s.year * 7 + 14);
    return spots(s, r, 10, 4.5, 14, 0.2, 1).map((p, i) => ({
      pos: [p.x, elevAt(p.z) + 3 + r() * 6, p.z], rot: [0, -p.side * (0.3 + r() * 0.5), (r() - 0.5) * 0.15], s: 0.8 + r() * 0.7, tex: codeTexture(s.year + i), ph: r() * 6.28,
    }));
  }, [s]);
  const refs = useRef([]);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    screens.forEach((sc, i) => {
      if (refs.current[i]) refs.current[i].position.y = sc.pos[1] + Math.sin(t * 0.6 + sc.ph) * 0.35;
    });
  });
  return screens.map((sc, i) => (
    <mesh key={i} ref={(el) => (refs.current[i] = el)} position={sc.pos} rotation={sc.rot} scale={sc.s}>
      <planeGeometry args={[3.2, 2]} />
      <meshBasicMaterial map={sc.tex} color={[1.5, 1.5, 1.6]} toneMapped={false} side={THREE.DoubleSide} transparent opacity={0.92} />
    </mesh>
  ));
}

/* ------------------------------------------------------------ mobile games */
/** An original, generic mobile-game screen painted on canvas (no real game's art). */
function gameTexture(kind, seed) {
  const W = 360;
  const H = 640;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  const r = rng(seed);
  const round = (x, y, w, h, rad) => {
    g.beginPath();
    g.roundRect ? g.roundRect(x, y, w, h, rad) : g.rect(x, y, w, h);
  };
  if (kind === 0) {
    // top-down arena: grass, a river, crates, players, a joystick and action buttons
    g.fillStyle = '#5f8f4e';
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#4f7cb0';
    g.beginPath();
    g.moveTo(0, 230);
    g.bezierCurveTo(120, 180, 220, 300, W, 250);
    g.lineTo(W, 300);
    g.bezierCurveTo(220, 350, 120, 230, 0, 285);
    g.fill();
    for (let i = 0; i < 9; i++) {
      g.fillStyle = '#9a7448';
      g.fillRect(r() * (W - 40), 60 + r() * 380, 30, 30);
    }
    [['#f2c230', 170, 400], ['#d9534f', 90, 140], ['#d9534f', 280, 120]].forEach(([col, x, y]) => {
      g.fillStyle = col;
      g.beginPath();
      g.arc(x, y, 13, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = 'rgba(0,0,0,0.5)';
      g.fillRect(x - 18, y - 28, 36, 5);
      g.fillStyle = col === '#f2c230' ? '#7ee07e' : '#ff6b6b';
      g.fillRect(x - 18, y - 28, 36 * (0.4 + r() * 0.6), 5);
    });
    g.strokeStyle = 'rgba(255,255,255,0.55)';
    g.lineWidth = 4;
    g.beginPath();
    g.arc(70, 560, 46, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.5)';
    g.beginPath();
    g.arc(84, 548, 20, 0, Math.PI * 2);
    g.fill();
    [[300, 560, 34], [240, 590, 22], [310, 490, 22]].forEach(([x, y, rad]) => {
      g.fillStyle = 'rgba(255,255,255,0.35)';
      g.beginPath();
      g.arc(x, y, rad, 0, Math.PI * 2);
      g.fill();
    });
  } else if (kind === 1) {
    // a racing lane at night
    const grd = g.createLinearGradient(0, 0, 0, H);
    grd.addColorStop(0, '#1b1640');
    grd.addColorStop(1, '#3a2a63');
    g.fillStyle = grd;
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#2b2b33';
    g.beginPath();
    g.moveTo(150, 120);
    g.lineTo(210, 120);
    g.lineTo(340, H);
    g.lineTo(20, H);
    g.fill();
    g.fillStyle = '#f4e27a';
    for (let i = 0; i < 8; i++) {
      const t = i / 8;
      g.fillRect(178 - t * 2, 130 + t * t * 520, 4 + t * 8, 10 + t * 30);
    }
    [['#ff5a7a', 140, 470], ['#4fd1ff', 230, 330], ['#9cff6b', 160, 240]].forEach(([col, x, y], i) => {
      const s2 = 1 - (470 - y) / 420;
      g.fillStyle = col;
      round(x - 22 * s2, y, 44 * s2, 70 * s2, 8 * s2);
      g.fill();
    });
    g.fillStyle = '#fff';
    g.font = '700 26px monospace';
    g.fillText('LAP 2/3', 18, 44);
    g.fillText('1st', W - 70, 44);
  } else if (kind === 2) {
    // a match-three puzzle
    g.fillStyle = '#2a1f4a';
    g.fillRect(0, 0, W, H);
    const cols = ['#ff6b6b', '#ffd36b', '#6be3ff', '#9cff6b', '#c58bff'];
    for (let y = 0; y < 8; y++)
      for (let x = 0; x < 7; x++) {
        g.fillStyle = cols[Math.floor(r() * cols.length)];
        g.beginPath();
        g.arc(36 + x * 48, 150 + y * 52, 18, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = 'rgba(255,255,255,0.35)';
        g.beginPath();
        g.arc(30 + x * 48, 144 + y * 52, 6, 0, Math.PI * 2);
        g.fill();
      }
    g.fillStyle = '#fff';
    g.font = '700 30px monospace';
    g.fillText('SCORE 48 210', 30, 80);
    g.fillStyle = '#ffd36b';
    g.fillText('COMBO x4!', 90, 600);
  } else if (kind === 4) {
    // a football match, seen from the stands
    g.fillStyle = '#3f7d3a';
    g.fillRect(0, 0, W, H);
    for (let k = 0; k < 8; k++) {
      g.fillStyle = k % 2 ? '#468a40' : '#3f7d3a';
      g.fillRect(0, k * 80, W, 80);
    }
    g.strokeStyle = 'rgba(255,255,255,0.8)';
    g.lineWidth = 3;
    g.strokeRect(20, 20, W - 40, H - 40);
    g.beginPath();
    g.moveTo(20, H / 2);
    g.lineTo(W - 20, H / 2);
    g.stroke();
    g.beginPath();
    g.arc(W / 2, H / 2, 50, 0, Math.PI * 2);
    g.stroke();
    g.strokeRect(100, 20, 160, 70);
    g.strokeRect(100, H - 90, 160, 70);
    for (let k = 0; k < 10; k++) {
      g.fillStyle = k < 5 ? '#4f86c6' : '#d9534f';
      g.beginPath();
      g.arc(40 + r() * (W - 80), 60 + r() * (H - 120), 9, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(W / 2 + 30, H / 2 - 40, 6, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(0,0,0,0.55)';
    round(90, 30, 180, 40, 10);
    g.fill();
    g.fillStyle = '#fff';
    g.font = '700 22px monospace';
    g.textAlign = 'center';
    g.fillText('2 - 1   87:12', W / 2, 57);
  } else if (kind === 5) {
    // an endless runner: three lanes, rails, coins
    const grd = g.createLinearGradient(0, 0, 0, H);
    grd.addColorStop(0, '#8fd0ff');
    grd.addColorStop(1, '#f7d9a8');
    g.fillStyle = grd;
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#8a7a6a';
    g.beginPath();
    g.moveTo(150, 140);
    g.lineTo(210, 140);
    g.lineTo(W, H);
    g.lineTo(0, H);
    g.fill();
    g.strokeStyle = '#5a4a3a';
    g.lineWidth = 3;
    [-1, 0, 1].forEach((l) => {
      g.beginPath();
      g.moveTo(180 + l * 12, 140);
      g.lineTo(180 + l * 130, H);
      g.stroke();
    });
    g.fillStyle = '#ffd23a';
    for (let k = 0; k < 6; k++) {
      const t = k / 6;
      g.beginPath();
      g.arc(180 + 60 * t, 200 + t * t * 380, 5 + t * 10, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = '#d9534f';
    round(230, 260, 60, 50, 6);
    g.fill();
    g.fillStyle = '#fff';
    g.font = '700 26px monospace';
    g.fillText('x2   0 184 520', 20, 44);
  } else {
    // the squad's victory screen, and the chat
    const grd = g.createLinearGradient(0, 0, 0, H);
    grd.addColorStop(0, '#f2a65a');
    grd.addColorStop(1, '#7a2f5a');
    g.fillStyle = grd;
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#fff';
    g.font = '800 54px sans-serif';
    g.textAlign = 'center';
    g.fillText('VICTORY', W / 2, 150);
    g.font = '600 22px sans-serif';
    g.fillText('SQUAD · RANK #1', W / 2, 190);
    for (let i = 0; i < 4; i++) {
      g.fillStyle = 'rgba(255,255,255,0.85)';
      g.beginPath();
      g.arc(70 + i * 73, 280, 26, 0, Math.PI * 2);
      g.fill();
    }
    g.textAlign = 'left';
    ['gg', 'one more?', 'same time tmrw', '😂'].forEach((m, i) => {
      g.fillStyle = 'rgba(0,0,0,0.35)';
      round(24 + (i % 2) * 70, 360 + i * 60, 200, 44, 18);
      g.fill();
      g.fillStyle = '#fff';
      g.font = '500 22px sans-serif';
      g.fillText(m, 44 + (i % 2) * 70, 389 + i * 60);
    });
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Phones floating in the dark room, each lit with a game: the nights in lockdown. */
function Games({ s }) {
  const phones = useMemo(() => {
    const r = rng(s.year * 7 + 41);
    return spots(s, r, 10, 4.5, 13, 0.15, 1).map((p, i) => ({
      pos: [p.x, elevAt(p.z) + 2.6 + r() * 5, p.z],
      rot: [0, -p.side * (0.25 + r() * 0.45), (r() - 0.5) * 0.25],
      s: 0.75 + r() * 0.5,
      tex: gameTexture(i % 6, s.year * 31 + i),
      ph: r() * 6.28,
      landscape: i % 6 === 1 || i % 6 === 5 ? 0 : r() > 0.6 ? 1 : 0,
    }));
  }, [s]);
  const refs = useRef([]);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    phones.forEach((ph, i) => {
      const o = refs.current[i];
      if (!o) return;
      o.position.y = ph.pos[1] + Math.sin(t * 0.6 + ph.ph) * 0.3;
      o.rotation.y = ph.rot[1] + Math.sin(t * 0.3 + ph.ph) * 0.08;
    });
  });
  return phones.map((ph, i) => (
    <group key={i} ref={(el) => (refs.current[i] = el)} position={ph.pos} rotation={ph.rot} scale={ph.s}>
      <group rotation={[0, 0, ph.landscape ? Math.PI / 2 : 0]}>
        {/* the phone body and its glowing screen */}
        <mesh position={[0, 0, -0.04]}>
          <boxGeometry args={[1.12, 2.08, 0.08]} />
          <meshStandardMaterial color="#15151c" roughness={0.4} metalness={0.3} />
        </mesh>
        <mesh>
          <planeGeometry args={[1.0, 1.9]} />
          <meshBasicMaterial map={ph.tex} color={[1.25, 1.25, 1.3]} toneMapped={false} />
        </mesh>
        <sprite position={[0, 0, -0.3]} scale={[3.2, 4.2, 1]}>
          <spriteMaterial map={glowTexture()} color="#8fb4ff" transparent opacity={0.22} blending={THREE.AdditiveBlending} depthWrite={false} />
        </sprite>
      </group>
    </group>
  ));
}

const dayWindows = (() => {
  let tex;
  return () => {
    if (tex) return tex;
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 256;
    const g = c.getContext('2d');
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, 64, 256);
    for (let y = 0; y < 20; y++)
      for (let x = 0; x < 4; x++) {
        g.fillStyle = (x + y) % 5 === 0 ? '#9ec9e8' : '#6f8fb0';
        g.fillRect(6 + x * 14, 8 + y * 12, 9, 7);
      }
    tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.NearestFilter;
    return tex;
  };
})();

function SpiderWebDecal({ web }) {
  const quat = useMemo(() => {
    const q = new THREE.Quaternion();
    const norm = web.normal.clone().normalize();
    q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), norm);
    return q;
  }, [web.normal]);

  const pos = useMemo(() => web.hit.clone().addScaledVector(web.normal, 0.08), [web.hit, web.normal]);

  const strand = useMemo(() => {
    const start = web.origin || web.hit.clone().add(new THREE.Vector3(-web.normal.x * 12 - 2, -5, -web.normal.z * 12 + 5));
    const end = web.hit;
    const dir = new THREE.Vector3().subVectors(end, start);
    const len = dir.length();
    const mid = new THREE.Vector3().addVectors(start, end).multiplyScalar(0.5);
    const q = new THREE.Quaternion();
    q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    return { pos: mid, quat: q, len };
  }, [web.hit, web.normal, web.origin]);

  return (
    <group>
      {/* High-resolution Stylized Spiderweb Decal Plane */}
      <mesh position={pos} quaternion={quat}>
        <planeGeometry args={[4.2, 4.2]} />
        <meshBasicMaterial
          map={webTexture()}
          transparent
          opacity={0.96}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Glowing Impact Center Burst */}
      <sprite position={pos} scale={[2.4, 2.4, 1]}>
        <spriteMaterial
          map={glowTexture()}
          color="#ffffff"
          transparent
          opacity={0.7}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </sprite>

      {/* 3D Silk Strand Cylinder from camera to impact point */}
      <mesh position={strand.pos} quaternion={strand.quat}>
        <cylinderGeometry args={[0.035, 0.02, strand.len, 6]} />
        <meshBasicMaterial color="#ffffff" transparent opacity={0.88} />
      </mesh>
    </group>
  );
}

function City({ s, night }) {
  // Only and only in Spider-Man city (2012) can the user click buildings to shoot webs
  const isSpiderCity = s.year === 2012;
  const [webs, setWebs] = useState([]);

  const handleBuildingPick = useCallback(
    (instanceId, item, e) => {
      if (!isSpiderCity) return;
      const hit = e.point ? e.point.clone() : new THREE.Vector3();
      // Derive clean outward normal
      let normal = new THREE.Vector3(0, 0, 1);
      if (e.face && e.face.normal) {
        normal.copy(e.face.normal);
        if (item?.rot) {
          normal.applyEuler(new THREE.Euler(item.rot[0] || 0, item.rot[1] || 0, item.rot[2] || 0));
        }
      } else if (item?.pos) {
        const dx = hit.x - item.pos[0];
        const dz = hit.z - item.pos[2];
        if (Math.abs(dx) > Math.abs(dz)) {
          normal.set(Math.sign(dx) || 1, 0, 0);
        } else {
          normal.set(0, 0, Math.sign(dz) || 1);
        }
      }
      // Guarantee decal faces the camera
      if (e.camera) {
        const toCam = new THREE.Vector3().subVectors(e.camera.position, hit).normalize();
        if (normal.dot(toCam) < 0) normal.negate();
      }
      playWebThwip();
      setWebs((prev) => {
        const next = [
          ...prev,
          {
            id: Math.random() + '_' + Date.now(),
            hit,
            normal,
            origin: e.camera ? e.camera.position.clone().add(new THREE.Vector3(0, -1.2, 0)) : null,
          },
        ];
        // Enforce strictly max 3 webs at a time; new webs delete oldest ones
        return next.length > 3 ? next.slice(-3) : next;
      });
    },
    [isSpiderCity]
  );

  if (isSpiderCity) {
    handleBuildingPick.cursor = 'crosshair';
  }

  const items = useMemo(() => {
    const r = rng(s.year * 7 + (night ? 15 : 16));
    const all = Array.from({ length: perYear(night ? 110 : 70) }, (_, i) => {
      const z = segZ(s, r() * 1.05 - 0.02);
      const side = i % 2 ? 1 : -1;
      const off = 8 + r() * (night ? 60 : 40);
      const h = night ? 8 + Math.pow(r(), 1.8) * 55 : 8 + Math.pow(r(), 1.5) * 30;
      const w = 5 + r() * 6;
      return {
        pos: [pathX(z) + side * (off + w / 2), elevAt(z), z], rot: [0, (r() - 0.5) * 0.25, 0], scale: [w, h, 4 + r() * 7],
        color: night ? pick(r, ['#30343d', '#272b33', '#3a3a42']) : pick(r, ['#c9c2b6', '#b8735a', '#d8c7a4', '#9aa6b2', '#e4dfd6', '#a65f4a', '#7f8c99']),
      };
    });
    return clearOfFrames(all, G.box);
  }, [s, night]);

  const roof = useMemo(() => {
    const r = rng(s.year * 7 + 31);
    return items
      .filter(() => r() > 0.45)
      .map((b) => ({
        pos: [b.pos[0] + (r() - 0.5) * b.scale[0] * 0.5, b.pos[1] + b.scale[1], b.pos[2] + (r() - 0.5) * b.scale[2] * 0.5],
        scale: [1.2 + r(), 1.4 + r() * 1.2, 1.2 + r()],
        color: night ? '#2a2c33' : pick(r, ['#8a8580', '#9b948a', '#6f6a66']),
      }));
  }, [items, night]);

  return (
    <>
      <Instances
        geometry={G.box}
        items={items}
        facade={night ? 'night' : 'day'}
        onPick={isSpiderCity ? handleBuildingPick : null}
      />
      <Instances
        geometry={G.tank}
        items={roof}
        standard
        onPick={isSpiderCity ? handleBuildingPick : null}
      />
      {isSpiderCity && webs.map((w) => <SpiderWebDecal key={w.id} web={w} />)}
    </>
  );
}

function AnnualFunction({ s }) {
  // Placed forward along the open school grounds (October/November, t=0.82)
  // Well clear of the St. Mary's classroom blocks, corridors, and courtyard
  const z = segZ(s, 0.82);
  const x = pathX(z) - 18;
  const y = terrainH(x, z);

  const bannerTex = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 160;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#6e121d';
    ctx.fillRect(0, 0, 1024, 160);
    // Gold borders
    ctx.strokeStyle = '#e0b84c';
    ctx.lineWidth = 8;
    ctx.strokeRect(12, 12, 1000, 136);
    ctx.lineWidth = 3;
    ctx.strokeRect(20, 20, 984, 120);
    // School header
    ctx.fillStyle = '#f6e4b8';
    ctx.font = '600 24px serif';
    ctx.textAlign = 'center';
    ctx.fillText("ST. MARY'S HIGH SCHOOL", 512, 48);
    // Annual Day title
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 50px serif';
    ctx.fillText('★  ANNUAL FUNCTION  ★', 512, 100);
    // Subtitle
    ctx.fillStyle = '#f6e4b8';
    ctx.font = '600 22px sans-serif';
    ctx.fillText('SINGING  •  DANCE  •  SKITS  •  DRAMA', 512, 136);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);

  const poseSinger = useRef({ name: 'talk', phase: 0.2 });
  const poseDancer1 = useRef({ name: 'cheer', phase: 0.5 });
  const poseDancer2 = useRef({ name: 'wave', phase: 1.1 });
  const poseActor1 = useRef({ name: 'hero', phase: 0.3 });
  const poseActor2 = useRef({ name: 'talk', phase: 1.4 });
  const poseAud1 = useRef({ name: 'idle', phase: 0.2 });
  const poseAud2 = useRef({ name: 'cheer', phase: 0.8 });
  const poseTeacher = useRef({ name: 'idle', phase: 0.5 });

  // 32 Audience Chairs in 4 rows with central aisle
  const chairs = useMemo(() => {
    const list = [];
    for (let r = 0; r < 4; r++) {
      const zOffset = 5.6 + r * 1.5;
      for (let c = 0; c < 4; c++) {
        list.push({
          pos: [-1.4 - c * 0.95, 0, zOffset],
          color: r % 2 === 0 ? '#8d1e28' : '#224d86',
        });
        list.push({
          pos: [1.4 + c * 0.95, 0, zOffset],
          color: r % 2 === 0 ? '#8d1e28' : '#224d86',
        });
      }
    }
    return list;
  }, []);

  // Festive Bunting Pennants
  const buntings = useMemo(() => {
    const colors = ['#f59e0b', '#ef4444', '#3b82f6', '#10b981', '#ec4899', '#8b5cf6'];
    const pts = [];
    for (let i = 0; i < 18; i++) {
      const tFrac = i / 17;
      const bx = -6.2 + tFrac * 12.4;
      const by = 6.2 - Math.sin(tFrac * Math.PI) * 0.8;
      pts.push({ pos: [bx, by, 3.4], color: colors[i % colors.length] });
    }
    return pts;
  }, []);

  return (
    <group position={[x, y, z]} rotation={[0, 0.95, 0]}>
      {/* Wooden Stage Platform */}
      <mesh position={[0, 0.6, 0]}>
        <boxGeometry args={[13.2, 1.2, 7.6]} />
        <meshStandardMaterial color="#3e2415" roughness={0.75} />
      </mesh>
      {/* Red Carpet Stage Floor */}
      <mesh position={[0, 1.21, 0.2]}>
        <planeGeometry args={[12.8, 7.1]} />
        <meshStandardMaterial color="#881a24" roughness={0.8} />
      </mesh>
      {/* Stage Skirt along front */}
      <mesh position={[0, 0.6, 3.81]}>
        <planeGeometry args={[12.8, 1.18]} />
        <meshStandardMaterial color="#6a131c" roughness={0.8} />
      </mesh>
      {/* Front Entrance Steps */}
      <group position={[0, 0, 4.4]}>
        <mesh position={[0, 0.2, 0]}>
          <boxGeometry args={[3.2, 0.4, 1.2]} />
          <meshStandardMaterial color="#3e2415" roughness={0.8} />
        </mesh>
        <mesh position={[0, 0.5, -0.3]}>
          <boxGeometry args={[3.0, 0.4, 0.8]} />
          <meshStandardMaterial color="#3e2415" roughness={0.8} />
        </mesh>
        <mesh position={[0, 0.8, -0.6]}>
          <boxGeometry args={[2.8, 0.4, 0.6]} />
          <meshStandardMaterial color="#3e2415" roughness={0.8} />
        </mesh>
      </group>

      {/* Main Velvet Maroon Back Curtain */}
      <mesh position={[0, 4.0, -3.5]}>
        <boxGeometry args={[13.0, 5.8, 0.25]} />
        <meshStandardMaterial color="#5c0f18" roughness={0.85} />
      </mesh>
      {/* Gold Top Fringe */}
      <mesh position={[0, 6.75, -3.36]}>
        <boxGeometry args={[13.2, 0.45, 0.1]} />
        <meshStandardMaterial color="#d4af37" roughness={0.4} metalness={0.6} />
      </mesh>
      {/* Left and Right Side Wings */}
      <mesh position={[-6.3, 4.0, -1.8]} rotation={[0, 0.35, 0]}>
        <boxGeometry args={[0.2, 5.8, 3.4]} />
        <meshStandardMaterial color="#4d0d14" roughness={0.85} />
      </mesh>
      <mesh position={[6.3, 4.0, -1.8]} rotation={[0, -0.35, 0]}>
        <boxGeometry args={[0.2, 5.8, 3.4]} />
        <meshStandardMaterial color="#4d0d14" roughness={0.85} />
      </mesh>

      {/* Overhead Festive Banner */}
      <mesh position={[0, 6.1, 3.5]}>
        <planeGeometry args={[11.6, 1.65]} />
        <meshBasicMaterial map={bannerTex} side={THREE.DoubleSide} />
      </mesh>
      {/* Metal Truss Crossbeam & Columns */}
      <mesh position={[0, 6.95, 3.5]}>
        <boxGeometry args={[13.4, 0.14, 0.14]} />
        <meshStandardMaterial color="#353b47" metalness={0.8} roughness={0.3} />
      </mesh>
      <mesh position={[-6.4, 3.5, 3.5]}>
        <cylinderGeometry args={[0.07, 0.07, 7, 8]} />
        <meshStandardMaterial color="#353b47" metalness={0.8} roughness={0.3} />
      </mesh>
      <mesh position={[6.4, 3.5, 3.5]}>
        <cylinderGeometry args={[0.07, 0.07, 7, 8]} />
        <meshStandardMaterial color="#353b47" metalness={0.8} roughness={0.3} />
      </mesh>

      {/* 4 Colored Stage Spotlights */}
      {[
        { x: -4.5, color: '#f59e0b' },
        { x: -1.5, color: '#38bdf8' },
        { x: 1.5, color: '#f43f5e' },
        { x: 4.5, color: '#eab308' },
      ].map((spot, i) => (
        <group key={i} position={[spot.x, 6.85, 3.4]} rotation={[0.4, 0, 0]}>
          <mesh>
            <cylinderGeometry args={[0.16, 0.22, 0.35, 12]} />
            <meshStandardMaterial color="#1a1c22" roughness={0.4} metalness={0.8} />
          </mesh>
          <mesh position={[0, -0.18, 0]}>
            <circleGeometry args={[0.15, 16]} />
            <meshBasicMaterial color={spot.color} toneMapped={false} />
          </mesh>
        </group>
      ))}

      {/* Festive Bunting Pennants */}
      {buntings.map((b, i) => (
        <mesh key={i} position={b.pos} rotation={[0, 0, Math.PI]}>
          <coneGeometry args={[0.22, 0.42, 3]} />
          <meshBasicMaterial color={b.color} />
        </mesh>
      ))}

      {/* Left and Right PA Sound Speakers */}
      <group position={[-5.8, 1.2, 2.9]}>
        <mesh position={[0, 1.2, 0]}>
          <boxGeometry args={[0.85, 2.2, 0.75]} />
          <meshStandardMaterial color="#16181e" roughness={0.7} />
        </mesh>
        <mesh position={[0, 1.2, 0.39]}>
          <planeGeometry args={[0.7, 1.95]} />
          <meshBasicMaterial color="#0c0d10" />
        </mesh>
      </group>
      <group position={[5.8, 1.2, 2.9]}>
        <mesh position={[0, 1.2, 0]}>
          <boxGeometry args={[0.85, 2.2, 0.75]} />
          <meshStandardMaterial color="#16181e" roughness={0.7} />
        </mesh>
        <mesh position={[0, 1.2, 0.39]}>
          <planeGeometry args={[0.7, 1.95]} />
          <meshBasicMaterial color="#0c0d10" />
        </mesh>
      </group>

      {/* Center Microphone on Chrome Stand */}
      <group position={[0, 1.2, 2.2]}>
        <mesh position={[0, 0.02, 0]}>
          <cylinderGeometry args={[0.18, 0.18, 0.04, 12]} />
          <meshStandardMaterial color="#222" metalness={0.8} />
        </mesh>
        <mesh position={[0, 0.78, 0]}>
          <cylinderGeometry args={[0.014, 0.014, 1.55, 8]} />
          <meshStandardMaterial color="#ccc" metalness={0.9} roughness={0.2} />
        </mesh>
        <mesh position={[0, 1.55, 0.05]} rotation={[0.4, 0, 0]}>
          <capsuleGeometry args={[0.032, 0.06, 6, 10]} />
          <meshStandardMaterial color="#1f232b" metalness={0.7} />
        </mesh>
      </group>

      {/* Lead Singer at the mic */}
      <Person
        pose={poseSinger}
        child
        colors={{ top: '#e0b44c', bottom: '#2f3a4a', hair: '#20180f' }}
        position={[0.3, 1.2, 2.1]}
        rotation={[0, Math.PI, 0]}
      />

      {/* Dancers on the Left in colorful performance outfits */}
      <Person
        pose={poseDancer1}
        child
        colors={{ top: '#b8495f', bottom: '#e8e2d4', hair: '#17110d' }}
        position={[-2.4, 1.2, 0.8]}
        rotation={[0, Math.PI * 0.9, 0]}
      />
      <Person
        pose={poseDancer2}
        child
        colors={{ top: '#5a8f6a', bottom: '#e8e2d4', hair: '#2b1d16' }}
        position={[-4.0, 1.2, 0.2]}
        rotation={[0, Math.PI * 0.8, 0]}
      />

      {/* Skit / Drama Actors on the Right */}
      <Person
        pose={poseActor1}
        child
        colors={{ top: '#3f6fa8', bottom: '#2a2f38', hair: '#141110' }}
        position={[2.6, 1.2, 0.8]}
        rotation={[0, -Math.PI * 0.85, 0]}
      />
      <Person
        pose={poseActor2}
        child
        colors={{ top: '#d98a5a', bottom: '#33363e', hair: '#382418' }}
        position={[4.2, 1.2, 0.2]}
        rotation={[0, -Math.PI * 0.75, 0]}
      />

      {/* Central Red Carpet Walkway down the audience aisle */}
      <mesh position={[0, 0.015, 8.0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[1.8, 7.2]} />
        <meshStandardMaterial color="#801620" roughness={0.8} />
      </mesh>

      {/* 32 Audience Chairs in 4 rows */}
      {chairs.map((ch, i) => (
        <group key={i} position={ch.pos}>
          <mesh position={[0, 0.44, 0]}>
            <boxGeometry args={[0.56, 0.05, 0.5]} />
            <meshStandardMaterial color={ch.color} roughness={0.6} />
          </mesh>
          <mesh position={[0, 0.72, -0.23]} rotation={[0.08, 0, 0]}>
            <boxGeometry args={[0.52, 0.48, 0.04]} />
            <meshStandardMaterial color={ch.color} roughness={0.6} />
          </mesh>
          {[
            [-0.24, -0.2],
            [0.24, -0.2],
            [-0.24, 0.2],
            [0.24, 0.2],
          ].map(([lx, lz], li) => (
            <mesh key={li} position={[lx, 0.22, lz]}>
              <cylinderGeometry args={[0.015, 0.015, 0.44, 6]} />
              <meshStandardMaterial color="#3a3d45" metalness={0.7} roughness={0.4} />
            </mesh>
          ))}
        </group>
      ))}

      {/* Audience Spectators & Teacher */}
      <Person
        pose={poseAud1}
        child
        colors={{ top: '#4f6d8f', bottom: '#2f3640', hair: '#20180f' }}
        position={[-2.3, 0, 5.8]}
        rotation={[0, 0, 0]}
      />
      <Person
        pose={poseAud2}
        child
        colors={{ top: '#e0b44c', bottom: '#384152', hair: '#141110' }}
        position={[2.3, 0, 5.8]}
        rotation={[0, 0, 0]}
      />
      <Person
        pose={poseTeacher}
        colors={{ top: '#2f3640', bottom: '#1f242b', hair: '#17110d' }}
        position={[6.6, 0, 4.8]}
        rotation={[0, -Math.PI * 0.6, 0]}
      />
    </group>
  );
}

function School({ s }) {
  const ramp = toonRamp();
  const z = segZ(s, 0.28);
  const x = pathX(z) + 19;
  const facade = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 140;
    const g = c.getContext('2d');
    g.fillStyle = '#f1e6cc';
    g.fillRect(0, 0, 512, 140);
    for (let row = 0; row < 2; row++)
      for (let i = 0; i < 12; i++) {
        const wx = 14 + i * 41;
        const wy = 18 + row * 62;
        g.fillStyle = '#ffffff';
        g.beginPath();
        g.arc(wx + 12, wy + 12, 14, Math.PI, 0);
        g.rect(wx - 2, wy + 12, 28, 34);
        g.fill();
        g.fillStyle = '#3e4f7a';
        g.beginPath();
        g.arc(wx + 12, wy + 12, 10, Math.PI, 0);
        g.rect(wx + 2, wy + 12, 20, 30);
        g.fill();
      }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);
  const hands = useRef();
  useFrame(({ clock }) => {
    if (hands.current) hands.current.rotation.z = -clock.elapsedTime * 0.3;
  });
  return (
    <>
      <group position={[x, elevAt(z), z]} rotation={[0, -0.85, 0]}>
        <mesh position={[0, 2.6, 0]}>
          <boxGeometry args={[18, 5.2, 5]} />
          <meshToonMaterial color="#efe3c8" gradientMap={ramp} />
          <Outlines thickness={0.07} color="#3d3022" />
        </mesh>
        <mesh position={[0, 2.6, 2.51]}>
          <planeGeometry args={[17.6, 4.8]} />
          <meshToonMaterial map={facade} gradientMap={ramp} />
        </mesh>
        <mesh position={[0, 6.4, 0]} rotation={[-Math.PI / 2, 0, Math.PI / 2]}>
          <cylinderGeometry args={[2.9, 2.9, 18.6, 3]} />
          <meshToonMaterial color="#b4472f" gradientMap={ramp} />
          <Outlines thickness={0.06} color="#3a1a12" />
        </mesh>
        <mesh position={[0, 5.2, 2.2]}>
          <boxGeometry args={[3.2, 10.4, 3.2]} />
          <meshToonMaterial color="#f5ead2" gradientMap={ramp} />
          <Outlines thickness={0.07} color="#3d3022" />
        </mesh>
        <mesh position={[0, 11.5, 2.2]} rotation={[0, Math.PI / 4, 0]}>
          <coneGeometry args={[2.6, 2.8, 4]} />
          <meshToonMaterial color="#b4472f" gradientMap={ramp} />
          <Outlines thickness={0.06} color="#3a1a12" />
        </mesh>
        <mesh position={[0, 8.6, 3.81]}>
          <circleGeometry args={[1, 32]} />
          <meshBasicMaterial color="#fffaf0" />
        </mesh>
        <group ref={hands} position={[0, 8.6, 3.83]}>
          <mesh position={[0, 0.35, 0]}>
            <planeGeometry args={[0.08, 0.7]} />
            <meshBasicMaterial color="#1d1a24" />
          </mesh>
        </group>
        <mesh position={[0, 8.6, 3.83]} rotation={[0, 0, 1.1]}>
          <planeGeometry args={[0.1, 0.5]} />
          <meshBasicMaterial color="#1d1a24" />
        </mesh>
        <mesh position={[0, 1.5, 3.81]}>
          <planeGeometry args={[1.6, 3]} />
          <meshBasicMaterial color="#5a3424" />
        </mesh>
      </group>
      {s.year === 2010 && <AnnualFunction s={s} />}
    </>
  );
}

function Campus({ s, night }) {
  const items = useMemo(() => {
    const r = rng(s.year * 7 + 18);
    return Array.from({ length: perYear(12) }, (_, i) => {
      const z = segZ(s, 0.05 + r() * 0.9);
      const side = i % 2 ? 1 : -1;
      const w = 12 + r() * 10;
      return {
        pos: [pathX(z) + side * (13 + r() * 25 + w / 2), elevAt(z), z], rot: [0, (r() - 0.5) * 0.4, 0], scale: [w, 8 + r() * 10, 8 + r() * 6],
        color: night ? pick(r, ['#5b4f8a', '#4a4478', '#6a5a9a']) : pick(r, ['#d98b62', '#e6a27a', '#f0dcc0', '#cf7c58']),
      };
    });
  }, [s, night]);
  const ramp = toonRamp();
  const z = segZ(s, 0.18);
  const gx = pathX(z);
  const gy = elevAt(z);
  return (
    <>
      <Instances geometry={G.box} items={items} facade={night ? 'night' : 'campus'} />
      {/* the campus gate over the road */}
      <group position={[gx, gy, z]}>
        {[-1, 1].map((sd) => (
          <mesh key={sd} position={[sd * 3.4, 3, 0]}>
            <boxGeometry args={[1, 6, 1]} />
            <meshToonMaterial color={night ? '#6a5aa0' : '#c9785a'} gradientMap={ramp} />
            <Outlines thickness={0.05} color="#2c1a14" />
          </mesh>
        ))}
        <mesh position={[0, 6.4, 0]}>
          <boxGeometry args={[8.6, 1, 1.2]} />
          <meshToonMaterial color={night ? '#7d6cc0' : '#e3a07a'} gradientMap={ramp} />
          <Outlines thickness={0.05} color="#2c1a14" />
        </mesh>
      </group>
    </>
  );
}

function Room({ s }) {
  const ramp = toonRamp();
  const z = segZ(s, 0.42);
  const pos = [pathX(z) + 9.5, elevAt(z), z];
  return (
    <group position={pos} rotation={[0, -0.75, 0]}>
      <mesh position={[0, 2.25, 0]}>
        <boxGeometry args={[6, 4.5, 6]} />
        <meshToonMaterial color="#3a2f5c" gradientMap={ramp} />
        <Outlines thickness={0.06} color="#0d0a1a" />
      </mesh>
      <mesh position={[0, 5.4, 0]} rotation={[0, Math.PI / 4, 0]}>
        <coneGeometry args={[4.9, 2.2, 4]} />
        <meshToonMaterial color="#2a2146" gradientMap={ramp} />
        <Outlines thickness={0.06} color="#0d0a1a" />
      </mesh>
      <mesh position={[0, 2.3, 3.01]}>
        <planeGeometry args={[2.6, 2.0]} />
        <meshBasicMaterial map={roomWindowTexture()} color={[1.6, 1.5, 1.4]} toneMapped={false} />
      </mesh>
      <sprite position={[0, 2.3, 3.6]} scale={[8, 6, 1]}>
        <spriteMaterial map={glowTexture()} color="#ffb070" transparent opacity={0.45} blending={THREE.AdditiveBlending} depthWrite={false} />
      </sprite>
      <StableLight position={[0, 2.3, 5]} color="#ffb070" intensity={18} distance={14} decay={2} />
    </group>
  );
}

function Lamps({ s }) {
  const items = useMemo(
    () =>
      Array.from({ length: perYear(8) }, (_, i) => {
        const z = segZ(s, (i + 0.5) / perYear(8));
        const x = pathX(z) + (i % 2 ? 1 : -1) * (s.b.pathW + 1.1);
        return { pos: [x, elevAt(z), z] };
      }),
    [s]
  );
  const glow = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(items.flatMap((i) => [i.pos[0], i.pos[1] + 3.65, i.pos[2]]), 3));
    g.setAttribute('aSize', new THREE.Float32BufferAttribute(items.map(() => 3.2), 1));
    g.setAttribute('aSeed', new THREE.Float32BufferAttribute(items.map(() => 0.5), 1));
    return g;
  }, [items]);
  const mat = useMemo(() => glowPointsMaterial({ color: '#ffc88a', opacity: 0.8, drift: 0 }), []);
  return (
    <>
      <Instances geometry={G.pole} items={items} color="#1c1830" outline={0} />
      <Instances geometry={G.bulb} items={items} basic color={new THREE.Color(3, 2.2, 1.3)} outline={0} />
      <points geometry={glow} material={mat} />
    </>
  );
}

function Lanterns({ s }) {
  const data = useMemo(() => {
    const r = rng(s.year * 7 + 19);
    return spots(s, r, 56, 3, 22, 0.15, 1.1).map((p) => ({ x: p.x, z: p.z, g: elevAt(p.z), speed: 0.5 + r() * 0.6, ph: r() * 40, sway: r() * 6.28, s: 0.7 + r() * 0.5 }));
  }, [s]);
  const items = useMemo(() => data.map((d) => ({ ...d, pos: [d.x, d.g, d.z] })), [data]);
  const glow = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(data.length * 3), 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(Float32Array.from(data, (d) => 2.2 * d.s), 1));
    g.setAttribute('aSeed', new THREE.BufferAttribute(Float32Array.from(data, () => Math.random()), 1));
    return g;
  }, [data]);
  const glowMat = useMemo(() => glowPointsMaterial({ color: '#ffb45e', opacity: 0.9, drift: 0 }), []);
  const anim = (d, t, i) => {
    const y = d.g + 0.5 + ((t * d.speed + d.ph) % 22);
    const x = d.x + Math.sin(t * 0.4 + d.sway) * 0.6;
    glow.attributes.position.setXYZ(i, x, y + 0.1, d.z);
    if (i === data.length - 1) glow.attributes.position.needsUpdate = true;
    return { pos: [x, y, d.z], rot: [0, t * 0.2 + d.sway, Math.sin(t * 0.7 + d.sway) * 0.08], scale: d.s * Math.min(1, (y - d.g - 0.5) / 1.5 + 0.001) };
  };
  return (
    <>
      <Instances geometry={G.lantern} items={items} basic color={new THREE.Color(2.6, 1.35, 0.55)} outline={0} animate={anim} />
      <points geometry={glow} material={glowMat} frustumCulled={false} />
    </>
  );
}

function Rain({ s, light, snow }) {
  const group = useRef();
  const COUNT = 1400;
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(COUNT * 6);
    for (let i = 0; i < COUNT; i++) {
      const x = (Math.random() - 0.5) * 60;
      const y = Math.random() * 30;
      const z = (Math.random() - 0.5) * 60;
      pos.set(snow ? [x, y, z, x + 0.06, y - 0.12, z] : [x, y, z, x - 0.05, y - 0.9, z], i * 6);
    }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return g;
  }, []);
  const mat = useMemo(() => new THREE.LineBasicMaterial({ color: snow ? '#ffffff' : light ? '#ffd9b0' : '#c8c4ff', transparent: true, opacity: 0.35, depthWrite: false }), [light, snow]);
  useFrame((state, delta) => {
    const w = win(scroll.current, s.q0, s.q1, 0.006);
    group.current.visible = w > 0.01;
    if (!group.current.visible) return;
    mat.opacity = (snow ? 0.75 : light ? 0.18 : 0.38) * w;
    group.current.position.set(state.camera.position.x, state.camera.position.y - 4, state.camera.position.z);
    const a = geo.attributes.position.array;
    const dt = Math.min(delta, 0.05);
    const dy = dt * (snow ? 3.2 : 26);
    const dx = snow ? dt * 2.2 : 0;
    for (let i = 0; i < COUNT; i++) {
      const o = i * 6;
      a[o + 1] -= dy;
      a[o + 4] -= dy;
      if (snow) {
        a[o] += dx;
        a[o + 3] += dx;
        if (a[o] > 30) {
          a[o] -= 60;
          a[o + 3] -= 60;
        }
      }
      if (a[o + 4] < 0) {
        a[o + 1] += 30;
        a[o + 4] += 30;
      }
    }
    geo.attributes.position.needsUpdate = true;
  });
  return (
    <group ref={group}>
      <lineSegments geometry={geo} material={mat} frustumCulled={false} />
    </group>
  );
}

function MonsoonPuddles({ s }) {
  const meshRef = useRef();
  // Exactly 3 organic puddles naturally resting on the road curves and shoulders
  const puddles = useMemo(() => {
    const configs = [
      { t: 0.28, xOff: 0.55, w: 2.1, l: 1.35, rot: 0.2 },
      { t: 0.58, xOff: -0.65, w: 2.4, l: 1.5, rot: -0.3 },
      { t: 0.82, xOff: 0.40, w: 1.7, l: 1.15, rot: 0.15 },
    ];
    return configs.map((c) => {
      const z = segZ(s, c.t);
      const x = pathX(z) + c.xOff;
      const y = elevAt(z) + 0.02;
      return {
        pos: [x, y, z],
        scale: [c.w, 1, c.l],
        rot: [-Math.PI / 2, 0, c.rot],
      };
    });
  }, [s]);

  const geo = useMemo(() => new THREE.PlaneGeometry(1, 1, 1, 1), []);

  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: {
          uTime: shared.uTime,
          uSunDir: { value: new THREE.Vector3(0.2, 0.8, -0.4).normalize() },
          uSkyColor: { value: new THREE.Color('#b3bab4') }, // Overcast monsoon grey-slate
          uMudColor: { value: new THREE.Color('#584b3e') }, // Rain-soaked wet earth matching #8a7d68 road
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          varying vec3 vWorldPos;
          varying vec3 vViewPos;
          void main() {
            vUv = uv;
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            vec4 mv = viewMatrix * wp;
            vViewPos = -mv.xyz;
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          uniform vec3 uSunDir;
          uniform vec3 uSkyColor;
          uniform vec3 uMudColor;
          varying vec2 vUv;
          varying vec3 vWorldPos;
          varying vec3 vViewPos;

          ${NOISE}

          void main() {
            // 1. Organic, natural puddle contour
            vec2 cUv = vUv * 2.0 - 1.0;
            float dist = length(cUv);
            float n = snoise(vec3(cUv * 2.5, 1.5)) * 0.18 + snoise(vec3(cUv * 5.0, 3.0)) * 0.07;
            float r = dist + n;

            // Soft transition into the dirt road — no jarring cutouts
            float mask = smoothstep(0.92, 0.42, r);
            if (mask < 0.005) discard;

            // 2. Gentle concentric raindrop ripples
            vec2 d1 = vec2(-0.25, 0.22);
            vec2 d2 = vec2(0.28, -0.18);
            vec2 d3 = vec2(-0.08, -0.32);

            float t1 = mod(uTime * 2.5, 2.2);
            float t2 = mod(uTime * 2.2 + 0.7, 2.0);
            float t3 = mod(uTime * 2.7 + 1.3, 2.4);

            float r1 = length(cUv - d1);
            float r2 = length(cUv - d2);
            float r3 = length(cUv - d3);

            float wave1 = sin(r1 * 30.0 - t1 * 11.0) * exp(-r1 * 4.2) * smoothstep(0.0, 0.1, r1) * (1.0 - t1 / 2.2);
            float wave2 = sin(r2 * 32.0 - t2 * 12.0) * exp(-r2 * 4.6) * smoothstep(0.0, 0.1, r2) * (1.0 - t2 / 2.0);
            float wave3 = sin(r3 * 28.0 - t3 * 10.0) * exp(-r3 * 3.8) * smoothstep(0.0, 0.1, r3) * (1.0 - t3 / 2.4);

            float ripple = (wave1 + wave2 + wave3) * 0.28;

            // Surface normal from ripple gradients
            vec3 normal = normalize(vec3(dFdx(ripple) * 2.2, 1.0, dFdy(ripple) * 2.2));

            // 3. Fresnel Sky Reflection & Wet Mud
            vec3 viewDir = normalize(vViewPos);
            float NdotV = max(dot(normal, viewDir), 0.0);
            float fresnel = pow(1.0 - NdotV, 2.8);

            // Blend dark rain-soaked mud with soft overcast sky reflection
            vec3 waterCol = mix(uMudColor, uSkyColor, clamp(fresnel * 0.75 + 0.12, 0.0, 0.88));

            // Soft rainy sheen highlight (no harsh glare)
            vec3 refDir = reflect(-uSunDir, normal);
            float spec = pow(max(dot(refDir, viewDir), 0.0), 18.0) * 0.3;
            waterCol += uSkyColor * spec;

            float alpha = mask * (0.65 + 0.2 * fresnel);
            gl_FragColor = vec4(waterCol, alpha);
          }
        `,
      }),
    []
  );

  return (
    <group ref={meshRef}>
      {puddles.map((p, i) => (
        <mesh key={i} geometry={geo} material={mat} position={p.pos} rotation={p.rot} scale={p.scale} />
      ))}
    </group>
  );
}

function Waterfall({ s }) {
  const zTop = segZ(s, 0.25);
  const z = segZ(s, 0.85);
  const top = elevAt(zTop) + 12;
  const bottom = elevAt(z) - 1;
  const H = top - bottom;
  const x = pathX(z) + 17;
  const ramp = toonRamp();
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 } },
        transparent: true,
        depthWrite: false,
        vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
        fragmentShader: /* glsl */ `
          uniform float uTime; varying vec2 vUv;
          ${NOISE}
          void main(){
            float a = snoise(vec3(vUv.x * 12.0, vUv.y * 2.5 + uTime * 1.6, 0.0)) * 0.5 + 0.5;
            float b = snoise(vec3(vUv.x * 28.0, vUv.y * 5.0 + uTime * 2.8, 3.0)) * 0.5 + 0.5;
            float band = step(0.55, a * 0.7 + b * 0.5);
            vec3 deep = vec3(0.32, 0.68, 0.95);
            vec3 col = mix(deep, vec3(1.0), band * 0.85 + 0.12);
            col = mix(col, vec3(1.0), smoothstep(0.12, 0.0, vUv.y));
            float edge = smoothstep(0.0, 0.1, vUv.x) * smoothstep(1.0, 0.9, vUv.x);
            gl_FragColor = vec4(col, edge * 0.96);
          }
        `,
      }),
    []
  );
  useFrame(({ clock }) => (mat.uniforms.uTime.value = clock.elapsedTime));
  const mist = useMemo(() => {
    const r = rng(s.year + 99);
    return pointsGeometry(220, () => [(r() - 0.5) * 16, bottom + r() * 7, 2 + r() * 9], () => 0.5 + r() * 1.4);
  }, [s, bottom]);
  const mistMat = useMemo(() => glowPointsMaterial({ color: '#ffffff', opacity: 0.55, drift: 1.2 }), []);
  const RAINBOW = ['#ff5a5a', '#ffa64d', '#ffe066', '#6ee07a', '#5ab8ff', '#9a7bff'];
  return (
    <group position={[x, 0, z]} rotation={[0, -Math.PI / 2 + 0.6, 0]}>
      <mesh position={[0, (top + bottom) / 2, -18]}>
        <cylinderGeometry args={[12, 15, H + 4, 7]} />
        <meshToonMaterial color="#8a7562" gradientMap={ramp} />
        <Outlines thickness={0.1} color="#2a2018" />
      </mesh>
      <mesh position={[0, bottom + H / 2, 0]} material={mat}>
        <planeGeometry args={[9, H]} />
      </mesh>
      <mesh position={[0, bottom + 0.15, 6]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[9, 40]} />
        <meshToonMaterial color="#5fc3e8" gradientMap={ramp} />
      </mesh>
      <points geometry={mist} material={mistMat} />
      {RAINBOW.map((c, i) => (
        <mesh key={c} position={[0, bottom + 2, 9]}>
          <torusGeometry args={[11 + i * 0.3, 0.14, 6, 48, Math.PI]} />
          <meshBasicMaterial color={c} transparent opacity={0.2} depthWrite={false} blending={THREE.AdditiveBlending} />
        </mesh>
      ))}
    </group>
  );
}

function Boulders({ s }) {
  const geos = useMemo(() => [0, 1, 2].map((k) => boulderGeometry(s.year + k)), [s]);
  const sets = useMemo(() => {
    const r = rng(s.year * 7 + 23);
    const all = spots(s, r, 30, 4, 34).map((p) => {
      const k = 0.6 + r() * 2.2;
      return { pos: [p.x, p.y + k * 0.25, p.z], rot: [0, r() * 6.28, 0], scale: k };
    });
    return [0, 1, 2].map((k) => all.filter((_, i) => i % 3 === k));
  }, [s]);
  return geos.map((g, k) => <Instances key={k} geometry={g} items={sets[k]} outline={0} standard />);
}

function TheFalls({ s }) {
  if (!FALLS) return null;
  return <Falls position={[FALLS.x, FALLS.y, FALLS.z]} rotationY={FALLS.rotY} height={46} seed={s.year} />;
}

function Constellation({ s }) {
  const data = useMemo(() => {
    const r = rng(s.year * 7 + 20);
    const nodes = Array.from({ length: perYear(50) }, () => {
      const z = segZ(s, 0.05 + r() * 0.95);
      return new THREE.Vector3(pathX(z) + (r() - 0.5) * 36, elevAt(z) + 7 + r() * 15, z);
    });
    const edges = [];
    nodes.forEach((n, i) => {
      nodes
        .map((m, j) => [j, n.distanceToSquared(m)])
        .filter(([j]) => j !== i)
        .sort((a, b) => a[1] - b[1])
        .slice(0, 2)
        .forEach(([j]) => {
          if (!edges.some(([a, b]) => (a === j && b === i) || (a === i && b === j))) edges.push([i, j]);
        });
    });
    return { nodes, edges, lineGeo: new THREE.BufferGeometry().setFromPoints(edges.flatMap(([a, b]) => [nodes[a], nodes[b]])) };
  }, [s]);
  const items = useMemo(() => data.nodes.map((n) => ({ pos: n.toArray(), scale: 0.14 })), [data]);
  const PULSES = 50;
  const pulseGeo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(PULSES * 3), 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(Float32Array.from({ length: PULSES }, () => 0.35 + Math.random() * 0.3), 1));
    g.setAttribute('aSeed', new THREE.BufferAttribute(Float32Array.from({ length: PULSES }, Math.random), 1));
    return g;
  }, []);
  const pulseMat = useMemo(() => glowPointsMaterial({ color: '#7ff3ff', opacity: 1, drift: 0 }), []);
  const pulses = useMemo(() => Array.from({ length: PULSES }, () => ({ e: Math.floor(Math.random() * data.edges.length), sp: 0.2 + Math.random() * 0.5, o: Math.random() })), [data]);
  const active = useContext(Active);
  useFrame(({ clock }) => {
    if (!active.current.visible) return;
    const t = clock.elapsedTime;
    const a = pulseGeo.attributes.position;
    pulses.forEach((p, i) => {
      const [ia, ib] = data.edges[p.e];
      const k = (t * p.sp + p.o) % 1;
      const A = data.nodes[ia];
      const B = data.nodes[ib];
      a.setXYZ(i, A.x + (B.x - A.x) * k, A.y + (B.y - A.y) * k, A.z + (B.z - A.z) * k);
    });
    a.needsUpdate = true;
  });
  return (
    <>
      <lineSegments geometry={data.lineGeo}>
        <lineBasicMaterial color={[0.3, 1.4, 2.0]} transparent opacity={0.5} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
      </lineSegments>
      <Instances geometry={G.sphere} items={items} basic color={new THREE.Color(1.2, 3.2, 4)} outline={0} />
      <points geometry={pulseGeo} material={pulseMat} frustumCulled={false} />
    </>
  );
}

function Clouds({ s, kind }) {
  const items = useMemo(() => {
    const r = rng(s.year * 7 + 21 + kind.length);
    if (kind === 'below') {
      return Array.from({ length: perYear(60) }, () => {
        const z = segZ(s, r() * 1.2);
        const side = r() > 0.5 ? 1 : -1;
        return { pos: [pathX(z) + side * (24 + r() * 150), elevAt(z) - 4 - r() * 10, z], scale: 25 + r() * 45 };
      });
    }
    const low = kind === 'low';
    // low cloud stays clear of places that need to be seen (the canyon)
    const open = (s.visits || []).filter((v) => v.scene === 'canyon').map((v) => visitRange(s, v));
    return Array.from({ length: perYear(low ? 40 : 24) }, () => {
      const z = segZ(s, r() * 1.3 - 0.15);
      const side = r() > 0.5 ? 1 : -1;
      return { pos: [pathX(z) + side * (low ? 12 + r() * 70 : 25 + r() * 120), elevAt(z) + (low ? 12 + r() * 12 : 26 + r() * 34), z - 30], scale: low ? 22 + r() * 30 : 22 + r() * 40 };
    }).filter((it) => !low || !open.some(([a, b]) => it.pos[2] < a + 120 && it.pos[2] > b - 40));
  }, [s, kind]);
  return <CloudField items={items} soft={(s.b.real ?? REAL_DEFAULT) >= 0.7 ? 1 : 0} from={s.q0 - (Q_PER_YEAR * 150) / YEAR_LEN} to={s.q1 + (Q_PER_YEAR * 36) / YEAR_LEN} />;
}

/* ============================================================ year groups */

const PROPS = {
  houses: (s) => <Houses s={s} />,
  trees: (s) => <Trees s={s} />,
  pines: (s) => <Pines s={s} />,
  rocks: (s) => <Rocks s={s} />,
  peaks: (s) => <Peaks s={s} />,
  balloons: (s) => <Balloons s={s} />,
  blocks: (s) => <Blocks s={s} />,
  planes: (s) => <Flyers s={s} kind="planes" />,
  fish: (s) => <Flyers s={s} kind="fish" />,
  kites: (s) => <Kites s={s} />,
  coral: (s) => <Coral s={s} />,
  reef: (s) => <Reef s={s} />,
  reefFish: (s) => (
    <>
      <ReefSpecies s={s} kind="blueTang" seed={1} />
      <ReefSpecies s={s} kind="yellowTang" seed={2} />
      <ReefSpecies s={s} kind="idol" seed={3} />
    </>
  ),
  fishSchool: (s) => <FishSchool s={s} />,
  turtles: (s) => <Turtles s={s} />,
  seaweed: () => null, // drawn with coral
  rays: (s) => <Rays s={s} />,
  computer: (s) => <Computer s={s} />,
  screens: (s) => <Screens s={s} />,
  games: (s) => <Games s={s} />,
  cityDay: (s) => <City s={s} />,
  cityNight: (s) => <City s={s} night />,
  school: (s) => <School s={s} />,
  campus: (s) => <Campus s={s} night={s.biome === 'tech'} />,
  room: (s) => <Room s={s} />,
  lamps: (s) => <Lamps s={s} />,
  lanterns: (s) => <Lanterns s={s} />,
  rain: (s) => <Rain s={s} />,
  rainLight: (s) => <Rain s={s} light />,
  puddles: (s) => <MonsoonPuddles s={s} />,
  snow: (s) => <Rain s={s} snow />,
  boulders: (s) => <Boulders s={s} />,
  falls: (s) => <TheFalls s={s} />,
  cityLamps: (s) => <Lamps s={s} />,
  waterfall: (s) => <Waterfall s={s} />,
  constellation: (s) => <Constellation s={s} />,
  pollen: (s) => <Glow s={s} seed={s.year + 1} count={260} color="#fff4c8" />,
  fireflies: (s) => <Glow s={s} seed={s.year + 2} count={220} color="#ff8ad8" yRange={[0.5, 6]} />,
  bubbles: (s) => <Glow s={s} seed={s.year + 3} count={300} color="#d8f4ff" yRange={[0.5, 14]} drift={1} />,
  petals: (s) => <Glow s={s} seed={s.year + 4} count={260} color="#ffb6cf" size={[0.1, 0.24]} drift={1.2} />,
  pixels: (s) => <Glow s={s} seed={s.year + 5} count={200} color="#9ff0ff" size={[0.08, 0.18]} />,
  skyClouds: (s) => <Clouds s={s} kind="sky" />,
  palms: (s) => <Palms s={s} />,
  balls: (s) => <Balls s={s} />,
  // the last stretch before a year under the sea is a beach
  shorePalms: (s) => (SEGMENTS[s.index + 1]?.b.dive ? <Palms s={s} shore /> : null),
  lowClouds: (s) => <Clouds s={s} kind="low" />,
  belowClouds: (s) => <Clouds s={s} kind="below" />,
};

/* ------------------------------------------------------------------ far forests */
// green years get forests on the horizon; cities, the sea, the snow and the room do not
const FOREST = { home: 1, toys: 1, preschool: 1, park: 1, school: 0.8, computer: 1, monsoon: 1.2, summit: 0.9, farewell: 1, campus: 0.7, dusk: 1, lanterns: 0.8 };
const farTree = (() => {
  const crown = new THREE.IcosahedronGeometry(1, 1).scale(1, 1.35, 1).translate(0, 2.2, 0).toNonIndexed();
  const trunk = new THREE.CylinderGeometry(0.15, 0.22, 1.4, 5).translate(0, 0.7, 0).toNonIndexed();
  [crown, trunk].forEach((g) => g.deleteAttribute('uv'));
  return mergeG([crown, trunk]);
})();
const FOREST_GREENS = ['#3f6b3e', '#4a7745', '#365f3a', '#56814b', '#2f5634'];

/** Forests far off on both sides, thick and layered; the distance turns them soft and blue. */
function FarForest({ s }) {
  const amount = FOREST[s.biome] || 0;
  const items = useMemo(() => {
    if (!amount) return [];
    const r = rng(s.year * 7 + 91);
    const out = [];
    const n = Math.round(perYear(60) * amount);
    for (let i = 0; i < n; i++) {
      const z = segZ(s, r() * 1.1 - 0.05);
      const side = r() > 0.5 ? 1 : -1;
      // clumps: woods come in groves along the horizon, with gaps between
      if (Math.sin(z * 0.03 + side * 2.0) < -0.35) continue;
      const x = pathX(z) + side * (75 + r() * 110);
      if (inWater(x, z, 6)) continue;
      out.push({ pos: [x, terrainH(x, z) - 0.3, z], rot: [0, r() * 6.28, 0], scale: [3 + r() * 2.5, 3.5 + r() * 3.5, 3 + r() * 2.5], color: pick(r, FOREST_GREENS) });
    }
    return out;
  }, [s, amount]);
  if (!items.length) return null;
  return <Instances geometry={farTree} items={items} />;
}

/* ------------------------------------------------------------------ balls on the path */
const ballTexture = (() => {
  const cache = {};
  return (a, b) => {
    const key = a + b;
    if (cache[key]) return cache[key];
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 128;
    const g = c.getContext('2d');
    for (let k = 0; k < 6; k++) {
      g.fillStyle = k % 2 ? a : b;
      g.fillRect((k * 256) / 6, 0, 256 / 6 + 1, 128);
    }
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, 256, 10);
    g.fillRect(0, 118, 256, 10);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return (cache[key] = t);
  };
})();
const BALL_COLS = [['#e84a5f', '#ffd23f'], ['#3e8ed0', '#ffffff'], ['#5aa469', '#f7b32b'], ['#ff7f50', '#6ec1e4']];

/** A few beach balls on and beside the path; tap one and it bounces off. */
function Balls({ s }) {
  const balls = useMemo(() => {
    const r = rng(s.year * 7 + 71);
    const out = [];
    if (s.index !== 0) return out; // just two, at the very start of the journey
    for (let k = 0; k < 2; k++) {
      const z = segZ(s, 0.2 + k * 0.035 + r() * 0.01);
      const x = pathX(z) + (r() - 0.5) * 2 * (s.b.pathW + 1.2);
      if (blocksFrame(x, z, 0.8, -1, 2)) continue;
      const rad = 0.32 + r() * 0.12;
      out.push({ x, z, rad, cols: BALL_COLS[(k + s.index) % BALL_COLS.length] });
    }
    return out;
  }, [s]);
  const refs = useRef([]);
  const state = useRef([]);
  const active = useContext(Active);
  useFrame((_, delta) => {
    if (!active.current.visible) return;
    const dt = Math.min(delta, 0.05);
    balls.forEach((b, i) => {
      const m = refs.current[i];
      const st = state.current[i];
      if (!m) return;
      if (!st) {
        m.position.set(b.x, terrainH(b.x, b.z) + b.rad, b.z);
        return;
      }
      // a little physics: gravity, bounces that lose height, rolling to a stop
      st.v.y -= 16 * dt;
      st.p.addScaledVector(st.v, dt);
      const ground = terrainH(st.p.x, st.p.z) + b.rad;
      if (st.p.y < ground) {
        st.p.y = ground;
        if (Math.abs(st.v.y) > 1.2) {
          st.v.y = -st.v.y * 0.55;
          if (st.v.y > 2.5) sfx('bounce');
        } else st.v.y = 0;
        st.v.x *= 0.97;
        st.v.z *= 0.97;
      }
      if (st.v.y === 0) {
        st.v.x *= 1 - 1.4 * dt;
        st.v.z *= 1 - 1.4 * dt;
      }
      m.position.copy(st.p);
      // roll in the direction it travels
      const sp = Math.hypot(st.v.x, st.v.z);
      if (sp > 0.01) m.rotateOnWorldAxis(new THREE.Vector3(st.v.z / sp, 0, -st.v.x / sp), (sp * dt) / b.rad);
    });
  });
  const kick = (i, e) => {
    e.stopPropagation();
    const m = refs.current[i];
    const away = new THREE.Vector3(m.position.x - e.camera.position.x, 0, m.position.z - e.camera.position.z).normalize();
    const side = Math.sign(m.position.x - pathX(m.position.z)) || (Math.random() > 0.5 ? 1 : -1);
    const st = state.current[i] || { p: m.position.clone(), v: new THREE.Vector3() };
    st.v.set(away.x * 3 + side * (3 + Math.random() * 2), 6.5 + Math.random() * 2, away.z * 3);
    state.current[i] = st;
    sfx('bounce');
  };
  return balls.map((b, i) => (
    <mesh
      key={i}
      ref={(el) => (refs.current[i] = el)}
      castShadow
      onClick={(e) => kick(i, e)}
      onPointerOver={(e) => (e.stopPropagation(), (document.body.style.cursor = 'pointer'))}
      onPointerOut={() => (document.body.style.cursor = '')}
    >
      <sphereGeometry args={[b.rad, 24, 16]} />
      <meshStandardMaterial map={ballTexture(b.cols[0], b.cols[1])} roughness={0.45} />
    </mesh>
  ));
}

/** Coconut palms scattered beside the road. */
function Palms({ s, shore = false }) {
  const meshes = useMemo(() => {
    const r = rng(s.year * 7 + 61);
    const parts = {};
    const add = (color, g, x, y, z, ry = 0, rx = 0, rz = 0) => {
      if (g.index) g = g.toNonIndexed();
      if (g.attributes.uv) g.deleteAttribute('uv');
      g.rotateX(rx).rotateZ(rz).rotateY(ry).translate(x, y, z);
      (parts[color] = parts[color] || []).push(g);
    };
    (shore ? spots(s, r, 6, 7, 26, 0.86, 1.0) : spots(s, r, 9, 7, 30))
      .filter((p) => !blocksFrame(p.x, p.z, 2.5, p.y - 1, p.y + 9))
      .forEach((p) => palmParts(add, p.x, p.y, p.z, 6 + r() * 3, 0.15 + r() * 0.2, r() * 6.28));
    return Object.entries(parts).map(([color, gs]) => ({ color, geometry: mergeG(gs) }));
  }, [s, shore]);
  return meshes.map(({ color, geometry }) => (
    <mesh key={color} geometry={geometry}>
      <meshStandardMaterial color={color} roughness={0.9} />
    </mesh>
  ));
}

/* ------------------------------------------------------------------ seasons */
/** Spring blossoms and autumn colour, a few months long, in some of the years. */
const SEASONS = {
  2006: [{ kind: 'blossom', from: 2, to: 4 }],
  2009: [{ kind: 'autumn', from: 8, to: 10 }],
  2011: [{ kind: 'blossom', from: 2, to: 4 }],
  2014: [{ kind: 'autumn', from: 8, to: 10 }],
  2015: [{ kind: 'blossom', from: 2, to: 4 }],
  2018: [{ kind: 'autumn', from: 8, to: 10 }],
  2022: [{ kind: 'autumn', from: 8, to: 10 }],
  2023: [{ kind: 'blossom', from: 1, to: 3 }],
};
const SEASON_LOOK = {
  // richer pinks than they look: the film grade softens them back toward a natural cherry blossom
  blossom: { crowns: ['#f27da5', '#f594b6', '#ee6f9c', '#f8a9c4', '#f386ad'], trunk: '#4e3129', fall: '#ff9fc0', ground: ['#f59ab9', '#f2b3c9', '#ee88ab'] },
  autumn: { crowns: ['#d9732f', '#e39b3a', '#c4482f', '#e9bb4a', '#b9572e', '#d88a2c'], trunk: '#5c3d2a', fall: '#f0a040', ground: ['#d98a3a', '#c9662f', '#e0b04a'] },
};
/** A loose, irregular drift of fallen petals or leaves (several overlapping soft blobs). */
const leafPatch = (() => {
  const r = rng(91);
  const parts = Array.from({ length: 7 }, (_, k) => {
    const a = (k / 7) * Math.PI * 2 + r();
    const d = k === 0 ? 0 : 0.35 + r() * 0.45;
    const g = new THREE.CylinderGeometry(0.28 + r() * 0.3, 0.28 + r() * 0.3, 0.02, 9).toNonIndexed();
    g.deleteAttribute('uv');
    return g.scale(1, 1, 0.6 + r() * 0.5).rotateY(r() * 3).translate(Math.cos(a) * d, r() * 0.01, Math.sin(a) * d);
  });
  return mergeG(parts);
})();

function Season({ s, kind, from, to }) {
  const look = SEASON_LOOK[kind];
  const ts = frameTs(s);
  const dt = ts[1] - ts[0];
  const t0 = Math.max(0, ts[from] - dt * 0.7);
  const t1 = Math.min(1, ts[to] + dt * 0.7);
  const { trees, patches } = useMemo(() => {
    const r = rng(s.year * 17 + (kind === 'blossom' ? 1 : 2));
    const trees = spots(s, r, 34, 5.5, 30, t0, t1).map((p) => ({
      pos: [p.x, p.y - 0.1, p.z], rot: [0, r() * 6.28, 0], scale: 0.75 + r() * 0.6, color: pick(r, look.crowns),
    }));
    // blossom petals / fallen leaves gathered under the trees
    const patches = trees.flatMap((t) =>
      Array.from({ length: 3 }, () => ({
        pos: [t.pos[0] + (r() - 0.5) * 5, t.pos[1] + 0.1, t.pos[2] + (r() - 0.5) * 5],
        rot: [0, r() * 6.28, 0],
        scale: [0.9 + r() * 1.1, 1, 0.9 + r() * 1.1],
        color: pick(r, look.ground),
      }))
    );
    return { trees, patches };
  }, [s, kind, t0, t1]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <Instances geometry={G.trunk} items={trees.map((i) => ({ ...i, color: undefined }))} color={look.trunk} map={barkTexture()} />
      <Instances
        geometry={G.canopySoft}
        items={trees}
        map={kind === 'blossom' ? blossomTexture() : (kind === 'autumn' ? autumnTexture() : foliageTexture())}
        wind={{ height: 5, strength: 0.18 }}
        onPick={(i, it) => {
          if (!it) return;
          shakeTree(it.pos, kind, 4.5 * (Array.isArray(it.scale) ? it.scale[1] : it.scale));
          sfx('rustle');
        }}
      />
      <Instances geometry={leafPatch} items={patches} />
      <Glow s={s} seed={s.year + (kind === 'blossom' ? 41 : 43)} count={kind === 'blossom' ? 500 : 300} color={look.fall} size={kind === 'blossom' ? [0.1, 0.22] : [0.14, 0.3]} yRange={[0.3, 8]} spread={30} drift={1.4} t0={t0} t1={t1} />
      {/* the wind: petals swirling, leaves skittering across the path */}
      <WindDrift kind={kind} zFrom={segZ(s, t0)} zTo={segZ(s, t1)} />
      <PathLitter s={s} kind={kind} t0={t0} t1={t1} pathW={s.b.pathW} />
    </>
  );
}

/** The people and thematic interactables in each year's story. */
const MOMENTS = {
  2012: (s) => <SwingingHero s={s} />,
  2017: (s) => <PokemonEncounter s={s} />,
  2018: (s) => <SchoolFootball s={s} />,
  2020: (s) => <NightRoomGaming s={s} />,
  2021: (s) => <TributeLanterns s={s} />,
  2022: (s) => <FarewellEaselAndShirt s={s} />,
  2023: (s) => <ChessFeverTable s={s} />,
};

function Year({ s }) {
  const ref = useRef();
  // solid things cast and receive the sun's shadows (glows, particles and glass don't)
  React.useLayoutEffect(() => {
    ref.current.traverse((o) => {
      if (!(o.isMesh || o.isInstancedMesh) || o.isPoints || o.isSprite || o.isLine) return;
      const m = Array.isArray(o.material) ? o.material[0] : o.material;
      if (!m || m.transparent || m.isMeshBasicMaterial || m.blending === THREE.AdditiveBlending) return;
      o.castShadow = true;
      o.receiveShadow = true;
    });
  }, []);
  // drawn while the camera is within reach of this year: a stretch ahead, a little behind
  const ahead = s.b.props.includes('peaks') ? 200 : 150;
  useFrame(({ camera }) => {
    const q = scroll.current;
    const z = camera.position.z;
    ref.current.visible = q > 0.29 && q < 0.86 && z < s.z0 + ahead && z > s.z1 - 36 && !sealedOut(q, s.index);
  });
  return (
    <Active.Provider value={ref}>
      <Seg.Provider value={s}>
        <group ref={ref} visible={false}>
          {s.b.props.map((p) => (PROPS[p] ? <React.Fragment key={p}>{PROPS[p](s)}</React.Fragment> : null))}
          {MOMENTS[s.year]?.(s)}
          {(SEASONS[s.year] || []).map((se, i) => (
            <Season key={i} s={s} {...se} />
          ))}
          <FarForest s={s} />
          {(GARDENS[s.year] || []).map((g, i) => (
            <Garden key={`g${i}`} s={s} g={g} />
          ))}
          <Visits s={s} />
        </group>
      </Seg.Provider>
    </Active.Provider>
  );
}

export function Journey() {
  return (
    <>
      {SEGMENTS.map((s) => (
        <Year key={s.year} s={s} />
      ))}
      {/* the sea lives outside the years: you see it from the land long before you dive in */}
      {SEAS.map((sea) => (
        <Sea key={sea.seg.year} sea={sea} />
      ))}
      {PONDS.map((p, i) => (
        <Pond key={`pond${i}`} pond={p} />
      ))}
      {SHORES.map((sh, i) => (
        <ShoreSea key={`shore${i}`} shore={sh} />
      ))}
      {RIVERS.map((rv, i) => (
        <River key={`river${i}`} river={rv} />
      ))}
    </>
  );
}
