import React from 'react';
import { MapPin, Navigation } from 'lucide-react';

interface VenueMapProps {
  venueName: string;
  city: string;
  region: string;
  country: string;
  address: string;
  mapX: number;
  mapY: number;
  lat: number;
  lng: number;
  editable?: boolean;
  translucent?: boolean;
  onPinChange?: (next: { mapX: number; mapY: number; lat: number; lng: number }) => void;
}

export const VenueMap: React.FC<VenueMapProps> = ({
  venueName,
  city,
  region,
  country,
  address,
  mapX,
  mapY,
  lat,
  lng,
  editable = false,
  translucent = false,
  onPinChange,
}) => {
  const handleMapClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!editable || !onPinChange) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const xPct = Math.max(8, Math.min(92, Math.round(((e.clientX - rect.left) / rect.width) * 100)));
    const yPct = Math.max(12, Math.min(88, Math.round(((e.clientY - rect.top) / rect.height) * 100)));
    const nextLat = Number((lat + (50 - yPct) * 0.002).toFixed(4));
    const nextLng = Number((lng + (xPct - 50) * 0.002).toFixed(4));
    onPinChange({ mapX: xPct, mapY: yPct, lat: nextLat, lng: nextLng });
  };

  return (
    <div
      className={`rounded-2xl overflow-hidden ${
        translucent ? 'vz-glass-panel' : 'border border-white/10 bg-[#161c18]'
      }`}
    >
      <div
        className={`flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-white/10 ${
          translucent ? 'bg-[#0e1110]/24' : 'bg-[#141916]'
        }`}
      >
        <div className="flex items-center gap-2 text-sm font-medium text-white">
          <Navigation className="h-4 w-4 text-[#e2542c]" />
          <span>{editable ? 'Click map to position venue pin' : `${city}, ${region}`}</span>
        </div>
        <span className="font-mono-num text-xs text-[#c9c4b6]">
          {lat.toFixed(4)}, {lng.toFixed(4)}
        </span>
      </div>

      <div
        onClick={handleMapClick}
        role={editable ? 'button' : 'region'}
        tabIndex={editable ? 0 : undefined}
        aria-label={editable ? 'Interactive venue map pin selector' : `Map showing ${venueName}`}
        className={`relative h-56 w-full select-none overflow-hidden ${
          translucent ? 'bg-[#0e1110]/35' : 'bg-[#0e1110]'
        } ${editable ? 'cursor-crosshair' : ''}`}
      >
        <svg viewBox="0 0 600 280" preserveAspectRatio="xMidYMid slice" className="h-full w-full block">
          <defs>
            <pattern id="venuza-map-grid" width="40" height="40" patternUnits="userSpaceOnUse">
              <path
                d="M 40 0 L 0 0 0 40"
                fill="none"
                stroke="rgba(255,255,255,0.06)"
                strokeWidth="1"
              />
            </pattern>
          </defs>
          <rect
            width="600"
            height="280"
            fill={translucent ? 'rgba(14, 17, 16, 0.36)' : '#0e1110'}
          />
          <rect width="600" height="280" fill="url(#venuza-map-grid)" />

          {/* Urban Blocks */}
          <rect x="40" y="30" width="110" height="75" rx="6" fill={translucent ? 'rgba(26, 33, 28, 0.45)' : '#1a211c'} />
          <rect x="180" y="30" width="145" height="65" rx="6" fill={translucent ? 'rgba(23, 29, 25, 0.45)' : '#171d19'} />
          <rect x="360" y="25" width="180" height="80" rx="6" fill={translucent ? 'rgba(27, 33, 28, 0.45)' : '#1b211c'} />
          <rect x="70" y="140" width="130" height="90" rx="6" fill={translucent ? 'rgba(23, 29, 25, 0.45)' : '#171d19'} />
          <rect x="240" y="135" width="120" height="95" rx="6" fill={translucent ? 'rgba(30, 36, 31, 0.45)' : '#1e241f'} />
          <rect x="400" y="145" width="150" height="85" rx="6" fill={translucent ? 'rgba(23, 28, 25, 0.45)' : '#171c19'} />

          {/* Major Arterials */}
          <path d="M 0 118 L 600 118" stroke="rgba(167,192,154,0.3)" strokeWidth="4" />
          <path d="M 218 0 L 218 280" stroke="rgba(255,255,255,0.14)" strokeWidth="3" />
          <path d="M 380 0 L 380 280" stroke="rgba(255,255,255,0.1)" strokeWidth="2.5" />
          <path d="M 0 230 Q 300 190 600 245" fill="none" stroke="rgba(167,192,154,0.42)" strokeWidth="3" />

          {/* Labels */}
          <text x="52" y="72" fill="#a39e90" fontSize="9.5" fontFamily="sans-serif">
            BUSINESS DISTRICT
          </text>
          <text x="410" y="192" fill="#a39e90" fontSize="9.5" fontFamily="sans-serif">
            BOTANICAL RESERVE
          </text>
        </svg>

        {/* Exact Location Pin */}
        <div
          style={{ left: `${mapX}%`, top: `${mapY}%` }}
          className="absolute -translate-x-1/2 -translate-y-full transition-transform duration-150"
        >
          <div className="flex flex-col items-center">
            <div className="mb-1.5 whitespace-nowrap rounded-lg border border-[#e2542c]/40 bg-[#0e1110]/95 px-2.5 py-1 text-xs font-semibold text-white shadow-lg">
              {venueName || 'Venue Pin'}
            </div>
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#e2542c] text-[#0e1110]">
              <MapPin className="h-4 w-4" />
            </div>
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between gap-4 px-4 py-2.5 text-xs text-[#c9c4b6] border-t border-white/10">
        <span className="truncate">{address}</span>
        <span className="shrink-0 text-[#a39e90]">{country}</span>
      </div>
    </div>
  );
};
