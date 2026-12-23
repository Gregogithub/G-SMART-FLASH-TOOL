import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type { NavSection } from '@shared/types';
import type { VendorSummary } from '../types/electron';

interface VendorServicesViewProps {
  vendor: 'Samsung' | 'MediaTek' | 'Qualcomm';
  onNavigate: (section: NavSection) => void;
  onToast: (type: 'success' | 'error' | 'warn' | 'info', title: string, message?: string) => void;
}

export const VendorServicesView: React.FC<VendorServicesViewProps> = ({
  vendor,
  onNavigate,
  onToast,
}) => {
  const [summary, setSummary] = useState<VendorSummary | null>(null);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res =
        vendor === 'Samsung'
          ? await window.gsmart.inspectSamsung()
          : vendor === 'MediaTek'
            ? await window.gsmart.inspectMediaTek()
            : await window.gsmart.inspectQualcomm();
      setSummary(res);
    } catch (e) {
      onToast('error', `${vendor} Inspection Failed`, (e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [vendor]);

  const handleLaunchAuthorizedTool = async () => {
    if (!summary?.authorizedToolPath) {
      onNavigate('settings');
      return;
    }
    const res = await window.gsmart.openPath(summary.authorizedToolPath);
    if (!res.success) {
      onToast('error', 'Could Not Launch Tool', res.error || 'Verify the executable path in Settings.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-lg font-bold text-white">{vendor} Services</h1>
          <p className="text-xs text-slate-400">
            Authorized {vendor} device detection, driver diagnostics, firmware inspection, and compliant servicing workflows.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={load} disabled={loading} className="btn-secondary text-xs">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh Status
          </button>
          <button
            type="button"
            onClick={handleLaunchAuthorizedTool}
            className="btn-primary text-xs"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            {summary?.authorizedToolConfigured
              ? `Launch Authorized ${vendor} Tool`
              : `Configure Authorized Tool`}
          </button>
        </div>
      </div>

      {/* Compliance Notice */}
      <div className="p-4 rounded-xl bg-brand-950/30 border border-brand-500/30 flex items-start gap-3 text-xs text-slate-200">
        <ShieldAlert className="w-5 h-5 text-brand-400 shrink-0 mt-0.5" />
        <div>
          <div className="font-semibold text-white">Authorized Servicing Boundary ({vendor})</div>
          <p className="text-slate-300 mt-0.5">
            {vendor === 'Samsung'
              ? 'G-SMART FLASH provides genuine Samsung device detection, TAR/TAR.MD5 integrity inspection, driver diagnostics, and Download Mode guidance. Low-level Odin flashing requires a legally authorized Samsung servicing tool.'
              : vendor === 'MediaTek'
                ? 'G-SMART FLASH inspects MediaTek chipsets, USB VCOM/PreLoader drivers, and firmware packages. BootROM exploits, SLA/DAA bypasses, and unauthorized credential extraction are strictly excluded.'
                : 'G-SMART FLASH inspects Qualcomm Snapdragon devices, HS-USB/QDLoader 9008 drivers, and firmware packages. Unauthorized EDL/Firehose authentication bypasses are strictly excluded.'}
          </p>
        </div>
      </div>

      {/* Status Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="card-panel p-4">
          <div className="text-xs text-slate-400">Detected {vendor} Devices</div>
          <div className="mt-1.5 text-2xl font-bold text-white">
            {summary?.detectedDevices.length ?? 0}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            {summary?.detectedDevices[0]
              ? `${summary.detectedDevices[0].manufacturer} ${summary.detectedDevices[0].model}`
              : 'None connected'}
          </div>
        </div>

        <div className="card-panel p-4">
          <div className="text-xs text-slate-400">Windows USB Drivers</div>
          <div className="mt-1.5 flex items-center gap-1.5 text-sm font-bold">
            {summary?.driverHealthy ? (
              <span className="text-emerald-400 inline-flex items-center gap-1">
                <CheckCircle2 className="w-4 h-4" /> Healthy
              </span>
            ) : (
              <span className="text-red-400 inline-flex items-center gap-1">
                <AlertTriangle className="w-4 h-4" /> Driver Issue
              </span>
            )}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            {summary?.usbInterfaces.length ?? 0} {vendor} USB interface(s)
          </div>
        </div>

        <div className="card-panel p-4">
          <div className="text-xs text-slate-400">Library Packages</div>
          <div className="mt-1.5 text-2xl font-bold text-white">
            {summary?.compatibleFirmwareCount ?? 0}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            <button
              type="button"
              onClick={() => onNavigate('firmware')}
              className="text-brand-400 hover:underline"
            >
              Inspect in Firmware Manager
            </button>
          </div>
        </div>

        <div className="card-panel p-4">
          <div className="text-xs text-slate-400">Authorized Tool Handoff</div>
          <div className="mt-1.5 text-sm font-bold text-white">
            {summary?.authorizedToolConfigured ? (
              <span className="text-emerald-400">Configured</span>
            ) : (
              <span className="text-amber-300">Not Configured</span>
            )}
          </div>
          <div className="text-[11px] text-slate-400 mt-1 truncate">
            {summary?.authorizedToolPath || 'Set executable path in Settings'}
          </div>
        </div>
      </div>

      {/* Supported vs Unsupported Matrix */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card-panel p-5">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2 mb-3">
            <ShieldCheck className="w-4 h-4 text-emerald-400" /> Supported Operations
          </h2>
          <ul className="space-y-2 text-xs text-slate-300">
            {(summary?.supportedOperations || []).map((op, i) => (
              <li key={i} className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>{op}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="card-panel p-5">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2 mb-3">
            <XCircle className="w-4 h-4 text-red-400" /> Unsupported / Requires Proprietary OEM Auth
          </h2>
          <ul className="space-y-2 text-xs text-slate-300">
            {(summary?.unsupportedOperations || []).map((op, i) => (
              <li key={i} className="flex items-start gap-2">
                <XCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <span>{op}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Guided Servicing Workflow */}
      <div className="card-panel p-5">
        <h2 className="text-sm font-semibold text-white mb-3">
          Authorized {vendor} Servicing Workflow &amp; Mode Guidance
        </h2>
        <div className="space-y-2 text-xs text-slate-300">
          {(summary?.guidanceSteps || []).map((step, i) => (
            <div key={i} className="p-3 rounded-lg bg-surface-950 border border-slate-800/80">
              {step}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
