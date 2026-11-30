import React, { useState, useRef, useMemo, useEffect } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { segZ, pathX, elevAt } from './layout';
import { sfx } from '../lib/audio';
import { glowTexture } from '../lib/textures';

/* =========================================================================
   2017 — "Growing Up" (Pokémon GO Encounter)
   ========================================================================= */
export function PokemonEncounter({ s }) {
  const ballRef = useRef();
  const wildRef = useRef();
  const stateRef = useRef({ phase: 'idle', t: 0, wiggles: 0 });

  const z = segZ(s, 0.52);
  const x = pathX(z) + 4.8;
  const y = elevAt(z);

  const handleThrow = (e) => {
    e.stopPropagation();
    if (stateRef.current.phase === 'throwing') return;
    sfx('bounce');
    stateRef.current = { phase: 'throwing', t: 0, wiggles: 0 };
  };

  useFrame((_, delta) => {
    const st = stateRef.current;
    if (wildRef.current) {
      wildRef.current.rotation.y += delta * 1.5;
    }
    if (!ballRef.current) return;

    if (st.phase === 'throwing') {
      st.t += delta;
      const progress = Math.min(st.t / 0.65, 1);
      // Arc toward the wild target
      ballRef.current.position.set(
        x + Math.sin(progress * Math.PI) * 0.3,
        y + 0.35 + Math.sin(progress * Math.PI) * 1.8,
        z - progress * 1.8
      );
      ballRef.current.rotation.x += delta * 14;
      if (progress >= 1) {
        st.phase = 'wiggling';
        st.t = 0;
        sfx('thud');
      }
    } else if (st.phase === 'wiggling') {
      st.t += delta;
      // 3 wobbles
      const wobble = Math.sin(st.t * 10) * Math.exp(-st.t * 1.2) * 0.35;
      ballRef.current.rotation.z = wobble;
      if (st.t > 1.8) {
        st.phase = 'caught';
        sfx('pop');
      }
    } else if (st.phase === 'caught' || st.phase === 'idle') {
      ballRef.current.position.set(x, y + 0.35, z);
      ballRef.current.rotation.set(0, 0, 0);
    }
  });

  return (
    <group position={[0, 0, 0]}>
      {/* Interactive 3D Pokéball */}
      <group
        ref={ballRef}
        position={[x, y + 0.35, z]}
        onClick={handleThrow}
        onPointerOver={(e) => (e.stopPropagation(), (document.body.style.cursor = 'pointer'))}
        onPointerOut={() => (document.body.style.cursor = '')}
      >
        {/* Top red half */}
        <mesh position={[0, 0, 0]}>
          <sphereGeometry args={[0.3, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshStandardMaterial color="#ee2233" roughness={0.3} metalness={0.1} />
        </mesh>
        {/* Bottom white half */}
        <mesh position={[0, 0, 0]}>
          <sphereGeometry args={[0.3, 16, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2]} />
          <meshStandardMaterial color="#ffffff" roughness={0.3} metalness={0.1} />
        </mesh>
        {/* Black band */}
        <mesh position={[0, 0, 0]}>
          <cylinderGeometry args={[0.305, 0.305, 0.05, 16]} />
          <meshBasicMaterial color="#1a1a1a" />
        </mesh>
        {/* Center button */}
        <mesh position={[0, 0, 0.3]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.08, 0.08, 0.04, 12]} />
          <meshStandardMaterial color="#ffffff" roughness={0.2} />
        </mesh>
        {/* Glow halo */}
        <sprite position={[0, 0, 0]} scale={[1.4, 1.4, 1]}>
          <spriteMaterial map={glowTexture()} color="#ff4455" transparent opacity={0.35} blending={THREE.AdditiveBlending} depthWrite={false} />
        </sprite>
      </group>

      {/* Wild Pokémon Spark Aura */}
      <group ref={wildRef} position={[x, y + 0.5, z - 1.8]}>
        <sprite scale={[1.6, 1.6, 1]}>
          <spriteMaterial map={glowTexture()} color="#ffea44" transparent opacity={0.5} blending={THREE.AdditiveBlending} depthWrite={false} />
        </sprite>
        <mesh position={[0, 0.1, 0]}>
          <octahedronGeometry args={[0.22, 0]} />
          <meshBasicMaterial color="#ffee66" wireframe />
        </mesh>
      </group>
    </group>
  );
}

/* =========================================================================
   2018 — "Curious" (Seventh Standard Football & Schoolbags Goal)
   ========================================================================= */
export function SchoolFootball({ s }) {
  const ballRef = useRef();
  const stateRef = useRef({ inFlight: false, t: 0, p0: null, v: new THREE.Vector3() });

  const z = segZ(s, 0.50);
  const x = pathX(z) - 5.5;
  const y = elevAt(z);

  const goalX = x - 4.2;
  const goalZ = z - 8.0;

  const handleKick = (e) => {
    e.stopPropagation();
    if (stateRef.current.inFlight) return;
    sfx('kick');
    stateRef.current = {
      inFlight: true,
      t: 0,
      p0: new THREE.Vector3(x, y + 0.32, z),
      v: new THREE.Vector3(goalX - x + (Math.random() - 0.5) * 0.8, 4.8, goalZ - z),
    };
  };

  useFrame((_, delta) => {
    const st = stateRef.current;
    if (!ballRef.current) return;

    if (st.inFlight) {
      st.t += delta;
      const progress = Math.min(st.t / 1.1, 1);
      const currX = st.p0.x + st.v.x * progress;
      const currZ = st.p0.z + st.v.z * progress;
      const currY = st.p0.y + st.v.y * progress - 4.9 * progress * progress;
      ballRef.current.position.set(currX, Math.max(currY, y + 0.32), currZ);
      ballRef.current.rotation.x += delta * 16;
      ballRef.current.rotation.y += delta * 8;

      if (progress >= 1) {
        st.inFlight = false;
        // Reset ball softly after goal
        setTimeout(() => {
          if (ballRef.current) {
            ballRef.current.position.set(x, y + 0.32, z);
          }
        }, 1800);
      }
    }
  });

  return (
    <group position={[0, 0, 0]}>
      {/* Goal Post 1 (Left Schoolbag) */}
      <mesh position={[goalX - 2.0, y + 0.45, goalZ]} rotation={[0, 0.2, 0]}>
        <boxGeometry args={[0.7, 0.9, 0.45]} />
        <meshStandardMaterial color="#2d4a77" roughness={0.8} />
      </mesh>
      {/* Goal Post 2 (Right Schoolbag) */}
      <mesh position={[goalX + 2.0, y + 0.45, goalZ]} rotation={[0, -0.25, 0]}>
        <boxGeometry args={[0.72, 0.88, 0.42]} />
        <meshStandardMaterial color="#8a3038" roughness={0.8} />
      </mesh>
      {/* White chalk goal line */}
      <mesh position={[goalX, y + 0.02, goalZ]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[4.2, 0.12]} />
        <meshBasicMaterial color="#ffffff" transparent opacity={0.65} />
      </mesh>

      {/* Interactive 3D Football */}
      <mesh
        ref={ballRef}
        position={[x, y + 0.32, z]}
        onClick={handleKick}
        onPointerOver={(e) => (e.stopPropagation(), (document.body.style.cursor = 'pointer'))}
        onPointerOut={() => (document.body.style.cursor = '')}
      >
        <sphereGeometry args={[0.34, 18, 14]} />
        <meshStandardMaterial color="#f0f0f0" roughness={0.35} />
      </mesh>
    </group>
  );
}

/* =========================================================================
   2020 — "The Quiet Year" (Night Room Gaming & Cozy Desk Lamp)
   ========================================================================= */
export function NightRoomGaming({ s }) {
  const [lampOn, setLampOn] = useState(true);
  const phoneRef = useRef();

  const z = segZ(s, 0.50);
  const x = pathX(z) - 4.4;
  const y = elevAt(z);

  const toggleLamp = (e) => {
    e.stopPropagation();
    sfx('click');
    setLampOn((prev) => !prev);
  };

  const handlePhonePlay = (e) => {
    e.stopPropagation();
    sfx('pop');
  };

  useFrame((_, delta) => {
    if (phoneRef.current) {
      phoneRef.current.rotation.y += delta * 0.6;
    }
  });

  return (
    <group position={[0, 0, 0]}>
      {/* Bedroom Study Desk */}
      <mesh position={[x, y + 0.6, z]}>
        <boxGeometry args={[2.0, 0.08, 1.2]} />
        <meshStandardMaterial color="#40281c" roughness={0.7} />
      </mesh>
      {/* Desk Legs */}
      {[-0.85, 0.85].map((dx, i) =>
        [-0.45, 0.45].map((dz, j) => (
          <mesh key={`${i}-${j}`} position={[x + dx, y + 0.3, z + dz]}>
            <cylinderGeometry args={[0.045, 0.045, 0.6, 6]} />
            <meshStandardMaterial color="#20150e" roughness={0.8} />
          </mesh>
        ))
      )}

      {/* Interactive Desk Lamp */}
      <group
        position={[x - 0.65, y + 0.65, z - 0.2]}
        onClick={toggleLamp}
        onPointerOver={(e) => (e.stopPropagation(), (document.body.style.cursor = 'pointer'))}
        onPointerOut={() => (document.body.style.cursor = '')}
      >
        {/* Lamp Base */}
        <mesh position={[0, 0.04, 0]}>
          <cylinderGeometry args={[0.16, 0.18, 0.08, 12]} />
          <meshStandardMaterial color="#222" metalness={0.6} />
        </mesh>
        {/* Stem */}
        <mesh position={[0, 0.32, 0]}>
          <cylinderGeometry args={[0.02, 0.02, 0.52, 6]} />
          <meshStandardMaterial color="#cca060" metalness={0.8} />
        </mesh>
        {/* Shade */}
        <mesh position={[0, 0.58, 0]} rotation={[0.4, 0, 0]}>
          <cylinderGeometry args={[0.12, 0.26, 0.22, 12, 1, true]} />
          <meshStandardMaterial color="#eeddcc" roughness={0.4} />
        </mesh>
        {/* Warm light cone */}
        {lampOn && (
          <sprite position={[0, 0.52, 0]} scale={[1.8, 1.8, 1]}>
            <spriteMaterial map={glowTexture()} color="#ffcc77" transparent opacity={0.65} blending={THREE.AdditiveBlending} depthWrite={false} />
          </sprite>
        )}
      </group>

      {/* Interactive Glowing Gaming Smartphone */}
      <group
        ref={phoneRef}
        position={[x + 0.35, y + 0.72, z]}
        onClick={handlePhonePlay}
        onPointerOver={(e) => (e.stopPropagation(), (document.body.style.cursor = 'pointer'))}
        onPointerOut={() => (document.body.style.cursor = '')}
      >
        <mesh>
          <boxGeometry args={[0.24, 0.03, 0.44]} />
          <meshStandardMaterial color="#1a1c22" metalness={0.8} roughness={0.2} />
        </mesh>
        {/* Glowing Screen */}
        <mesh position={[0, 0.02, 0]}>
          <planeGeometry args={[0.2, 0.38]} />
          <meshBasicMaterial color="#38b6ff" />
        </mesh>
        <sprite position={[0, 0.06, 0]} scale={[0.9, 0.9, 1]}>
          <spriteMaterial map={glowTexture()} color="#00e1ff" transparent opacity={0.5} blending={THREE.AdditiveBlending} depthWrite={false} />
        </sprite>
      </group>
    </group>
  );
}

/* =========================================================================
   2021 — "Lanterns" (Tribute Sky Lantern & Temple Bell)
   Matches the exact warm golden amber color and shape of the sky lanterns
   ========================================================================= */
export function TributeLanterns({ s }) {
  const [released, setReleased] = useState(false);
  const lanternRef = useRef();
  const heightRef = useRef(0);
  const bellRef = useRef();
  const bellSwingRef = useRef(0);

  const z = segZ(s, 0.48);
  const x = pathX(z) + 4.6;
  const y = elevAt(z);

  const handleReleaseLantern = (e) => {
    e.stopPropagation();
    sfx('pop');
    setReleased(true);
  };

  const handleRingBell = (e) => {
    e.stopPropagation();
    sfx('bell');
    bellSwingRef.current = 1.0;
  };

  useFrame((_, delta) => {
    // Floating tribute lantern ascending to join the sky of lanterns
    if (released && lanternRef.current) {
      heightRef.current += delta * 2.4;
      lanternRef.current.position.y = y + 0.9 + heightRef.current;
      lanternRef.current.position.x = x + Math.sin(heightRef.current * 0.7) * 0.5;
      lanternRef.current.position.z = z - heightRef.current * 0.4;
      lanternRef.current.rotation.y += delta * 0.3;
    }
    // Bell swinging decay
    if (bellRef.current && bellSwingRef.current > 0) {
      bellSwingRef.current = Math.max(0, bellSwingRef.current - delta * 1.5);
      bellRef.current.rotation.z = Math.sin(bellSwingRef.current * Math.PI * 6) * bellSwingRef.current * 0.25;
    }
  });

  return (
    <group position={[0, 0, 0]}>
      {/* Rustic low wooden post */}
      <mesh position={[x, y + 0.3, z]}>
        <cylinderGeometry args={[0.42, 0.48, 0.6, 8]} />
        <meshStandardMaterial color="#443224" roughness={0.85} />
      </mesh>

      {/* Small Bronze Temple Bell */}
      <group
        position={[x - 0.7, y + 0.95, z]}
        onClick={handleRingBell}
        onPointerOver={(e) => (e.stopPropagation(), (document.body.style.cursor = 'pointer'))}
        onPointerOut={() => (document.body.style.cursor = '')}
      >
        {/* Bell Stand Post & Crossbeam */}
        <mesh position={[0, 0.2, 0]}>
          <cylinderGeometry args={[0.03, 0.03, 0.8, 6]} />
          <meshStandardMaterial color="#2d2218" />
        </mesh>
        <mesh position={[0.15, 0.58, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.025, 0.025, 0.35, 6]} />
          <meshStandardMaterial color="#2d2218" />
        </mesh>
        {/* Swinging Bronze Bell */}
        <group ref={bellRef} position={[0.26, 0.48, 0]}>
          <mesh>
            <cylinderGeometry args={[0.07, 0.18, 0.26, 12]} />
            <meshStandardMaterial color="#c59844" metalness={0.75} roughness={0.3} />
          </mesh>
        </group>
      </group>

      {/* Floating Tribute Lantern — EXACT COLOR & SHAPE MATCH TO SCENE LANTERNS */}
      <group
        ref={lanternRef}
        position={[x + 0.1, y + 0.92, z]}
        onClick={handleReleaseLantern}
        onPointerOver={(e) => (e.stopPropagation(), (document.body.style.cursor = 'pointer'))}
        onPointerOut={() => (document.body.style.cursor = '')}
      >
        {/* Lantern cylindrical paper body matching G.lantern */}
        <mesh>
          <cylinderGeometry args={[0.42, 0.3, 0.75, 12, 1, true]} />
          <meshBasicMaterial color={new THREE.Color(2.6, 1.35, 0.55)} side={THREE.DoubleSide} />
        </mesh>
        {/* Inner warm flame core */}
        <mesh position={[0, -0.15, 0]}>
          <sphereGeometry args={[0.08, 8, 8]} />
          <meshBasicMaterial color={new THREE.Color(3.5, 2.5, 1.2)} />
        </mesh>
        {/* Warm golden-amber halo matching other lanterns */}
        <sprite position={[0, 0, 0]} scale={[2.4, 2.4, 1]}>
          <spriteMaterial
            map={glowTexture()}
            color="#ffb45e"
            transparent
            opacity={0.8}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </sprite>
      </group>
    </group>
  );
}

/* =========================================================================
   2022 — "Passing Out" (Drawing Competition Easel & Farewell Shirt)
   Features a rich, beautiful pastel landscape painting on the easel canvas
   ========================================================================= */
function drawEaselArtwork(canvas, stage) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  // Textured canvas base (warm linen paper)
  ctx.fillStyle = '#faf5ec';
  ctx.fillRect(0, 0, w, h);

  if (stage === 0) {
    // Stage 0: Delicate pencil & pastel sketch outline
    ctx.strokeStyle = 'rgba(75, 62, 54, 0.5)';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Mountain silhouettes
    ctx.beginPath();
    ctx.moveTo(0, h * 0.56);
    ctx.lineTo(w * 0.28, h * 0.4);
    ctx.lineTo(w * 0.55, h * 0.5);
    ctx.lineTo(w * 0.78, h * 0.36);
    ctx.lineTo(w, h * 0.46);
    ctx.stroke();

    // Foreground rolling meadow
    ctx.beginPath();
    ctx.moveTo(0, h * 0.68);
    ctx.bezierCurveTo(w * 0.35, h * 0.6, w * 0.65, h * 0.74, w, h * 0.66);
    ctx.stroke();

    // Tree sketch
    ctx.beginPath();
    ctx.moveTo(w * 0.22, h * 0.7);
    ctx.lineTo(w * 0.24, h * 0.48);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(w * 0.24, h * 0.42, 36, 0, Math.PI * 2);
    ctx.arc(w * 0.31, h * 0.44, 28, 0, Math.PI * 2);
    ctx.arc(w * 0.17, h * 0.45, 24, 0, Math.PI * 2);
    ctx.stroke();

    // Setting sun sketch
    ctx.beginPath();
    ctx.arc(w * 0.68, h * 0.36, 26, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = 'rgba(85, 70, 60, 0.35)';
    ctx.font = 'italic 16px serif';
    ctx.fillText('St. Mary\'s Drawing Competition — 2022', 20, h - 20);
    return;
  }

  // Stages 1, 2, 3: Rich painted landscape
  // 1. Sky Gradient
  const skyGrad = ctx.createLinearGradient(0, 0, 0, h * 0.65);
  if (stage === 1) {
    skyGrad.addColorStop(0, '#d2e2ee');
    skyGrad.addColorStop(0.5, '#fae1c6');
    skyGrad.addColorStop(1, '#fed0ab');
  } else {
    // Rich sunset
    skyGrad.addColorStop(0, '#586088');
    skyGrad.addColorStop(0.35, '#b86e82');
    skyGrad.addColorStop(0.65, '#f49464');
    skyGrad.addColorStop(1, '#ffc472');
  }
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, w, h * 0.65);

  // 2. Setting Sun
  const sunX = w * 0.68;
  const sunY = h * 0.36;
  const sunGlow = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, stage >= 2 ? 75 : 42);
  sunGlow.addColorStop(0, 'rgba(255, 255, 245, 1)');
  sunGlow.addColorStop(0.3, stage >= 2 ? 'rgba(255, 215, 120, 0.85)' : 'rgba(255, 220, 150, 0.6)');
  sunGlow.addColorStop(0.8, 'rgba(255, 170, 90, 0.25)');
  sunGlow.addColorStop(1, 'rgba(255, 150, 80, 0)');
  ctx.fillStyle = sunGlow;
  ctx.beginPath();
  ctx.arc(sunX, sunY, stage >= 2 ? 75 : 42, 0, Math.PI * 2);
  ctx.fill();

  // 3. Clouds (Anime anime style)
  ctx.fillStyle = stage >= 2 ? 'rgba(255, 242, 224, 0.65)' : 'rgba(255, 255, 255, 0.45)';
  const drawCloud = (cx, cy, r) => {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.arc(cx + r * 0.8, cy + r * 0.2, r * 0.7, 0, Math.PI * 2);
    ctx.arc(cx - r * 0.7, cy + r * 0.25, r * 0.6, 0, Math.PI * 2);
    ctx.fill();
  };
  drawCloud(w * 0.3, h * 0.22, 26);
  drawCloud(w * 0.84, h * 0.17, 20);

  // 4. Distant Mountains
  ctx.fillStyle = stage === 1 ? '#9fa8b6' : stage === 2 ? '#685675' : '#504060';
  ctx.beginPath();
  ctx.moveTo(0, h * 0.58);
  ctx.lineTo(w * 0.28, h * 0.4);
  ctx.lineTo(w * 0.55, h * 0.5);
  ctx.lineTo(w * 0.78, h * 0.36);
  ctx.lineTo(w, h * 0.46);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  // 5. Midground Hills
  ctx.fillStyle = stage === 1 ? '#86aa7a' : stage === 2 ? '#44664c' : '#35533e';
  ctx.beginPath();
  ctx.moveTo(0, h * 0.66);
  ctx.bezierCurveTo(w * 0.35, h * 0.56, w * 0.7, h * 0.66, w, h * 0.6);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  // 6. Foreground Lush Meadow
  const groundGrad = ctx.createLinearGradient(0, h * 0.66, 0, h);
  groundGrad.addColorStop(0, stage >= 2 ? '#2c4a34' : '#6b9560');
  groundGrad.addColorStop(1, stage >= 2 ? '#1b3022' : '#4e7443');
  ctx.fillStyle = groundGrad;
  ctx.beginPath();
  ctx.moveTo(0, h * 0.74);
  ctx.bezierCurveTo(w * 0.4, h * 0.66, w * 0.65, h * 0.78, w, h * 0.71);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  // 7. Tree on Left
  const trunkX = w * 0.22;
  const trunkBaseY = h * 0.8;
  ctx.fillStyle = '#241916';
  ctx.beginPath();
  ctx.moveTo(trunkX - 6, trunkBaseY);
  ctx.quadraticCurveTo(trunkX, h * 0.58, trunkX - 3, h * 0.46);
  ctx.lineTo(trunkX + 4, h * 0.46);
  ctx.quadraticCurveTo(trunkX + 6, h * 0.58, trunkX + 7, trunkBaseY);
  ctx.closePath();
  ctx.fill();

  // Foliage
  const drawFoliage = (fcx, fcy, fr, col) => {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(fcx, fcy, fr, 0, Math.PI * 2);
    ctx.fill();
  };
  const leafColor = stage === 1 ? '#d67460' : stage === 2 ? '#e05642' : '#e64032';
  const leafShadow = stage === 1 ? '#9e4c40' : '#94291e';
  const leafHighlight = stage === 1 ? '#f5a08a' : '#ff8368';

  drawFoliage(trunkX - 10, h * 0.44, 34, leafShadow);
  drawFoliage(trunkX + 22, h * 0.42, 38, leafShadow);
  drawFoliage(trunkX + 4, h * 0.36, 42, leafColor);
  drawFoliage(trunkX + 16, h * 0.33, 30, leafHighlight);
  drawFoliage(trunkX - 16, h * 0.37, 26, leafHighlight);

  // 8. Birds in sky
  if (stage >= 2) {
    ctx.strokeStyle = 'rgba(40, 30, 45, 0.8)';
    ctx.lineWidth = 2.2;
    const drawBird = (bx, by, s) => {
      ctx.beginPath();
      ctx.arc(bx - s * 4, by, s * 4, Math.PI * 1.2, Math.PI * 1.9);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(bx + s * 4, by, s * 4, Math.PI * 1.1, Math.PI * 1.8);
      ctx.stroke();
    };
    drawBird(w * 0.46, h * 0.28, 1.4);
    drawBird(w * 0.52, h * 0.23, 1.2);
    drawBird(w * 0.57, h * 0.28, 1.0);
  }

  // 9. Artist Signature
  if (stage === 3) {
    ctx.fillStyle = '#fcebd8';
    ctx.font = 'italic 15px serif';
    ctx.fillText('Arsh · 2022', w - 100, h - 18);
  }
}

export function FarewellEaselAndShirt({ s }) {
  const [paintStage, setPaintStage] = useState(0);
  const [signed, setSigned] = useState(false);

  const z = segZ(s, 0.52);
  const x = pathX(z) - 4.8;
  const y = elevAt(z);

  // Canvas texture generator for the easel painting
  const canvasTex = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 400;
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return { canvas: c, texture: t };
  }, []);

  useEffect(() => {
    drawEaselArtwork(canvasTex.canvas, paintStage);
    canvasTex.texture.needsUpdate = true;
  }, [paintStage, canvasTex]);

  const handleEaselClick = (e) => {
    e.stopPropagation();
    sfx('rustle');
    setPaintStage((prev) => (prev + 1) % 4);
  };

  const handleShirtClick = (e) => {
    e.stopPropagation();
    sfx('click');
    setSigned((prev) => !prev);
  };

  return (
    <group position={[0, 0, 0]}>
      {/* Wooden Artist Easel */}
      <group
        position={[x - 0.7, y, z]}
        onClick={handleEaselClick}
        onPointerOver={(e) => (e.stopPropagation(), (document.body.style.cursor = 'pointer'))}
        onPointerOut={() => (document.body.style.cursor = '')}
      >
        {/* Legs */}
        <mesh position={[0, 0.9, -0.2]} rotation={[0.2, 0, 0]}>
          <cylinderGeometry args={[0.03, 0.03, 1.8, 6]} />
          <meshStandardMaterial color="#7a5230" roughness={0.8} />
        </mesh>
        <mesh position={[-0.4, 0.9, 0.2]} rotation={[-0.15, 0, -0.1]}>
          <cylinderGeometry args={[0.03, 0.03, 1.8, 6]} />
          <meshStandardMaterial color="#7a5230" roughness={0.8} />
        </mesh>
        <mesh position={[0.4, 0.9, 0.2]} rotation={[-0.15, 0, 0.1]}>
          <cylinderGeometry args={[0.03, 0.03, 1.8, 6]} />
          <meshStandardMaterial color="#7a5230" roughness={0.8} />
        </mesh>
        {/* Easel Board Backing */}
        <mesh position={[0, 1.1, 0.11]} rotation={[-0.15, 0, 0]}>
          <boxGeometry args={[1.12, 0.88, 0.04]} />
          <meshStandardMaterial color="#5c3a21" roughness={0.9} />
        </mesh>
        {/* Real Painting Canvas with Painterly Landscape */}
        <mesh position={[0, 1.1, 0.14]} rotation={[-0.15, 0, 0]}>
          <planeGeometry args={[1.06, 0.82]} />
          <meshBasicMaterial map={canvasTex.texture} />
        </mesh>
      </group>

      {/* Farewell Shirt on Hanger Stand */}
      <group
        position={[x + 0.8, y, z]}
        onClick={handleShirtClick}
        onPointerOver={(e) => (e.stopPropagation(), (document.body.style.cursor = 'pointer'))}
        onPointerOut={() => (document.body.style.cursor = '')}
      >
        <mesh position={[0, 0.75, 0]}>
          <cylinderGeometry args={[0.03, 0.04, 1.5, 6]} />
          <meshStandardMaterial color="#2d2218" />
        </mesh>
        {/* St. Mary's Uniform White Shirt */}
        <mesh position={[0, 1.1, 0]}>
          <boxGeometry args={[0.75, 0.85, 0.22]} />
          <meshStandardMaterial color="#f8f9fa" roughness={0.7} />
        </mesh>
        {/* Shirt Collar */}
        <mesh position={[0, 1.52, 0]}>
          <cylinderGeometry args={[0.16, 0.2, 0.1, 8]} />
          <meshStandardMaterial color="#eef0f2" />
        </mesh>
        {/* Signatures overlay on shirt */}
        {signed && (
          <mesh position={[0, 1.1, 0.12]}>
            <planeGeometry args={[0.6, 0.65]} />
            <meshBasicMaterial color="#1a2244" transparent opacity={0.65} />
          </mesh>
        )}
      </group>
    </group>
  );
}

/* =========================================================================
   2023 — "RLS PU College" (Chess Fever Table & Clock)
   ========================================================================= */
export function ChessFeverTable({ s }) {
  const [moveStep, setMoveStep] = useState(0);
  const knightRef = useRef();

  const z = segZ(s, 0.50);
  const x = pathX(z) + 4.6;
  const y = elevAt(z);

  const moves = [
    { xOff: 0.12, zOff: 0.18 },
    { xOff: -0.15, zOff: 0.12 },
    { xOff: 0.22, zOff: -0.14 },
    { xOff: 0.05, zOff: -0.22 },
  ];

  const handleChessMove = (e) => {
    e.stopPropagation();
    sfx('thud');
    setMoveStep((prev) => (prev + 1) % moves.length);
  };

  useFrame((_, delta) => {
    if (knightRef.current) {
      const target = moves[moveStep];
      knightRef.current.position.x = THREE.MathUtils.lerp(knightRef.current.position.x, x + target.xOff, delta * 6);
      knightRef.current.position.z = THREE.MathUtils.lerp(knightRef.current.position.z, z + target.zOff, delta * 6);
    }
  });

  return (
    <group position={[0, 0, 0]}>
      {/* Polished Wooden Campus Chess Table */}
      <mesh position={[x, y + 0.6, z]}>
        <boxGeometry args={[1.5, 0.08, 1.5]} />
        <meshStandardMaterial color="#5c3822" roughness={0.7} />
      </mesh>
      {/* Stone Pedestal Stand */}
      <mesh position={[x, y + 0.3, z]}>
        <cylinderGeometry args={[0.22, 0.32, 0.6, 12]} />
        <meshStandardMaterial color="#42454a" roughness={0.9} />
      </mesh>

      {/* 64-Square Chessboard Surface */}
      <mesh position={[x, y + 0.65, z]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[1.1, 1.1]} />
        <meshStandardMaterial color="#d4b483" roughness={0.4} />
      </mesh>

      {/* Dual-Button Chess Clock */}
      <group position={[x + 0.62, y + 0.72, z - 0.2]}>
        <mesh>
          <boxGeometry args={[0.24, 0.16, 0.36]} />
          <meshStandardMaterial color="#2d2218" />
        </mesh>
        {/* Left / Right Timer Buttons */}
        <mesh position={[0, 0.1, moveStep % 2 ? 0.08 : -0.08]}>
          <cylinderGeometry args={[0.04, 0.04, 0.06, 8]} />
          <meshStandardMaterial color="#c59844" metalness={0.8} />
        </mesh>
      </group>

      {/* Interactive 3D Chess Piece (Knight) */}
      <group
        ref={knightRef}
        position={[x + moves[0].xOff, y + 0.75, z + moves[0].zOff]}
        onClick={handleChessMove}
        onPointerOver={(e) => (e.stopPropagation(), (document.body.style.cursor = 'pointer'))}
        onPointerOut={() => (document.body.style.cursor = '')}
      >
        <mesh position={[0, 0.1, 0]}>
          <cylinderGeometry args={[0.06, 0.1, 0.22, 8]} />
          <meshStandardMaterial color="#ffffff" roughness={0.2} />
        </mesh>
        <mesh position={[0, 0.22, 0.04]} rotation={[0.3, 0, 0]}>
          <boxGeometry args={[0.1, 0.14, 0.12]} />
          <meshStandardMaterial color="#ffffff" roughness={0.2} />
        </mesh>
        <sprite position={[0, 0.18, 0]} scale={[0.8, 0.8, 1]}>
          <spriteMaterial map={glowTexture()} color="#ffdd88" transparent opacity={0.45} blending={THREE.AdditiveBlending} depthWrite={false} />
        </sprite>
      </group>
    </group>
  );
}
