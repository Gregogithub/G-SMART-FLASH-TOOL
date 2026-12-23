import React from 'react';

interface BrandLogoProps {
  size?: number;
  showText?: boolean;
  compact?: boolean;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({ size = 36, showText = true, compact = false }) => {
  return (
    <div className="flex items-center gap-3 select-none">
      <svg
        width={size}
        height={size}
        viewBox="0 0 256 256"
        className="shrink-0 drop-shadow-[0_0_12px_rgba(42,162,255,0.35)]"
        aria-label="G-SMART FLASH Logo"
      >
        <defs>
          <linearGradient id="gsBg" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#0f172a" />
            <stop offset="100%" stopColor="#112f57" />
          </linearGradient>
          <linearGradient id="gsBolt" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#38bdf8" />
            <stop offset="50%" stopColor="#2aa2ff" />
            <stop offset="100%" stopColor="#0c6be1" />
          </linearGradient>
          <linearGradient id="gsRing" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#52c1ff" />
            <stop offset="100%" stopColor="#1382f5" />
          </linearGradient>
        </defs>
        <rect x="8" y="8" width="240" height="240" rx="52" fill="url(#gsBg)" stroke="url(#gsRing)" strokeWidth="7" />
        <circle cx="128" cy="128" r="88" fill="none" stroke="#1e3a5f" strokeWidth="4" strokeDasharray="14 8" />
        <path
          d="M144 42 L74 138 H124 L110 214 L184 114 H132 Z"
          fill="url(#gsBolt)"
          stroke="#e0f2fe"
          strokeWidth="4"
          strokeLinejoin="round"
        />
        <circle cx="192" cy="64" r="10" fill="#22c55e" stroke="#0f172a" strokeWidth="4" />
      </svg>

      {showText && (
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="font-bold tracking-wide text-slate-100 text-sm leading-tight truncate">
              G-SMART FLASH
            </span>
          </div>
          {!compact && (
            <p className="text-[10px] font-medium tracking-wider text-brand-400/90 uppercase truncate mt-0.5">
              GREG-SMART IMARA TECHNOLOGIES
            </p>
          )}
        </div>
      )}
    </div>
  );
};
