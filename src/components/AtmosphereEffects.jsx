import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';

/**
 * Generates soft radial bokeh bubble texture & soft cold-mist cloud texture once.
 */
function createParticleTextures() {
  // 1. Bokeh bubble texture (luminous ring + soft core)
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

  // 2. Cold vapor mist puff texture
  const mCanvas = document.createElement('canvas');
  mCanvas.width = 128;
  mCanvas.height = 128;
  const mCtx = mCanvas.getContext('2d');
  const mGrad = mCtx.createRadialGradient(64, 64, 6, 64, 64, 60);
  mGrad.addColorStop(0, 'rgba(230,242,255,0.42)');
  mGrad.addColorStop(0.45, 'rgba(215,232,255,0.16)');
  mGrad.addColorStop(1, 'rgba(200,220,255,0)');
  mCtx.fillStyle = mGrad;
  mCtx.fillRect(0, 0, 128, 128);

  const mistTex = new THREE.CanvasTexture(mCanvas);
  mistTex.needsUpdate = true;

  return { bubbleTex, mistTex };
}

/**
 * Ambient rising bokeh bubbles + chilled mist veil around the active bottle base
 */
export default function AtmosphereEffects({
  active,
  accentColor = '#f5c542',
  mistAnchor = [-1.65, -1.52, 4.4],
}) {
  const bubblesRef = useRef();
  const mistGroupRef = useRef();
  const bubbleMatRef = useRef();
  const mistMatsRef = useRef([]);

  const { bubbleTex, mistTex } = useMemo(() => createParticleTextures(), []);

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

  const mistLayers = useMemo(
    () => [
      { offset: [-0.45, 0.08, 0.25], scale: 2.3, speed: 0.35, phase: 0.0 },
      { offset: [0.35, 0.14, 0.15], scale: 2.6, speed: 0.28, phase: 1.8 },
      { offset: [0.0, 0.04, 0.42], scale: 2.1, speed: 0.42, phase: 3.4 },
      { offset: [-0.15, 0.22, -0.1], scale: 2.9, speed: 0.24, phase: 4.9 },
    ],
    []
  );

  const targetColor = useMemo(() => new THREE.Color(accentColor), [accentColor]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;

    // 1. Rising bokeh bubbles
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

    // 2. Soft cold mist at bottle base (only visible when a bottle is focused)
    if (mistGroupRef.current) {
      mistGroupRef.current.children.forEach((child, idx) => {
        const layer = mistLayers[idx];
        const driftX = Math.sin(t * layer.speed + layer.phase) * 0.28;
        const driftY = Math.cos(t * layer.speed * 0.8 + layer.phase) * 0.06;
        child.position.set(
          layer.offset[0] + driftX,
          layer.offset[1] + driftY,
          layer.offset[2]
        );
        const pulse = 1 + Math.sin(t * 0.65 + layer.phase) * 0.08;
        child.scale.set(layer.scale * pulse, layer.scale * 0.55 * pulse, 1);

        const mat = mistMatsRef.current[idx];
        if (mat) {
          const targetOp = active ? 0.28 : 0.0;
          mat.opacity = THREE.MathUtils.lerp(mat.opacity, targetOp, dt * 2.8);
        }
      });
    }
  });

  return (
    <group>
      {/* Rising ambient bokeh bubbles */}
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

      {/* Cold vapor mist veil at the base of the focused bottle */}
      <group ref={mistGroupRef} position={mistAnchor}>
        {mistLayers.map((layer, idx) => (
          <sprite key={idx} position={layer.offset}>
            <spriteMaterial
              ref={(el) => {
                mistMatsRef.current[idx] = el;
              }}
              map={mistTex}
              color="#dceeff"
              transparent
              opacity={0}
              depthWrite={false}
              blending={THREE.NormalBlending}
            />
          </sprite>
        ))}
      </group>
    </group>
  );
}
