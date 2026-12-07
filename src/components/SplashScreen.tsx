import React, { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';

interface SplashScreenProps {
  onExiting?: () => void;
  onComplete: () => void;
}

const LOGO_SRC = '/assets/aistudio/Gemini_Generated_Image_n9qab7n9qab7n9qa_b68ebdfd.jpg';
const EASE_CINEMATIC = [0.22, 1, 0.36, 1] as const;

// Soft radial feather so the #101F34 image background blends seamlessly into #0D1B2A
const FEATHER_MASK: React.CSSProperties = {
  WebkitMaskImage:
    'radial-gradient(ellipse 72% 72% at 50% 50%, #000 58%, transparent 100%)',
  maskImage:
    'radial-gradient(ellipse 72% 72% at 50% 50%, #000 58%, transparent 100%)',
};

export const SplashScreen: React.FC<SplashScreenProps> = ({ onExiting, onComplete }) => {
  const prefersReducedMotion = useReducedMotion();
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    const holdMs = prefersReducedMotion ? 1100 : 5400;
    const fadeMs = prefersReducedMotion ? 450 : 650;

    const fadeTimer = window.setTimeout(() => {
      setExiting(true);
      onExiting?.();
    }, holdMs);

    const doneTimer = window.setTimeout(() => {
      onComplete();
    }, holdMs + fadeMs);

    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(doneTimer);
    };
  }, [onComplete, onExiting, prefersReducedMotion]);

  const handleSkip = () => {
    if (exiting) return;
    setExiting(true);
    onExiting?.();
    window.setTimeout(onComplete, 420);
  };

  return (
    <motion.div
      initial={{ opacity: 1 }}
      animate={{ opacity: exiting ? 0 : 1 }}
      transition={{ duration: prefersReducedMotion ? 0.45 : 0.65, ease: EASE_CINEMATIC }}
      className="fixed inset-0 z-[100] flex items-center justify-center overflow-hidden select-none"
      style={{ backgroundColor: '#0D1B2A', willChange: 'opacity' }}
      role="dialog"
      aria-label="VENUZA Event Venue Booking Splash Screen"
    >
      {/* 1. Background Atmospheric Blue Center Glow (GPU transform + opacity only) */}
      <motion.div
        aria-hidden="true"
        initial={{ opacity: 0, scale: 0.75 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: prefersReducedMotion ? 0.4 : 1.25, ease: EASE_CINEMATIC }}
        className="pointer-events-none absolute inset-0"
        style={{
          willChange: 'transform, opacity',
          background:
            'radial-gradient(circle 520px at 50% 50%, rgba(28, 78, 138, 0.34) 0%, rgba(18, 44, 78, 0.16) 45%, rgba(13, 27, 42, 0) 78%)',
        }}
      />

      {/* Centered 16:9 / 1024x558 Exact Logo Stage */}
      <div className="relative w-full max-w-[1024px] px-4 sm:px-8">
        <div
          className="relative mx-auto w-full overflow-hidden"
          style={{ aspectRatio: '1024 / 558' }}
        >
          {/* Gentle ambient emblem aura (static radial gradient, opacity-only animation) */}
          <motion.div
            aria-hidden="true"
            initial={{ opacity: 0, scale: 0.9 }}
            animate={
              prefersReducedMotion
                ? { opacity: 0.6, scale: 1 }
                : { opacity: [0, 0.85, 0.55], scale: [0.9, 1.05, 1] }
            }
            transition={{
              delay: prefersReducedMotion ? 0 : 4.0,
              duration: prefersReducedMotion ? 0.4 : 1.4,
              ease: 'easeInOut',
            }}
            className="pointer-events-none absolute rounded-full"
            style={{
              left: '21%',
              top: '25%',
              width: '25%',
              height: '50%',
              willChange: 'transform, opacity',
              background:
                'radial-gradient(circle, rgba(245,192,74,0.22) 0%, rgba(56,130,218,0.14) 50%, transparent 74%)',
            }}
          />

          {/* 2 & 3. Emblem Container with smooth GPU settle scale (1.06 -> 1.0) */}
          <motion.div
            initial={prefersReducedMotion ? { scale: 1 } : { scale: 1.06 }}
            animate={{ scale: 1 }}
            transition={{
              delay: prefersReducedMotion ? 0 : 1.7,
              duration: prefersReducedMotion ? 0.3 : 1.1,
              ease: EASE_CINEMATIC,
            }}
            className="absolute inset-0 origin-[33.6%_50%]"
            style={{ willChange: 'transform' }}
          >
            {/* 2a. Thin golden light streak tracing the emblem (no expensive SVG feGaussianBlur) */}
            {!prefersReducedMotion && (
              <svg
                viewBox="0 0 1024 558"
                className="pointer-events-none absolute inset-0 h-full w-full"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient id="vz-streak-gold" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#F59E0B" stopOpacity="0" />
                    <stop offset="50%" stopColor="#FFE29A" stopOpacity="1" />
                    <stop offset="100%" stopColor="#F5C04A" stopOpacity="0.9" />
                  </linearGradient>
                </defs>

                {/* Soft outer halo + crisp inner V-shape trace */}
                <motion.path
                  d="M 288 232 L 330 334 L 368 260"
                  fill="none"
                  stroke="#F5C04A"
                  strokeOpacity="0.35"
                  strokeWidth="7"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  initial={{ pathLength: 0, opacity: 0 }}
                  animate={{ pathLength: 1, opacity: [0, 0.8, 0] }}
                  transition={{ delay: 0.5, duration: 1.2, times: [0, 0.7, 1], ease: EASE_CINEMATIC }}
                />
                <motion.path
                  d="M 288 232 L 330 334 L 368 260"
                  fill="none"
                  stroke="url(#vz-streak-gold)"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  initial={{ pathLength: 0, opacity: 0 }}
                  animate={{ pathLength: 1, opacity: [0, 1, 0] }}
                  transition={{ delay: 0.5, duration: 1.2, times: [0, 0.7, 1], ease: EASE_CINEMATIC }}
                />

                {/* Upward arrow trace (illuminates last) */}
                <motion.path
                  d="M 332 332 L 392 226 M 364 234 L 392 226 L 394 256"
                  fill="none"
                  stroke="#FFE6A3"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  initial={{ pathLength: 0, opacity: 0 }}
                  animate={{ pathLength: 1, opacity: [0, 1, 0] }}
                  transition={{ delay: 1.3, duration: 0.95, times: [0, 0.7, 1], ease: EASE_CINEMATIC }}
                />

                {/* Circular outline golden-blue glow ring */}
                <motion.circle
                  cx="344"
                  cy="279"
                  r="95"
                  fill="none"
                  stroke="#93C5FD"
                  strokeOpacity="0.45"
                  strokeWidth="1.5"
                  initial={{ pathLength: 0, opacity: 0 }}
                  animate={{ pathLength: 1, opacity: [0, 0.75, 0.15] }}
                  transition={{ delay: 1.75, duration: 1.1, ease: EASE_CINEMATIC }}
                />
              </svg>
            )}

            {/* 2b. Exact original V-shaped symbol (left half of emblem) */}
            <motion.img
              src={LOGO_SRC}
              alt=""
              aria-hidden="true"
              initial={{ opacity: prefersReducedMotion ? 1 : 0 }}
              animate={{ opacity: 1 }}
              transition={{
                delay: prefersReducedMotion ? 0 : 0.85,
                duration: prefersReducedMotion ? 0.3 : 0.8,
                ease: EASE_CINEMATIC,
              }}
              className="pointer-events-none absolute inset-0 h-full w-full object-contain"
              style={{
                ...FEATHER_MASK,
                willChange: 'opacity',
                clipPath: 'polygon(26% 36%, 35.2% 36%, 35.2% 65%, 26% 65%)',
              }}
            />

            {/* 2c. Exact original upward arrow element (illuminates last) */}
            <motion.img
              src={LOGO_SRC}
              alt=""
              aria-hidden="true"
              initial={{ opacity: prefersReducedMotion ? 1 : 0 }}
              animate={{ opacity: 1 }}
              transition={{
                delay: prefersReducedMotion ? 0 : 1.45,
                duration: prefersReducedMotion ? 0.3 : 0.7,
                ease: EASE_CINEMATIC,
              }}
              className="pointer-events-none absolute inset-0 h-full w-full object-contain"
              style={{
                ...FEATHER_MASK,
                willChange: 'opacity',
                clipPath: 'polygon(34.2% 36%, 41% 36%, 41% 65%, 34.2% 65%)',
              }}
            />

            {/* 3. Exact original circular outline surrounding the emblem */}
            <motion.img
              src={LOGO_SRC}
              alt=""
              aria-hidden="true"
              initial={{ opacity: prefersReducedMotion ? 1 : 0 }}
              animate={{ opacity: 1 }}
              transition={{
                delay: prefersReducedMotion ? 0 : 1.8,
                duration: prefersReducedMotion ? 0.3 : 0.85,
                ease: EASE_CINEMATIC,
              }}
              className="pointer-events-none absolute inset-0 h-full w-full object-contain"
              style={{
                ...FEATHER_MASK,
                willChange: 'opacity',
                clipPath: 'circle(19.5% at 33.6% 50%)',
              }}
            />
          </motion.div>

          {/* 4. Brand Name Reveal ("VENUZA") left-to-right via GPU curtain + horizontal settle */}
          <motion.div
            initial={prefersReducedMotion ? { opacity: 1, x: 0 } : { opacity: 0, x: -14 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{
              delay: prefersReducedMotion ? 0 : 2.45,
              duration: prefersReducedMotion ? 0.3 : 0.95,
              ease: EASE_CINEMATIC,
            }}
            className="pointer-events-none absolute inset-0 overflow-hidden"
            style={{
              willChange: 'transform, opacity',
              clipPath: 'inset(42% 22% 45% 43%)',
            }}
          >
            <img
              src={LOGO_SRC}
              alt=""
              aria-hidden="true"
              className="h-full w-full object-contain"
              style={FEATHER_MASK}
            />
            {/* Sliding #0D1B2A curtain for smooth 60fps left-to-right reveal without clip-path repaint */}
            {!prefersReducedMotion && (
              <motion.div
                aria-hidden="true"
                initial={{ scaleX: 1 }}
                animate={{ scaleX: 0 }}
                transition={{ delay: 2.45, duration: 0.95, ease: EASE_CINEMATIC }}
                className="absolute inset-0 origin-right"
                style={{ backgroundColor: '#101F34', willChange: 'transform' }}
              />
            )}
          </motion.div>

          {/* Metallic glint on the gold accent of the letter V in VENUZA */}
          {!prefersReducedMotion && (
            <motion.div
              aria-hidden="true"
              initial={{ opacity: 0, x: '-20%' }}
              animate={{ opacity: [0, 0.85, 0], x: ['-20%', '130%'] }}
              transition={{ delay: 3.15, duration: 0.7, ease: 'easeInOut' }}
              className="pointer-events-none absolute"
              style={{
                left: '45.6%',
                top: '44%',
                width: '4.2%',
                height: '10%',
                willChange: 'transform, opacity',
                background:
                  'linear-gradient(110deg, transparent 0%, rgba(255, 240, 194, 0.75) 50%, transparent 100%)',
              }}
            />
          )}

          {/* 5. Tagline Reveal ("EVENT VENUE BOOKING") with warm champagne-gold illumination */}
          <motion.div
            initial={prefersReducedMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{
              delay: prefersReducedMotion ? 0 : 3.3,
              duration: prefersReducedMotion ? 0.3 : 0.8,
              ease: EASE_CINEMATIC,
            }}
            className="pointer-events-none absolute inset-0"
            style={{
              willChange: 'transform, opacity',
              clipPath: 'inset(54% 25% 40% 46%)',
            }}
          >
            <img
              src={LOGO_SRC}
              alt=""
              aria-hidden="true"
              className="h-full w-full object-contain"
              style={FEATHER_MASK}
            />
          </motion.div>

          {/* 6. Full exact logo composite + final diagonal golden light sweep */}
          <motion.img
            src={LOGO_SRC}
            alt="VENUZA — EVENT VENUE BOOKING"
            initial={{ opacity: prefersReducedMotion ? 1 : 0 }}
            animate={{ opacity: 1 }}
            transition={{
              delay: prefersReducedMotion ? 0 : 3.95,
              duration: prefersReducedMotion ? 0.3 : 0.4,
            }}
            className="pointer-events-none absolute inset-0 h-full w-full object-contain"
            style={{ ...FEATHER_MASK, willChange: 'opacity' }}
          />

          {!prefersReducedMotion && (
            <motion.div
              aria-hidden="true"
              initial={{ x: '-35%', opacity: 0 }}
              animate={{ x: ['-35%', '125%'], opacity: [0, 0.7, 0] }}
              transition={{ delay: 4.0, duration: 0.9, ease: [0.4, 0, 0.2, 1] }}
              className="pointer-events-none absolute inset-y-[26%] w-[24%]"
              style={{
                willChange: 'transform, opacity',
                background:
                  'linear-gradient(105deg, transparent 0%, rgba(255, 224, 145, 0.28) 48%, rgba(255, 255, 255, 0.4) 50%, rgba(245, 192, 74, 0.2) 54%, transparent 100%)',
              }}
            />
          )}
        </div>
      </div>

      {/* Discreet Skip button */}
      <button
        type="button"
        onClick={handleSkip}
        className="absolute bottom-6 right-6 rounded-full border border-white/15 bg-white/5 px-4 py-1.5 text-xs font-medium tracking-wider text-slate-300/80 transition-colors hover:border-[#f5c04a]/45 hover:text-[#f5c04a]"
      >
        Skip
      </button>
    </motion.div>
  );
};
