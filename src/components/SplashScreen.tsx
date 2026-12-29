import React, { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';

interface SplashScreenProps {
  onExiting?: () => void;
  onComplete: () => void;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({ onExiting, onComplete }) => {
  const prefersReducedMotion = useReducedMotion();
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    const holdMs = prefersReducedMotion ? 250 : 900;
    const fadeMs = prefersReducedMotion ? 200 : 350;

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
    window.setTimeout(onComplete, prefersReducedMotion ? 0 : 250);
  };

  return (
    <motion.div
      initial={{ opacity: 1 }}
      animate={{ opacity: exiting ? 0 : 1 }}
      transition={{ duration: prefersReducedMotion ? 0.2 : 0.35, ease: 'easeOut' }}
      className="fixed inset-0 z-[100] flex overflow-hidden bg-[#0e1110] text-[#f2ecdf] select-none"
      role="dialog"
      aria-label="VENUZA loading"
    >
      <div className="relative mx-auto flex min-h-full w-full max-w-6xl flex-col justify-center px-6 py-16 sm:px-10">
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: prefersReducedMotion ? 0 : 0.4, ease: 'easeOut' }}
          className="max-w-2xl"
        >
          <p className="font-display text-5xl font-medium leading-none tracking-[-0.03em] text-[#f2ecdf] sm:text-7xl">
            VENUZA
          </p>
          <motion.div
            initial={prefersReducedMotion ? false : { scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{ delay: prefersReducedMotion ? 0 : 0.18, duration: 0.45, ease: 'easeOut' }}
            className="mt-7 h-px w-32 bg-[#e2542c]"
          />
          <p className="mt-6 max-w-lg text-base leading-relaxed text-[#c9c4b6] sm:text-lg">
            Event centres, checked before you commit.
          </p>
          <p className="mt-3 font-mono-num text-xs text-[#a39e90]">
            Accra, Kumasi, Lagos, London
          </p>
        </motion.div>
      </div>

      <button
        type="button"
        onClick={handleSkip}
        className="absolute bottom-6 right-6 border border-[#f2ecdf]/20 px-4 py-2 text-xs font-medium text-[#c9c4b6] transition-colors hover:border-[#e2542c] hover:text-[#f2ecdf]"
      >
        Skip intro
      </button>
    </motion.div>
  );
};