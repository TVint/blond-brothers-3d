import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { ContactShadows, Environment, Lightformer } from '@react-three/drei';
import gsap from 'gsap';
import BeerBottle from './BeerBottle';
import AtmosphereEffects from './AtmosphereEffects';
import { BEERS, NEUTRAL_THEME } from '../data/beers';
import { soundEngine } from '../utils/soundEngine';

const MAX_INSPECT_ANGLE = Math.PI / 4; // Strict +/- 45 deg lock (never reveals back)

/**
 * Volumetric single-beam spotlight cone above the focused/selected bottle
 */
function SpotlightBeam({ targetPos, color = '#fff6dc', active = false }) {
  const meshRef = useRef();
  const matRef = useRef();

  const uniforms = useMemo(
    () => ({
      uColor: { value: new THREE.Color(color) },
      uOpacity: { value: 0.08 },
    }),
    []
  );

  useEffect(() => {
    if (!matRef.current) return;
    const nextCol = new THREE.Color(color);
    gsap.to(matRef.current.uniforms.uColor.value, {
      r: nextCol.r,
      g: nextCol.g,
      b: nextCol.b,
      duration: 1.0,
      ease: 'power2.inOut',
    });
    gsap.to(matRef.current.uniforms.uOpacity, {
      value: active ? 0.22 : 0.12,
      duration: 0.9,
      ease: 'power2.out',
    });
  }, [color, active]);

  useEffect(() => {
    if (!meshRef.current) return;
    gsap.to(meshRef.current.position, {
      x: targetPos[0],
      y: targetPos[1] + 2.35,
      z: targetPos[2],
      duration: 1.0,
      ease: 'power3.inOut',
    });
  }, [targetPos]);

  return (
    <mesh ref={meshRef} position={[targetPos[0], targetPos[1] + 2.35, targetPos[2]]}>
      <cylinderGeometry args={[0.24, 1.85, 6.4, 36, 1, true]} />
      <shaderMaterial
        ref={matRef}
        transparent
        depthWrite={false}
        side={THREE.DoubleSide}
        blending={THREE.AdditiveBlending}
        uniforms={uniforms}
        vertexShader={`
          varying vec2 vUv;
          varying vec3 vNormal;
          varying vec3 vViewPos;
          void main() {
            vUv = uv;
            vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
            vNormal = normalize(normalMatrix * normal);
            vViewPos = -mvPosition.xyz;
            gl_Position = projectionMatrix * mvPosition;
          }
        `}
        fragmentShader={`
          uniform vec3 uColor;
          uniform float uOpacity;
          varying vec2 vUv;
          varying vec3 vNormal;
          varying vec3 vViewPos;
          void main() {
            vec3 viewDir = normalize(vViewPos);
            float fresnel = pow(abs(dot(vNormal, viewDir)), 1.65);
            float verticalFade = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.72, vUv.y);
            float alpha = fresnel * verticalFade * uOpacity;
            gl_FragColor = vec4(uColor, alpha);
          }
        `}
      />
    </mesh>
  );
}

/**
 * Individual animated slot inside the 3D carousel.
 * Handles GSAP transitions between ring layout and hero inspection layout.
 */
function CarouselBottleSlot({
  beer,
  index,
  total,
  ringRadius,
  tableSurfaceY,
  carouselAngleRef,
  selectedId,
  heroId,
  inspectRotYRef,
  isMobile,
  onSelect,
  onFocusIndex,
  isDraggingRef,
}) {
  const groupRef = useRef();
  const [hovered, setHovered] = useState(false);

  const isSelected = selectedId === beer.id;
  const hasSelection = selectedId !== null;
  const isHero = !hasSelection && heroId === beer.id;

  // Animated state driven by GSAP (0 = in carousel, 1 = selected/receded)
  const baseScale = isMobile ? 0.44 : 0.48;
  const animState = useRef({
    blend: 0, // 0 = carousel ring, 1 = focused position
    recede: 0, // 0 = normal, 1 = pushed back & faded out
    opacity: 1,
    scale: baseScale,
  });

  // Update cursor when hovering clickable bottles
  useEffect(() => {
    if (hovered && !hasSelection) {
      document.body.style.cursor = 'pointer';
    } else if (isSelected) {
      document.body.style.cursor = 'grab';
    } else {
      document.body.style.cursor = 'auto';
    }
    return () => {
      document.body.style.cursor = 'auto';
    };
  }, [hovered, hasSelection, isSelected]);

  // GSAP transition whenever selection state changes
  useEffect(() => {
    gsap.killTweensOf(animState.current);

    if (isSelected) {
      gsap.to(animState.current, {
        blend: 1,
        recede: 0,
        opacity: 1,
        scale: isMobile ? 0.46 : 0.54,
        duration: 1.05,
        ease: 'power3.inOut',
      });
    } else if (hasSelection) {
      gsap.to(animState.current, {
        blend: 0,
        recede: 1,
        opacity: 0.0,
        scale: baseScale * 0.75,
        duration: 0.75,
        ease: 'power3.out',
      });
    } else {
      gsap.to(animState.current, {
        blend: 0,
        recede: 0,
        opacity: 1,
        scale: baseScale,
        duration: 0.9,
        ease: 'power3.inOut',
      });
    }
  }, [isSelected, hasSelection, isMobile, baseScale]);

  const baseAngle = (index / total) * Math.PI * 2;

  useFrame((state) => {
    if (!groupRef.current) return;

    const a = baseAngle + carouselAngleRef.current;
    const { blend, recede, scale } = animState.current;

    // Carousel ring coordinates (bottle at a = 0 is dead-front closest to camera on +Z)
    const r = ringRadius + recede * 4.5;
    const ringX = Math.sin(a) * r;
    const ringZ = Math.cos(a) * r;
    const frontFactor = (Math.cos(a) + 1) * 0.5; // 1 at front, 0 at back

    // Subtle scale emphasis for the front bottle in carousel
    const heroScaleBoost = !hasSelection ? 1 + Math.pow(frontFactor, 5) * 0.04 : 1;
    const hoverScale = hovered && !hasSelection ? 1.02 : 1;
    const finalScale = scale * heroScaleBoost * hoverScale;
    groupRef.current.scale.setScalar(finalScale);

    // Keep bottle base resting flush on tableSurfaceY so smaller bottles never float or sink
    const hoverLift = hovered && !hasSelection ? 0.04 : 0;
    const ringY = tableSurfaceY + 1.62 * finalScale + hoverLift - recede * 1.1;

    // Target hero inspection coordinates (flush on tabletop on desktop, symmetrically framed in upper half on mobile)
    const targetX = isMobile ? 0.0 : -1.4;
    const targetY = isMobile ? 0.68 : tableSurfaceY + 1.62 * finalScale;
    const targetZ = isMobile ? 3.2 : 4.1;

    // Smooth blend between carousel ring and inspection hero spot
    const finalX = THREE.MathUtils.lerp(ringX, targetX, blend);
    const finalY = THREE.MathUtils.lerp(ringY, targetY, blend);
    const finalZ = THREE.MathUtils.lerp(ringZ, targetZ, blend);

    // Gentle idle breathing when selected
    const breathe = isSelected ? Math.sin(state.clock.elapsedTime * 1.5) * 0.02 : 0;
    groupRef.current.position.set(finalX, finalY + breathe, finalZ);

    // Rotation:
    // Smooth continuous outward turn (zero discontinuity at back of table)
    const ringRotY = Math.sin(a) * 0.35;
    if (blend > 0.01) {
      groupRef.current.rotation.y = THREE.MathUtils.lerp(
        ringRotY,
        inspectRotYRef.current,
        blend
      );
    } else {
      groupRef.current.rotation.y = ringRotY;
    }

    // Hide completely faded bottles for zero overdraw
    groupRef.current.visible = animState.current.opacity > 0.02;
  });

  return (
    <group ref={groupRef}>
      <BeerBottle
        beer={beer}
        isHero={isHero}
        isSelected={isSelected}
        opacity={hasSelection && !isSelected ? 0.15 : 1}
        onClick={(e) => {
          e.stopPropagation();
          if (isDraggingRef.current) return;
          if (!hasSelection) {
            if (isHero) {
              onSelect(beer);
            } else {
              onFocusIndex(index);
            }
          }
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
        }}
        onPointerOut={(e) => {
          e.stopPropagation();
          setHovered(false);
        }}
      />
    </group>
  );
}

/**
 * Main 3D Studio Scene: Chameleon BG + Fog + Lights + Carousel + Inspection Physics
 */
export default function BeerCarouselScene({
  selectedBeer,
  onSelectBeer,
  onHeroChange,
  carouselControlRef,
}) {
  const { scene, camera, gl, size } = useThree();
  const isMobile = size.width < 768;

  const rimLeftRef = useRef();
  const rimRightRef = useRef();
  const spotKeyRef = useRef();
  const frontSpotRef = useRef();
  const spotTarget = useMemo(() => new THREE.Object3D(), []);
  const labelSpotTarget = useMemo(() => new THREE.Object3D(), []);

  // Carousel physics refs (slot-snapped one-by-one smooth gliding)
  const SLOT_ANGLE = (Math.PI * 2) / BEERS.length;
  const carouselAngleRef = useRef(0);
  const targetCarouselAngleRef = useRef(0);
  const dragBaseAngleRef = useRef(0);
  const dragStartSlotRef = useRef(0);
  const pointerDownRef = useRef(false);
  const pointerStartXRef = useRef(0);
  const lastPointerXRef = useRef(0);
  const lastPointerTimeRef = useRef(0);
  const swipeVelocityXRef = useRef(0);
  const dragDistanceRef = useRef(0);
  const isDraggingRef = useRef(false);
  const lastInteractionTimeRef = useRef(performance.now());
  const lastIdleStepTimeRef = useRef(performance.now());
  const wheelAccumRef = useRef(0);
  const wheelLockUntilRef = useRef(0);

  // Selected bottle inspection rotation (strictly clamped to [-PI/4, +PI/4] with elastic damping)
  const inspectRotYRef = useRef(0);
  const inspectTargetRotYRef = useRef(0);
  const inspectVelRef = useRef(0);

  // Hero bottle tracking (front-most bottle in carousel)
  const [heroId, setHeroId] = useState(BEERS[0].id);
  const lastHeroIdRef = useRef(BEERS[0].id);

  const ringRadius = isMobile ? 3.25 : 4.0;
  const tableSurfaceY = isMobile ? -0.68 : -0.96;

  // Responsive camera framing — equalizes top gap (header-to-cap) and bottom gap (base-to-bottom-HUD) while looking subtly upward at the label
  useEffect(() => {
    const targetCamPos = isMobile ? [0, -0.44, 11.6] : [0, -0.62, 10.6];
    gsap.to(camera.position, {
      x: targetCamPos[0],
      y: targetCamPos[1],
      z: targetCamPos[2],
      duration: 0.8,
      ease: 'power2.out',
      onUpdate: () => camera.lookAt(0, isMobile ? -0.18 : -0.07, 0),
    });
  }, [isMobile, camera]);

  // Helper: step exactly +1 or -1 bottle slot cleanly
  const stepCarouselBy = useMemo(
    () => (slotDelta) => {
      const currentSlot = Math.round(targetCarouselAngleRef.current / SLOT_ANGLE);
      targetCarouselAngleRef.current = (currentSlot + slotDelta) * SLOT_ANGLE;
      const now = performance.now();
      lastInteractionTimeRef.current = now;
      lastIdleStepTimeRef.current = now;
    },
    [SLOT_ANGLE]
  );

  // Helper: glide along shortest arc along the table to a specific beer index
  const focusCarouselIndex = useMemo(
    () => (idx) => {
      const TWO_PI = Math.PI * 2;
      const desired = -(idx / BEERS.length) * TWO_PI;
      const rawDiff = desired - targetCarouselAngleRef.current;
      const shortestDiff = ((((rawDiff % TWO_PI) + TWO_PI + Math.PI) % TWO_PI) - Math.PI);
      const targetSlot = Math.round((targetCarouselAngleRef.current + shortestDiff) / SLOT_ANGLE);
      targetCarouselAngleRef.current = targetSlot * SLOT_ANGLE;
      const now = performance.now();
      lastInteractionTimeRef.current = now;
      lastIdleStepTimeRef.current = now;
    },
    [SLOT_ANGLE]
  );

  // Expose step-next / step-prev helpers to parent UI buttons
  useEffect(() => {
    if (!carouselControlRef) return;
    carouselControlRef.current = {
      step: (dir) => {
        if (selectedBeer) return;
        // dir = +1 (prev / left arrow), dir = -1 (next / right arrow)
        stepCarouselBy(dir > 0 ? 1 : -1);
      },
      focusBeerIndex: (idx) => {
        if (selectedBeer) return;
        focusCarouselIndex(idx);
      },
    };
  }, [carouselControlRef, selectedBeer, stepCarouselBy, focusCarouselIndex]);

  // Reset inspection rotation & align table slot smoothly when selecting a bottle
  useEffect(() => {
    if (selectedBeer) {
      inspectTargetRotYRef.current = 0;
      inspectRotYRef.current = 0;
      inspectVelRef.current = 0;
      const idx = BEERS.findIndex((b) => b.id === selectedBeer.id);
      if (idx !== -1) {
        focusCarouselIndex(idx);
      }
    } else {
      const now = performance.now();
      lastInteractionTimeRef.current = now;
      lastIdleStepTimeRef.current = now;
    }
  }, [selectedBeer, focusCarouselIndex]);

  // Spotlight target & position tracking (illuminates only the focused/selected bottle)
  const heroSpotTarget = useMemo(() => {
    if (selectedBeer) {
      return isMobile ? [0.0, -0.05, 3.2] : [-1.4, tableSurfaceY, 4.1];
    }
    return [0.0, tableSurfaceY, ringRadius];
  }, [selectedBeer, isMobile, ringRadius, tableSurfaceY]);

  useEffect(() => {
    scene.add(spotTarget);
    scene.add(labelSpotTarget);
    if (spotKeyRef.current) {
      spotKeyRef.current.target = spotTarget;
    }
    if (frontSpotRef.current) {
      frontSpotRef.current.target = labelSpotTarget;
    }
    return () => {
      scene.remove(spotTarget);
      scene.remove(labelSpotTarget);
    };
  }, [scene, spotTarget, labelSpotTarget]);

  useEffect(() => {
    gsap.to(spotTarget.position, {
      x: heroSpotTarget[0],
      y: heroSpotTarget[1],
      z: heroSpotTarget[2],
      duration: 1.0,
      ease: 'power3.inOut',
    });
    gsap.to(labelSpotTarget.position, {
      x: heroSpotTarget[0],
      y: heroSpotTarget[1] + 0.65,
      z: heroSpotTarget[2],
      duration: 1.0,
      ease: 'power3.inOut',
    });
    if (spotKeyRef.current) {
      gsap.to(spotKeyRef.current.position, {
        x: heroSpotTarget[0] + (selectedBeer ? 0.25 : 0.0),
        y: 5.2,
        z: heroSpotTarget[2] + 1.75,
        duration: 1.0,
        ease: 'power3.inOut',
      });
    }
    if (frontSpotRef.current) {
      gsap.to(frontSpotRef.current.position, {
        x: heroSpotTarget[0] + (selectedBeer ? 0.35 : 0.0),
        y: isMobile ? 0.85 : 0.75,
        z: heroSpotTarget[2] + 3.2,
        duration: 1.0,
        ease: 'power3.inOut',
      });
    }
  }, [heroSpotTarget, spotTarget, labelSpotTarget, selectedBeer]);

  // Chameleon Background, FogExp2 & Rim Lights Color Morphing (GSAP)
  const bgColorRef = useRef(new THREE.Color(NEUTRAL_THEME.bg));
  const fogColorRef = useRef(new THREE.Color(NEUTRAL_THEME.fog));

  useEffect(() => {
    scene.background = bgColorRef.current;
    scene.fog = new THREE.FogExp2(fogColorRef.current.getHex(), 0.042);
  }, [scene]);

  useEffect(() => {
    const targetBg = new THREE.Color(selectedBeer ? selectedBeer.palette.primary : NEUTRAL_THEME.bg);
    const targetFog = new THREE.Color(selectedBeer ? selectedBeer.palette.fog : NEUTRAL_THEME.fog);
    const targetRimL = new THREE.Color(selectedBeer ? selectedBeer.palette.rimLeft : NEUTRAL_THEME.rimLeft);
    const targetRimR = new THREE.Color(selectedBeer ? selectedBeer.palette.rimRight : NEUTRAL_THEME.rimRight);

    gsap.to(bgColorRef.current, {
      r: targetBg.r,
      g: targetBg.g,
      b: targetBg.b,
      duration: 1.1,
      ease: 'power2.inOut',
      onUpdate: () => {
        scene.background = bgColorRef.current;
      },
    });

    gsap.to(fogColorRef.current, {
      r: targetFog.r,
      g: targetFog.g,
      b: targetFog.b,
      duration: 1.1,
      ease: 'power2.inOut',
      onUpdate: () => {
        if (scene.fog) scene.fog.color.copy(fogColorRef.current);
      },
    });

    if (rimLeftRef.current) {
      gsap.to(rimLeftRef.current.color, {
        r: targetRimL.r,
        g: targetRimL.g,
        b: targetRimL.b,
        duration: 1.0,
        ease: 'power2.inOut',
      });
    }
    if (rimRightRef.current) {
      gsap.to(rimRightRef.current.color, {
        r: targetRimR.r,
        g: targetRimR.g,
        b: targetRimR.b,
        duration: 1.0,
        ease: 'power2.inOut',
      });
    }
  }, [selectedBeer, scene]);

  // Pointer & Wheel event handlers on the WebGL canvas
  useEffect(() => {
    const dom = gl.domElement;

    const onWheel = (e) => {
      if (selectedBeer) return;
      e.preventDefault();
      const now = performance.now();
      lastInteractionTimeRef.current = now;
      lastIdleStepTimeRef.current = now;

      // Cooldown prevents inertial trackpad bursts from skipping multiple bottles
      if (now < wheelLockUntilRef.current) return;

      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      wheelAccumRef.current += delta;

      if (Math.abs(wheelAccumRef.current) >= 36) {
        const dir = wheelAccumRef.current > 0 ? -1 : 1;
        stepCarouselBy(dir);
        wheelAccumRef.current = 0;
        wheelLockUntilRef.current = now + 340;
      }
    };

    const onPointerDown = (e) => {
      const now = performance.now();
      pointerDownRef.current = true;
      pointerStartXRef.current = e.clientX;
      lastPointerXRef.current = e.clientX;
      lastPointerTimeRef.current = now;
      swipeVelocityXRef.current = 0;
      dragDistanceRef.current = 0;
      isDraggingRef.current = false;
      lastInteractionTimeRef.current = now;
      lastIdleStepTimeRef.current = now;

      if (!selectedBeer) {
        dragStartSlotRef.current = Math.round(targetCarouselAngleRef.current / SLOT_ANGLE);
        dragBaseAngleRef.current = dragStartSlotRef.current * SLOT_ANGLE;
      } else {
        dom.style.cursor = 'grabbing';
      }
    };

    const onPointerMove = (e) => {
      if (!pointerDownRef.current) return;
      const now = performance.now();
      const dx = e.clientX - lastPointerXRef.current;
      const dtMs = Math.max(8, now - lastPointerTimeRef.current);
      swipeVelocityXRef.current = dx / dtMs;
      lastPointerXRef.current = e.clientX;
      lastPointerTimeRef.current = now;
      dragDistanceRef.current += Math.abs(dx);

      if (dragDistanceRef.current > 6) {
        isDraggingRef.current = true;
      }

      lastInteractionTimeRef.current = now;
      lastIdleStepTimeRef.current = now;

      if (selectedBeer) {
        // Rubber-band resistance approaching +/- 45 deg; never reveals back!
        const nextRaw = inspectTargetRotYRef.current + dx * 0.0068;
        if (Math.abs(nextRaw) <= MAX_INSPECT_ANGLE * 0.85) {
          inspectTargetRotYRef.current = nextRaw;
        } else {
          const sign = Math.sign(nextRaw);
          const excess = Math.abs(nextRaw) - MAX_INSPECT_ANGLE * 0.85;
          const damped = MAX_INSPECT_ANGLE * 0.85 + Math.tanh(excess * 4.5) * (MAX_INSPECT_ANGLE * 0.15);
          inspectTargetRotYRef.current = sign * Math.min(MAX_INSPECT_ANGLE, damped);
        }
      } else {
        // 1:1 controlled drag preview clamped to +/- 1 bottle slot so it never whips across
        const totalDx = e.clientX - pointerStartXRef.current;
        const previewDelta = THREE.MathUtils.clamp(
          totalDx * 0.0036,
          -SLOT_ANGLE * 1.15,
          SLOT_ANGLE * 1.15
        );
        targetCarouselAngleRef.current = dragBaseAngleRef.current + previewDelta;
      }
    };

    const onPointerUp = (e) => {
      if (!pointerDownRef.current) return;
      pointerDownRef.current = false;

      if (selectedBeer) {
        dom.style.cursor = 'grab';
        inspectTargetRotYRef.current = THREE.MathUtils.clamp(
          inspectTargetRotYRef.current,
          -MAX_INSPECT_ANGLE * 0.92,
          MAX_INSPECT_ANGLE * 0.92
        );
      } else if (isDraggingRef.current) {
        // Snap strictly by -1, 0, or +1 bottle slot from where the drag started
        const totalDx = (e.clientX ?? lastPointerXRef.current) - pointerStartXRef.current;
        const angleMoved = totalDx * 0.0036;
        const flick = swipeVelocityXRef.current;

        let slotStep = 0;
        if (angleMoved > SLOT_ANGLE * 0.2 || flick > 0.32) {
          slotStep = 1;
        } else if (angleMoved < -SLOT_ANGLE * 0.2 || flick < -0.32) {
          slotStep = -1;
        }
        targetCarouselAngleRef.current = (dragStartSlotRef.current + slotStep) * SLOT_ANGLE;
      }

      setTimeout(() => {
        isDraggingRef.current = false;
      }, 30);
    };

    dom.addEventListener('wheel', onWheel, { passive: false });
    dom.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    return () => {
      dom.removeEventListener('wheel', onWheel);
      dom.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, [gl, selectedBeer, SLOT_ANGLE, stepCarouselBy]);

  // Physics loop (60fps)
  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);

    if (!selectedBeer) {
      // Gentle one-by-one idle turntable step every 4.5s of inactivity
      const now = performance.now();
      if (
        !pointerDownRef.current &&
        now - lastInteractionTimeRef.current > 4500 &&
        now - lastIdleStepTimeRef.current > 4500
      ) {
        const currentSlot = Math.round(targetCarouselAngleRef.current / SLOT_ANGLE);
        targetCarouselAngleRef.current = (currentSlot - 1) * SLOT_ANGLE;
        lastIdleStepTimeRef.current = now;
      }

      // Smooth critically-damped glide toward target bottle slot (zero overshoot, zero jumping)
      const prevAngle = carouselAngleRef.current;
      const dampLambda = pointerDownRef.current ? 14 : 6.2;
      carouselAngleRef.current = THREE.MathUtils.damp(
        carouselAngleRef.current,
        targetCarouselAngleRef.current,
        dampLambda,
        dt
      );

      // Feed actual angular velocity to subtle Web Audio air-whoosh
      const angularSpeed = (carouselAngleRef.current - prevAngle) / Math.max(dt, 0.001) * 0.016;
      soundEngine.updateScrollWhoosh(angularSpeed);

      // Determine front-most (hero) beer
      let bestCos = -2;
      let bestBeer = BEERS[0];
      for (let i = 0; i < BEERS.length; i++) {
        const a = (i / BEERS.length) * Math.PI * 2 + carouselAngleRef.current;
        const c = Math.cos(a);
        if (c > bestCos) {
          bestCos = c;
          bestBeer = BEERS[i];
        }
      }
      if (bestBeer.id !== lastHeroIdRef.current) {
        lastHeroIdRef.current = bestBeer.id;
        setHeroId(bestBeer.id);
        onHeroChange?.(bestBeer);
      }
    } else {
      // Keep background ring smoothly settling onto selected slot even while inspecting
      carouselAngleRef.current = THREE.MathUtils.damp(
        carouselAngleRef.current,
        targetCarouselAngleRef.current,
        6.2,
        dt
      );
      // Elastic spring-damper for the locked +/- 45 deg bottle inspection
      soundEngine.updateScrollWhoosh(0);
      const stiffness = pointerDownRef.current ? 160 : 85;
      const damping = pointerDownRef.current ? 18 : 11; // slight springy bounce on release
      const force = (inspectTargetRotYRef.current - inspectRotYRef.current) * stiffness;
      inspectVelRef.current += (force - inspectVelRef.current * damping) * dt;
      inspectRotYRef.current += inspectVelRef.current * dt;

      // Absolute hard safety clamp: NEVER exceed +/- 45 deg
      if (inspectRotYRef.current > MAX_INSPECT_ANGLE) {
        inspectRotYRef.current = MAX_INSPECT_ANGLE;
        inspectVelRef.current *= -0.35;
      } else if (inspectRotYRef.current < -MAX_INSPECT_ANGLE) {
        inspectRotYRef.current = -MAX_INSPECT_ANGLE;
        inspectVelRef.current *= -0.35;
      }
    }
  });

  return (
    <>
      {/* Procedural Studio Softbox Environment (subdued so shadowed bottles stay dark) */}
      <Environment resolution={256} frames={1} environmentIntensity={0.34}>
        {/* Overhead key softbox */}
        <Lightformer
          form="rect"
          intensity={1.8}
          color="#fffaf0"
          scale={[8, 3, 1]}
          position={[0, 7, 2]}
          rotation={[Math.PI / 2, 0, 0]}
        />
        {/* Tall left vertical studio strip-box (sculpts bottle glass edge) */}
        <Lightformer
          form="rect"
          intensity={2.4}
          color="#fff4e0"
          scale={[1.4, 10, 1]}
          position={[-6, 1, 3]}
          rotation={[0, Math.PI / 2.5, 0]}
        />
        {/* Tall right vertical studio strip-box */}
        <Lightformer
          form="rect"
          intensity={2.1}
          color="#e4efff"
          scale={[1.4, 10, 1]}
          position={[6, 1, 3]}
          rotation={[0, -Math.PI / 2.5, 0]}
        />
      </Environment>

      {/* Very low ambient so non-selected bottles remain in dramatic shadow */}
      <ambientLight intensity={0.07} />

      {/* Single Theatrical Overhead Spotlight (casts real bottle shadow onto studio floor) */}
      <spotLight
        ref={spotKeyRef}
        position={[0.0, 5.2, ringRadius + 1.75]}
        angle={selectedBeer ? 0.26 : 0.3}
        penumbra={0.65}
        intensity={selectedBeer ? 52 : 38}
        distance={16}
        decay={1.15}
        color="#fff9ed"
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-bias={-0.00025}
        shadow-normalBias={0.02}
      />

      {/* Focused Front Key Spotlight on the illuminated bottle's label & amber glass (zero spill on background bottles) */}
      <spotLight
        ref={frontSpotRef}
        position={[0.0, 0.35, ringRadius + 3.2]}
        angle={0.28}
        penumbra={0.75}
        intensity={selectedBeer ? 18 : 13}
        distance={5.8}
        decay={1.5}
        color="#fffaf0"
      />

      {/* Visible Volumetric Light Beam */}
      <SpotlightBeam
        targetPos={heroSpotTarget}
        color={selectedBeer ? selectedBeer.palette.textAccent : '#fff3d6'}
        active={Boolean(selectedBeer)}
      />

      {/* Crisp low-angle label accent fill aligned with balanced label height */}
      <pointLight
        position={[selectedBeer && !isMobile ? -1.1 : 0.0, -0.45, 7.2]}
        intensity={selectedBeer ? 2.6 : 2.0}
        distance={5.4}
        decay={1.8}
        color="#fff7e8"
      />

      {/* Sculpting Lateral Rim Lights (subdued in carousel, focused when a beer is selected) */}
      <directionalLight
        ref={rimLeftRef}
        position={[-6.5, 2.2, 2.8]}
        intensity={selectedBeer ? 1.85 : 0.45}
        color={NEUTRAL_THEME.rimLeft}
      />

      <directionalLight
        ref={rimRightRef}
        position={[6.5, 1.8, 2.2]}
        intensity={selectedBeer ? 1.65 : 0.4}
        color={NEUTRAL_THEME.rimRight}
      />

      {/* 3D Beer Carousel */}
      <group>
        {BEERS.map((beer, index) => (
          <CarouselBottleSlot
            key={beer.id}
            beer={beer}
            index={index}
            total={BEERS.length}
            ringRadius={ringRadius}
            tableSurfaceY={tableSurfaceY}
            carouselAngleRef={carouselAngleRef}
            selectedId={selectedBeer?.id ?? null}
            heroId={heroId}
            inspectRotYRef={inspectRotYRef}
            isMobile={isMobile}
            onSelect={onSelectBeer}
            onFocusIndex={focusCarouselIndex}
            isDraggingRef={isDraggingRef}
          />
        ))}
      </group>

      {/* Atmospheric Bokeh Bubbles */}
      <AtmosphereEffects
        active={Boolean(selectedBeer)}
        accentColor={selectedBeer?.palette.accent || NEUTRAL_THEME.accent}
      />

      {/* Round Café / Studio Table raised right beneath the elevated bottles */}
      <group position={[0, tableSurfaceY, 0]}>
        {/* Main round tabletop (receives real spotlight shadows) */}
        <mesh position={[0, -0.055, 0]} receiveShadow>
          <cylinderGeometry args={[ringRadius + 0.72, ringRadius + 0.68, 0.11, 72]} />
          <meshStandardMaterial
            color="#111116"
            roughness={0.26}
            metalness={0.58}
            envMapIntensity={0.6}
          />
        </mesh>

        {/* Subtle brushed-metal rim around the round table */}
        <mesh position={[0, -0.005, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[ringRadius + 0.72, 0.016, 12, 96]} />
          <meshStandardMaterial
            color="#3a352c"
            roughness={0.32}
            metalness={0.85}
            envMapIntensity={0.9}
          />
        </mesh>

        {/* Table pedestal column */}
        <mesh position={[0, -1.55, 0]}>
          <cylinderGeometry args={[0.55, 0.85, 2.9, 32]} />
          <meshStandardMaterial color="#0b0b0e" roughness={0.45} metalness={0.65} />
        </mesh>
      </group>

      {/* Contact shadows right on the tabletop surface */}
      <ContactShadows
        position={[0, tableSurfaceY + 0.002, 0]}
        opacity={0.78}
        scale={ringRadius * 2.5}
        blur={1.9}
        far={3.5}
        resolution={512}
        color="#000000"
      />

      {/* Deep studio floor below the table */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -3.5, 0]} receiveShadow>
        <planeGeometry args={[60, 60]} />
        <meshStandardMaterial color="#070709" roughness={0.5} metalness={0.3} />
      </mesh>
    </>
  );
}
