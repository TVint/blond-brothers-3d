import React, { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { ArrowLeft, Droplets, Flame, Hop, Thermometer } from 'lucide-react';
import { BEERS } from '../data/beers';

export default function BeerDetailPanel({ beer, onClose, onSelectBeer }) {
  const panelRef = useRef(null);
  const mobileStripRef = useRef(null);

  useEffect(() => {
    if (!beer || !panelRef.current) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        '.editorial-reveal',
        { y: 20, opacity: 0 },
        {
          y: 0,
          opacity: 1,
          duration: 0.7,
          stagger: 0.065,
          ease: 'power3.out',
          delay: 0.2,
        }
      );
    }, panelRef);
    return () => ctx.revert();
  }, [beer]);

  useEffect(() => {
    if (!beer || !mobileStripRef.current) return;
    const activeEl = mobileStripRef.current.querySelector(`[data-beer-id="${beer.id}"]`);
    activeEl?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  }, [beer]);

  if (!beer) return null;

  return (
    <aside
      ref={panelRef}
      className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-end md:flex-row md:items-center md:justify-end"
    >
      {/* Drag-to-rotate micro hint (desktop bottom-left, never overlaps bottle) */}
      <div className="editorial-reveal pointer-events-none fixed bottom-7 left-7 hidden items-center gap-2.5 rounded-full border border-white/10 bg-black/45 px-4 py-2 text-[11px] tracking-[0.14em] uppercase text-white/65 backdrop-blur-md md:flex">
        <span
          className="h-2 w-2 rounded-full"
          style={{ backgroundColor: beer.palette.accent }}
        />
        Trascina ±45° per esplorare etichetta e riflessi
      </div>

      {/* Editorial Panel: Right on desktop, Bottom sheet on mobile */}
      <div className="editorial-scroll pointer-events-auto relative max-h-[48vh] w-full overflow-y-auto rounded-t-3xl border-t border-white/12 bg-zinc-950/75 px-6 pb-7 pt-5 shadow-2xl backdrop-blur-2xl md:mr-10 md:max-h-[82vh] md:w-[430px] md:rounded-3xl md:border md:px-8 md:py-8 lg:mr-16 lg:w-[460px]">
        {/* Subtle top accent hairline */}
        <div
          className="pointer-events-none absolute inset-x-8 top-0 h-[1.5px] opacity-80"
          style={{
            background: `linear-gradient(90deg, transparent, ${beer.palette.accent}, transparent)`,
          }}
        />

        {/* Top Bar: Back button + ESC hint */}
        <div className="editorial-reveal mb-4 flex items-center justify-between md:mb-5">
          <button
            type="button"
            onClick={onClose}
            className="group inline-flex cursor-pointer items-center gap-2 rounded-full border border-white/15 bg-white/[0.04] px-3.5 py-1.5 text-xs font-medium tracking-wide text-white/85 transition-all hover:border-white/35 hover:bg-white/[0.1] hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5 transition-transform group-hover:-translate-x-0.5" />
            Torna alla selezione
          </button>

          <span className="hidden rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5 font-mono text-[10px] tracking-widest text-white/45 md:inline-block">
            ESC
          </span>
        </div>

        {/* Mobile-first Quick Consultation Menu inside detail sheet */}
        <div
          ref={mobileStripRef}
          className="no-scrollbar mb-4 flex items-center gap-2 overflow-x-auto pb-1 md:hidden"
        >
          {BEERS.map((item) => {
            const active = item.id === beer.id;
            return (
              <button
                key={item.id}
                data-beer-id={item.id}
                type="button"
                onClick={() => onSelectBeer?.(item)}
                className={`flex shrink-0 cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-left transition-all ${
                  active
                    ? 'border-white/40 bg-white/14 text-white'
                    : 'border-white/10 bg-white/[0.03] text-white/55'
                }`}
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: item.palette.accent }}
                />
                <span className="text-[11px] font-semibold tracking-wider uppercase whitespace-nowrap">
                  {item.name}
                </span>
              </button>
            );
          })}
        </div>

        {/* Style & Format Eyebrow */}
        <div className="editorial-reveal mb-2.5 flex items-center gap-2.5">
          <span
            className="inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-semibold tracking-[0.2em] uppercase"
            style={{
              backgroundColor: `${beer.palette.accent}22`,
              color: beer.palette.textAccent,
              border: `1px solid ${beer.palette.accent}50`,
            }}
          >
            {beer.style}
          </span>
          <span className="text-[11px] tracking-[0.18em] uppercase text-white/45">
            {beer.volume}
          </span>
        </div>

        {/* Bold Editorial Title */}
        <div className="editorial-reveal mb-4">
          <h2 className="font-display text-3xl font-extrabold leading-[1.02] tracking-tight text-white md:text-4xl">
            {beer.name}
          </h2>
          {beer.subtitle && (
            <p
              className="font-editorial mt-1 text-xl italic tracking-wide md:text-2xl"
              style={{ color: beer.palette.textAccent }}
            >
              {beer.subtitle}
            </p>
          )}
        </div>

        {/* Metrics Strip: ABV / IBU / TEMP */}
        <div className="editorial-reveal mb-5 grid grid-cols-3 gap-2.5">
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] px-3.5 py-3">
            <div className="mb-1 flex items-center gap-1.5 text-[10px] tracking-[0.16em] uppercase text-white/45">
              <Flame className="h-3 w-3" style={{ color: beer.palette.accent }} />
              ABV
            </div>
            <div className="font-display text-lg font-bold text-white md:text-xl">
              {beer.abv.toFixed(1)}%
            </div>
          </div>

          <div className="rounded-2xl border border-white/10 bg-white/[0.03] px-3.5 py-3">
            <div className="mb-1 flex items-center gap-1.5 text-[10px] tracking-[0.16em] uppercase text-white/45">
              <Hop className="h-3 w-3" style={{ color: beer.palette.accent }} />
              IBU
            </div>
            <div className="font-display text-lg font-bold text-white md:text-xl">
              {beer.ibu}
            </div>
          </div>

          <div className="rounded-2xl border border-white/10 bg-white/[0.03] px-3.5 py-3">
            <div className="mb-1 flex items-center gap-1.5 text-[10px] tracking-[0.16em] uppercase text-white/45">
              <Thermometer className="h-3 w-3" style={{ color: beer.palette.accent }} />
              Servizio
            </div>
            <div className="font-display text-sm font-bold leading-7 text-white md:text-base">
              {beer.servingTemp}
            </div>
          </div>
        </div>

        {/* Tasting Notes */}
        <div className="editorial-reveal mb-5">
          <h3 className="mb-1.5 text-[10px] font-semibold tracking-[0.22em] uppercase text-white/45">
            Note di Degustazione
          </h3>
          <p className="text-sm leading-relaxed text-zinc-200/90">
            {beer.tastingNotes}
          </p>
        </div>

        {/* Ingredients breakdown */}
        <div className="editorial-reveal space-y-2.5 border-t border-white/10 pt-4 text-xs">
          <div className="flex items-start justify-between gap-4">
            <span className="flex items-center gap-1.5 tracking-[0.14em] uppercase text-white/45">
              <Droplets className="h-3.5 w-3.5" style={{ color: beer.palette.accent }} />
              Aroma
            </span>
            <span className="text-right text-zinc-200">{beer.aroma}</span>
          </div>
          <div className="flex items-start justify-between gap-4">
            <span className="tracking-[0.14em] uppercase text-white/45">Luppoli</span>
            <span className="text-right text-zinc-200">{beer.hops}</span>
          </div>
          <div className="flex items-start justify-between gap-4">
            <span className="tracking-[0.14em] uppercase text-white/45">Malti</span>
            <span className="text-right text-zinc-200">{beer.malts}</span>
          </div>
        </div>
      </div>
    </aside>
  );
}
