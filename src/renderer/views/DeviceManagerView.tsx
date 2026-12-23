import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, History, RefreshCw, ShieldAlert, Smartphone, Usb } from 'lucide-react';
import type {
  ConnectedDevice,
  DeviceDetectionResult,
  DeviceHistoryRecord,
  DeviceProfile,
} from '@shared/types';

interface DeviceManagerViewProps {
  detection: DeviceDetectionResult | null;
  selectedSerial: string | null;
  onSelectSerial: (serial: string) => void;
  onRefresh: () => void;
  maskSerial: boolean;
}

export const DeviceManagerView: React.FC<DeviceManagerViewProps> = ({
  detection,
  selectedSerial,
  onSelectSerial,
  onRefresh,
  maskSerial,
}) => {
  const [history, setHistory] = useState<DeviceHistoryRecord[]>([]);
  const [profiles, setProfiles] = useState<DeviceProfile[]>([]);

  useEffect(() => {
    window.gsmart?.getDeviceHistory?.().then(setHistory).catch(() => {});
    window.gsmart?.getDeviceProfiles?.().then(setProfiles).catch(() => {});
  }, [detection]);

  const devices: ConnectedDevice[] = detection?.devices || [];
  const usbDevices = detection?.usbDevices || [];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-bold text-white">Device Manager</h1>
          <p className="text-xs text-slate-400">
            Live ADB/Fastboot enumeration, Windows USB driver inspection, and supported device profiles.
          </p>
        </div>
        <button type="button" onClick={onRefresh} className="btn-primary text-xs">
          <RefreshCw className="w-3.5 h-3.5" /> Scan Connected Devices
        </button>
      </div>

      {/* Active Connected Devices */}
      <div className="card-panel p-5">
        <h2 className="text-sm font-semibold text-white flex items-center gap-2 mb-4">
          <Smartphone className="w-4 h-4 text-brand-400" />
          Active Android Devices ({devices.length})
        </h2>

        {devices.length === 0 ? (
          <div className="p-6 rounded-xl bg-surface-950 border border-dashed border-slate-800 text-center">
            <div className="text-sm text-slate-300 font-medium">No ADB or Fastboot devices detected</div>
            <p className="text-xs text-slate-500 mt-1">
              Enable USB Debugging on your phone or reboot into Fastboot mode, then click Scan Connected Devices.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {devices.map((d) => {
              const isSelected = d.serial === selectedSerial;
              return (
                <div
                  key={d.serial}
                  onClick={() => onSelectSerial(d.serial)}
                  className={`p-4 rounded-xl border cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-brand-950/30 border-brand-500/60'
                      : 'bg-surface-950 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-semibold text-sm text-white">
                      {d.manufacturer} {d.model}
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded text-[11px] font-semibold uppercase ${
                        d.mode === 'unauthorized' || d.mode === 'offline'
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'bg-emerald-500/20 text-emerald-300'
                      }`}
                    >
                      {d.mode}
                    </span>
                  </div>

                  <div className="mt-2 grid grid-cols-2 gap-2 text-xs text-slate-400">
                    <div>
                      Serial:{' '}
                      <span className="font-mono text-slate-200">
                        {maskSerial ? d.maskedSerial : d.serial}
                      </span>
                    </div>
                    <div>
                      Android: <span className="text-slate-200">{d.androidVersion}</span>
                    </div>
                    <div>
                      Build: <span className="font-mono text-slate-200">{d.buildNumber}</span>
                    </div>
                    <div>
                      Battery:{' '}
                      <span className="text-slate-200">
                        {d.batteryLevel !== null ? `${d.batteryLevel}%` : 'N/A'}
                      </span>
                    </div>
                  </div>

                  {!d.isAuthorized && (
                    <div className="mt-3 p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 flex items-start gap-2">
                      <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>
                        Unauthorized connection. Unlock your phone and accept the &quot;Allow USB debugging&quot; prompt.
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Windows USB & Driver Interfaces */}
      <div className="card-panel p-5">
        <h2 className="text-sm font-semibold text-white flex items-center gap-2 mb-4">
          <Usb className="w-4 h-4 text-sky-400" />
          Windows USB &amp; Mobile Driver Status ({usbDevices.length})
        </h2>

        {usbDevices.length === 0 ? (
          <div className="text-xs text-slate-400 p-4 rounded-lg bg-surface-950 border border-slate-800">
            No Android, Fastboot, Samsung, MediaTek, or Qualcomm USB interfaces currently enumerated in Windows Device Manager.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="py-2 pr-3">Interface Name</th>
                  <th className="py-2 pr-3">Category</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2">Troubleshooting / Driver Hint</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {usbDevices.map((u, i) => (
                  <tr key={`${u.instanceId}-${i}`} className="text-slate-200">
                    <td className="py-2.5 pr-3 font-medium">{u.friendlyName}</td>
                    <td className="py-2.5 pr-3">
                      <span className="px-2 py-0.5 rounded bg-surface-800 text-slate-300">
                        {u.vendorCategory}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3">
                      {u.hasDriverIssue ? (
                        <span className="inline-flex items-center gap-1 text-red-400 font-semibold">
                          <AlertTriangle className="w-3.5 h-3.5" /> {u.status} (Code {u.problemCode})
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-emerald-400 font-semibold">
                          <CheckCircle2 className="w-3.5 h-3.5" /> {u.status}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 text-slate-400">{u.troubleshootingHint}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Previously Connected Device History + Supported Profiles */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className="card-panel p-5">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2 mb-3">
            <History className="w-4 h-4 text-purple-400" />
            Connected Device History
          </h2>
          {history.length === 0 ? (
            <div className="text-xs text-slate-500">No historical device connections recorded yet.</div>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {history.map((h) => (
                <div
                  key={h.id}
                  className="p-3 rounded-lg bg-surface-950 border border-slate-800 flex items-center justify-between text-xs"
                >
                  <div>
                    <div className="font-semibold text-slate-200">
                      {h.manufacturer} {h.model}
                    </div>
                    <div className="text-slate-400 font-mono text-[11px]">
                      Android {h.androidVersion} • {h.lastMode.toUpperCase()}
                    </div>
                  </div>
                  <div className="text-right text-[11px] text-slate-500">
                    <div>{h.connectionCount}x seen</div>
                    <div>{new Date(h.lastSeenAt).toLocaleDateString()}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card-panel p-5">
          <h2 className="text-sm font-semibold text-white mb-3">Supported Device Profiles</h2>
          <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
            {profiles.map((p) => (
              <div key={p.id} className="p-3 rounded-lg bg-surface-950 border border-slate-800 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-200">
                    {p.manufacturer} — {p.model}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-surface-800 text-brand-300 text-[10px]">
                    {p.chipset}
                  </span>
                </div>
                <div className="text-slate-400 mt-1">{p.servicingMethod}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
