import React from 'react';
import appIcon from '../assets/icon.png';

interface BrandLogoProps {
  size?: number;
  showText?: boolean;
  compact?: boolean;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({ size = 36, showText = true, compact = false }) => {
  return (
    <div className="flex items-center gap-3 select-none">
      <img
        src={appIcon}
        width={size}
        height={size}
        alt="G-SMART FLASH Logo"
        className="shrink-0 object-contain drop-shadow-[0_0_12px_rgba(42,162,255,0.35)]"
        style={{ width: size, height: size }}
      />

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
