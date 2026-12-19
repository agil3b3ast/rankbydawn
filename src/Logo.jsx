import React from 'react';
import { BRAND } from './brand';

/**
 * "Horizon Disk": a copper sun over the horizon, its reflection breaking into
 * heat-shimmer bands, inside an astrolabe ring. Mirage → truth.
 */
export function LogoMark({ size = 32, ring = true, className = '' }) {
  return (
    <svg className={`logo-mark ${className}`} width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      {ring && (
        <>
          <circle cx="32" cy="32" r="29.5" fill="none" stroke="#D8B98A" strokeOpacity=".55" strokeWidth="1.4" />
          <g stroke="#D8B98A" strokeOpacity=".7" strokeWidth="1.4">
            <path d="M32 2.5v3M32 58.5v3M2.5 32h3M58.5 32h3" />
          </g>
        </>
      )}
      <path className="lm-sun" d="M19.6 33 A13 13 0 1 1 44.4 33 Z" fill="#C2612C" />
      <path d="M7 34.6H57" stroke="#EDE8DF" strokeWidth="1.6" />
      <rect className="lm-band b1" x="21.2" y="37" width="23.2" height="2.2" rx="1.1" fill="#C2612C" />
      <rect className="lm-band b2" x="24.4" y="40.8" width="17.6" height="1.8" rx=".9" fill="#C2612C" fillOpacity=".8" />
      <rect className="lm-band b3" x="26.6" y="44" width="11.2" height="1.4" rx=".7" fill="#C2612C" fillOpacity=".55" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="wordmark">
      <LogoMark size={30} />
      <span className="wordmark-text">
        <span className="wm-the">The</span> Rank of Us
      </span>
      <span className="sr-only">{BRAND.name}</span>
    </span>
  );
}
