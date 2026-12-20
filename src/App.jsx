import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas } from '@react-three/fiber';
import { useProgress } from '@react-three/drei';
import { ChevronLeft, ChevronRight, Volume2, VolumeX, MoveHorizontal } from 'lucide-react';
import BeerCarouselScene from './components/BeerCarouselScene';
import BeerDetailPanel from './components/BeerDetailPanel';
import { BEERS } from './data/beers';
import { soundEngine } from './utils/soundEngine';

function LoadingCurtain() {
  const { progress, active } = useProgress();
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    if (!active && progress >= 100) {
      const t = setTimeout(() => setHidden(true), 450);
      return () => clearTimeout(t);
    }
  }, [active, progress]);

  if (hidden) return null;

  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#09090c] transition-opacity duration-700 ${
        !active && progress >= 100 ? 'pointer-events-none opacity-0' : 'opacity-100'
      }`}
    >
      <img
        src={`${import.meta.env.BASE_URL}logo-blond-brothers.svg`}
        alt="Blond Brothers"
        className="mb-6 h-20 w-auto opacity-95"
      />
      <div className="h-[2px] w-44 overflow-hidden rounded-full bg-white/10">
        <div
          className="h-full bg-amber-400 transition-all duration-300"
          style={{ width: `${Math.max(12, Math.round(progress))}%` }}
        />
      </div>
      <p className="mt-3 text-[10px] tracking-[0.26em] uppercase text-white/45">
        Preparazione cantina 3D · {Math.round(progress)}%
      </p>
    </div>
  );
}

export default function App() {
  const [selectedBeer, setSelectedBeer] = useState(null);
  const [heroBeer, setHeroBeer] = useState(BEERS[0]);
  const [audioEnabled, setAudioEnabled] = useState(true);
  const carouselControlRef = useRef(null);
  const mobileMenuRef = useRef(null);

  // Keep mobile bottom menu centered on the active hero beer
  useEffect(() => {
    if (!mobileMenuRef.current || selectedBeer) return;
    const activeEl = mobileMenuRef.current.querySelector(`[data-beer-id="${heroBeer.id}"]`);
    activeEl?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  }, [heroBeer, selectedBeer]);

  // Unlock soft electronic music automatically on first user gesture
  useEffect(() => {
    const unlock = () => {
      soundEngine.ensureStarted();
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('wheel', unlock);
      window.removeEventListener('keydown', unlock);
      window.removeEventListener('touchstart', unlock);
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('wheel', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    window.addEventListener('touchstart', unlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('wheel', unlock);
      window.removeEventListener('keydown', unlock);
      window.removeEventListener('touchstart', unlock);
    };
  }, []);

  const handleSelectBeer = useCallback((beer) => {
    setSelectedBeer(beer);
    soundEngine.playBottleSelect();
  }, []);

  const handleCloseDetail = useCallback(() => {
    setSelectedBeer(null);
    soundEngine.playReturn();
  }, []);

  const handleToggleAudio = useCallback(() => {
    const enabled = soundEngine.toggle();
    setAudioEnabled(enabled);
  }, []);

  // ESC keyboard shortcut to close detail panel and restore carousel
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && selectedBeer) {
        handleCloseDetail();
      } else if (!selectedBeer && e.key === 'ArrowRight') {
        carouselControlRef.current?.step(-1);
      } else if (!selectedBeer && e.key === 'ArrowLeft') {
        carouselControlRef.current?.step(1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedBeer, handleCloseDetail]);

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#09090c] text-white">
      <LoadingCurtain />

      {/* Top Editorial Header (never overlaps 3D bottle) */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-30 flex items-center justify-between px-5 py-4 md:px-9 md:py-6">
        <div className="pointer-events-auto flex items-center gap-3.5">
          <button
            type="button"
            onClick={() => selectedBeer && handleCloseDetail()}
            className="flex cursor-pointer items-center gap-3 text-left transition-opacity hover:opacity-85"
            aria-label="Blond Brothers Home"
          >
            <img
              src={`${import.meta.env.BASE_URL}logo-blond-brothers.svg`}
              alt="Blond Brothers"
              className="h-11 w-auto drop-shadow-[0_4px_16px_rgba(0,0,0,0.65)] md:h-14"
            />
            <div className="hidden border-l border-white/15 pl-3.5 sm:block">
              <div className="text-[10px] font-semibold tracking-[0.28em] uppercase text-white/80">
                Birrificio Artigianale
              </div>
              <div className="font-editorial text-sm italic text-white/50">
                Collezione 33cl · Selezione 3D
              </div>
            </div>
          </button>
        </div>

        {/* Discreet Web Audio Sound Design & Soft Music Toggle (ON by default) */}
        <button
          type="button"
          onClick={handleToggleAudio}
          className={`pointer-events-auto flex cursor-pointer items-center gap-2 rounded-full border px-3.5 py-2 text-[11px] font-medium tracking-[0.16em] uppercase backdrop-blur-md transition-all ${
            audioEnabled
              ? 'border-amber-300/40 bg-amber-400/15 text-amber-100 shadow-[0_0_24px_rgba(250,204,21,0.18)]'
              : 'border-white/12 bg-black/40 text-white/55 hover:border-white/25 hover:text-white/85'
          }`}
          aria-pressed={audioEnabled}
          title={audioEnabled ? 'Disattiva musica e audio' : 'Attiva musica elettronica soft'}
        >
          {audioEnabled ? (
            <Volume2 className="h-3.5 w-3.5 text-amber-300" />
          ) : (
            <VolumeX className="h-3.5 w-3.5" />
          )}
          <span className="hidden sm:inline">{audioEnabled ? 'Audio ON' : 'Audio OFF'}</span>
        </button>
      </header>

      {/* Fullscreen Interactive 3D Canvas */}
      <div className="h-full w-full">
        <Canvas
          shadows
          dpr={[1, 2]}
          camera={{ position: [0, -0.45, 10.85], fov: 34, near: 0.1, far: 60 }}
          gl={{
            antialias: true,
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.08,
            powerPreference: 'high-performance',
          }}
        >
          <Suspense fallback={null}>
            <BeerCarouselScene
              selectedBeer={selectedBeer}
              onSelectBeer={handleSelectBeer}
              onHeroChange={setHeroBeer}
              carouselControlRef={carouselControlRef}
            />
          </Suspense>
        </Canvas>
      </div>

      {/* Bottom Carousel HUD (visible only when no beer is selected) */}
      <div
        className={`pointer-events-none fixed inset-x-0 bottom-0 z-20 flex flex-col items-center pb-4 pt-8 transition-all duration-500 md:pb-7 ${
          selectedBeer
            ? 'translate-y-8 opacity-0'
            : 'translate-y-0 opacity-100'
        }`}
      >
        {/* Active front-hero beer label + CTA */}
        <div className="pointer-events-auto mb-3 flex items-center gap-3 md:gap-7">
          <button
            type="button"
            onClick={() => carouselControlRef.current?.step(1)}
            aria-label="Birra precedente"
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-white/12 bg-black/50 text-white/70 backdrop-blur-md transition-all hover:border-white/35 hover:bg-white/10 hover:text-white md:h-10 md:w-10"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => handleSelectBeer(heroBeer)}
            className="group flex min-w-[205px] cursor-pointer flex-col items-center rounded-2xl border border-white/12 bg-black/55 px-5 py-2 text-center backdrop-blur-xl transition-all hover:border-white/30 hover:bg-black/75 md:min-w-[270px] md:px-6 md:py-2.5"
          >
            <span
              className="text-[10px] font-semibold tracking-[0.22em] uppercase"
              style={{ color: heroBeer.palette.textAccent }}
            >
              {heroBeer.style} · {heroBeer.abv.toFixed(1)}%
            </span>
            <span className="font-display mt-0.5 text-base font-extrabold tracking-tight text-white md:text-xl">
              {heroBeer.name}
            </span>
            <span className="mt-0.5 text-[10px] tracking-[0.16em] uppercase text-white/50 transition-colors group-hover:text-white/85">
              Tocca per degustare
            </span>
          </button>

          <button
            type="button"
            onClick={() => carouselControlRef.current?.step(-1)}
            aria-label="Birra successiva"
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-white/12 bg-black/50 text-white/70 backdrop-blur-md transition-all hover:border-white/35 hover:bg-white/10 hover:text-white md:h-10 md:w-10"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        {/* Mobile-first scrollable bottom menu for instant beer consultation */}
        <nav
          ref={mobileMenuRef}
          aria-label="Menu birre mobile"
          className="no-scrollbar pointer-events-auto mb-2 flex w-full items-center gap-2 overflow-x-auto px-4 py-1 md:hidden"
        >
          {BEERS.map((b, idx) => {
            const active = b.id === heroBeer.id;
            return (
              <button
                key={b.id}
                data-beer-id={b.id}
                type="button"
                onClick={() => {
                  if (active) {
                    handleSelectBeer(b);
                  } else {
                    carouselControlRef.current?.focusBeerIndex(idx);
                  }
                }}
                className={`flex shrink-0 cursor-pointer items-center gap-2 rounded-full border px-3.5 py-2 backdrop-blur-md transition-all ${
                  active
                    ? 'border-white/40 bg-white/15 text-white shadow-lg'
                    : 'border-white/10 bg-black/50 text-white/60'
                }`}
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: b.palette.accent }}
                />
                <span className="text-[11px] font-semibold tracking-wider uppercase whitespace-nowrap">
                  {b.name}
                </span>
                <span className="text-[10px] text-white/45 whitespace-nowrap">
                  {b.abv.toFixed(1)}%
                </span>
              </button>
            );
          })}
        </nav>

        {/* Desktop minimal indicator dots */}
        <div className="pointer-events-auto mb-2.5 hidden items-center gap-2 md:flex">
          {BEERS.map((b, idx) => {
            const active = b.id === heroBeer.id;
            return (
              <button
                key={b.id}
                type="button"
                aria-label={b.name}
                onClick={() => carouselControlRef.current?.focusBeerIndex(idx)}
                className="cursor-pointer py-1"
              >
                <span
                  className="block h-1.5 rounded-full transition-all duration-300"
                  style={{
                    width: active ? '22px' : '6px',
                    backgroundColor: active ? b.palette.accent : 'rgba(255,255,255,0.22)',
                  }}
                />
              </button>
            );
          })}
        </div>

        {/* Subtle gesture instruction */}
        <div className="hidden items-center gap-2 text-[10px] tracking-[0.2em] uppercase text-white/35 md:flex">
          <MoveHorizontal className="h-3.5 w-3.5" />
          <span>Trascina o scorri per ruotare il carosello</span>
        </div>
      </div>

      {/* Editorial Detail Panel (when a beer is selected) */}
      <BeerDetailPanel
        beer={selectedBeer}
        onClose={handleCloseDetail}
        onSelectBeer={handleSelectBeer}
      />
    </div>
  );
}
