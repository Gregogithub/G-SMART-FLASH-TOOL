import React, { useState } from 'react';
import {
  BatteryCharging,
  Cpu,
  Gauge,
  Monitor,
  Play,
  Power,
  RefreshCw,
  ShieldCheck,
  Snowflake,
  Wifi,
} from 'lucide-react';
import type { ConnectedDevice, HardwareSelfTestResult } from '@shared/types';

interface QuickServicingViewProps {
  device: ConnectedDevice | null;
  onToast: (type: 'success' | 'error' | 'warn' | 'info', title: string, message?: string) => void;
  onRefreshOperations: () => void;
}

export const QuickServicingView: React.FC<QuickServicingViewProps> = ({
  device,
  onToast,
  onRefreshOperations,
}) => {
  const [busy, setBusy] = useState(false);
  const [hwResult, setHwResult] = useState<HardwareSelfTestResult | null>(null);
  const [allPackages, setAllPackages] = useState<string[]>([]);
  const [disabledSet, setDisabledSet] = useState<Set<string>>(new Set());
  const [pkgSearch, setPkgSearch] = useState('');
  const [showDisabledOnly, setShowDisabledOnly] = useState(false);

  const isAdbReady = Boolean(device && device.mode === 'adb' && device.isAuthorized);

  const handleRunSelfTest = async () => {
    if (!device) return;
    setBusy(true);
    try {
      const res = await window.gsmart.adbHardwareSelfTest(device.serial);
      setHwResult(res);
      onToast('success', 'Hardware Self-Test Complete', `Battery ${res.batteryLevel} • ${res.sensorsCount} sensors`);
      onRefreshOperations();
    } catch (e) {
      onToast('error', 'Self-Test Failed', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleRebootFastbootd = async () => {
    if (!device) return;
    setBusy(true);
    try {
      const res = await window.gsmart.adbReboot(device.serial, 'fastboot');
      onToast(
        res.success ? 'success' : 'error',
        'Reboot to Fastbootd',
        res.success ? 'Device rebooting into userspace fastbootd.' : res.stderr
      );
      onRefreshOperations();
    } catch (e) {
      onToast('error', 'Fastbootd Reboot Failed', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleLoadPackages = async () => {
    if (!device) return;
    setBusy(true);
    try {
      const [all, disabled] = await Promise.all([
        window.gsmart.adbListPackages(device.serial, false),
        window.gsmart.adbListDisabledPackages(device.serial),
      ]);
      setAllPackages(all);
      setDisabledSet(new Set(disabled));
      onToast('info', 'Packages Loaded', `${all.length} total • ${disabled.length} frozen/disabled`);
    } catch (e) {
      onToast('error', 'Failed to Load Packages', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleTogglePackage = async (pkg: string, currentlyDisabled: boolean) => {
    if (!device) return;
    setBusy(true);
    try {
      const enable = currentlyDisabled;
      const res = await window.gsmart.adbSetPackageState(device.serial, pkg, enable);
      if (res.success) {
        setDisabledSet((prev) => {
          const next = new Set(prev);
          if (enable) next.delete(pkg);
          else next.add(pkg);
          return next;
        });
        onToast('success', enable ? 'Package Re-Enabled' : 'Package Frozen', pkg);
      } else {
        onToast('error', 'Package Action Failed', res.stderr || res.stdout);
      }
      onRefreshOperations();
    } catch (e) {
      onToast('error', 'Package Error', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const filteredPkgs = allPackages.filter((p) => {
    if (showDisabledOnly && !disabledSet.has(p)) return false;
    if (pkgSearch.trim() && !p.toLowerCase().includes(pkgSearch.trim().toLowerCase())) return false;
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-lg font-bold text-white">Quick Servicing &amp; Hardware Self-Test</h1>
          <p className="text-xs text-slate-400">
            Technician quick functions: Hardware &amp; Sensor Self-Test, Fastbootd mode switch, and reversible Authorized Package Freeze/Debloater.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={!isAdbReady || busy}
            onClick={handleRebootFastbootd}
            className="btn-secondary text-xs"
          >
            <Power className="w-3.5 h-3.5 text-amber-400" /> Reboot Fastbootd
          </button>
          <button
            type="button"
            disabled={!isAdbReady || busy}
            onClick={handleRunSelfTest}
            className="btn-primary text-xs"
          >
            <Play className="w-3.5 h-3.5" /> Run Hardware Self-Test
          </button>
        </div>
      </div>

      {!isAdbReady && (
        <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200">
          Connect an authorized Android device in ADB mode to run Hardware Self-Tests or Package Freeze controls.
        </div>
      )}

      {/* Hardware Self-Test Results */}
      <div className="card-panel p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <Gauge className="w-4 h-4 text-brand-400" /> Hardware &amp; Sensor Self-Test Telemetry
          </h2>
          {hwResult && (
            <span className="text-[11px] text-slate-400 font-mono">
              Captured {new Date(hwResult.capturedAt).toLocaleTimeString()}
            </span>
          )}
        </div>

        {!hwResult ? (
          <div className="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-800 rounded-xl">
            Click &quot;Run Hardware Self-Test&quot; to query battery health/voltage/temp, display resolution, Wi-Fi state, RAM, storage, and hardware sensors.
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <MetricBox
                icon={<BatteryCharging className="w-3.5 h-3.5 text-emerald-400" />}
                label="Battery Health & Level"
                value={`${hwResult.batteryLevel} • ${hwResult.batteryHealth}`}
                sub={`${hwResult.batteryTempC} • ${hwResult.batteryVoltageMv}`}
              />
              <MetricBox
                icon={<Monitor className="w-3.5 h-3.5 text-sky-400" />}
                label="Display & Density"
                value={hwResult.displaySize}
                sub={hwResult.displayDensity}
              />
              <MetricBox
                icon={<Wifi className="w-3.5 h-3.5 text-brand-400" />}
                label="Wi-Fi Subsystem"
                value={hwResult.wifiState}
                sub={`Sensors Detected: ${hwResult.sensorsCount}`}
              />
              <MetricBox
                icon={<Cpu className="w-3.5 h-3.5 text-purple-400" />}
                label="/data Storage"
                value={hwResult.storageSummary}
                sub={hwResult.ramSummary}
              />
            </div>

            {hwResult.sensorsSample.length > 0 && (
              <div className="p-3 rounded-lg bg-surface-950 border border-slate-800 text-xs">
                <div className="text-slate-400 font-semibold mb-1.5">
                  Detected Hardware Sensors ({hwResult.sensorsCount} total, showing sample):
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {hwResult.sensorsSample.map((s, idx) => (
                    <span
                      key={idx}
                      className="px-2 py-0.5 rounded bg-surface-900 border border-slate-800 font-mono text-[11px] text-slate-300"
                    >
                      {s}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Authorized Debloater / Package Freeze */}
      <div className="card-panel p-5 space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div>
            <h2 className="text-sm font-semibold text-white flex items-center gap-2">
              <Snowflake className="w-4 h-4 text-sky-400" /> Authorized Debloater &amp; Package Freeze
            </h2>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Uses reversible Android `pm disable-user --user 0` and `pm enable`. Never permanently deletes system partitions.
            </p>
          </div>
          <button
            type="button"
            disabled={!isAdbReady || busy}
            onClick={handleLoadPackages}
            className="btn-secondary text-xs"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Load All Packages
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <input
            type="text"
            value={pkgSearch}
            onChange={(e) => setPkgSearch(e.target.value)}
            placeholder="Search package name (e.g. com.facebook, com.miui, com.samsung)..."
            className="input-dark flex-1 min-w-[220px] text-xs"
          />
          <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={showDisabledOnly}
              onChange={(e) => setShowDisabledOnly(e.target.checked)}
              className="accent-brand-500"
            />
            Show Frozen/Disabled Only ({disabledSet.size})
          </label>
        </div>

        <div className="max-h-72 overflow-y-auto space-y-1.5">
          {filteredPkgs.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500">
              Click &quot;Load All Packages&quot; to inspect and freeze/unfreeze packages.
            </div>
          ) : (
            filteredPkgs.slice(0, 150).map((pkg) => {
              const isDisabled = disabledSet.has(pkg);
              return (
                <div
                  key={pkg}
                  className="flex items-center justify-between px-3 py-2 rounded-lg bg-surface-950 border border-slate-800/80 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                        isDisabled
                          ? 'bg-sky-500/20 text-sky-300'
                          : 'bg-emerald-500/15 text-emerald-300'
                      }`}
                    >
                      {isDisabled ? 'Frozen' : 'Active'}
                    </span>
                    <span className="font-mono text-slate-200 truncate">{pkg}</span>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleTogglePackage(pkg, isDisabled)}
                    className={`text-xs font-medium px-2.5 py-1 rounded-md border shrink-0 ml-2 ${
                      isDisabled
                        ? 'border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/10'
                        : 'border-sky-500/40 text-sky-300 hover:bg-sky-500/10'
                    }`}
                  >
                    {isDisabled ? 'Re-Enable' : 'Freeze'}
                  </button>
                </div>
              );
            })
          )}
        </div>

        <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          Avoid freezing core Android system services (`com.android.systemui`, `com.android.phone`, `android`).
        </div>
      </div>
    </div>
  );
};

const MetricBox: React.FC<{ icon: React.ReactNode; label: string; value: string; sub: string }> = ({
  icon,
  label,
  value,
  sub,
}) => (
  <div className="p-3 rounded-lg bg-surface-950 border border-slate-800">
    <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
      {icon}
      <span>{label}</span>
    </div>
    <div className="mt-1 font-semibold text-slate-100 truncate" title={value}>
      {value}
    </div>
    <div className="mt-0.5 text-[11px] text-slate-400 font-mono truncate" title={sub}>
      {sub}
    </div>
  </div>
);
