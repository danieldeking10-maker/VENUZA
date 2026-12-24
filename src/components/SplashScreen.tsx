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
      {/* Flat deep navy canvas */}

      {/* Centered 16:9 / 1024x558 Exact Logo Stage */}
      <div className="relative w-full max-w-[1024px] px-4 sm:px-8">
        <div
          className="relative mx-auto w-full overflow-hidden"
          style={{ aspectRatio: '1024 / 558' }}
        >
          {/* Ambient emblem container */}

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
                {/* Crisp inner V-shape trace */}
                <motion.path
                  d="M 288 232 L 330 334 L 368 260"
                  fill="none"
                  stroke="#F5C04A"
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
              width={1024}
              height={558}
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

          {/* Wordmark reveal complete */}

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
              width={1024}
              height={558}
              aria-hidden="true"
              className="h-full w-full object-contain"
              style={FEATHER_MASK}
            />
          </motion.div>

          {/* 6. Full exact logo composite */}
          <motion.img
            src={LOGO_SRC}
            alt="VENUZA: Event Venue Booking"
            width={1024}
            height={558}
            initial={{ opacity: prefersReducedMotion ? 1 : 0 }}
            animate={{ opacity: 1 }}
            transition={{
              delay: prefersReducedMotion ? 0 : 3.95,
              duration: prefersReducedMotion ? 0.3 : 0.4,
            }}
            className="pointer-events-none absolute inset-0 h-full w-full object-contain"
            style={{ ...FEATHER_MASK, willChange: 'opacity' }}
          />
        </div>
      </div>

      {/* Discreet Skip button */}
      <button
        type="button"
        onClick={handleSkip}
        className="absolute bottom-6 right-6 min-h-[44px] rounded-lg border border-white/20 bg-[#0d1024] px-5 text-xs font-semibold text-[#cbd5e1] transition-colors hover:border-[#f5c04a] hover:text-white"
      >
        Skip intro
      </button>
    </motion.div>
  );
};
