import React from 'react';

/** Isotipo de Hop: un "salto" entre dos paradas. `inverted` es para fondos oscuros. */
export const HopLogo: React.FC<{ size?: number; inverted?: boolean }> = ({ size = 18, inverted = false }) => {
  const box = inverted ? '#FFFFFF' : '#1A2233';
  const mark = inverted ? '#1A2233' : '#FFFFFF';
  return (
    <svg viewBox="0 0 16 16" width={size} height={size} aria-hidden="true" style={{ display: 'block', flexShrink: 0 }}>
      <rect width="16" height="16" rx="4.5" fill={box} />
      <path d="M4 10.8a4 4 0 0 1 8 0" fill="none" stroke={mark} strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="4" cy="10.8" r="1.35" fill={mark} />
      <circle cx="12" cy="10.8" r="1.35" fill={mark} />
    </svg>
  );
};
