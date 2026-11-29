import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { scroll, shared } from '../store';
import { cloudAtlas } from '../lib/textures';

/**
 * Instanced, camera-facing anime clouds. One draw call per field.
 * `items` = [{ pos:[x,y,z], scale, alpha }]
 */
export function CloudField({ items, from, to, soft = 1 }) {
  const mesh = useRef();
  const geometry = useMemo(() => {
    const base = new THREE.PlaneGeometry(1, 1);
    const g = new THREE.InstancedBufferGeometry();
    g.index = base.index;
    g.setAttribute('position', base.attributes.position);
    g.setAttribute('uv', base.attributes.uv);
    const n = items.length;
    const off = new Float32Array(n * 3);
    const sc = new Float32Array(n);
    const al = new Float32Array(n);
    const va = new Float32Array(n);
    const fl = new Float32Array(n);
    items.forEach((it, i) => {
      off.set(it.pos, i * 3);
      sc[i] = it.scale;
      al[i] = it.alpha ?? 1;
      va[i] = Math.floor(Math.random() * 4);
      fl[i] = Math.random() > 0.5 ? 1 : -1;
    });
    g.setAttribute('aOffset', new THREE.InstancedBufferAttribute(off, 3));
    g.setAttribute('aScale', new THREE.InstancedBufferAttribute(sc, 1));
    g.setAttribute('aAlpha', new THREE.InstancedBufferAttribute(al, 1));
    g.setAttribute('aVariant', new THREE.InstancedBufferAttribute(va, 1));
    g.setAttribute('aFlip', new THREE.InstancedBufferAttribute(fl, 1));
    g.instanceCount = n;
    return g;
  }, [items]);

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
          uMap: { value: cloudAtlas() },
          uLit: shared.cloudLit,
          uShade: shared.cloudShade,
          uTime: shared.uTime,
          uOpacity: { value: 1 },
          uSoft: { value: soft },
        },
        vertexShader: /* glsl */ `
          attribute vec3 aOffset;
          attribute float aScale, aAlpha, aVariant, aFlip;
          uniform float uTime;
          varying vec2 vUv;
          varying vec2 vLocal;
          varying float vAlpha;
          #include <fog_pars_vertex>
          void main(){
            vec2 uv0 = vec2(aFlip > 0.0 ? uv.x : 1.0 - uv.x, uv.y);
            vUv = uv0 * 0.5 + vec2(mod(aVariant, 2.0) * 0.5, floor(aVariant / 2.0) * 0.5);
            vAlpha = aAlpha;
            vLocal = uv;
            vec3 o = aOffset;
            o.x += sin(uTime * 0.03 + aOffset.z * 0.05) * 3.0;
            vec4 mvPosition = modelViewMatrix * vec4(o, 1.0);
            // a cloud you're about to fly into dissolves, instead of filling the
            // screen as a giant flat card with a hard edge
            vAlpha *= smoothstep(aScale * 0.45, aScale * 1.1, -mvPosition.z);
            mvPosition.xy += position.xy * vec2(aScale, aScale * 0.5);
            gl_Position = projectionMatrix * mvPosition;
            #include <fog_vertex>
          }
        `,
        fragmentShader: /* glsl */ `
          uniform sampler2D uMap;
          uniform vec3 uLit, uShade;
          uniform float uOpacity;
          uniform float uSoft;
          varying vec2 vUv;
          varying vec2 vLocal;
          varying float vAlpha;
          #include <fog_pars_fragment>
          void main(){
            vec4 t = texture2D(uMap, vUv);
            if (t.a < 0.01) discard;
            float lit = mix(smoothstep(0.3, 0.7, t.r), smoothstep(-0.2, 1.1, t.r), uSoft);
            vec3 col = mix(uShade, uLit, lit);
            float a = mix(t.a, smoothstep(0.0, 0.9, t.a) * 0.85, uSoft);
            // feather every side of the card so no straight edge ever shows
            float edge = smoothstep(0.0, 0.16, vLocal.y) * smoothstep(1.0, 0.84, vLocal.y) * smoothstep(0.0, 0.1, vLocal.x) * smoothstep(1.0, 0.9, vLocal.x);
            gl_FragColor = vec4(col, a * vAlpha * uOpacity * edge);
            #include <fog_fragment>
          }
        `,
        transparent: true,
        depthWrite: false,
        fog: true,
      }),
    []
  );

  useFrame(() => {
    const p = scroll.current;
    mesh.current.visible = p >= from && p <= to;
  });

  return <mesh ref={mesh} geometry={geometry} material={material} frustumCulled={false} />;
}

/** Helper: scatter clouds. */
export function scatter(n, fn) {
  return Array.from({ length: n }, (_, i) => fn(i));
}
