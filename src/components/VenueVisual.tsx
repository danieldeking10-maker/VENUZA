import React, { useEffect, useState } from 'react';
import type { VenueVisualTheme } from '../types/venuza';
import { resolveVenueMediaSrc } from '../utils/demoVenueMedia';

interface VenueVisualProps {
  src: string;
  theme: VenueVisualTheme;
  angle: 'interior' | 'exterior' | 'surroundings';
  venueName: string;
  className?: string;
}

const PALETTES: Record<
  VenueVisualTheme,
  {
    bgTop: string;
    bgBottom: string;
    primary: string;
    secondary: string;
    floor: string;
  }
> = {
  grand_ballroom: {
    bgTop: '#161233',
    bgBottom: '#0a0b1e',
    primary: '#f5c04a',
    secondary: '#f5c04a',
    floor: '#231c42',
  },
  glass_pavilion: {
    bgTop: '#0d2238',
    bgBottom: '#081020',
    primary: '#38bdf8',
    secondary: '#f5c04a',
    floor: '#112942',
  },
  auditorium_stage: {
    bgTop: '#241336',
    bgBottom: '#0c091a',
    primary: '#f5c04a',
    secondary: '#ec4899',
    floor: '#261438',
  },
  rooftop_terrace: {
    bgTop: '#15203b',
    bgBottom: '#090d1c',
    primary: '#fb923c',
    secondary: '#f5c04a',
    floor: '#1c2640',
  },
  courtyard_garden: {
    bgTop: '#0e2923',
    bgBottom: '#071312',
    primary: '#34d399',
    secondary: '#f5c04a',
    floor: '#12332c',
  },
};

export const VenueVisual: React.FC<VenueVisualProps> = ({
  src,
  theme,
  angle,
  venueName,
  className = '',
}) => {
  const [imgError, setImgError] = useState(false);
  const resolvedSrc = resolveVenueMediaSrc(src);

  useEffect(() => {
    setImgError(false);
  }, [resolvedSrc]);

  const isRealImage =
    !imgError &&
    Boolean(resolvedSrc) &&
    !resolvedSrc.startsWith('preset:') &&
    (resolvedSrc.startsWith('data:image') ||
      resolvedSrc.startsWith('http') ||
      resolvedSrc.startsWith('/'));

  if (isRealImage) {
    return (
      <div className={`relative overflow-hidden bg-[#0e1026] ${className}`}>
        <img
          src={resolvedSrc}
          alt={`${venueName} — ${angle}`}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="h-full w-full object-cover"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0a0b1e]/75 via-transparent to-transparent"
        />
      </div>
    );
  }

  const p = PALETTES[theme] || PALETTES.grand_ballroom;
  const uid = `${theme}-${angle}`.replace(/[^a-z0-9]/gi, '');

  return (
    <div
      className={`relative overflow-hidden select-none bg-[#0d0f27] ${className}`}
      role="img"
      aria-label={`${venueName} architectural ${angle} view`}
    >
      <svg
        viewBox="0 0 800 500"
        preserveAspectRatio="xMidYMid slice"
        className="h-full w-full block"
      >
        <defs>
          <linearGradient id={`bg-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={p.bgTop} />
            <stop offset="100%" stopColor={p.bgBottom} />
          </linearGradient>
          <radialGradient id={`glow-${uid}`} cx="50%" cy="38%" r="55%">
            <stop offset="0%" stopColor={p.primary} stopOpacity="0.48" />
            <stop offset="55%" stopColor={p.secondary} stopOpacity="0.16" />
            <stop offset="100%" stopColor={p.bgBottom} stopOpacity="0" />
          </radialGradient>
          <linearGradient id={`beam-${uid}`} x1="0.5" y1="0" x2="0.5" y2="1">
            <stop offset="0%" stopColor={p.primary} stopOpacity="0.55" />
            <stop offset="100%" stopColor={p.primary} stopOpacity="0" />
          </linearGradient>
        </defs>

        <rect width="800" height="500" fill={`url(#bg-${uid})`} />
        <rect width="800" height="500" fill={`url(#glow-${uid})`} />

        {angle === 'interior' && (
          <>
            {/* Architectural vaulted dome ribs */}
            <path
              d="M 40 360 Q 400 -40 760 360"
              fill="none"
              stroke={p.primary}
              strokeOpacity="0.35"
              strokeWidth="2"
            />
            <path
              d="M 110 360 Q 400 20 690 360"
              fill="none"
              stroke={p.secondary}
              strokeOpacity="0.35"
              strokeWidth="2"
            />
            <path
              d="M 180 360 Q 400 90 620 360"
              fill="none"
              stroke="#ffffff"
              strokeOpacity="0.15"
              strokeWidth="1.5"
            />

            {/* Stage spot beams */}
            <polygon points="260,30 160,360 340,360" fill={`url(#beam-${uid})`} />
            <polygon points="400,20 300,360 500,360" fill={`url(#beam-${uid})`} />
            <polygon points="540,30 460,360 640,360" fill={`url(#beam-${uid})`} />

            {/* Stage LED Backdrop & Podium */}
            <rect
              x="240"
              y="210"
              width="320"
              height="120"
              rx="6"
              fill="#0b0d20"
              stroke={p.primary}
              strokeOpacity="0.55"
              strokeWidth="2"
            />
            <rect
              x="262"
              y="226"
              width="276"
              height="80"
              rx="4"
              fill={p.secondary}
              fillOpacity="0.22"
            />
            <ellipse
              cx="400"
              cy="344"
              rx="220"
              ry="20"
              fill={p.floor}
              stroke={p.primary}
              strokeOpacity="0.55"
            />

            {/* Reflected Banquet Hall Floor */}
            <rect x="0" y="348" width="800" height="152" fill={p.floor} opacity="0.85" />
            <line
              x1="0"
              y1="348"
              x2="800"
              y2="348"
              stroke={p.primary}
              strokeOpacity="0.45"
              strokeWidth="1.5"
            />

            {/* VIP Banquet Tables */}
            {[155, 255, 355, 455, 555, 645].map((cx, i) => (
              <g key={cx}>
                <ellipse
                  cx={cx}
                  cy={415 + (i % 2) * 18}
                  rx="28"
                  ry="9"
                  fill="#181b40"
                  stroke={p.primary}
                  strokeOpacity="0.55"
                />
                <circle cx={cx} cy={412 + (i % 2) * 18} r="3.5" fill={p.primary} />
              </g>
            ))}

            {/* Suspended Ring Chandelier */}
            <ellipse
              cx="400"
              cy="92"
              rx="115"
              ry="18"
              fill="none"
              stroke={p.primary}
              strokeWidth="3"
              strokeOpacity="0.85"
            />
            <ellipse
              cx="400"
              cy="92"
              rx="75"
              ry="10"
              fill="none"
              stroke="#ffffff"
              strokeWidth="1.5"
              strokeOpacity="0.5"
            />
          </>
        )}

        {angle === 'exterior' && (
          <>
            {/* Horizon skyline glow */}
            <rect x="0" y="290" width="800" height="210" fill={p.bgBottom} />
            {[40, 100, 620, 690].map((x, idx) => (
              <rect
                key={x}
                x={x}
                y={210 + idx * 12}
                width="60"
                height="110"
                fill="#141738"
                stroke="#ffffff"
                strokeOpacity="0.08"
              />
            ))}

            {/* Event Center Grand Entrance Facade */}
            <polygon
              points="140,330 180,145 620,145 660,330"
              fill="#14183b"
              stroke={p.primary}
              strokeOpacity="0.6"
              strokeWidth="2"
            />
            <rect x="195" y="165" width="410" height="165" fill="#0d112b" />

            {/* Illuminated Glass Entrance Bays */}
            {[215, 290, 365, 440, 515].map((x) => (
              <rect
                key={x}
                x={x}
                y="185"
                width="60"
                height="145"
                rx="3"
                fill={p.primary}
                fillOpacity="0.22"
                stroke={p.primary}
                strokeOpacity="0.6"
              />
            ))}

            {/* Marquee Canopy & Glowing Fascia */}
            <polygon
              points="120,165 680,165 650,138 150,138"
              fill={p.secondary}
              fillOpacity="0.35"
              stroke={p.primary}
              strokeWidth="2"
            />

            {/* Arrival Forecourt & Crimson Carpet */}
            <rect x="0" y="330" width="800" height="170" fill={p.floor} />
            <polygon points="340,330 460,330 530,500 270,500" fill="#9f1239" opacity="0.72" />
            <line x1="340" y1="330" x2="270" y2="500" stroke={p.primary} strokeWidth="2.5" />
            <line x1="460" y1="330" x2="530" y2="500" stroke={p.primary} strokeWidth="2.5" />
          </>
        )}

        {angle === 'surroundings' && (
          <>
            {/* Landscaped Precinct & Night Plaza */}
            <rect x="0" y="240" width="800" height="260" fill={p.bgBottom} />
            {[95, 165, 635, 705].map((x, idx) => (
              <g key={x}>
                <circle
                  cx={x}
                  cy={260 + (idx % 2) * 16}
                  r="42"
                  fill="#0f2f2b"
                  stroke={p.primary}
                  strokeOpacity="0.28"
                />
                <circle cx={x - 10} cy={250 + (idx % 2) * 16} r="24" fill="#17453e" />
              </g>
            ))}
            <path
              d="M 150 335 L 650 335 L 600 180 L 200 180 Z"
              fill="#14183b"
              stroke={p.primary}
              strokeOpacity="0.45"
              strokeWidth="1.5"
            />
            <rect
              x="235"
              y="205"
              width="330"
              height="112"
              fill={p.secondary}
              fillOpacity="0.22"
              stroke={p.primary}
              strokeOpacity="0.55"
            />
            <path
              d="M 0 385 Q 400 320 800 385 L 800 500 L 0 500 Z"
              fill={p.floor}
              stroke={p.primary}
              strokeOpacity="0.3"
            />
            <ellipse
              cx="400"
              cy="405"
              rx="180"
              ry="38"
              fill="#0d1b38"
              stroke={p.primary}
              strokeWidth="2"
              strokeOpacity="0.65"
            />
            <circle cx="400" cy="405" r="14" fill={p.primary} fillOpacity="0.85" />
          </>
        )}
      </svg>
    </div>
  );
};
