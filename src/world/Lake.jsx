import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import { scroll, shared } from '../store';
import { rng } from '../lib/math';
import { NOISE } from '../lib/shaders';
import { glowTexture } from '../lib/textures';
import { fetchLanterns } from '../lib/visit';
import { ROAD, LAKE, LAKE_LEN, pathX, lakeCam } from './layout';

/*
  THE LANTERN LAKE: after the last year, before the heart. A small wooden dock
  where the road ends, a boat, and a still lake at night under a sky full of
  rising lanterns, stars and falling meteors. The lanterns that drift close to
  the boat carry the messages visitors left before you.
*/
const onLake = () => scroll.current <= ROAD.q1 + 0.0006 && scroll.current > ROAD.q1 - 0.02;
const showing = () => onLake() && scroll.lake > 0.0005;
/** 1 on the lake; after its end the lanterns rise away and everything fades into the dark, for the heart. */
const lakeFade = () => {
  const q = scroll.current;
  if (q <= ROAD.q1 + 0.0006) return onLake() ? 1 : 0;
  // fully gone before the heart begins to show (0.848)
  return 1 - THREE.MathUtils.smoothstep(q, ROAD.q1 + 0.0006, 0.8468);
};
/** Walking up to the dock: the lake and the first lanterns are already there ahead of you. */
const approach = () => {
  const q = scroll.current;
  return q > ROAD.q1 + 0.0006 ? 0 : THREE.MathUtils.smoothstep(q, ROAD.q1 - 0.0035, ROAD.q1 - 0.0005);
};
/** The lanterns drift up and away over the last stretch of the lake. */
const riseAway = () => (scroll.current > ROAD.q1 + 0.0006 ? 1 : THREE.MathUtils.smoothstep(scroll.lake, 0.82, 1)) * 30;

// ------------------------------------------------------------------ the water
function Water() {
  const ref = useRef();
  const len = LAKE.z0 - LAKE.z1;
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        fog: true,
        uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime: shared.uTime },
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
          uniform float uTime;
          varying vec3 vW;
          #include <fog_pars_fragment>
          ${NOISE}
          void main(){
            float a = snoise(vec3(vW.xz * 0.12, uTime * 0.12));
            float b = snoise(vec3(vW.xz * 0.45 + 4.0, uTime * 0.25));
            vec3 V = normalize(cameraPosition - vW);
            float fres = pow(1.0 - max(V.y, 0.0), 3.0);
            vec3 col = mix(vec3(0.004, 0.006, 0.018), vec3(0.03, 0.03, 0.07), fres);
            // the whole sky of lanterns, glowing warm in the ripples
            float glint = pow(max(0.0, a * 0.6 + b * 0.5), 3.0);
            col += vec3(1.0, 0.55, 0.22) * glint * (0.25 + 0.75 * fres) * 0.35;
            col += vec3(0.5, 0.28, 0.12) * 0.04 * fres;
            gl_FragColor = vec4(col, 1.0);
            #include <fog_fragment>
          }
        `,
      }),
    []
  );
  useFrame(() => (ref.current.visible = showing() || approach() > 0.001 || (scroll.current > ROAD.q1 && lakeFade() > 0.01)));
  return (
    <mesh ref={ref} position={[0, LAKE.y, (LAKE.z0 + LAKE.z1) / 2]} rotation={[-Math.PI / 2, 0, 0]} material={material} frustumCulled={false}>
      <planeGeometry args={[900, len, 1, 1]} />
    </mesh>
  );
}

// ------------------------------------------------------------------ the dock and the boat
const WOOD = '#6b4a30';
function Dock() {
  const x = pathX(ROAD.z1);
  const planks = [];
  for (let k = 0; k < 12; k++) planks.push(<mesh key={k} position={[x, LAKE.y + 0.45, ROAD.z1 + 3 - k * 0.9]}><boxGeometry args={[3, 0.12, 0.8]} /><meshStandardMaterial color={k % 2 ? '#7a5638' : WOOD} roughness={0.9} /></mesh>);
  const posts = [];
  for (let k = 0; k < 4; k++)
    for (const sd of [-1, 1]) posts.push(<mesh key={`${k}${sd}`} position={[x + sd * 1.4, LAKE.y, ROAD.z1 + 2.5 - k * 3]}><cylinderGeometry args={[0.12, 0.14, 2, 8]} /><meshStandardMaterial color="#4a3322" roughness={0.9} /></mesh>);
  return (
    <group>
      {planks}
      {posts}
    </group>
  );
}

function Boat() {
  const ref = useRef();
  const c = useMemo(() => ({ pos: [0, 0, 0], look: [0, 0, 0] }), []);
  const fwd = useMemo(() => new THREE.Vector3(), []);
  const hull = useMemo(() => {
    // a small rowing boat: a pointed hull, open in the middle
    const sh = new THREE.Shape();
    sh.moveTo(0, 2.6);
    sh.quadraticCurveTo(1.05, 1.4, 0.95, -0.4);
    sh.lineTo(0.85, -2.0);
    sh.lineTo(-0.85, -2.0);
    sh.lineTo(-0.95, -0.4);
    sh.quadraticCurveTo(-1.05, 1.4, 0, 2.6);
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.55, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.08, bevelSegments: 2 });
    g.rotateX(Math.PI / 2);
    return g;
  }, []);
  useFrame(({ clock }) => {
    const m = ref.current;
    m.visible = onLake() || scroll.current < ROAD.q1;
    // waits at the dock until you step in, then carries you
    lakeCam(Math.max(scroll.lake, 0.1), c);
    const t = clock.elapsedTime;
    fwd.set(c.look[0] - c.pos[0], 0, c.look[2] - c.pos[2]).normalize();
    m.position.set(c.pos[0] + fwd.x * 0.4, LAKE.y - 0.05 + Math.sin(t * 1.3) * 0.05, c.pos[2] + fwd.z * 0.4);
    m.rotation.set(Math.sin(t * 0.9) * 0.025, Math.atan2(fwd.x, fwd.z), Math.sin(t * 1.1) * 0.03);
  });
  return (
    <group ref={ref}>
      <mesh geometry={hull} position={[0, 0.5, 0]}>
        <meshStandardMaterial color="#5b3a24" roughness={0.85} />
      </mesh>
      <mesh position={[0, 0.48, -0.6]}>
        <boxGeometry args={[1.6, 0.08, 0.35]} />
        <meshStandardMaterial color="#7a5638" roughness={0.9} />
      </mesh>
    </group>
  );
}

// ------------------------------------------------------------------ a sky of lanterns
const N_SKY = 1800;
/** Where each lantern starts and how it moves (shared by the paper bodies, their glow and their reflections). */
const SKY = (() => {
  const r = rng(2026);
  const off = new Float32Array(N_SKY * 3);
  const seed = new Float32Array(N_SKY * 3);
  const zc = (LAKE.z0 + LAKE.z1) / 2;
  const len = LAKE.z0 - LAKE.z1 + 160;
  for (let i = 0; i < N_SKY; i++) {
    const near = i < 520; // many drift low over the water, close to the boat
    off.set([(r() - 0.5) * (near ? 90 : 420), near ? 2 + r() * 22 : 10 + Math.pow(r(), 0.8) * 120, zc + (r() - 0.5) * len - (near ? 0 : r() * 120)], i * 3);
    // speed seed, flicker seed, size: far lanterns are drawn bigger so they still read as lanterns
    seed.set([r(), r(), near ? 0.85 + r() * 0.4 : 1.6 + r() * 1.4], i * 3);
  }
  return { off, seed };
})();
const RISE_GLSL = /* glsl */ `
  uniform float uTime, uWater, uAway;
  // the same drift for bodies, glow and reflections: rising, swaying, looping
  vec3 lanternPos(vec3 o, vec2 sd) {
    float h = mod(o.y + uTime * (0.25 + sd.x * 0.35), 150.0);
    h = max(h, 1.0) + uAway * (0.4 + sd.x);
    return vec3(o.x + sin(uTime * 0.25 + sd.x * 40.0) * 1.4, uWater + h, o.z);
  }
`;

/** A paper sky lantern: wider at the top, closed above, open below where the flame is. */
const lanternGeo = (() => {
  const body = new THREE.CylinderGeometry(0.42, 0.3, 0.95, 10, 1, true).translate(0, 0.475, 0);
  const cap = new THREE.CircleGeometry(0.42, 10).rotateX(-Math.PI / 2).translate(0, 0.95, 0);
  const parts = [body, cap].map((g) => g.toNonIndexed());
  const pos = [];
  parts.forEach((g) => pos.push(...g.attributes.position.array));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
})();

function lanternMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: { uTime: shared.uTime, uWater: { value: LAKE.y }, uAway: { value: 0 }, uShow: { value: 0 } },
    vertexShader: /* glsl */ `
      ${RISE_GLSL}
      attribute vec3 aOffset, aSeed;
      uniform float uShow;
      varying float vY, vFlick, vA, vRib;
      void main(){
        vec3 p = lanternPos(aOffset, aSeed.xy);
        vY = position.y / 0.95;
        vRib = atan(position.z, position.x);
        vFlick = 0.8 + 0.2 * sin(uTime * (2.0 + aSeed.y * 3.0) + aSeed.y * 50.0);
        float h = p.y - uWater;
        vA = uShow * smoothstep(1.0, 3.0, h) * (1.0 - smoothstep(110.0, 150.0, h));
        // a gentle tilt as it sways
        vec3 lp = position * aSeed.z;
        float tilt = sin(uTime * 0.6 + aSeed.x * 20.0) * 0.08;
        lp = vec3(lp.x * cos(tilt) - lp.y * sin(tilt), lp.x * sin(tilt) + lp.y * cos(tilt), lp.z);
        gl_Position = projectionMatrix * viewMatrix * vec4(p + lp, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vY, vFlick, vA, vRib;
      void main(){
        if (vA < 0.01) discard;
        // lit from the flame at the bottom: bright gold below, deep amber at the top
        vec3 col = mix(vec3(1.0, 0.86, 0.5), vec3(0.85, 0.32, 0.1), smoothstep(0.0, 1.0, vY));
        // the paper's ribs and a band at the rim
        col *= 0.88 + 0.12 * smoothstep(0.7, 1.0, abs(sin(vRib * 4.0)));
        col *= 1.0 - 0.25 * step(0.9, vY);
        gl_FragColor = vec4(col * 1.35 * vFlick, vA);
      }
    `,
  });
}

/** The same paper lantern, for a single lantern placed in the world (the message lanterns). */
function singleLanternMaterial() {
  const m = lanternMaterial();
  m.vertexShader = /* glsl */ `
    uniform float uTime;
    varying float vY, vFlick, vA, vRib;
    void main(){
      vY = position.y / 0.95;
      vRib = atan(position.z, position.x);
      vFlick = 0.85 + 0.15 * sin(uTime * 2.7);
      vA = 1.0;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `;
  return m;
}

function SkyLanterns() {
  const bodies = useRef();
  const glow = useRef();
  const bodyGeo = useMemo(() => {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', lanternGeo.attributes.position);
    g.setAttribute('aOffset', new THREE.InstancedBufferAttribute(SKY.off, 3));
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(SKY.seed, 3));
    g.instanceCount = N_SKY;
    return g;
  }, []);
  const bodyMat = useMemo(() => lanternMaterial(), []);
  // the warm halo around each lantern, and every lantern's reflection on the water
  const glowGeo = useMemo(() => {
    const pos = new Float32Array(N_SKY * 2 * 3);
    const seed = new Float32Array(N_SKY * 2 * 3);
    for (let i = 0; i < N_SKY; i++) {
      pos.set(SKY.off.subarray(i * 3, i * 3 + 3), i * 3);
      pos.set(SKY.off.subarray(i * 3, i * 3 + 3), (N_SKY + i) * 3);
      seed.set(SKY.seed.subarray(i * 3, i * 3 + 3), i * 3);
      seed.set([SKY.seed[i * 3], SKY.seed[i * 3 + 1], -SKY.seed[i * 3 + 2]], (N_SKY + i) * 3); // negative size = reflection
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 3));
    return g;
  }, []);
  const glowMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: { uTime: shared.uTime, uScale: shared.uPointScale, uWater: { value: LAKE.y }, uAway: { value: 0 }, uShow: { value: 0 } },
        vertexShader: /* glsl */ `
          ${RISE_GLSL}
          attribute vec3 aSeed;
          uniform float uScale, uShow;
          varying float vA, vMirror;
          void main(){
            bool mirror = aSeed.z < 0.0;
            vec3 p = lanternPos(position, aSeed.xy);
            float h = p.y - uWater;
            vMirror = mirror ? 1.0 : 0.0;
            p.y += abs(aSeed.z) * 0.35;
            if (mirror) p.y = uWater - (p.y - uWater);
            vA = uShow * (mirror ? 0.3 : 0.5) * smoothstep(1.0, 3.0, h) * (1.0 - smoothstep(110.0, 150.0, h)) * (0.8 + 0.2 * sin(uTime * 2.5 + aSeed.y * 50.0));
            vec4 mv = viewMatrix * vec4(p, 1.0);
            gl_PointSize = min(abs(aSeed.z) * (mirror ? 3.0 : 4.0) * uScale / -mv.z, 140.0);
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: /* glsl */ `
          varying float vA, vMirror;
          void main(){
            vec2 c = gl_PointCoord - 0.5;
            // reflections are stretched into soft vertical streaks, as on real water
            if (vMirror > 0.5) c.x *= 2.2;
            float g = pow(max(0.0, 1.0 - length(c) * 2.0), 2.2);
            if (g * vA < 0.003) discard;
            gl_FragColor = vec4(vec3(1.0, 0.6, 0.25) * g, g * vA);
          }
        `,
      }),
    []
  );
  useFrame(() => {
    const k = Math.max(THREE.MathUtils.smoothstep(scroll.lake, 0.0, 0.15), approach() * 0.7) * lakeFade();
    const away = riseAway();
    [bodyMat, glowMat].forEach((m) => {
      m.uniforms.uShow.value = k;
      m.uniforms.uAway.value = away;
    });
    bodies.current.visible = glow.current.visible = k > 0.001;
  });
  return (
    <>
      <mesh ref={bodies} geometry={bodyGeo} material={bodyMat} frustumCulled={false} renderOrder={4} />
      <points ref={glow} geometry={glowGeo} material={glowMat} frustumCulled={false} renderOrder={5} />
    </>
  );
}

// ------------------------------------------------------------------ meteors
function Meteors() {
  const ref = useRef();
  const N = 10;
  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 6), 3));
    g.setAttribute('aT', new THREE.BufferAttribute(new Float32Array(N * 2).map((_, i) => i % 2), 1));
    return g;
  }, []);
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: { uShow: { value: 0 } },
        vertexShader: `attribute float aT; varying float vT; void main(){ vT = aT; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `uniform float uShow; varying float vT; void main(){ gl_FragColor = vec4(vec3(0.85, 0.92, 1.0), (1.0 - vT) * uShow); }`,
      }),
    []
  );
  const state = useMemo(() => Array.from({ length: N }, () => ({ t0: -99, dur: 1, a: new THREE.Vector3(), d: new THREE.Vector3() })), []);
  useFrame(({ clock, camera }) => {
    const show = Math.max(THREE.MathUtils.smoothstep(scroll.lake, 0.05, 0.2), approach() * 0.6) * lakeFade();
    ref.current.visible = show > 0.01;
    if (!ref.current.visible) return;
    material.uniforms.uShow.value = show;
    const t = clock.elapsedTime;
    const pos = geometry.attributes.position;
    state.forEach((m, i) => {
      const k = (t - m.t0) / m.dur;
      if (k > 1 && Math.random() < 0.006) {
        // a new streak somewhere in the sky ahead
        m.t0 = t;
        m.dur = 0.6 + Math.random() * 0.7;
        m.a.set(camera.position.x + (Math.random() - 0.5) * 300, camera.position.y + 70 + Math.random() * 60, camera.position.z - 120 - Math.random() * 200);
        m.d.set(-30 - Math.random() * 40, -18 - Math.random() * 20, (Math.random() - 0.5) * 20);
      }
      const kk = Math.min(Math.max(k, 0), 1);
      const head = m.a.clone().addScaledVector(m.d, kk);
      const tail = m.a.clone().addScaledVector(m.d, Math.max(0, kk - 0.35));
      if (k > 1) head.copy(tail);
      pos.setXYZ(i * 2, head.x, head.y, head.z);
      pos.setXYZ(i * 2 + 1, tail.x, tail.y, tail.z);
    });
    pos.needsUpdate = true;
  });
  return <lineSegments ref={ref} geometry={geometry} material={material} frustumCulled={false} />;
}

// ------------------------------------------------------------------ the message lanterns
const DEFAULT_WISHES = [
  { message: 'May every path you walk be lit by wonder.', name: 'Maya' },
  { message: 'To all the quiet moments that shaped who we are.', name: 'Elena' },
  { message: 'Still beating, still learning, still here.', name: 'Arsh' },
  { message: 'For the dreams we held onto and the ones ahead.', name: 'Leo' },
  { message: 'Thank you for sharing your journey with us.', name: 'Sarah' },
  { message: 'No matter how dark the night, the stars remain.', name: 'Kael' },
  { message: 'Here’s to every laugh that echoed through the years.', name: 'A Friend' },
  { message: 'Keep wandering, the most beautiful view is ahead.', name: 'Mira' },
  { message: 'A light for every milestone, a blessing for each step.', name: 'Noah' },
  { message: 'Until our stories meet again across the water.', name: 'Lucas' },
  { message: 'Peace to your mind, warmth to your heart.', name: 'Aria' },
  { message: 'You made it through every storm to see this sky.', name: 'Rowan' },
];

/**
 * The wishes visitors left at the end, each carried by its own lantern drifting
 * through the starry sky above the lake. Every message can be read as you journey
 * across the water, swaying gently in the night breeze among the stars.
 */
function MessageLanterns() {
  const [list, setList] = useState([]);
  const [pinnedIndex, setPinnedIndex] = useState(-1);
  const [isOnLake, setIsOnLake] = useState(false);
  const isOnLakeRef = useRef(false);
  const group = useRef();
  const refs = useRef([]);
  const notes = useRef([]);
  const mat = useMemo(() => singleLanternMaterial(), []);

  useEffect(() => {
    fetchLanterns()
      .then((l) => {
        if (Array.isArray(l) && l.length > 0) {
          // Chronological order: oldest lanterns at the start, newest at the end
          const sorted = [...l].sort((a, b) => (a.at || 0) - (b.at || 0));
          setList(sorted.slice(-30));
        } else {
          setList(DEFAULT_WISHES);
        }
      })
      .catch(() => setList(DEFAULT_WISHES));
  }, []);

  useEffect(() => {
    const handleNew = (e) => {
      if (e.detail?.message) {
        // Newly released lantern is placed at the end of the lake
        setList((prev) => [...prev, e.detail].slice(-30));
      }
    };
    window.addEventListener('sb-new-lantern', handleNew);
    return () => window.removeEventListener('sb-new-lantern', handleNew);
  }, []);

  const items = list.length > 0 ? list : DEFAULT_WISHES;

  const placed = useMemo(
    () =>
      items.map((l, i) => {
        // Chronological progress: oldest at start (t=0.05), newest at end (t=0.87)
        const t = 0.05 + (i / Math.max(items.length - 1, 1)) * 0.82;
        const c = lakeCam(t);
        const side = i % 2 === 0 ? -1 : 1;
        const xSpread = side * (3.8 + (i % 3) * 2.5 + ((i * 7) % 5) * 0.8);
        const zPos = c.pos[2] - 12 - (i % 3) * 5;
        return {
          ...l,
          t,
          base: [c.pos[0] + xSpread, LAKE.y, zPos],
          ph: (i * 1.9) % (Math.PI * 2),
          seed: ((i * 37) % 100) / 100,
          targetSkyY: LAKE.y + 4.8 + (i % 4) * 2.2 + ((i * 3) % 5) * 0.7,
        };
      }),
    [items]
  );

  useFrame(({ clock, camera }) => {
    // Message lanterns and their note cards must strictly ONLY exist while actively sailing across Lantern Lake
    const isLakeActive = onLake() && scroll.lake > 0.02 && scroll.lake < 0.95;
    if (!isLakeActive) {
      if (pinnedIndex !== -1) setPinnedIndex(-1);
      if (isOnLakeRef.current) {
        isOnLakeRef.current = false;
        setIsOnLake(false);
      }
      if (group.current) {
        group.current.visible = false;
      }
      notes.current.forEach((n) => {
        if (n) {
          n.style.opacity = '0';
          n.style.visibility = 'hidden';
          n.style.display = 'none';
          n.style.pointerEvents = 'none';
        }
      });
      return;
    }

    if (!isOnLakeRef.current) {
      isOnLakeRef.current = true;
      setIsOnLake(true);
    }
    if (group.current) {
      group.current.visible = true;
    }

    const t = clock.elapsedTime;
    const away = riseAway();
    const curLake = scroll.lake;

    placed.forEach((p, i) => {
      const m = refs.current[i];
      if (m) {
        // Starts on the water surface and ascends as the player journeys forward across the lake
        const liftProgress = THREE.MathUtils.clamp((curLake - (p.t - 0.14)) / 0.22, 0, 1);
        const liftEased = THREE.MathUtils.smoothstep(liftProgress, 0, 1);

        // Water surface bobbing before liftoff
        const waterY = LAKE.y + 0.42 + Math.sin(t * 1.8 + p.ph) * 0.08;
        // Rising gracefully into the night sky
        const skyY = p.targetSkyY + Math.max(0, curLake - p.t) * 12 + ((t * 0.25 + p.seed * 8) % 8) * 0.5;

        const curY = THREE.MathUtils.lerp(waterY, skyY, liftEased) + away * 0.8;
        const swayX = Math.sin(t * 0.35 + p.ph) * (0.4 + liftEased * 1.0);
        const swayZ = Math.cos(t * 0.25 + p.ph) * (0.3 + liftEased * 0.6);

        m.position.set(p.base[0] + swayX, curY, p.base[2] + swayZ);
        m.rotation.set(
          Math.sin(t * 0.5 + p.ph) * (0.03 + liftEased * 0.03),
          t * 0.08 + p.ph,
          Math.cos(t * 0.4 + p.ph) * (0.03 + liftEased * 0.03)
        );
      }
      const n = notes.current[i];
      if (n && m) {
        if (pinnedIndex === i) {
          n.style.opacity = '1.000';
          n.style.visibility = 'visible';
          n.style.display = 'block';
          n.style.pointerEvents = 'auto';
        } else {
          // Distance from camera to lantern
          const ahead = camera.position.z - m.position.z;
          const dx = camera.position.x - m.position.x;
          const dy = camera.position.y - m.position.y;
          const dist = Math.sqrt(ahead * ahead + dx * dx + dy * dy);

          // Clear, solid, high-contrast readable message cards within viewing range
          if (ahead > 0.8 && dist < 65) {
            const nearFade = THREE.MathUtils.smoothstep(ahead, 0.8, 2.5);
            const farFade = 1 - THREE.MathUtils.smoothstep(dist, 50, 65);
            const factor = nearFade * farFade;

            if (factor > 0.05) {
              // Solid readable opacity (0.95 to 1.0)
              const finalOpacity = Math.max(0.95, factor).toFixed(3);
              n.style.opacity = finalOpacity;
              n.style.visibility = 'visible';
              n.style.display = 'block';
              n.style.pointerEvents = 'auto';
            } else {
              n.style.opacity = '0';
              n.style.visibility = 'hidden';
              n.style.display = 'none';
              n.style.pointerEvents = 'none';
            }
          } else {
            n.style.opacity = '0';
            n.style.visibility = 'hidden';
            n.style.display = 'none';
            n.style.pointerEvents = 'none';
          }
        }
      }
    });
  });

  return (
    <group ref={group} visible={isOnLake}>
      {isOnLake &&
        placed.map((p, i) => (
          <group key={i} ref={(el) => (refs.current[i] = el)} position={p.base}>
            <mesh geometry={lanternGeo} material={mat} scale={1.25} />
            <sprite position={[0, 0.4, 0]} scale={[2.0, 2.0, 1]}>
              <spriteMaterial map={glowTexture()} color="#ff9a3c" transparent opacity={0.35} blending={THREE.AdditiveBlending} depthWrite={false} />
            </sprite>
            <mesh position={[0, -0.35, 0]}>
              <cylinderGeometry args={[0.012, 0.012, 0.7, 4]} />
              <meshBasicMaterial color="#ffc070" transparent opacity={0.65} />
            </mesh>
            <Html center position={[0, -1.2, 0]} zIndexRange={[10, 0]} style={{ pointerEvents: 'auto' }}>
              <div
                className={`lake-note ${pinnedIndex === i ? 'pinned' : ''}`}
                ref={(el) => (notes.current[i] = el)}
                onClick={() => setPinnedIndex(pinnedIndex === i ? -1 : i)}
                style={{ opacity: 0, visibility: 'hidden', display: 'none', pointerEvents: 'none' }}
              >
                <div className="lake-note-body">“{p.message}”</div>
                {p.name && <div className="lake-note-author">— {p.name}</div>}
              </div>
            </Html>
          </group>
        ))}
    </group>
  );
}

export function LanternLake() {
  return (
    <>
      <Water />
      <Dock />
      <Boat />
      <SkyLanterns />
      <Meteors />
      <MessageLanterns />
    </>
  );
}

export { LAKE_LEN };
