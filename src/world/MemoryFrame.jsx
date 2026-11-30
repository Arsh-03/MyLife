import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { scroll } from '../store';
import { drawMemoryCard, glowTexture } from '../lib/textures';
import { hashString } from '../lib/math';
import { FRAMES, sealedOut } from './layout';
import { isMobile, PRINT_SCALE } from '../lib/device';

/*
  Twelve photographs a year means 250+ prints along the road. Each print only
  draws its texture when you get close (and gives the memory back once you
  are far past), so the GPU holds a dozen or two at a time, not all of them.
*/
const queue = [];
const PER_FRAME = 1;
// the shader a finished print uses, compiled ahead of time with everything else
const warmTex = new THREE.DataTexture(new Uint8Array([236, 228, 211, 255]), 1, 1);
warmTex.needsUpdate = true;

const backPrint = new THREE.MeshBasicMaterial({ color: '#ddd3bf', side: THREE.DoubleSide, toneMapped: false });

const SHOW_AHEAD = 170; // drawn this far down the road
const SHOW_BEHIND = 26;
const LOAD_AHEAD = 280; // texture prepared a little before that
const LOAD_BEHIND = 70;

/** The printed side of one photograph; exists only while the frame is near. */
function Print({ frame }) {
  const { canvas, texture } = useMemo(() => {
    const c = document.createElement('canvas');
    // full size from the start (the GPU texture is allocated once, at this size);
    // plain paper until its turn to be painted
    c.width = Math.round(512 * PRINT_SCALE);
    c.height = Math.round(640 * PRINT_SCALE);
    const g = c.getContext('2d');
    g.fillStyle = '#ece4d3';
    g.fillRect(0, 0, c.width, c.height);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 16;
    return { canvas: c, texture: t };
  }, []);

  useEffect(() => {
    let alive = true;
    let img = null;
    const draw = () => {
      if (!alive) return;
      drawMemoryCard(canvas, frame, frame.palette, img, PRINT_SCALE);
      texture.needsUpdate = true;
    };
    // painting a print takes a few milliseconds: take turns, a couple per frame
    queue.push(() => {
      if (!alive) return false; // this print was passed by already: costs nothing
      draw();
      return true;
    });
    if (frame.src) {
      const im = new Image();
      im.crossOrigin = 'anonymous';
      im.decoding = 'async';
      im.onload = () => {
        img = im;
        draw();
      };
      im.src = frame.src;
    }
    return () => {
      alive = false;
      texture.dispose();
      canvas.width = canvas.height = 0;
    };
  }, [frame, canvas, texture]);

  return <meshBasicMaterial attach="material" map={texture} toneMapped={false} side={THREE.DoubleSide} />;
}

/** A floating polaroid in the world. Hover tilts it toward you; click opens it. */
function MemoryFrame({ frame, onOpen }) {
  const root = useRef();
  const inner = useRef();
  const hovered = useRef(false);
  const [loaded, setLoaded] = useState(false);
  const loadedRef = useRef(false);
  const seed = useMemo(() => (hashString(frame.id) % 1000) / 160, [frame.id]);
  const rotY = -frame.side * 0.42;
  const tilt = ((seed % 1) - 0.5) * 0.12;
  const fz = frame.pos[2];

  useFrame((state, delta) => {
    const p = scroll.current;
    const cz = state.camera.position.z;
    const journey = p > 0.29 && p < 0.86;
    // distance down the road (positive = still ahead of us)
    const ahead = cz - fz;
    const want = journey && ahead < LOAD_AHEAD && ahead > -LOAD_BEHIND;
    if (want !== loadedRef.current) {
      loadedRef.current = want;
      setLoaded(want);
    }
    root.current.visible = journey && ahead < SHOW_AHEAD && ahead > -SHOW_BEHIND && !sealedOut(p, frame.chapter - 1);
    if (!root.current.visible) return;
    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;
    const h = hovered.current ? 1 : 0;
    const g = inner.current;
    g.position.y = Math.sin(t * 0.8 + seed) * 0.12 + h * 0.15;
    g.scale.setScalar(THREE.MathUtils.damp(g.scale.x, 1 + h * 0.1, 6, dt));
    g.rotation.y = THREE.MathUtils.damp(g.rotation.y, h ? -rotY * 0.85 : Math.sin(t * 0.5 + seed) * 0.06, 5, dt);
    g.rotation.z = THREE.MathUtils.damp(g.rotation.z, h ? 0 : tilt + Math.sin(t * 0.6 + seed) * 0.02, 5, dt);
  });

  return (
    <group ref={root} position={frame.pos} rotation={[0, rotY, 0]} scale={1.3} visible={false}>
      <group ref={inner}>
        <mesh
          castShadow
          onPointerOver={(e) => {
            e.stopPropagation();
            hovered.current = true;
            document.body.style.cursor = 'pointer';
          }}
          onPointerOut={() => {
            hovered.current = false;
            document.body.style.cursor = '';
          }}
          onClick={(e) => {
            e.stopPropagation();
            onOpen?.(frame);
          }}
        >
          <planeGeometry args={[2.4, 3]} />
          {loaded ? <Print frame={frame} /> : <meshBasicMaterial attach="material" color="#ece4d3" side={THREE.DoubleSide} />}
        </mesh>
        {/* more than one photo this month: the other prints peek out from behind */}
        {frame.images.length > 1 &&
          [1, 2].slice(0, frame.images.length - 1).map((k) => (
            <mesh key={k} position={[k * 0.09, -k * 0.06, -k * 0.035]} rotation={[0, 0, (k === 1 ? -1 : 1) * 0.07 * k]} material={backPrint}>
              <planeGeometry args={[2.4, 3]} />
            </mesh>
          ))}
      </group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -(frame.pos[1] - frame.ground - 0.02) / 1.3, 0]}>
        <planeGeometry args={[3.2, 1.6]} />
        <meshBasicMaterial map={glowTexture()} color="#000000" transparent opacity={0.28} depthWrite={false} />
      </mesh>
    </group>
  );
}

export function Memories({ onOpen }) {
  useFrame(() => {
    let painted = 0;
    while (painted < PER_FRAME && queue.length) if (queue.shift()()) painted++;
  });
  return (
    <>
      {FRAMES.map((f) => (
        <MemoryFrame key={f.id} frame={f} onOpen={onOpen} />
      ))}
      <mesh visible={false} position={[0, -500, 0]}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial map={warmTex} toneMapped={false} side={THREE.DoubleSide} />
      </mesh>
    </>
  );
}
