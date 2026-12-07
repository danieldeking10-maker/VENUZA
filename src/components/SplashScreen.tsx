import React, { useCallback, useEffect, useState } from 'react';

export const SPLASH_LOGO_SRC =
  '/assets/aistudio/Gemini_Generated_Image_n9qab7n9qab7n9qa_b68ebdfd.jpg';

interface SplashScreenProps {
  onComplete: () => void;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({ onComplete }) => {
  const [ready, setReady] = useState(false);
  const [exiting, setExiting] = useState(false);
  const [skipped, setSkipped] = useState(false);
  const [reducedMotion] = useState(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false,
  );

  const triggerExit = useCallback((isSkip = false) => {
    if (isSkip) setSkipped(true);
    setExiting((prev) => (prev ? prev : true));
  }, []);

  // Preload & decode the exact brand asset so the cinematic sequence starts flicker-free
  useEffect(() => {
    let cancelled = false;
    const img = new Image();
    img.src = SPLASH_LOGO_SRC;

    const markReady = () => {
      if (!cancelled) setReady(true);
    };

    if (img.complete && img.naturalWidth > 0) {
      markReady();
    } else {
      img.onload = () => {
        if (typeof img.decode === 'function') {
          img.decode().then(markReady, markReady);
        } else {
          markReady();
        }
      };
      img.onerror = markReady;
    }

    const safety = window.setTimeout(markReady, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(safety);
    };
  }, []);

  // Sequence timing:
  // 0.0s-0.9s: Midnight-navy dark start + blue center glow
  // 0.65s-2.4s: Golden V streak & V reveal, followed by upward arrow illumination
  // 1.85s-2.95s: Circular outline glow + smooth emblem settle
  // 2.65s-3.85s: Left-to-right "VENUZA" reveal + metallic gold V reflection
  // 3.55s-4.25s: Champagne-gold "EVENT VENUE BOOKING" tagline fade-in
  // 4.2s-4.8s: Golden light sweep + gentle emblem aura
  // 4.8s-5.8s: ~1.0s clean hold on completed logo
  // 5.8s-6.5s: Smooth fade transition into homepage / sign-in entrance
  useEffect(() => {
    if (!ready || exiting) return;
    const holdEndMs = reducedMotion ? 1400 : 5800;
    const timer = window.setTimeout(() => {
      triggerExit(false);
    }, holdEndMs);
    return () => window.clearTimeout(timer);
  }, [ready, exiting, reducedMotion, triggerExit]);

  useEffect(() => {
    if (!exiting) return;
    const finishMs = skipped || reducedMotion ? 220 : 700;
    const timer = window.setTimeout(() => {
      onComplete();
    }, finishMs);
    return () => window.clearTimeout(timer);
  }, [exiting, skipped, reducedMotion, onComplete]);

  return (
    <div
      role="region"
      aria-label="Venuza brand entrance"
      className={`fixed inset-0 z-50 flex items-center justify-center overflow-hidden bg-[#0D1B2A] select-none ${
        ready ? 'vz-splash-playing' : ''
      } ${
        exiting
          ? `${skipped ? 'vz-splash-skipping' : 'vz-splash-exiting'} pointer-events-none`
          : ''
      }`}
    >
      {/* Hidden semantic fallback image ensuring standard img preload/alt metadata */}
      <img
        src={SPLASH_LOGO_SRC}
        alt="VENUZA – Event Venue Booking"
        referrerPolicy="no-referrer"
        className="sr-only"
      />

      {/* Deep atmospheric radial illumination centered behind emblem & wordmark */}
      <div
        aria-hidden="true"
        className="vz-sp-bg-glow vz-sp-radial-bg pointer-events-none absolute inset-0"
      />

      {/* 16:9 Precision Compositing Stage locked to original 1408x768 coordinate system */}
      <div className="relative w-full max-w-[1920px] aspect-video max-h-screen flex items-center justify-center">
        <svg
          viewBox="0 0 1408 768"
          preserveAspectRatio="xMidYMid meet"
          aria-hidden="true"
          className="h-full w-full"
        >
          <defs>
            {/* Smooth Gaussian feathering so sliced original layers melt invisibly */}
            <filter id="vzMaskFeather" x="-15%" y="-15%" width="130%" height="130%">
              <feGaussianBlur stdDeviation="4" />
            </filter>
            <filter id="vzMaskWideFeather" x="-25%" y="-25%" width="150%" height="150%">
              <feGaussianBlur stdDeviation="24" />
            </filter>
            <filter id="vzGoldGlow" x="-40%" y="-40%" width="180%" height="180%">
              <feGaussianBlur stdDeviation="5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
            <filter id="vzSoftBloom" x="-50%" y="-50%" width="200%" height="200%">
              <feGaussianBlur stdDeviation="12" />
            </filter>

            {/* Stage edge blend mask so the full image fades effortlessly into #0D1B2A */}
            <mask id="vzMaskStageEdge">
              <rect
                x="180"
                y="120"
                width="1048"
                height="528"
                rx="60"
                fill="white"
                filter="url(#vzMaskWideFeather)"
              />
            </mask>

            {/* V-shaped geometric symbol inside circular emblem (excluding upward arrow) */}
            <mask id="vzMaskVEmblem">
              <polygon
                points="376,322 486,322 490,394 466,488 376,488"
                fill="white"
                filter="url(#vzMaskFeather)"
              />
            </mask>

            {/* Upward arrow shaft, arrowhead & pillar (illuminates last) */}
            <mask id="vzMaskArrowEmblem">
              <polygon
                points="482,296 566,296 566,488 466,488 486,390"
                fill="white"
                filter="url(#vzMaskFeather)"
              />
            </mask>

            {/* Circular outline band around emblem center (471, 386) */}
            <mask id="vzMaskCircleRing">
              <circle
                cx="471"
                cy="386"
                r="136"
                fill="none"
                stroke="white"
                strokeWidth="36"
                filter="url(#vzMaskFeather)"
              />
            </mask>

            {/* Left-to-right mask for "VENUZA" wordmark */}
            <clipPath id="vzClipWordmarkBox">
              <rect x="578" y="308" width="510" height="106" />
            </clipPath>
            <mask id="vzMaskWordmark">
              <g clipPath="url(#vzClipWordmarkBox)">
                <rect
                  className="vz-sp-wordmark-wipe"
                  x="578"
                  y="308"
                  width="510"
                  height="106"
                  fill="url(#vzWipeGrad)"
                />
              </g>
            </mask>

            {/* Tagline band beneath VENUZA ("EVENT VENUE BOOKING") */}
            <mask id="vzMaskTagline">
              <rect
                x="582"
                y="416"
                width="500"
                height="44"
                fill="white"
                filter="url(#vzMaskFeather)"
              />
            </mask>

            {/* Tight bounds around the V-gold accent on wordmark letter V */}
            <clipPath id="vzClipVAccent">
              <rect x="652" y="318" width="56" height="96" />
            </clipPath>

            {/* Tight bounds around the full logo for the final golden light sweep */}
            <clipPath id="vzClipLogoSweep">
              <rect x="310" y="242" width="776" height="290" rx="28" />
            </clipPath>

            <linearGradient id="vzWipeGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="white" stopOpacity="1" />
              <stop offset="88%" stopColor="white" stopOpacity="1" />
              <stop offset="100%" stopColor="white" stopOpacity="0" />
            </linearGradient>

            <linearGradient id="vzGoldStreakGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#fde68a" />
              <stop offset="50%" stopColor="#f5c04a" />
              <stop offset="100%" stopColor="#d97706" />
            </linearGradient>

            <linearGradient id="vzCircleHaloGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#f5c04a" stopOpacity="0.9" />
              <stop offset="55%" stopColor="#60a5fa" stopOpacity="0.7" />
              <stop offset="100%" stopColor="#f5c04a" stopOpacity="0.85" />
            </linearGradient>

            <linearGradient id="vzSweepBeamGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#f5c04a" stopOpacity="0" />
              <stop offset="38%" stopColor="#fde68a" stopOpacity="0.18" />
              <stop offset="50%" stopColor="#fff7d6" stopOpacity="0.52" />
              <stop offset="62%" stopColor="#f5c04a" stopOpacity="0.18" />
              <stop offset="100%" stopColor="#f5c04a" stopOpacity="0" />
            </linearGradient>

            <radialGradient id="vzEmblemAuraGrad" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#f5c04a" stopOpacity="0.32" />
              <stop offset="58%" stopColor="#3b82f6" stopOpacity="0.16" />
              <stop offset="100%" stopColor="#0D1B2A" stopOpacity="0" />
            </radialGradient>

            <radialGradient id="vzChampagneGrad" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#f8e1a6" stopOpacity="0.45" />
              <stop offset="65%" stopColor="#f5c04a" stopOpacity="0.14" />
              <stop offset="100%" stopColor="#0D1B2A" stopOpacity="0" />
            </radialGradient>
          </defs>

          {reducedMotion ? (
            <image
              href={SPLASH_LOGO_SRC}
              x="0"
              y="0"
              width="1408"
              height="768"
              mask="url(#vzMaskStageEdge)"
            />
          ) : (
            <>
              {/* Step 3 & 6 ambient emblem aura behind the logo */}
              <circle
                cx="471"
                cy="386"
                r="195"
                fill="url(#vzEmblemAuraGrad)"
                className="vz-sp-final-aura mix-blend-screen"
              />

              {/* Step 2 & 3: Emblem Group (V-shape -> Upward Arrow -> Circular Outline -> Smooth Settle) */}
              <g className="vz-sp-emblem-settle">
                {/* Circular outline from original logo */}
                <g className="vz-sp-circle-ring" opacity="0">
                  <image
                    href={SPLASH_LOGO_SRC}
                    x="0"
                    y="0"
                    width="1408"
                    height="768"
                    mask="url(#vzMaskCircleRing)"
                  />
                </g>

                {/* Thin golden-blue ring halo trace */}
                <circle
                  cx="471"
                  cy="386"
                  r="138"
                  fill="none"
                  stroke="url(#vzCircleHaloGrad)"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  filter="url(#vzGoldGlow)"
                  className="vz-sp-circle-halo mix-blend-screen"
                />

                {/* Gold geometric V-shaped symbol (original logo slice) */}
                <g className="vz-sp-v-emblem" opacity="0">
                  <image
                    href={SPLASH_LOGO_SRC}
                    x="0"
                    y="0"
                    width="1408"
                    height="768"
                    mask="url(#vzMaskVEmblem)"
                  />
                </g>

                {/* Golden light streak tracing V emblem */}
                <path
                  d="M 396 356 L 448 464 L 486 388"
                  fill="none"
                  stroke="url(#vzGoldStreakGrad)"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  filter="url(#vzGoldGlow)"
                  className="vz-sp-v-streak mix-blend-screen"
                />

                {/* Upward arrow element (illuminates last) */}
                <g className="vz-sp-arrow-emblem" opacity="0">
                  <image
                    href={SPLASH_LOGO_SRC}
                    x="0"
                    y="0"
                    width="1408"
                    height="768"
                    mask="url(#vzMaskArrowEmblem)"
                  />
                </g>

                {/* Golden light streak shooting up arrow shaft */}
                <path
                  d="M 464 438 L 542 315 M 508 320 L 545 314 L 542 348"
                  fill="none"
                  stroke="#fde68a"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  filter="url(#vzGoldGlow)"
                  className="vz-sp-arrow-streak mix-blend-screen"
                />
              </g>

              {/* Step 4: Brand Name "VENUZA" left-to-right reveal + glide */}
              <g className="vz-sp-wordmark-group" opacity="0">
                <image
                  href={SPLASH_LOGO_SRC}
                  x="0"
                  y="0"
                  width="1408"
                  height="768"
                  mask="url(#vzMaskWordmark)"
                />
              </g>

              {/* Step 5: Champagne-gold backdrop illumination + "EVENT VENUE BOOKING" fade-in */}
              <ellipse
                cx="830"
                cy="434"
                rx="235"
                ry="26"
                fill="url(#vzChampagneGrad)"
                filter="url(#vzSoftBloom)"
                className="vz-sp-tagline-glow mix-blend-screen"
              />
              <g className="vz-sp-tagline" opacity="0">
                <image
                  href={SPLASH_LOGO_SRC}
                  x="0"
                  y="0"
                  width="1408"
                  height="768"
                  mask="url(#vzMaskTagline)"
                />
              </g>

              {/* Step 6 lock: full unsplit original logo fades to 100% precision */}
              <g className="vz-sp-full-logo" opacity="0">
                <image
                  href={SPLASH_LOGO_SRC}
                  x="0"
                  y="0"
                  width="1408"
                  height="768"
                  mask="url(#vzMaskStageEdge)"
                />
              </g>

              {/* Step 4 highlight: brief metallic reflection across gold V accent */}
              <g clipPath="url(#vzClipVAccent)" className="mix-blend-screen">
                <polygon
                  points="640,316 668,316 644,418 616,418"
                  fill="url(#vzSweepBeamGrad)"
                  className="vz-sp-v-reflect"
                />
              </g>

              {/* Step 6 sweep: subtle golden light sweep across the entire completed logo */}
              <g clipPath="url(#vzClipLogoSweep)" className="mix-blend-screen">
                <polygon
                  points="620,235 790,235 700,540 530,540"
                  fill="url(#vzSweepBeamGrad)"
                  className="vz-sp-sweep"
                />
              </g>
            </>
          )}
        </svg>
      </div>

      {/* Discreet Skip Control for Accessibility & Returning Visitors */}
      <button
        type="button"
        onClick={() => triggerExit(true)}
        className="fixed bottom-6 right-6 z-10 min-h-[40px] rounded-xl border border-white/15 bg-[#0D1B2A]/80 px-4 py-2 text-xs font-medium text-[#c5cae3] backdrop-blur-md transition-colors hover:border-[#f5c04a] hover:text-[#f5c04a]"
      >
        Skip Intro
      </button>
    </div>
  );
};
