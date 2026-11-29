import React, { forwardRef, useImperativeHandle, useMemo, useRef } from 'react';
import { createPortal, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';

/*
  A point light that never changes the scene's light count.

  three.js builds every lit shader for an exact number of lights. A light
  inside a group that hides and shows (the womb, the soul, the 2020 room, the
  heart) changes that number, and every lit material in the world then
  recompiles at once: a freeze of a second or more. This light lives at the
  scene root and is always "on"; when the place it belongs to is hidden it just
  goes dark. Use it like <pointLight />; `ref.current.intensity` still works.
*/
export const StableLight = forwardRef(function StableLight({ position = [0, 0, 0], color = '#ffffff', intensity = 1, distance = 0, decay = 2 }, ref) {
  const scene = useThree((s) => s.scene);
  const anchor = useRef();
  const light = useMemo(() => new THREE.PointLight(color, 0, distance, decay), []); // eslint-disable-line react-hooks/exhaustive-deps
  const want = useRef({ intensity });
  want.current.intensity = intensity;
  // the owner sets .intensity as usual; we only apply it while the owner is visible
  useImperativeHandle(ref, () => want.current, []);
  const tmp = useMemo(() => new THREE.Vector3(), []);

  useFrame(() => {
    let o = anchor.current;
    let shown = !!o;
    while (o) {
      if (!o.visible) {
        shown = false;
        break;
      }
      o = o.parent;
    }
    light.color.set(color);
    light.distance = distance;
    light.decay = decay;
    light.intensity = shown ? want.current.intensity : 0;
    if (shown) light.position.copy(anchor.current.getWorldPosition(tmp));
  });

  return (
    <>
      <object3D ref={anchor} position={position} />
      {createPortal(<primitive object={light} />, scene)}
    </>
  );
});
