import React from 'react';
import { ShieldCheck } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';

interface AboutViewProps {
  appInfo: {
    name: string;
    developer: string;
    tagline: string;
    version: string;
    electronVersion: string;
    nodeVersion: string;
    platform: string;
    arch: string;
  } | null;
}

export const AboutView: React.FC<AboutViewProps> = ({ appInfo }) => {
  return (
    <div className="space-y-6 max-w-3xl">
      <div className="card-panel p-6 flex items-center gap-5">
        <BrandLogo size={68} showText={false} />
        <div>
          <h1 className="text-2xl font-bold text-white tracking-wide">
            {appInfo?.name || 'G-SMART FLASH'}
          </h1>
          <p className="text-xs font-semibold tracking-[0.18em] text-brand-400 uppercase mt-0.5">
            {appInfo?.tagline || 'SMART DEVICE SERVICING & RECOVERY'}
          </p>
          <p className="text-sm text-slate-300 mt-2">
            Developed &amp; Owned by <strong>{appInfo?.developer || 'GREG-SMART IMARA TECHNOLOGIES'}</strong>
          </p>
        </div>
      </div>

      <div className="card-panel p-5 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
        <InfoCard label="Application Version" value={`v${appInfo?.version || '1.0.0'}`} />
        <InfoCard label="Electron Runtime" value={`v${appInfo?.electronVersion || '—'}`} />
        <InfoCard label="Node.js Runtime" value={`v${appInfo?.nodeVersion || '—'}`} />
        <InfoCard label="Platform" value={`${appInfo?.platform || 'win32'} (${appInfo?.arch || 'x64'})`} />
      </div>

      <div className="card-panel p-5 space-y-3 text-xs text-slate-300">
        <div className="flex items-center gap-2 text-sm font-semibold text-white">
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
          Security, Ethics &amp; Authorized Servicing Commitment
        </div>
        <p>
          G-SMART FLASH is engineered for legitimate Android servicing, diagnostics, firmware verification, and
          software recovery. It enforces Electron context isolation, disabled renderer Node.js integration,
          backend command validation, and mandatory pre-flash safety verification.
        </p>
        <p>
          G-SMART FLASH does not bypass bootloader locks, Android Verified Boot, FRP, Knox, OEM authentication,
          or extract protected device credentials. No personal device data is collected or transmitted without
          explicit user action.
        </p>
        <div className="pt-2 border-t border-slate-800 text-slate-500">
          © 2026 GREG-SMART IMARA TECHNOLOGIES. All rights reserved.
        </div>
      </div>
    </div>
  );
};

const InfoCard: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="p-3 rounded-lg bg-surface-950 border border-slate-800">
    <div className="text-slate-400">{label}</div>
    <div className="font-mono font-semibold text-slate-100 mt-1">{value}</div>
  </div>
);
