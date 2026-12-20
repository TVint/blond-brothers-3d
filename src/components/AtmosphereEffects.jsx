import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';

/**
 * Generates soft radial bokeh bubble texture once.
 */
function createBubbleTexture() {
  const bCanvas = document.createElement('canvas');
  bCanvas.width = 64;
  bCanvas.height = 64;
  const bCtx = bCanvas.getContext('2d');
  const grad = bCtx.createRadialGradient(32, 32, 4, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255,255,255,0.65)');
  grad.addColorStop(0.55, 'rgba(255,255,255,0.22)');
  grad.addColorStop(0.82, 'rgba(255,255,255,0.45)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  bCtx.fillStyle = grad;
  bCtx.fillRect(0, 0, 64, 64);

  const bubbleTex = new THREE.CanvasTexture(bCanvas);
  bubbleTex.needsUpdate = true;
  return bubbleTex;
}

/**
 * Ambient rising bokeh bubbles in the background
 */
export default function AtmosphereEffects({
  active,
  accentColor = '#f5c542',
}) {
  const bubblesRef = useRef();
  const bubbleMatRef = useRef();

  const bubbleTex = useMemo(() => createBubbleTexture(), []);

  const COUNT = 85;
  const { positions, speeds, phases } = useMemo(() => {
    const pos = new Float32Array(COUNT * 3);
    const spd = new Float32Array(COUNT);
    const phs = new Float32Array(COUNT);

    for (let i = 0; i < COUNT; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 14;
      pos[i * 3 + 1] = (Math.random() - 0.5) * 7.5;
      pos[i * 3 + 2] = -2.5 - Math.random() * 5.5;
      spd[i] = 0.16 + Math.random() * 0.34;
      phs[i] = Math.random() * Math.PI * 2;
    }
    return { positions: pos, speeds: spd, phases: phs };
  }, []);

  const targetColor = useMemo(() => new THREE.Color(accentColor), [accentColor]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;

    if (bubblesRef.current) {
      const attr = bubblesRef.current.geometry.attributes.position;
      for (let i = 0; i < COUNT; i++) {
        let y = attr.getY(i) + speeds[i] * dt;
        const x = attr.getX(i) + Math.sin(t * 0.7 + phases[i]) * 0.0025;
        if (y > 4.2) y = -3.4;
        attr.setXY(i, x, y);
      }
      attr.needsUpdate = true;
    }

    if (bubbleMatRef.current) {
      bubbleMatRef.current.color.lerp(targetColor, dt * 2.5);
      const targetOpacity = active ? 0.55 : 0.16;
      bubbleMatRef.current.opacity = THREE.MathUtils.lerp(
        bubbleMatRef.current.opacity,
        targetOpacity,
        dt * 3.0
      );
    }
  });

  return (
    <points ref={bubblesRef}>
      <bufferGeometry>
        <bufferAttribute
          attach="attributes-position"
          count={COUNT}
          array={positions}
          itemSize={3}
        />
      </bufferGeometry>
      <pointsMaterial
        ref={bubbleMatRef}
        map={bubbleTex}
        color={accentColor}
        size={0.28}
        sizeAttenuation
        transparent
        opacity={0.16}
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
}
