import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AnimatePresence,
  motion,
  useReducedMotion,
  useScroll,
  useTransform,
} from 'motion/react';
import {
  ChevronLeft,
  ChevronRight,
  Images,
  Maximize2,
  Pause,
  Play,
  X,
} from 'lucide-react';
import type { VenuePhoto, VenueVisualTheme } from '../types/venuza';
import { VenueVisual } from './VenueVisual';

interface VenueSlideshowProps {
  photos: VenuePhoto[];
  theme: VenueVisualTheme;
  venueName: string;
  variant?: 'detail' | 'card' | 'fullscreen';
  initialIndex?: number;
  className?: string;
  heroTopLeft?: React.ReactNode;
  heroOverlay?: React.ReactNode;
}

type AngleFilter = 'all' | 'interior' | 'exterior' | 'surroundings';

const SLIDE_INTERVAL_MS = 5500;
const FORMAL_EASE = [0.22, 1, 0.36, 1] as const;

export const VenueSlideshow: React.FC<VenueSlideshowProps> = ({
  photos,
  theme,
  venueName,
  variant = 'detail',
  initialIndex = 0,
  className = '',
  heroTopLeft,
  heroOverlay,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const { scrollY } = useScroll();
  const backdropScale = useTransform(scrollY, [0, 650], [1, 1.06]);
  const scrollScrimOpacity = useTransform(scrollY, [0, 440], [0.04, 0.34]);

  const basePhotos = useMemo(
    () =>
      photos.length > 0
        ? photos
        : [
            {
              id: 'fallback-interior',
              url: `preset:${theme}:interior`,
              angle: 'interior' as const,
              caption: `${venueName} — Main Event Hall`,
            },
          ],
    [photos, theme, venueName],
  );

  const [angleFilter, setAngleFilter] = useState<AngleFilter>('all');

  const availableAngles = useMemo(() => {
    const set = new Set(basePhotos.map((p) => p.angle));
    return (['interior', 'exterior', 'surroundings'] as const).filter((a) => set.has(a));
  }, [basePhotos]);

  const safePhotos = useMemo(() => {
    if (variant === 'card' || angleFilter === 'all') return basePhotos;
    const filtered = basePhotos.filter((p) => p.angle === angleFilter);
    return filtered.length > 0 ? filtered : basePhotos;
  }, [angleFilter, basePhotos, variant]);

  const isMulti = safePhotos.length > 1;
  const [index, setIndex] = useState<number>(() =>
    Math.min(Math.max(0, initialIndex), safePhotos.length - 1),
  );
  const [direction, setDirection] = useState<number>(1);
  const [isPlaying, setIsPlaying] = useState<boolean>(variant !== 'card');
  const [isHovered, setIsHovered] = useState<boolean>(false);
  const [lightboxOpen, setLightboxOpen] = useState<boolean>(false);

  useEffect(() => {
    setIndex(0);
    setAngleFilter('all');
  }, [venueName]);

  useEffect(() => {
    if (index >= safePhotos.length) {
      setIndex(0);
    }
  }, [index, safePhotos.length]);

  const goTo = useCallback(
    (nextIndex: number, dir?: number) => {
      if (!isMulti) return;
      const wrapped = ((nextIndex % safePhotos.length) + safePhotos.length) % safePhotos.length;
      setDirection(dir ?? (nextIndex >= index ? 1 : -1));
      setIndex(wrapped);
    },
    [index, isMulti, safePhotos.length],
  );

  const handleNext = useCallback(
    (e?: React.MouseEvent) => {
      e?.stopPropagation();
      goTo(index + 1, 1);
    },
    [goTo, index],
  );

  const handlePrev = useCallback(
    (e?: React.MouseEvent) => {
      e?.stopPropagation();
      goTo(index - 1, -1);
    },
    [goTo, index],
  );

  const shouldAutoAdvance =
    isMulti &&
    !prefersReducedMotion &&
    ((variant === 'detail' && isPlaying && !isHovered && !lightboxOpen) ||
      (variant === 'fullscreen' && isPlaying && !lightboxOpen) ||
      (variant === 'card' && isHovered));

  useEffect(() => {
    if (!shouldAutoAdvance) return;
    const timer = window.setInterval(() => {
      setDirection(1);
      setIndex((prev) => (prev + 1) % safePhotos.length);
    }, variant === 'card' ? 3200 : SLIDE_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [shouldAutoAdvance, safePhotos.length, variant]);

  useEffect(() => {
    if (!lightboxOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxOpen(false);
      else if (e.key === 'ArrowRight') handleNext();
      else if (e.key === 'ArrowLeft') handlePrev();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxOpen, handleNext, handlePrev]);

  const activePhoto = safePhotos[index] || safePhotos[0];
  const slideVariants = {
    enter: (dir: number) =>
      prefersReducedMotion
        ? { opacity: 0 }
        : {
            opacity: 0,
            x: dir > 0 ? 44 : -44,
            scale: 1.03,
          },
    center: {
      opacity: 1,
      x: 0,
      scale: 1,
      transition: prefersReducedMotion
        ? { duration: 0.2 }
        : {
            opacity: { duration: 0.45, ease: FORMAL_EASE },
            x: { duration: 0.6, ease: FORMAL_EASE },
            scale: { duration: 0.75, ease: FORMAL_EASE },
          },
    },
    exit: (dir: number) =>
      prefersReducedMotion
        ? { opacity: 0 }
        : {
            opacity: 0,
            x: dir > 0 ? -44 : 44,
            scale: 0.985,
            transition: { duration: 0.4, ease: FORMAL_EASE },
          },
  };

  // ============================================================================
  // CARD VARIANT (Compact Discovery Grid Preview or Multi-Slide Hover Deck)
  // ============================================================================
  if (variant === 'card') {
    return (
      <div
        className={`relative overflow-hidden bg-[#0a0b1e] ${className}`}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
      >
        <AnimatePresence initial={false} custom={direction} mode="popLayout">
          <motion.div
            key={activePhoto.id || index}
            custom={direction}
            variants={slideVariants}
            initial="enter"
            animate="center"
            exit="exit"
            className="absolute inset-0 h-full w-full"
          >
            <VenueVisual
              src={activePhoto.url}
              theme={theme}
              angle={activePhoto.angle}
              venueName={venueName}
              className="h-full w-full"
            />
          </motion.div>
        </AnimatePresence>

        {isMulti && (
          <>
            <div className="pointer-events-none absolute top-2.5 right-2.5 z-10 inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#0a0b1e]/80 px-2 py-1 text-[11px] font-semibold text-white backdrop-blur-md">
              <Images className="h-3 w-3 text-[#f5c04a]" />
              <span className="font-mono-num">
                {String(index + 1).padStart(2, '0')}/{String(safePhotos.length).padStart(2, '0')}
              </span>
            </div>

            <button
              type="button"
              onClick={handlePrev}
              aria-label={`Previous photo of ${venueName}`}
              className="absolute left-2 top-1/2 -translate-y-1/2 z-10 flex h-8 w-8 items-center justify-center rounded-full border border-white/20 bg-[#0a0b1e]/80 text-white opacity-90 sm:opacity-0 sm:group-hover:opacity-100 hover:border-[#f5c04a] hover:text-[#f5c04a] transition-all backdrop-blur-md"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleNext}
              aria-label={`Next photo of ${venueName}`}
              className="absolute right-2 top-1/2 -translate-y-1/2 z-10 flex h-8 w-8 items-center justify-center rounded-full border border-white/20 bg-[#0a0b1e]/80 text-white opacity-90 sm:opacity-0 sm:group-hover:opacity-100 hover:border-[#f5c04a] hover:text-[#f5c04a] transition-all backdrop-blur-md"
            >
              <ChevronRight className="h-4 w-4" />
            </button>

            <div className="absolute bottom-2.5 left-3 right-3 z-10 flex items-center justify-between gap-2">
              <span className="truncate rounded-md bg-[#0a0b1e]/75 px-2 py-0.5 text-[10px] font-medium capitalize text-[#c5cae3] backdrop-blur-sm">
                {activePhoto.angle}
              </span>
              <div className="flex items-center gap-1">
                {safePhotos.map((photo, idx) => (
                  <button
                    key={photo.id || idx}
                    type="button"
                    aria-label={`View slide ${idx + 1}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      goTo(idx);
                    }}
                    className={`h-1.5 rounded-full transition-all ${
                      idx === index
                        ? 'w-5 bg-[#f5c04a]'
                        : 'w-1.5 bg-white/45 hover:bg-white/80'
                    }`}
                  />
                ))}
              </div>
            </div>
          </>
        )}
      </div>
    );
  }

  const lightboxModal = (
    <AnimatePresence>
      {lightboxOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25 }}
          role="dialog"
          aria-modal="true"
          aria-label={`${venueName} full gallery`}
          className="fixed inset-0 z-50 flex flex-col justify-between bg-[#060811]/95 backdrop-blur-md p-4 sm:p-8"
        >
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#f5c04a]">
                {venueName}
              </p>
              <p className="text-sm text-[#c5cae3] mt-0.5">
                {activePhoto.caption || `${venueName} — ${activePhoto.angle}`}
              </p>
            </div>
            <div className="flex items-center gap-3">
              {isMulti && (
                <span className="font-mono-num text-xs text-[#848ab0]">
                  {String(index + 1).padStart(2, '0')} / {String(safePhotos.length).padStart(2, '0')}
                </span>
              )}
              <button
                type="button"
                onClick={() => setLightboxOpen(false)}
                aria-label="Close fullscreen gallery"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-white/15 bg-white/5 text-white hover:border-[#f5c04a] hover:text-[#f5c04a]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          <div className="relative my-4 flex-1 flex items-center justify-center overflow-hidden rounded-2xl border border-white/10 bg-[#0a0b1e]">
            <AnimatePresence initial={false} custom={direction} mode="popLayout">
              <motion.div
                key={`lb-${activePhoto.id || index}`}
                custom={direction}
                variants={slideVariants}
                initial="enter"
                animate="center"
                exit="exit"
                className="h-full w-full"
              >
                <VenueVisual
                  src={activePhoto.url}
                  theme={theme}
                  angle={activePhoto.angle}
                  venueName={venueName}
                  className="h-full w-full"
                />
              </motion.div>
            </AnimatePresence>

            {isMulti && (
              <>
                <button
                  type="button"
                  onClick={handlePrev}
                  aria-label="Previous photo"
                  className="absolute left-4 top-1/2 -translate-y-1/2 min-h-[48px] min-w-[48px] flex items-center justify-center rounded-full border border-white/20 bg-[#0a0b1e]/80 text-white hover:border-[#f5c04a] hover:text-[#f5c04a]"
                >
                  <ChevronLeft className="h-6 w-6" />
                </button>
                <button
                  type="button"
                  onClick={handleNext}
                  aria-label="Next photo"
                  className="absolute right-4 top-1/2 -translate-y-1/2 min-h-[48px] min-w-[48px] flex items-center justify-center rounded-full border border-white/20 bg-[#0a0b1e]/80 text-white hover:border-[#f5c04a] hover:text-[#f5c04a]"
                >
                  <ChevronRight className="h-6 w-6" />
                </button>
              </>
            )}
          </div>

          {isMulti && (
            <div className="flex items-center justify-center gap-2 overflow-x-auto pb-1">
              {safePhotos.map((p, idx) => (
                <button
                  key={`lb-thumb-${p.id || idx}`}
                  type="button"
                  onClick={() => goTo(idx)}
                  className={`h-14 w-20 shrink-0 rounded-lg overflow-hidden border transition-all ${
                    idx === index
                      ? 'border-[#f5c04a] ring-2 ring-[#f5c04a]/40'
                      : 'border-white/15 opacity-60 hover:opacity-100'
                  }`}
                >
                  <VenueVisual
                    src={p.url}
                    theme={theme}
                    angle={p.angle}
                    venueName={venueName}
                    className="h-full w-full"
                  />
                </button>
              ))}
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );

  // ============================================================================
  // FULLSCREEN BACKDROP VARIANT (Edge-to-Edge Venue Stage + Scroll-Over Hero)
  // ============================================================================
  if (variant === 'fullscreen') {
    return (
      <>
        {/* Fixed Edge-to-Edge Full-Screen Venue Photography Stage */}
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#070817]"
        >
          <motion.div
            style={prefersReducedMotion ? undefined : { scale: backdropScale }}
            className="absolute inset-0 h-full w-full will-change-transform"
          >
            <AnimatePresence initial={false} custom={direction} mode="popLayout">
              <motion.div
                key={activePhoto.id || index}
                custom={direction}
                variants={slideVariants}
                initial="enter"
                animate="center"
                exit="exit"
                className="absolute inset-0 h-full w-full"
              >
                <VenueVisual
                  src={activePhoto.url}
                  theme={theme}
                  angle={activePhoto.angle}
                  venueName={venueName}
                  className="h-full w-full"
                />
              </motion.div>
            </AnimatePresence>
          </motion.div>

          {/* Architectural Vignette for Crisp Contrast */}
          <div className="absolute inset-0 bg-gradient-to-b from-[#070817]/30 via-transparent to-[#070817]/48" />
          <div className="absolute inset-0 bg-gradient-to-r from-[#070817]/18 via-transparent to-[#070817]/18" />

          {/* Scroll-Reactive Deep Midnight Tint as Details Scroll Into View */}
          <motion.div
            style={{ opacity: scrollScrimOpacity }}
            className="absolute inset-0 bg-[#070817]"
          />
        </div>

        {/* Full-Screen First-Viewport Hero Layer */}
        <div
          tabIndex={isMulti ? 0 : undefined}
          onKeyDown={(e) => {
            if (!isMulti) return;
            if (e.key === 'ArrowRight') handleNext();
            else if (e.key === 'ArrowLeft') handlePrev();
          }}
          aria-roledescription={isMulti ? 'carousel' : undefined}
          aria-label={`${venueName} full-screen photography showcase`}
          className={`relative z-10 mx-auto max-w-6xl px-4 sm:px-8 pt-5 pb-8 min-h-[calc(100svh-7.5rem)] flex flex-col justify-between focus:outline-none ${className}`}
        >
          {/* Top Floating Controls Row (Icon-Only on Transparent Background) */}
          <div className="flex items-center justify-between gap-3">
            <div>{heroTopLeft}</div>

            <div>
              {isMulti && !prefersReducedMotion && (
                <button
                  type="button"
                  onClick={() => setIsPlaying((p) => !p)}
                  aria-label={isPlaying ? 'Pause slideshow' : 'Play slideshow'}
                  className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-full bg-transparent text-white/90 hover:text-[#f5c04a] transition-colors drop-shadow-[0_2px_8px_rgba(0,0,0,0.75)]"
                >
                  {isPlaying ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5" />}
                </button>
              )}
            </div>
          </div>

          {/* Open Center Stage for Photo Appreciation, Drag/Swipe & Minimal Edge Arrows */}
          <motion.div
            drag={isMulti ? 'x' : false}
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={0.14}
            onDragEnd={(_event, info) => {
              if (!isMulti) return;
              if (info.offset.x < -50) handleNext();
              else if (info.offset.x > 50) handlePrev();
            }}
            className={`relative flex-1 min-h-[160px] sm:min-h-[240px] flex items-center justify-between py-4 ${
              isMulti ? 'cursor-grab active:cursor-grabbing' : ''
            }`}
          >
            {isMulti && (
              <>
                <button
                  type="button"
                  onClick={handlePrev}
                  aria-label="Previous slide"
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full bg-transparent text-white/85 hover:text-[#f5c04a] transition-colors drop-shadow-[0_2px_8px_rgba(0,0,0,0.75)]"
                >
                  <ChevronLeft className="h-6 w-6" />
                </button>
                <button
                  type="button"
                  onClick={handleNext}
                  aria-label="Next slide"
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full bg-transparent text-white/85 hover:text-[#f5c04a] transition-colors drop-shadow-[0_2px_8px_rgba(0,0,0,0.75)]"
                >
                  <ChevronRight className="h-6 w-6" />
                </button>
              </>
            )}
          </motion.div>

          {/* Bottom Translucent Hero Overview & Gallery Controls Dock */}
          <div className="vz-glass-panel rounded-2xl p-5 sm:p-7 space-y-5">
            {heroOverlay}

            <div className="border-t border-white/10 pt-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <AnimatePresence mode="wait">
                  <motion.p
                    key={activePhoto.caption || activePhoto.id}
                    initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
                    transition={{ duration: 0.35, ease: FORMAL_EASE }}
                    className="font-display text-sm sm:text-base font-medium text-[#f5f6fb]"
                  >
                    {activePhoto.caption || `${venueName} — ${activePhoto.angle}`}
                  </motion.p>
                </AnimatePresence>

                {basePhotos.length > 1 && availableAngles.length > 1 && (
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {(['all', ...availableAngles] as AngleFilter[]).map((angle) => (
                      <button
                        key={angle}
                        type="button"
                        onClick={() => {
                          setAngleFilter(angle);
                          setIndex(0);
                        }}
                        className={`min-h-[30px] rounded-lg px-2.5 text-[11px] font-semibold capitalize transition-colors ${
                          angleFilter === angle
                            ? 'bg-[#f5c04a] text-[#0a0b1e]'
                            : 'bg-[#0a0b1e]/35 border border-white/15 text-[#c5cae3] hover:border-[#f5c04a]/60 hover:text-white'
                        }`}
                      >
                        {angle}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {isMulti && (
                <div className="flex items-center gap-2.5 overflow-x-auto pb-0.5">
                  {safePhotos.map((photo, idx) => {
                    const active = idx === index;
                    return (
                      <button
                        key={photo.id || idx}
                        type="button"
                        onClick={() => goTo(idx)}
                        aria-label={`Select photo ${idx + 1}: ${photo.caption || photo.angle}`}
                        className={`group relative shrink-0 w-24 sm:w-28 rounded-xl overflow-hidden border transition-all text-left ${
                          active
                            ? 'border-[#f5c04a] ring-2 ring-[#f5c04a]/35'
                            : 'border-white/15 opacity-75 hover:opacity-100 hover:border-white/35'
                        }`}
                      >
                        <VenueVisual
                          src={photo.url}
                          theme={theme}
                          angle={photo.angle}
                          venueName={venueName}
                          className="h-12 w-full"
                        />
                        <div className="bg-[#080a1b]/55 px-2 py-1 flex items-center justify-between gap-1">
                          <span className="text-[10px] font-medium capitalize text-[#c5cae3] truncate">
                            {photo.angle}
                          </span>
                          <span
                            className={`font-mono-num text-[10px] ${
                              active ? 'text-[#f5c04a] font-semibold' : 'text-[#848ab0]'
                            }`}
                          >
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {shouldAutoAdvance && (
                <div className="h-[2px] w-full overflow-hidden rounded-full bg-white/15">
                  <motion.div
                    key={`fs-progress-${index}-${isPlaying}-${angleFilter}`}
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: 1 }}
                    transition={{ duration: SLIDE_INTERVAL_MS / 1000, ease: 'linear' }}
                    style={{ transformOrigin: 'left center' }}
                    className="h-full w-full bg-[#f5c04a]"
                  />
                </div>
              )}
            </div>
          </div>
        </div>

        {lightboxModal}
      </>
    );
  }

  // ============================================================================
  // DETAIL VARIANT (Single Showcase Frame OR Formally Animated Slideshow)
  // ============================================================================
  return (
    <div className={`rounded-2xl border border-white/10 bg-[#111827] overflow-hidden ${className}`}>
      {/* Angle Filter Header (Only shown if multi-photo spans 2+ distinct angles) */}
      {basePhotos.length > 1 && availableAngles.length > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#0d0f27] px-4 py-2.5">
          <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#848ab0]">
            Architectural Perspectives
          </span>
          <div className="flex items-center gap-1.5">
            {(['all', ...availableAngles] as AngleFilter[]).map((angle) => (
              <button
                key={angle}
                type="button"
                onClick={() => {
                  setAngleFilter(angle);
                  setIndex(0);
                }}
                className={`min-h-[30px] rounded-lg px-2.5 text-[11px] font-semibold capitalize transition-colors ${
                  angleFilter === angle
                    ? 'bg-[#f5c04a] text-[#0a0b1e]'
                    : 'bg-[#111827] border border-white/10 text-[#c5cae3] hover:border-[#f5c04a]/60 hover:text-white'
                }`}
              >
                {angle}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Primary Stage Frame */}
      <div
        tabIndex={isMulti ? 0 : undefined}
        onKeyDown={(e) => {
          if (!isMulti) return;
          if (e.key === 'ArrowRight') handleNext();
          else if (e.key === 'ArrowLeft') handlePrev();
        }}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        aria-roledescription={isMulti ? 'carousel' : undefined}
        aria-label={`${venueName} photography showcase`}
        className="relative h-64 sm:h-96 w-full overflow-hidden bg-[#0a0b1e] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f5c04a]"
      >
        <AnimatePresence initial={false} custom={direction} mode="popLayout">
          <motion.div
            key={activePhoto.id || index}
            custom={direction}
            variants={slideVariants}
            initial="enter"
            animate="center"
            exit="exit"
            drag={isMulti ? 'x' : false}
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={0.18}
            onDragEnd={(_event, info) => {
              if (!isMulti) return;
              if (info.offset.x < -50) handleNext();
              else if (info.offset.x > 50) handlePrev();
            }}
            className="absolute inset-0 h-full w-full cursor-grab active:cursor-grabbing"
          >
            <VenueVisual
              src={activePhoto.url}
              theme={theme}
              angle={activePhoto.angle}
              venueName={venueName}
              className="h-full w-full"
            />
          </motion.div>
        </AnimatePresence>

        {/* Top Metadata & Controls Bar */}
        <div className="pointer-events-none absolute top-0 left-0 right-0 z-10 flex items-center justify-between gap-3 p-3.5 sm:p-4">
          <div className="pointer-events-auto inline-flex items-center gap-2 rounded-lg border border-white/15 bg-[#0a0b1e]/75 px-3 py-1.5 text-xs backdrop-blur-md">
            {isMulti && (
              <>
                <span className="font-mono-num font-semibold text-[#f5c04a]">
                  {String(index + 1).padStart(2, '0')} / {String(safePhotos.length).padStart(2, '0')}
                </span>
                <span className="text-white/25" aria-hidden="true">
                  |
                </span>
              </>
            )}
            <span className="capitalize font-medium text-white">{activePhoto.angle}</span>
          </div>

          <div className="pointer-events-auto flex items-center gap-2">
            {isMulti && !prefersReducedMotion && (
              <button
                type="button"
                onClick={() => setIsPlaying((p) => !p)}
                aria-label={isPlaying ? 'Pause slideshow' : 'Play slideshow'}
                className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#0a0b1e]/75 px-2.5 text-xs font-medium text-white hover:border-[#f5c04a] hover:text-[#f5c04a] transition-colors backdrop-blur-md"
              >
                {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                <span className="hidden sm:inline">{isPlaying ? 'Pause' : 'Autoplay'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setLightboxOpen(true)}
              aria-label="Expand gallery view"
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border border-white/15 bg-[#0a0b1e]/75 text-white hover:border-[#f5c04a] hover:text-[#f5c04a] transition-colors backdrop-blur-md"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Left / Right Navigation Arrows (Multi-Photo Only) */}
        {isMulti && (
          <>
            <button
              type="button"
              onClick={handlePrev}
              aria-label="Previous slide"
              className="absolute left-3 top-1/2 -translate-y-1/2 z-10 flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-white/20 bg-[#0a0b1e]/75 text-white hover:border-[#f5c04a] hover:text-[#f5c04a] transition-colors backdrop-blur-md"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={handleNext}
              aria-label="Next slide"
              className="absolute right-3 top-1/2 -translate-y-1/2 z-10 flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-white/20 bg-[#0a0b1e]/75 text-white hover:border-[#f5c04a] hover:text-[#f5c04a] transition-colors backdrop-blur-md"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </>
        )}

        {/* Bottom Caption Bar + Formal Gold Progress Bar */}
        <div className="pointer-events-none absolute bottom-0 left-0 right-0 z-10 bg-gradient-to-t from-[#08091a]/95 via-[#08091a]/65 to-transparent px-4 pt-8 pb-3.5">
          <div className="flex items-end justify-between gap-4">
            <AnimatePresence mode="wait">
              <motion.p
                key={activePhoto.caption || activePhoto.id}
                initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
                transition={{ duration: 0.35, ease: FORMAL_EASE }}
                className="font-display text-sm sm:text-base font-medium text-white"
              >
                {activePhoto.caption || `${venueName} — ${activePhoto.angle}`}
              </motion.p>
            </AnimatePresence>

            {isMulti && (
              <div className="pointer-events-auto flex items-center gap-1.5 shrink-0">
                {safePhotos.map((p, idx) => (
                  <button
                    key={p.id || idx}
                    type="button"
                    aria-label={`Jump to slide ${idx + 1}`}
                    onClick={() => goTo(idx)}
                    className={`h-1.5 rounded-full transition-all ${
                      idx === index ? 'w-6 bg-[#f5c04a]' : 'w-2 bg-white/35 hover:bg-white/65'
                    }`}
                  />
                ))}
              </div>
            )}
          </div>

          {shouldAutoAdvance && (
            <div className="mt-2.5 h-[2px] w-full overflow-hidden rounded-full bg-white/15">
              <motion.div
                key={`progress-${index}-${isPlaying}-${angleFilter}`}
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: SLIDE_INTERVAL_MS / 1000, ease: 'linear' }}
                style={{ transformOrigin: 'left center' }}
                className="h-full w-full bg-[#f5c04a]"
              />
            </div>
          )}
        </div>
      </div>

      {/* Formal Thumbnail Filmstrip (Multi-Photo Only) */}
      {isMulti && (
        <div className="border-t border-white/10 bg-[#0d0f27] p-3">
          <div className="flex items-center gap-2.5 overflow-x-auto pb-0.5">
            {safePhotos.map((photo, idx) => {
              const active = idx === index;
              return (
                <button
                  key={photo.id || idx}
                  type="button"
                  onClick={() => goTo(idx)}
                  aria-label={`Select photo ${idx + 1}: ${photo.caption || photo.angle}`}
                  className={`group relative shrink-0 w-24 sm:w-28 rounded-xl overflow-hidden border transition-all text-left ${
                    active
                      ? 'border-[#f5c04a] ring-2 ring-[#f5c04a]/30'
                      : 'border-white/10 opacity-70 hover:opacity-100 hover:border-white/30'
                  }`}
                >
                  <VenueVisual
                    src={photo.url}
                    theme={theme}
                    angle={photo.angle}
                    venueName={venueName}
                    className="h-14 w-full"
                  />
                  <div className="bg-[#0a0b1e] px-2 py-1 flex items-center justify-between gap-1">
                    <span className="text-[10px] font-medium capitalize text-[#c5cae3] truncate">
                      {photo.angle}
                    </span>
                    <span
                      className={`font-mono-num text-[10px] ${
                        active ? 'text-[#f5c04a] font-semibold' : 'text-[#848ab0]'
                      }`}
                    >
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {lightboxModal}
    </div>
  );
};
