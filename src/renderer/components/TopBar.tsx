import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Eye,
  EyeOff,
  Loader2,
  RefreshCw,
  Usb,
  Wrench,
  XCircle,
} from 'lucide-react';
import type { ConnectedDevice, DeviceHealthStatus, UsbDriverDevice } from '@shared/types';

interface TopBarProps {
  status: DeviceHealthStatus;
  scanning: boolean;
  devices: ConnectedDevice[];
  usbDevices: UsbDriverDevice[];
  selectedSerial: string | null;
  onSelectSerial: (serial: string) => void;
  onRefresh: () => void;
  maskSerial: boolean;
  onToggleMask: () => void;
  autoScan: boolean;
  onToggleAutoScan: () => void;
  onOpenDeviceManager: () => void;
}

const STATUS_BADGE: Record<
  DeviceHealthStatus,
  { label: string; classes: string; icon: React.ComponentType<{ className?: string }> }
> = {
  connected: {
    label: 'Connected',
    classes: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    icon: CheckCircle2,
  },
  disconnected: {
    label: 'Disconnected',
    classes: 'bg-slate-700/40 text-slate-300 border-slate-600/50',
    icon: Usb,
  },
  detecting: {
    label: 'Detecting device',
    classes: 'bg-brand-500/15 text-brand-300 border-brand-500/30',
    icon: Loader2,
  },
  unsupported: {
    label: 'Unsupported device',
    classes: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    icon: AlertTriangle,
  },
  driver_issue: {
    label: 'Driver issue',
    classes: 'bg-red-500/15 text-red-300 border-red-500/30',
    icon: XCircle,
  },
};

export const TopBar: React.FC<TopBarProps> = ({
  status,
  scanning,
  devices,
  usbDevices,
  selectedSerial,
  onSelectSerial,
  onRefresh,
  maskSerial,
  onToggleMask,
  autoScan,
  onToggleAutoScan,
  onOpenDeviceManager,
}) => {
  const effectiveStatus: DeviceHealthStatus = scanning ? 'detecting' : status;
  const badge = STATUS_BADGE[effectiveStatus];
  const Icon = badge.icon;

  return (
    <header className="shrink-0 bg-surface-900/95 border-b border-slate-800/90">
      <div className="h-14 px-5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold border ${badge.classes}`}
          >
            <Icon className={`w-3.5 h-3.5 ${effectiveStatus === 'detecting' ? 'animate-spin' : ''}`} />
            <span>{badge.label}</span>
          </div>

          {devices.length > 0 ? (
            <select
              aria-label="Select connected device"
              value={selectedSerial || devices[0].serial}
              onChange={(e) => onSelectSerial(e.target.value)}
              className="bg-surface-950 border border-slate-700/80 text-slate-200 text-xs rounded-lg px-3 py-1.5 max-w-xs focus:outline-none focus:border-brand-500"
            >
              {devices.map((d) => (
                <option key={d.serial} value={d.serial}>
                  {d.manufacturer} {d.model} [{d.mode.toUpperCase()}] — {maskSerial ? d.maskedSerial : d.serial}
                </option>
              ))}
            </select>
          ) : (
            <span className="text-xs text-slate-400 truncate">
              Connect an Android device via USB (ADB or Fastboot)
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenDeviceManager}
            title="Open Windows Device Manager (devmgmt.msc)"
            className="btn-secondary !py-1.5 !px-2.5 text-xs"
          >
            <Wrench className="w-3.5 h-3.5 text-sky-400" />
            <span>Win DevMgr</span>
          </button>

          <button
            type="button"
            onClick={onToggleAutoScan}
            title="Toggle automatic background USB device detection"
            className={`!py-1.5 !px-2.5 text-xs rounded-lg border font-medium transition-colors ${
              autoScan
                ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                : 'bg-surface-800 border-slate-700/80 text-slate-400'
            }`}
          >
            Auto-Scan: {autoScan ? 'ON' : 'OFF'}
          </button>

          <button
            type="button"
            onClick={onToggleMask}
            title={maskSerial ? 'Show full serial numbers' : 'Mask serial numbers for privacy'}
            className="btn-secondary !py-1.5 !px-2.5 text-xs"
          >
            {maskSerial ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span>{maskSerial ? 'Serials Masked' : 'Serials Visible'}</span>
          </button>

          <button
            type="button"
            onClick={onRefresh}
            disabled={scanning}
            className="btn-primary !py-1.5 !px-3 text-xs"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${scanning ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Live COM Port & USB VID/PID Strip */}
      <div className="px-5 py-1.5 bg-surface-950/80 border-t border-slate-800/70 flex items-center gap-2 overflow-x-auto text-[11px]">
        <span className="text-slate-500 font-semibold uppercase tracking-wider shrink-0 flex items-center gap-1">
          <Cpu className="w-3 h-3 text-brand-400" /> USB / COM Ports:
        </span>
        {usbDevices.length === 0 ? (
          <span className="text-slate-500 font-mono">No mobile USB / COM ports detected</span>
        ) : (
          usbDevices.slice(0, 6).map((u, idx) => (
            <span
              key={`${u.instanceId}-${idx}`}
              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border font-mono shrink-0 ${
                u.hasDriverIssue
                  ? 'bg-red-500/10 border-red-500/30 text-red-300'
                  : 'bg-surface-900 border-slate-800 text-slate-300'
              }`}
              title={`${u.friendlyName} (${u.instanceId}) — ${u.troubleshootingHint}`}
            >
              <span className="text-brand-400 font-semibold">{u.comPort || u.vendorCategory}</span>
              <span className="truncate max-w-[170px]">{u.friendlyName}</span>
              {u.vid && u.pid && (
                <span className="text-slate-500">
                  [{u.vid}:{u.pid}]
                </span>
              )}
            </span>
          ))
        )}
      </div>
    </header>
  );
};
