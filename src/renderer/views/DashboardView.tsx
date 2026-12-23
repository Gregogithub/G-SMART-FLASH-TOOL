import React from 'react';
import {
  Activity,
  AlertTriangle,
  Battery,
  CheckCircle2,
  Clock,
  Cpu,
  FolderArchive,
  HardDrive,
  Shield,
  Smartphone,
  Terminal,
  Zap,
} from 'lucide-react';
import type {
  ConnectedDevice,
  DeviceDetectionResult,
  FirmwarePackage,
  NavSection,
  OperationRecord,
} from '@shared/types';

interface DashboardViewProps {
  detection: DeviceDetectionResult | null;
  selectedDevice: ConnectedDevice | null;
  firmwareList: FirmwarePackage[];
  operations: OperationRecord[];
  maskSerial: boolean;
  onNavigate: (section: NavSection) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  detection,
  selectedDevice,
  firmwareList,
  operations,
  maskSerial,
  onNavigate,
}) => {
  const recentOps = operations.slice(0, 6);
  const driverIssuesCount = detection?.usbDevices.filter((u) => u.hasDriverIssue).length || 0;

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="card-panel p-5 bg-gradient-to-r from-surface-900 via-surface-900 to-brand-950/50 border-brand-500/20 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-xs font-semibold uppercase tracking-widest text-brand-400">
            GREG-SMART IMARA TECHNOLOGIES
          </div>
          <h1 className="text-xl font-bold text-white mt-0.5">
            G-SMART FLASH — Servicing Command Centre
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            SMART DEVICE SERVICING &amp; RECOVERY • Authorized ADB, Fastboot, Firmware &amp; Diagnostics Platform
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button type="button" onClick={() => onNavigate('diagnostics')} className="btn-secondary">
            <Activity className="w-4 h-4 text-brand-400" />
            <span>Run Diagnostics</span>
          </button>
          <button type="button" onClick={() => onNavigate('flashing')} className="btn-primary">
            <Zap className="w-4 h-4" />
            <span>Flashing Workspace</span>
          </button>
        </div>
      </div>

      {/* Warnings Banner */}
      {detection && detection.warnings.length > 0 && (
        <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <div className="text-xs text-amber-200 space-y-1">
            <div className="font-semibold text-amber-300">Environment &amp; Connection Notices</div>
            {detection.warnings.map((w, idx) => (
              <div key={idx}>• {w}</div>
            ))}
          </div>
        </div>
      )}

      {/* Top KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="card-panel p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Connected Devices</span>
            <Smartphone className="w-4 h-4 text-brand-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-white">
            {detection?.devices.length ?? 0}
          </div>
          <div className="mt-1 text-xs text-slate-400">
            {selectedDevice
              ? `${selectedDevice.manufacturer} ${selectedDevice.model}`
              : 'No active ADB/Fastboot device'}
          </div>
        </div>

        <div className="card-panel p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Platform Tools</span>
            <Terminal className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="mt-2 flex items-center gap-2">
            <span
              className={`px-2 py-0.5 rounded text-xs font-semibold ${
                detection?.adbAvailable
                  ? 'bg-emerald-500/15 text-emerald-300'
                  : 'bg-red-500/15 text-red-300'
              }`}
            >
              ADB: {detection?.adbAvailable ? 'Ready' : 'Missing'}
            </span>
            <span
              className={`px-2 py-0.5 rounded text-xs font-semibold ${
                detection?.fastbootAvailable
                  ? 'bg-emerald-500/15 text-emerald-300'
                  : 'bg-red-500/15 text-red-300'
              }`}
            >
              Fastboot: {detection?.fastbootAvailable ? 'Ready' : 'Missing'}
            </span>
          </div>
          <div className="mt-2 text-xs text-slate-400 truncate">
            {driverIssuesCount > 0
              ? `${driverIssuesCount} USB driver issue(s) detected`
              : `${detection?.usbDevices.length ?? 0} USB mobile interface(s) OK`}
          </div>
        </div>

        <div className="card-panel p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Firmware Library</span>
            <FolderArchive className="w-4 h-4 text-sky-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-white">{firmwareList.length}</div>
          <div className="mt-1 text-xs text-slate-400">
            {firmwareList.filter((f) => f.checksumVerified).length} verified checksum package(s)
          </div>
        </div>

        <div className="card-panel p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Recorded Operations</span>
            <Clock className="w-4 h-4 text-purple-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-white">{operations.length}</div>
          <div className="mt-1 text-xs text-slate-400">
            {operations.filter((o) => o.status === 'success').length} successful •{' '}
            {operations.filter((o) => o.status === 'failed').length} failed
          </div>
        </div>
      </div>

      {/* Active Device Telemetry + Recent Activity */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 card-panel p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-white flex items-center gap-2">
              <Cpu className="w-4 h-4 text-brand-400" />
              Active Device Telemetry
            </h2>
            {selectedDevice && (
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-brand-500/15 text-brand-300 border border-brand-500/30 uppercase">
                {selectedDevice.mode} MODE
              </span>
            )}
          </div>

          {!selectedDevice ? (
            <div className="py-10 text-center border border-dashed border-slate-800 rounded-xl">
              <Smartphone className="w-10 h-10 text-slate-600 mx-auto mb-3" />
              <div className="text-sm font-medium text-slate-300">No Android Device Connected</div>
              <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                Connect an Android device with USB Debugging enabled or boot into Fastboot mode. G-SMART FLASH
                never displays simulated device data.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('recovery')}
                className="btn-secondary mt-4 text-xs"
              >
                Open Connection Troubleshooting
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <InfoTile label="Manufacturer" value={selectedDevice.manufacturer} />
                <InfoTile label="Model" value={selectedDevice.model} />
                <InfoTile label="Codename" value={selectedDevice.deviceCode} />
                <InfoTile
                  label="Serial Number"
                  value={maskSerial ? selectedDevice.maskedSerial : selectedDevice.serial}
                  mono
                />
                <InfoTile
                  label="Android Version"
                  value={
                    selectedDevice.sdkVersion !== 'Unavailable' && selectedDevice.sdkVersion !== 'N/A'
                      ? `Android ${selectedDevice.androidVersion} (API ${selectedDevice.sdkVersion})`
                      : selectedDevice.androidVersion
                  }
                />
                <InfoTile label="Build Number" value={selectedDevice.buildNumber} mono />
                <InfoTile label="Chipset / Platform" value={selectedDevice.chipsetPlatform} />
                <InfoTile
                  label="Battery Level"
                  value={
                    selectedDevice.batteryLevel !== null
                      ? `${selectedDevice.batteryLevel}% (${selectedDevice.batteryStatus || 'Unknown'})`
                      : 'Unavailable'
                  }
                  icon={<Battery className="w-3.5 h-3.5 text-emerald-400" />}
                />
                <InfoTile
                  label="Bootloader Status"
                  value={
                    selectedDevice.bootloaderUnlocked === null
                      ? 'Unknown'
                      : selectedDevice.bootloaderUnlocked
                        ? 'Unlocked'
                        : 'Locked (Protected)'
                  }
                  icon={<Shield className="w-3.5 h-3.5 text-brand-400" />}
                />
              </div>

              {selectedDevice.compatibilityNotes.length > 0 && (
                <div className="p-3 rounded-lg bg-surface-950 border border-slate-800 text-xs text-slate-300 space-y-1">
                  <div className="font-semibold text-slate-200">Device Compatibility Notes:</div>
                  {selectedDevice.compatibilityNotes.map((n, i) => (
                    <div key={i}>• {n}</div>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap gap-2 pt-1">
                <button type="button" onClick={() => onNavigate('adb')} className="btn-secondary text-xs">
                  <Terminal className="w-3.5 h-3.5" /> ADB Toolkit
                </button>
                <button type="button" onClick={() => onNavigate('fastboot')} className="btn-secondary text-xs">
                  <HardDrive className="w-3.5 h-3.5" /> Fastboot Toolkit
                </button>
                <button type="button" onClick={() => onNavigate('firmware')} className="btn-secondary text-xs">
                  <FolderArchive className="w-3.5 h-3.5" /> Match Firmware
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Recent Activities */}
        <div className="card-panel p-5 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-white">Recent Activities</h2>
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="text-xs text-brand-400 hover:text-brand-300"
            >
              View All
            </button>
          </div>

          {recentOps.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-8 text-center text-xs text-slate-500">
              No operations recorded yet. Run a diagnostic, import firmware, or execute an ADB/Fastboot action.
            </div>
          ) : (
            <div className="space-y-2.5">
              {recentOps.map((op) => (
                <div
                  key={op.id}
                  className="p-3 rounded-lg bg-surface-950 border border-slate-800/80 flex items-start gap-2.5"
                >
                  <CheckCircle2
                    className={`w-4 h-4 shrink-0 mt-0.5 ${
                      op.status === 'success'
                        ? 'text-emerald-400'
                        : op.status === 'failed'
                          ? 'text-red-400'
                          : 'text-amber-400'
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-slate-200 truncate">{op.operationType}</div>
                    <div className="text-[11px] text-slate-400 truncate mt-0.5">{op.summary}</div>
                    <div className="text-[10px] text-slate-500 mt-1">
                      {new Date(op.timestamp).toLocaleString()}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

const InfoTile: React.FC<{ label: string; value: string; mono?: boolean; icon?: React.ReactNode }> = ({
  label,
  value,
  mono,
  icon,
}) => (
  <div className="p-3 rounded-lg bg-surface-950 border border-slate-800/80">
    <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
      {icon}
      <span>{label}</span>
    </div>
    <div className={`mt-1 text-xs font-semibold text-slate-100 truncate ${mono ? 'font-mono' : ''}`} title={value}>
      {value || 'Unavailable'}
    </div>
  </div>
);
