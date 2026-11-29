import React, { useState, useRef, useMemo } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import { segZ, pathX, elevAt, terrainH } from './layout';
import { sfx } from '../lib/audio';
import { glowTexture } from '../lib/textures';

/* =========================================================================
   2017 — "Growing Up" (Pokémon GO Encounter)
   ========================================================================= */
export function PokemonEncounter({ s }) {
  const [caught, setCaught] = useState(false);
  const [badgeText, setBadgeText] = useState(null);
  const ballRef = useRef();
  const wildRef = useRef();
  const stateRef = useRef({ phase: 'idle', t: 0, wiggles: 0 });

  const z = segZ(s, 0.52);
  const x = pathX(z) + 4.8;
  const y = elevAt(z);

  const pokemonList = ['PIKACHU ⚡', 'CHARMANDER 🔥', 'GENGAR 👻', 'SNORLAX 💤'];

  const handleThrow = (e) => {
    e.stopPropagation();
    if (stateRef.current.phase === 'throwing') return;
    sfx('bounce');
    stateRef.current = { phase: 'throwing', t: 0, wiggles: 0 };
    setCaught(false);
    setBadgeText('Catching…');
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
        setCaught(true);
        sfx('pop');
        const pkm = pokemonList[Math.floor(Math.random() * pokemonList.length)];
        setBadgeText(`✨ Gotcha! ${pkm} caught! ⭐ +100 XP`);
        setTimeout(() => setBadgeText(null), 3500);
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

      {/* Floating Badge Feedback */}
      {badgeText && (
        <Html center position={[x, y + 1.4, z - 0.9]} zIndexRange={[15, 0]}>
          <div className="interact-badge">{badgeText}</div>
        </Html>
      )}
    </group>
  );
}

/* =========================================================================
   2018 — "Curious" (Seventh Standard Football & Schoolbags Goal)
   ========================================================================= */
export function SchoolFootball({ s }) {
  const [score, setScore] = useState(0);
  const [badgeText, setBadgeText] = useState(null);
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
    setScore((prev) => prev + 1);
    setBadgeText('⚽ GOAAAL! Seventh Standard Champions!');
    setTimeout(() => setBadgeText(null), 3000);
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
        // Roll back after 1.8s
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

      {/* Score / Goal celebration tag */}
      {badgeText && (
        <Html center position={[goalX, y + 1.8, goalZ]} zIndexRange={[15, 0]}>
          <div className="interact-badge">
            {badgeText} {score > 1 ? `(${score} goals)` : ''}
          </div>
        </Html>
      )}
    </group>
  );
}

/* =========================================================================
   2019 — "Eighth Standard" (Rubik's Speedcubing & PB Timer)
   ========================================================================= */
export function SpeedCubeDesk({ s }) {
  const [solved, setSolved] = useState(false);
  const [badgeText, setBadgeText] = useState(null);
  const cubeRef = useRef();
  const rotatingRef = useRef(false);

  const z = segZ(s, 0.52);
  const x = pathX(z) + 4.2;
  const y = elevAt(z);

  const handleCubeClick = (e) => {
    e.stopPropagation();
    if (rotatingRef.current) return;
    rotatingRef.current = true;
    sfx('click');
    setSolved((prev) => !prev);
    const time = (11 + Math.random() * 4).toFixed(2);
    setBadgeText(`⏱️ ${time}s — NEW PB! Rubik’s Solved! ✨`);
    setTimeout(() => {
      rotatingRef.current = false;
    }, 800);
    setTimeout(() => setBadgeText(null), 3500);
  };

  useFrame((_, delta) => {
    if (!cubeRef.current) return;
    if (rotatingRef.current) {
      cubeRef.current.rotation.x += delta * 12;
      cubeRef.current.rotation.y += delta * 16;
    } else {
      cubeRef.current.rotation.y += delta * 0.4;
    }
  });

  return (
    <group position={[0, 0, 0]}>
      {/* Wooden School Desk */}
      <mesh position={[x, y + 0.6, z]}>
        <boxGeometry args={[1.6, 0.08, 1.1]} />
        <meshStandardMaterial color="#845330" roughness={0.8} />
      </mesh>
      {/* Desk Legs */}
      {[-0.65, 0.65].map((dx, i) =>
        [-0.4, 0.4].map((dz, j) => (
          <mesh key={`${i}-${j}`} position={[x + dx, y + 0.3, z + dz]}>
            <cylinderGeometry args={[0.04, 0.04, 0.6, 6]} />
            <meshStandardMaterial color="#2d2218" roughness={0.85} />
          </mesh>
        ))
      )}

      {/* Speedstack Timer Mat */}
      <mesh position={[x, y + 0.65, z]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[1.2, 0.55]} />
        <meshBasicMaterial color="#1a1c22" />
      </mesh>

      {/* Interactive 3D Rubik's Cube */}
      <group
        ref={cubeRef}
        position={[x, y + 0.88, z]}
        onClick={handleCubeClick}
        onPointerOver={(e) => (e.stopPropagation(), (document.body.style.cursor = 'pointer'))}
        onPointerOut={() => (document.body.style.cursor = '')}
      >
        <mesh>
          <boxGeometry args={[0.42, 0.42, 0.42]} />
          <meshStandardMaterial color={solved ? '#22cc66' : '#ee8822'} roughness={0.2} metalness={0.1} />
        </mesh>
        {/* Subtle glow */}
        <sprite position={[0, 0, 0]} scale={[1.2, 1.2, 1]}>
          <spriteMaterial map={glowTexture()} color="#ffaa44" transparent opacity={0.4} blending={THREE.AdditiveBlending} depthWrite={false} />
        </sprite>
      </group>

      {/* Stopwatch Badge */}
      {badgeText && (
        <Html center position={[x, y + 1.6, z]} zIndexRange={[15, 0]}>
          <div className="interact-badge">{badgeText}</div>
        </Html>
      )}
    </group>
  );
}

/* =========================================================================
   2020 — "The Quiet Year" (Night Room Gaming & Cozy Desk Lamp)
   ========================================================================= */
export function NightRoomGaming({ s }) {
  const [lampOn, setLampOn] = useState(true);
  const [badgeText, setBadgeText] = useState(null);
  const phoneRef = useRef();

  const z = segZ(s, 0.50);
  const x = pathX(z) - 4.4;
  const y = elevAt(z);

  const toggleLamp = (e) => {
    e.stopPropagation();
    sfx('click');
    setLampOn((prev) => !prev);
    setBadgeText(lampOn ? '🌙 Night mode' : '💡 Warm desk light');
    setTimeout(() => setBadgeText(null), 2500);
  };

  const handlePhonePlay = (e) => {
    e.stopPropagation();
    sfx('pop');
    setBadgeText('🎮 SQUAD ONLINE: "One more game at 2 AM?" 🏆 BOOYAH!');
    setTimeout(() => setBadgeText(null), 3500);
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
      {/* Legs */}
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

      {/* Status Feedback Badge */}
      {badgeText && (
        <Html center position={[x, y + 1.5, z]} zIndexRange={[15, 0]}>
          <div className="interact-badge">{badgeText}</div>
        </Html>
      )}
    </group>
  );
}

/* =========================================================================
   2021 — "Lanterns" (Tribute Lantern Release & Memorial Bell)
   ========================================================================= */
export function TributeLanterns({ s }) {
  const [released, setReleased] = useState(false);
  const [badgeText, setBadgeText] = useState(null);
  const lanternRef = useRef();
  const heightRef = useRef(0);

  const z = segZ(s, 0.48);
  const x = pathX(z) + 5.2;
  const y = elevAt(z);

  const handleReleaseLantern = (e) => {
    e.stopPropagation();
    sfx('pop');
    setReleased(true);
    setBadgeText('✨ Some lights don’t go out. They just rise higher.');
    setTimeout(() => setBadgeText(null), 4000);
  };

  const handleRingBell = (e) => {
    e.stopPropagation();
    sfx('bell');
    setBadgeText('🔔 The school gates opened again.');
    setTimeout(() => setBadgeText(null), 3000);
  };

  useFrame((_, delta) => {
    if (released && lanternRef.current) {
      heightRef.current += delta * 2.2;
      lanternRef.current.position.y = y + 0.9 + heightRef.current;
      lanternRef.current.position.x = x + Math.sin(heightRef.current * 0.8) * 0.4;
      lanternRef.current.rotation.y += delta * 0.4;
    }
  });

  return (
    <group position={[0, 0, 0]}>
      {/* Stone Plinth Shrine */}
      <mesh position={[x, y + 0.4, z]}>
        <boxGeometry args={[1.8, 0.8, 1.4]} />
        <meshStandardMaterial color="#4a4d52" roughness={0.9} />
      </mesh>

      {/* Bronze School Bell on Frame */}
      <group
        position={[x - 0.5, y + 1.1, z]}
        onClick={handleRingBell}
        onPointerOver={(e) => (e.stopPropagation(), (document.body.style.cursor = 'pointer'))}
        onPointerOut={() => (document.body.style.cursor = '')}
      >
        <mesh position={[0, 0.1, 0]}>
          <cylinderGeometry args={[0.08, 0.22, 0.32, 12]} />
          <meshStandardMaterial color="#c59844" metalness={0.7} roughness={0.3} />
        </mesh>
      </group>

      {/* Floating Tribute Lantern */}
      <group
        ref={lanternRef}
        position={[x + 0.4, y + 0.9, z]}
        onClick={handleReleaseLantern}
        onPointerOver={(e) => (e.stopPropagation(), (document.body.style.cursor = 'pointer'))}
        onPointerOut={() => (document.body.style.cursor = '')}
      >
        <mesh>
          <cylinderGeometry args={[0.3, 0.22, 0.65, 10]} />
          <meshStandardMaterial color="#ff9944" roughness={0.3} emissive="#ff6611" emissiveIntensity={0.6} />
        </mesh>
        <sprite position={[0, 0, 0]} scale={[2.0, 2.0, 1]}>
          <spriteMaterial map={glowTexture()} color="#ffaa55" transparent opacity={0.6} blending={THREE.AdditiveBlending} depthWrite={false} />
        </sprite>
      </group>

      {/* Floating Feedback Badge */}
      {badgeText && (
        <Html center position={[x, y + 2.0, z]} zIndexRange={[15, 0]}>
          <div className="interact-badge">{badgeText}</div>
        </Html>
      )}
    </group>
  );
}

/* =========================================================================
   2022 — "Passing Out" (Drawing Competition Easel & Farewell Shirt)
   ========================================================================= */
export function FarewellEaselAndShirt({ s }) {
  const [paintCount, setPaintCount] = useState(0);
  const [badgeText, setBadgeText] = useState(null);

  const z = segZ(s, 0.52);
  const x = pathX(z) - 4.8;
  const y = elevAt(z);

  const paintTitles = [
    'Drawing Competition 🎨 First sketch!',
    'Vibrant watercolor splashes!',
    'Not an artist, but loved every minute of it!',
    'Masterpiece complete! 🌟',
  ];

  const handleEaselClick = (e) => {
    e.stopPropagation();
    sfx('rustle');
    setPaintCount((prev) => (prev + 1) % paintTitles.length);
    setBadgeText(paintTitles[paintCount]);
    setTimeout(() => setBadgeText(null), 3000);
  };

  const handleShirtClick = (e) => {
    e.stopPropagation();
    sfx('click');
    const signatures = [
      '✍️ Signed: "Never Forget St. Mary\'s! — Sarah"',
      '✍️ Signed: "Best Friends Forever! — Leo"',
      '✍️ Signed: "Arsh 2022 — Class of \'22 🎓"',
    ];
    setBadgeText(signatures[Math.floor(Math.random() * signatures.length)]);
    setTimeout(() => setBadgeText(null), 3200);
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
        {/* Canvas Board */}
        <mesh position={[0, 1.1, 0.12]} rotation={[-0.15, 0, 0]}>
          <boxGeometry args={[1.1, 0.85, 0.05]} />
          <meshStandardMaterial color={paintCount > 0 ? '#ffeedd' : '#ffffff'} roughness={0.4} />
        </mesh>
        {/* Paint splashes */}
        {paintCount > 0 && (
          <mesh position={[0, 1.1, 0.16]} rotation={[-0.15, 0, 0]}>
            <circleGeometry args={[0.28, 8]} />
            <meshBasicMaterial color={paintCount === 1 ? '#e8455a' : paintCount === 2 ? '#3b92ee' : '#eebb22'} />
          </mesh>
        )}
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
      </group>

      {/* Floating Feedback Badge */}
      {badgeText && (
        <Html center position={[x, y + 1.9, z]} zIndexRange={[15, 0]}>
          <div className="interact-badge">{badgeText}</div>
        </Html>
      )}
    </group>
  );
}

/* =========================================================================
   2023 — "RLS PU College" (Chess Fever Table & Clock)
   ========================================================================= */
export function ChessFeverTable({ s }) {
  const [moveStep, setMoveStep] = useState(0);
  const [badgeText, setBadgeText] = useState(null);
  const knightRef = useRef();

  const z = segZ(s, 0.50);
  const x = pathX(z) + 4.6;
  const y = elevAt(z);

  const moves = [
    { notation: '♞ 1. Nf3! — RLS Midnight Opening', xOff: 0.12, zOff: 0.18 },
    { notation: '♟ 2. e4! — Tactical Sicilian Defense', xOff: -0.15, zOff: 0.12 },
    { notation: '♛ 3. Qh5! — Queen\'s Gambit Attack', xOff: 0.22, zOff: -0.14 },
    { notation: '♚ 4. Checkmate! — Chess Fever Champion! 🏆', xOff: 0.05, zOff: -0.22 },
  ];

  const handleChessMove = (e) => {
    e.stopPropagation();
    sfx('thud');
    const nextStep = (moveStep + 1) % moves.length;
    setMoveStep(nextStep);
    setBadgeText(moves[moveStep].notation);
    setTimeout(() => setBadgeText(null), 3000);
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

      {/* Floating Chess Notation Badge */}
      {badgeText && (
        <Html center position={[x, y + 1.6, z]} zIndexRange={[15, 0]}>
          <div className="interact-badge">{badgeText}</div>
        </Html>
      )}
    </group>
  );
}
