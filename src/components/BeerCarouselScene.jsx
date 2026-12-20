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
 * Individual animated slot inside the 3D carousel.
 * Handles GSAP transitions between ring layout and hero inspection layout.
 */
function CarouselBottleSlot({
  beer,
  index,
  total,
  ringRadius,
  carouselAngleRef,
  selectedId,
  heroId,
  inspectRotYRef,
  isMobile,
  onSelect,
  isDraggingRef,
}) {
  const groupRef = useRef();
  const [hovered, setHovered] = useState(false);

  const isSelected = selectedId === beer.id;
  const hasSelection = selectedId !== null;
  const isHero = !hasSelection && heroId === beer.id;

  // Animated state driven by GSAP (0 = in carousel, 1 = selected/receded)
  const animState = useRef({
    blend: 0, // 0 = carousel ring, 1 = focused position
    recede: 0, // 0 = normal, 1 = pushed back & faded out
    opacity: 1,
    scale: 1,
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
        scale: isMobile ? 0.92 : 1.12,
        duration: 1.05,
        ease: 'power3.inOut',
      });
    } else if (hasSelection) {
      gsap.to(animState.current, {
        blend: 0,
        recede: 1,
        opacity: 0.0,
        scale: 0.72,
        duration: 0.75,
        ease: 'power3.out',
      });
    } else {
      gsap.to(animState.current, {
        blend: 0,
        recede: 0,
        opacity: 1,
        scale: 1,
        duration: 0.9,
        ease: 'power3.inOut',
      });
    }
  }, [isSelected, hasSelection, isMobile]);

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

    // Subtle floating lift for the front-most hero bottle
    const heroLift = !hasSelection ? Math.pow(frontFactor, 4) * 0.14 : 0;
    const hoverLift = hovered && !hasSelection ? 0.1 : 0;
    const ringY = heroLift + hoverLift - recede * 1.1;

    // Target hero inspection coordinates (center-left on desktop, top-center on mobile)
    const targetX = isMobile ? 0.0 : -1.65;
    const targetY = isMobile ? 0.78 : -0.02;
    const targetZ = isMobile ? 3.55 : 4.65;

    // Smooth blend between carousel ring and inspection hero spot
    const finalX = THREE.MathUtils.lerp(ringX, targetX, blend);
    const finalY = THREE.MathUtils.lerp(ringY, targetY, blend);
    const finalZ = THREE.MathUtils.lerp(ringZ, targetZ, blend);

    // Gentle idle breathing when selected
    const breathe = isSelected ? Math.sin(state.clock.elapsedTime * 1.5) * 0.025 : 0;
    groupRef.current.position.set(finalX, finalY + breathe, finalZ);

    // Rotation:
    // In carousel: face outward (or gently angled toward camera for front bottles)
    // In inspection: strictly locked to inspectRotYRef.current in [-PI/4, +PI/4]
    const ringRotY = Math.atan2(ringX, ringZ) * 0.32;
    if (blend > 0.01) {
      groupRef.current.rotation.y = THREE.MathUtils.lerp(
        ringRotY,
        inspectRotYRef.current,
        blend
      );
    } else {
      groupRef.current.rotation.y = ringRotY;
    }

    // Subtle scale emphasis for the front bottle in carousel
    const heroScaleBoost = !hasSelection ? 1 + Math.pow(frontFactor, 5) * 0.08 : 1;
    const hoverScale = hovered && !hasSelection ? 1.03 : 1;
    const finalScale = scale * heroScaleBoost * hoverScale;
    groupRef.current.scale.setScalar(finalScale);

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
            onSelect(beer);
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

  // Carousel physics refs
  const carouselAngleRef = useRef(0);
  const carouselVelocityRef = useRef(0);
  const pointerDownRef = useRef(false);
  const pointerStartXRef = useRef(0);
  const lastPointerXRef = useRef(0);
  const dragDistanceRef = useRef(0);
  const isDraggingRef = useRef(false);
  const lastInteractionTimeRef = useRef(0);

  // Selected bottle inspection rotation (strictly clamped to [-PI/4, +PI/4] with elastic damping)
  const inspectRotYRef = useRef(0);
  const inspectTargetRotYRef = useRef(0);
  const inspectVelRef = useRef(0);

  // Hero bottle tracking (front-most bottle in carousel)
  const [heroId, setHeroId] = useState(BEERS[0].id);
  const lastHeroIdRef = useRef(BEERS[0].id);

  const ringRadius = isMobile ? 3.85 : 4.65;

  // Responsive camera framing
  useEffect(() => {
    const targetCamPos = isMobile ? [0, 1.55, 11.4] : [0, 1.38, 9.7];
    gsap.to(camera.position, {
      x: targetCamPos[0],
      y: targetCamPos[1],
      z: targetCamPos[2],
      duration: 0.8,
      ease: 'power2.out',
      onUpdate: () => camera.lookAt(0, isMobile ? -0.1 : -0.18, 0),
    });
  }, [isMobile, camera]);

  // Expose step-next / step-prev helpers to parent UI buttons
  useEffect(() => {
    if (!carouselControlRef) return;
    carouselControlRef.current = {
      step: (dir) => {
        if (selectedBeer) return;
        const stepAngle = (Math.PI * 2) / BEERS.length;
        carouselVelocityRef.current += dir * stepAngle * 0.18;
        lastInteractionTimeRef.current = performance.now();
      },
      focusBeerIndex: (idx) => {
        if (selectedBeer) return;
        const targetAngle = -((idx / BEERS.length) * Math.PI * 2);
        // Shortest angular distance
        let diff = targetAngle - carouselAngleRef.current;
        diff = ((diff + Math.PI) % (Math.PI * 2)) - Math.PI;
        if (diff < -Math.PI) diff += Math.PI * 2;
        carouselVelocityRef.current = diff * 0.16;
        lastInteractionTimeRef.current = performance.now();
      },
    };
  }, [carouselControlRef, selectedBeer]);

  // Reset inspection rotation smoothly when selecting/deselecting a bottle
  useEffect(() => {
    if (selectedBeer) {
      inspectTargetRotYRef.current = 0;
      inspectRotYRef.current = 0;
      inspectVelRef.current = 0;
      carouselVelocityRef.current = 0;
    }
  }, [selectedBeer]);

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
      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      carouselVelocityRef.current += delta * 0.00024;
      lastInteractionTimeRef.current = performance.now();
    };

    const onPointerDown = (e) => {
      pointerDownRef.current = true;
      pointerStartXRef.current = e.clientX;
      lastPointerXRef.current = e.clientX;
      dragDistanceRef.current = 0;
      isDraggingRef.current = false;
      lastInteractionTimeRef.current = performance.now();
      if (selectedBeer) {
        dom.style.cursor = 'grabbing';
      }
    };

    const onPointerMove = (e) => {
      if (!pointerDownRef.current) return;
      const dx = e.clientX - lastPointerXRef.current;
      lastPointerXRef.current = e.clientX;
      dragDistanceRef.current += Math.abs(dx);

      if (dragDistanceRef.current > 6) {
        isDraggingRef.current = true;
      }

      lastInteractionTimeRef.current = performance.now();

      if (selectedBeer) {
        // Rubber-band resistance approaching +/- 45 deg; never reveals back!
        const nextRaw = inspectTargetRotYRef.current + dx * 0.0068;
        // Soft asymptotic clamp strictly within [-MAX_INSPECT_ANGLE, +MAX_INSPECT_ANGLE]
        if (Math.abs(nextRaw) <= MAX_INSPECT_ANGLE * 0.85) {
          inspectTargetRotYRef.current = nextRaw;
        } else {
          const sign = Math.sign(nextRaw);
          const excess = Math.abs(nextRaw) - MAX_INSPECT_ANGLE * 0.85;
          const damped = MAX_INSPECT_ANGLE * 0.85 + Math.tanh(excess * 4.5) * (MAX_INSPECT_ANGLE * 0.15);
          inspectTargetRotYRef.current = sign * Math.min(MAX_INSPECT_ANGLE, damped);
        }
      } else {
        carouselVelocityRef.current += dx * 0.00072;
      }
    };

    const onPointerUp = () => {
      pointerDownRef.current = false;
      if (selectedBeer) {
        dom.style.cursor = 'grab';
        // Clamp target softly back inside comfortable limit on release (elastic spring pull-back)
        inspectTargetRotYRef.current = THREE.MathUtils.clamp(
          inspectTargetRotYRef.current,
          -MAX_INSPECT_ANGLE * 0.92,
          MAX_INSPECT_ANGLE * 0.92
        );
      }
      // Clear dragging flag right after click event fires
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
  }, [gl, selectedBeer]);

  // Physics loop (60fps)
  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);

    if (!selectedBeer) {
      // Very slow luxury idle auto-rotation after 1.6s of inactivity
      const idleMs = performance.now() - lastInteractionTimeRef.current;
      if (!pointerDownRef.current && idleMs > 1600) {
        carouselAngleRef.current += 0.085 * dt;
      }

      // Inertial velocity & physical damping
      carouselAngleRef.current += carouselVelocityRef.current;
      carouselVelocityRef.current *= Math.pow(0.06, dt);
      if (Math.abs(carouselVelocityRef.current) < 0.00005) {
        carouselVelocityRef.current = 0;
      }

      // Feed carousel speed to subtle Web Audio air-whoosh
      soundEngine.updateScrollWhoosh(carouselVelocityRef.current);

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

  const mistAnchor = useMemo(
    () => (isMobile ? [0.0, -0.78, 3.55] : [-1.65, -1.62, 4.65]),
    [isMobile]
  );

  return (
    <>
      {/* Procedural Studio Softbox Environment (zero external HDRI latency, crisp vertical glass speculars) */}
      <Environment resolution={256} frames={1} environmentIntensity={0.85}>
        {/* Overhead key softbox */}
        <Lightformer
          form="rect"
          intensity={2.2}
          color="#fffaf0"
          scale={[10, 4, 1]}
          position={[0, 7, 2]}
          rotation={[Math.PI / 2, 0, 0]}
        />
        {/* Tall left vertical studio strip-box (sculpts bottle glass edge) */}
        <Lightformer
          form="rect"
          intensity={3.4}
          color="#fff4e0"
          scale={[1.6, 12, 1]}
          position={[-6, 1, 3]}
          rotation={[0, Math.PI / 2.5, 0]}
        />
        {/* Tall right vertical studio strip-box */}
        <Lightformer
          form="rect"
          intensity={3.0}
          color="#e4efff"
          scale={[1.6, 12, 1]}
          position={[6, 1, 3]}
          rotation={[0, -Math.PI / 2.5, 0]}
        />
        {/* Subtle back halo for amber liquid translucency */}
        <Lightformer
          form="ring"
          intensity={1.5}
          color="#ffdca0"
          scale={5}
          position={[0, 1.5, -6]}
        />
      </Environment>

      {/* Base ambient fill */}
      <ambientLight intensity={0.28} />

      {/* Front-hero key light (illuminates front bottle more crisply than background ones) */}
      <spotLight
        ref={spotKeyRef}
        position={[0.8, 5.2, 8.8]}
        angle={0.42}
        penumbra={0.82}
        intensity={selectedBeer ? 3.2 : 2.6}
        color="#fff9ef"
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-bias={-0.0004}
      />

      {/* Sculpting Lateral Rim Light — Left (morphs with beer palette) */}
      <directionalLight
        ref={rimLeftRef}
        position={[-6.5, 2.2, 2.8]}
        intensity={2.4}
        color={NEUTRAL_THEME.rimLeft}
      />

      {/* Sculpting Lateral Rim Light — Right (morphs with beer palette) */}
      <directionalLight
        ref={rimRightRef}
        position={[6.5, 1.8, 2.2]}
        intensity={2.1}
        color={NEUTRAL_THEME.rimRight}
      />

      {/* Subtle warm back-rim for glass silhouette glow */}
      <pointLight position={[0, 1.5, -2.5]} intensity={1.4} color="#ffd99a" distance={14} />

      {/* 3D Beer Carousel */}
      <group>
        {BEERS.map((beer, index) => (
          <CarouselBottleSlot
            key={beer.id}
            beer={beer}
            index={index}
            total={BEERS.length}
            ringRadius={ringRadius}
            carouselAngleRef={carouselAngleRef}
            selectedId={selectedBeer?.id ?? null}
            heroId={heroId}
            inspectRotYRef={inspectRotYRef}
            isMobile={isMobile}
            onSelect={onSelectBeer}
            isDraggingRef={isDraggingRef}
          />
        ))}
      </group>

      {/* Atmospheric Bokeh Bubbles + Cold Mist Veil */}
      <AtmosphereEffects
        active={Boolean(selectedBeer)}
        accentColor={selectedBeer?.palette.accent || NEUTRAL_THEME.accent}
        mistAnchor={mistAnchor}
      />

      {/* Semi-reflective dark studio floor + crisp contact shadows */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -1.66, 0]} receiveShadow>
        <planeGeometry args={[60, 60]} />
        <meshStandardMaterial
          color="#0a0a0d"
          roughness={0.28}
          metalness={0.62}
          envMapIntensity={0.75}
        />
      </mesh>

      <ContactShadows
        position={[0, -1.65, 0]}
        opacity={0.72}
        scale={18}
        blur={2.1}
        far={4.5}
        resolution={512}
        color="#000000"
      />
    </>
  );
}
