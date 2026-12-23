import React from 'react';
import { BrandLogo } from './BrandLogo';

export const SplashScreen: React.FC<{ statusText: string }> = ({ statusText }) => {
  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-surface-950">
      <div className="flex flex-col items-center max-w-md text-center px-6">
        <BrandLogo size={76} showText={false} />
        <h1 className="mt-5 text-2xl font-bold tracking-wider text-white">G-SMART FLASH</h1>
        <p className="mt-1 text-xs font-semibold tracking-[0.2em] text-brand-400 uppercase">
          SMART DEVICE SERVICING &amp; RECOVERY
        </p>
        <p className="mt-2 text-xs text-slate-400">GREG-SMART IMARA TECHNOLOGIES</p>

        <div className="mt-8 w-64 h-1.5 bg-surface-800 rounded-full overflow-hidden">
          <div className="h-full w-2/3 bg-gradient-to-r from-brand-600 via-brand-400 to-sky-300 rounded-full animate-pulse" />
        </div>
        <p className="mt-3 text-xs text-slate-400 font-mono">{statusText}</p>
      </div>
    </div>
  );
};
