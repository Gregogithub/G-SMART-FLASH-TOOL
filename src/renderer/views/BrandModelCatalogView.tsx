import React, { useMemo, useState } from 'react';
import { ArrowRight, Cpu, KeyRound, Search, ShieldCheck, Usb } from 'lucide-react';
import { BRAND_MODEL_CATALOG, type BrandModelEntry } from '@shared/brand-catalog';
import type { NavSection } from '@shared/types';

const BRANDS = ['ALL', ...Array.from(new Set(BRAND_MODEL_CATALOG.map((m) => m.brand)))];

export const BrandModelCatalogView: React.FC<{ onNavigate: (section: NavSection) => void }> = ({
  onNavigate,
}) => {
  const [brand, setBrand] = useState('ALL');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string>(BRAND_MODEL_CATALOG[0].id);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return BRAND_MODEL_CATALOG.filter((m) => {
      if (brand !== 'ALL' && m.brand !== brand) return false;
      if (!q) return true;
      return (
        m.brand.toLowerCase().includes(q) ||
        m.model.toLowerCase().includes(q) ||
        m.modelCodes.toLowerCase().includes(q) ||
        m.chipset.toLowerCase().includes(q) ||
        m.platform.toLowerCase().includes(q)
      );
    });
  }, [brand, query]);

  const active: BrandModelEntry | null =
    filtered.find((m) => m.id === selectedId) || filtered[0] || null;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-lg font-bold text-white">Brand &amp; Model Servicing Database</h1>
        <p className="text-xs text-slate-400">
          Search devices by brand, model code, or chipset to view hardware key combos, required drivers, and authorized servicing workflows.
        </p>
      </div>

      {/* Brand Tabs */}
      <div className="flex flex-wrap gap-1.5">
        {BRANDS.map((b) => (
          <button
            key={b}
            type="button"
            onClick={() => setBrand(b)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
              brand === b
                ? 'bg-brand-600/25 border-brand-500/50 text-brand-200'
                : 'bg-surface-900 border-slate-800 text-slate-400 hover:text-white'
            }`}
          >
            {b}
          </button>
        ))}
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search model, codename, SM-xxxx, chipset (e.g. Pixel 8, S24, Helio G99, Snapdragon)..."
          className="input-dark pl-9 text-xs"
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Model List */}
        <div className="card-panel p-3 space-y-1.5 max-h-[540px] overflow-y-auto">
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">No matching models found.</div>
          ) : (
            filtered.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setSelectedId(m.id)}
                className={`w-full text-left p-3 rounded-xl border transition-colors ${
                  active?.id === m.id
                    ? 'bg-brand-950/35 border-brand-500/60'
                    : 'bg-surface-950 border-slate-800 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-white truncate">{m.model}</span>
                  <span className="px-1.5 py-0.5 rounded bg-surface-800 text-[10px] font-mono text-brand-300 shrink-0">
                    {m.platform}
                  </span>
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                  {m.brand} • {m.modelCodes}
                </div>
              </button>
            ))
          )}
        </div>

        {/* Servicing Details */}
        <div className="xl:col-span-2 card-panel p-5">
          {!active ? (
            <div className="py-16 text-center text-xs text-slate-500">Select a model to view servicing specs.</div>
          ) : (
            <div className="space-y-5">
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div>
                  <span className="text-xs font-semibold uppercase tracking-wider text-brand-400">
                    {active.brand}
                  </span>
                  <h2 className="text-xl font-bold text-white">{active.model}</h2>
                  <p className="text-xs font-mono text-slate-400 mt-0.5">{active.modelCodes}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate(active.recommendedModule)}
                  className="btn-primary text-xs"
                >
                  Open Recommended Module <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="p-3.5 rounded-lg bg-surface-950 border border-slate-800">
                  <div className="text-slate-400 flex items-center gap-1.5 font-semibold">
                    <Cpu className="w-3.5 h-3.5 text-brand-400" /> Chipset &amp; SoC Platform
                  </div>
                  <div className="text-slate-100 mt-1 font-medium">{active.chipset}</div>
                </div>
                <div className="p-3.5 rounded-lg bg-surface-950 border border-slate-800">
                  <div className="text-slate-400 flex items-center gap-1.5 font-semibold">
                    <Usb className="w-3.5 h-3.5 text-sky-400" /> Required Windows Driver
                  </div>
                  <div className="text-slate-100 mt-1 font-medium">{active.requiredDriver}</div>
                </div>
              </div>

              <div className="space-y-3 text-xs">
                <div className="p-3.5 rounded-lg bg-surface-950 border border-slate-800">
                  <div className="text-amber-300 font-semibold flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5" /> Recovery Mode Key Combination
                  </div>
                  <div className="text-slate-200 mt-1">{active.recoveryCombo}</div>
                </div>
                <div className="p-3.5 rounded-lg bg-surface-950 border border-slate-800">
                  <div className="text-emerald-300 font-semibold flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5" /> Fastboot / Download Mode Key Combination
                  </div>
                  <div className="text-slate-200 mt-1">{active.fastbootOrDownloadCombo}</div>
                </div>
                <div className="p-3.5 rounded-lg bg-surface-950 border border-slate-800">
                  <div className="text-brand-300 font-semibold flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5" /> Authorized Servicing Method
                  </div>
                  <div className="text-slate-200 mt-1">{active.servicingMethod}</div>
                  <div className="text-slate-400 mt-2">{active.notes}</div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                <button type="button" onClick={() => onNavigate('adb')} className="btn-secondary text-xs">
                  ADB Toolkit
                </button>
                <button type="button" onClick={() => onNavigate('fastboot')} className="btn-secondary text-xs">
                  Fastboot Toolkit
                </button>
                <button type="button" onClick={() => onNavigate('firmware')} className="btn-secondary text-xs">
                  Firmware Manager
                </button>
                <button type="button" onClick={() => onNavigate('recovery')} className="btn-secondary text-xs">
                  Recovery Guides
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
