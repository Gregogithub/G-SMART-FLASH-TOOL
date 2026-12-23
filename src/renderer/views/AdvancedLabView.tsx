import React, { useState } from 'react';
import {
  Activity,
  Binary,
  Cpu,
  HardDrive,
  Network,
  Play,
  RefreshCw,
  Server,
  Thermometer,
  Trash2,
} from 'lucide-react';
import type {
  AdbPortForward,
  AndroidImageDetail,
  ConnectedDevice,
  DevicePartitionSnapshot,
  DevicePerformanceSnapshot,
} from '@shared/types';
import { ConfirmDialog } from '../components/ConfirmDialog';

interface AdvancedLabViewProps {
  devices: ConnectedDevice[];
  selectedDevice: ConnectedDevice | null;
  maskSerial: boolean;
  onToast: (type: 'success' | 'error' | 'warn' | 'info', title: string, message?: string) => void;
  onRefreshOperations: () => void;
}

export const AdvancedLabView: React.FC<AdvancedLabViewProps> = ({
  devices,
  selectedDevice,
  maskSerial,
  onToast,
  onRefreshOperations,
}) => {
  const [tab, setTab] = useState<'image' | 'perf' | 'partitions' | 'network' | 'batch'>('image');
  const [busy, setBusy] = useState(false);

  // Image Header Inspector
  const [imgDetail, setImgDetail] = useState<AndroidImageDetail | null>(null);

  // Performance & Thermal
  const [perf, setPerf] = useState<DevicePerformanceSnapshot | null>(null);

  // Partition & Encryption
  const [partSnap, setPartSnap] = useState<DevicePartitionSnapshot | null>(null);

  // Port Forwards
  const [forwards, setForwards] = useState<AdbPortForward[]>([]);
  const [localPort, setLocalPort] = useState(8080);
  const [remotePort, setRemotePort] = useState(8080);
  const [reverseMode, setReverseMode] = useState(false);

  // Temporary RAM Boot confirmation
  const [pendingBootImg, setPendingBootImg] = useState<string | null>(null);

  // Multi-Device Batch
  const adbDevices = devices.filter((d) => d.mode === 'adb' && d.isAuthorized);
  const [selectedBatchSerials, setSelectedBatchSerials] = useState<string[]>([]);
  const [batchAction, setBatchAction] = useState<
    'battery-check' | 'reboot-system' | 'reboot-recovery' | 'reboot-bootloader' | 'reboot-fastboot'
  >('battery-check');
  const [batchResults, setBatchResults] = useState<{ serial: string; success: boolean; output: string }[]>([]);

  const isAdbReady = Boolean(selectedDevice && selectedDevice.mode === 'adb' && selectedDevice.isAuthorized);
  const isFastbootReady = Boolean(selectedDevice && selectedDevice.mode === 'fastboot');

  const handleInspectImage = async () => {
    const filePath = await window.gsmart.selectFile({
      title: 'Select Android .img File (boot, recovery, super, vbmeta, dtbo)',
      filters: [
        { name: 'Android Image', extensions: ['img', 'bin'] },
        { name: 'All Files', extensions: ['*'] },
      ],
    });
    if (!filePath) return;
    setBusy(true);
    try {
      const detail = await window.gsmart.advInspectImage(filePath);
      setImgDetail(detail);
      onToast('info', 'Image Header Parsed', detail.summary);
    } catch (e) {
      onToast('error', 'Image Inspection Failed', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleLoadPerf = async () => {
    if (!selectedDevice) return;
    setBusy(true);
    try {
      const snap = await window.gsmart.advPerfSnapshot(selectedDevice.serial);
      setPerf(snap);
      onToast('success', 'Telemetry Captured', `${snap.thermalZones.length} thermal zones read`);
    } catch (e) {
      onToast('error', 'Performance Query Failed', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleLoadPartitions = async () => {
    if (!selectedDevice) return;
    setBusy(true);
    try {
      const snap = await window.gsmart.advPartitionSnapshot(selectedDevice.serial);
      setPartSnap(snap);
      onToast('success', 'Partition Info Loaded', `Slot: ${snap.slotSuffix}`);
    } catch (e) {
      onToast('error', 'Partition Query Failed', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleLoadForwards = async () => {
    setBusy(true);
    try {
      const list = await window.gsmart.advForwardList();
      setForwards(list);
    } catch (e) {
      onToast('error', 'Port Forward List Failed', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleAddForward = async () => {
    if (!selectedDevice) return;
    setBusy(true);
    try {
      const res = await window.gsmart.advForwardAdd(selectedDevice.serial, localPort, remotePort, reverseMode);
      onToast(
        res.success ? 'success' : 'error',
        reverseMode ? 'Reverse Port Added' : 'Port Forward Added',
        res.success ? `tcp:${localPort} ↔ tcp:${remotePort}` : res.stderr
      );
      await handleLoadForwards();
    } catch (e) {
      onToast('error', 'Port Forward Failed', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleClearForwards = async () => {
    if (!selectedDevice) return;
    setBusy(true);
    try {
      await window.gsmart.advForwardRemoveAll(selectedDevice.serial);
      setForwards([]);
      onToast('info', 'All Port Forwards Cleared');
    } catch (e) {
      onToast('error', 'Clear Forwards Failed', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handlePickRamBoot = async () => {
    const filePath = await window.gsmart.selectFile({
      title: 'Select Boot / Recovery .img for Temporary RAM Boot',
      filters: [{ name: 'Android Boot Image', extensions: ['img'] }],
    });
    if (filePath) setPendingBootImg(filePath);
  };

  const handleConfirmRamBoot = async () => {
    if (!selectedDevice || !pendingBootImg) return;
    const imgPath = pendingBootImg;
    setPendingBootImg(null);
    setBusy(true);
    try {
      const res = await window.gsmart.advFastbootBootImg(selectedDevice.serial, imgPath);
      onToast(
        res.success ? 'success' : 'error',
        'Fastboot Temporary RAM Boot',
        res.success ? 'Image booted in RAM (partitions untouched).' : res.stderr
      );
      onRefreshOperations();
    } catch (e) {
      onToast('error', 'Temporary Boot Failed', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleRunBatch = async () => {
    const targets = selectedBatchSerials.length > 0 ? selectedBatchSerials : adbDevices.map((d) => d.serial);
    if (targets.length === 0) {
      onToast('warn', 'No ADB Devices', 'Connect at least one authorized ADB device.');
      return;
    }
    setBusy(true);
    try {
      const res = await window.gsmart.advMultiDeviceAction(targets, batchAction);
      setBatchResults(res);
      const okCount = res.filter((r) => r.success).length;
      onToast('success', 'Multi-Device Batch Complete', `${okCount}/${res.length} device(s) succeeded.`);
      onRefreshOperations();
    } catch (e) {
      onToast('error', 'Batch Execution Failed', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-lg font-bold text-white">Advanced Engineering Lab</h1>
        <p className="text-xs text-slate-400">
          Binary image header analysis, live thermal &amp; CPU profiling, partition/encryption telemetry, TCP port forwarding, temporary RAM boot, and multi-device batch operations.
        </p>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            ['image', 'Image Header & RAM Boot', Binary],
            ['perf', 'Thermal & CPU Profiler', Thermometer],
            ['partitions', 'Partitions & Encryption', HardDrive],
            ['network', 'ADB Port Forwarding', Network],
            ['batch', `Multi-Device Batch (${adbDevices.length})`, Server],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium border transition-colors ${
              tab === id
                ? 'bg-brand-600/25 border-brand-500/50 text-brand-200'
                : 'bg-surface-900 border-slate-800 text-slate-400 hover:text-white'
            }`}
          >
            <Icon className="w-3.5 h-3.5" /> {label}
          </button>
        ))}
      </div>

      {/* Tab 1: Image Header Inspector + Fastboot RAM Boot */}
      {tab === 'image' && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          <div className="card-panel p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                <Binary className="w-4 h-4 text-brand-400" /> Android Boot &amp; Sparse Image Inspector
              </h2>
              <button type="button" disabled={busy} onClick={handleInspectImage} className="btn-primary text-xs">
                Inspect .img File
              </button>
            </div>
            <p className="text-xs text-slate-400">
              Offline binary header decoder for Android Boot (`ANDROID!`), Sparse (`super.img` / `system.img`), VBMeta (`AVB0`), DTBO, and ELF images.
            </p>

            {imgDetail ? (
              <div className="space-y-3 text-xs">
                <div className="p-3 rounded-lg bg-surface-950 border border-brand-500/30">
                  <div className="font-semibold text-white">{imgDetail.fileName}</div>
                  <div className="text-brand-300 mt-0.5">{imgDetail.summary}</div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {Object.entries(imgDetail.fields).map(([k, v]) => (
                    <div key={k} className="p-2.5 rounded-lg bg-surface-950 border border-slate-800">
                      <div className="text-[11px] text-slate-400">{k}</div>
                      <div className="font-mono text-slate-100 mt-0.5">{v}</div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="py-10 text-center text-xs text-slate-500 border border-dashed border-slate-800 rounded-xl">
                Select any `.img` file to decode its binary header fields without extracting or flashing.
              </div>
            )}
          </div>

          <div className="card-panel p-5 space-y-4">
            <h2 className="text-sm font-semibold text-white flex items-center gap-2">
              <Cpu className="w-4 h-4 text-emerald-400" /> Fastboot Temporary RAM Boot (`fastboot boot`)
            </h2>
            <p className="text-xs text-slate-400">
              Test a compatible boot or recovery image in RAM without permanently overwriting device flash partitions. Requires an unlocked Fastboot device.
            </p>
            <div className="p-3 rounded-lg bg-surface-950 border border-slate-800 text-xs text-slate-300">
              Current Fastboot Device:{' '}
              <strong className="text-white">
                {isFastbootReady ? `${selectedDevice!.manufacturer} ${selectedDevice!.model}` : 'None in Fastboot mode'}
              </strong>
            </div>
            <button
              type="button"
              disabled={!isFastbootReady || busy}
              onClick={handlePickRamBoot}
              className="btn-secondary text-xs"
            >
              Select .img &amp; Boot Temporarily in RAM
            </button>
          </div>
        </div>
      )}

      {/* Tab 2: Thermal & CPU Profiler */}
      {tab === 'perf' && (
        <div className="card-panel p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white flex items-center gap-2">
              <Activity className="w-4 h-4 text-emerald-400" /> Live CPU, Memory &amp; Thermal Zones
            </h2>
            <button
              type="button"
              disabled={!isAdbReady || busy}
              onClick={handleLoadPerf}
              className="btn-primary text-xs"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} /> Capture Snapshot
            </button>
          </div>

          {!perf ? (
            <div className="py-10 text-center text-xs text-slate-500">
              Connect an authorized ADB device and click &quot;Capture Snapshot&quot;.
            </div>
          ) : (
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="p-3 rounded-lg bg-surface-950 border border-slate-800">
                  <div className="text-slate-400">CPU Load Average</div>
                  <div className="font-mono text-white font-semibold mt-1">{perf.loadAvg}</div>
                </div>
                <div className="p-3 rounded-lg bg-surface-950 border border-slate-800">
                  <div className="text-slate-400">Total RAM</div>
                  <div className="font-mono text-white font-semibold mt-1">{perf.memTotalMb}</div>
                </div>
                <div className="p-3 rounded-lg bg-surface-950 border border-slate-800">
                  <div className="text-slate-400">Available RAM</div>
                  <div className="font-mono text-emerald-300 font-semibold mt-1">{perf.memAvailMb}</div>
                </div>
              </div>

              {perf.thermalZones.length > 0 && (
                <div>
                  <div className="text-slate-400 font-semibold mb-2">Thermal Sensors</div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {perf.thermalZones.map((t, i) => (
                      <div key={i} className="p-2 rounded bg-surface-950 border border-slate-800">
                        <div className="text-[10px] text-slate-400 truncate">{t.type}</div>
                        <div className="font-mono font-bold text-amber-300">{t.tempC}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <div className="text-slate-400 font-semibold mb-1.5">Top Processes</div>
                <pre className="p-3 rounded-lg bg-surface-950 border border-slate-800 font-mono text-[11px] text-slate-300 max-h-64 overflow-auto">
                  {perf.topProcesses}
                </pre>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Partition & Encryption Inspector */}
      {tab === 'partitions' && (
        <div className="card-panel p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">Device Partition &amp; Encryption Telemetry</h2>
            <button
              type="button"
              disabled={!isAdbReady || busy}
              onClick={handleLoadPartitions}
              className="btn-primary text-xs"
            >
              Query Partition State
            </button>
          </div>
          {!partSnap ? (
            <div className="py-10 text-center text-xs text-slate-500">
              Click &quot;Query Partition State&quot; on an authorized ADB device.
            </div>
          ) : (
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="p-3 rounded-lg bg-surface-950 border border-slate-800">
                  <div className="text-slate-400">Active Slot Suffix</div>
                  <div className="font-mono text-brand-300 font-bold mt-1">{partSnap.slotSuffix}</div>
                </div>
                <div className="p-3 rounded-lg bg-surface-950 border border-slate-800">
                  <div className="text-slate-400">Dynamic Partitions</div>
                  <div className="font-mono text-white font-semibold mt-1">{partSnap.dynamicPartitions}</div>
                </div>
                <div className="p-3 rounded-lg bg-surface-950 border border-slate-800">
                  <div className="text-slate-400">Encryption State</div>
                  <div className="font-mono text-emerald-300 font-semibold mt-1">{partSnap.encryptionState}</div>
                </div>
                <div className="p-3 rounded-lg bg-surface-950 border border-slate-800">
                  <div className="text-slate-400">Encryption Type</div>
                  <div className="font-mono text-white font-semibold mt-1">{partSnap.encryptionType}</div>
                </div>
              </div>
              <pre className="p-3 rounded-lg bg-surface-950 border border-slate-800 font-mono text-[11px] text-slate-300 max-h-64 overflow-auto">
                {partSnap.partitionsRaw}
              </pre>
            </div>
          )}
        </div>
      )}

      {/* Tab 4: ADB Port Forwarding */}
      {tab === 'network' && (
        <div className="card-panel p-5 space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h2 className="text-sm font-semibold text-white">ADB TCP Port Forwarding &amp; Reverse Proxy</h2>
            <div className="flex gap-2">
              <button type="button" disabled={busy} onClick={handleLoadForwards} className="btn-secondary text-xs">
                <RefreshCw className="w-3.5 h-3.5" /> Refresh List
              </button>
              <button
                type="button"
                disabled={!isAdbReady || busy}
                onClick={handleClearForwards}
                className="btn-secondary text-xs text-red-400"
              >
                <Trash2 className="w-3.5 h-3.5" /> Clear All
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Local PC Port</label>
              <input
                type="number"
                min={1024}
                max={65535}
                value={localPort}
                onChange={(e) => setLocalPort(Number(e.target.value) || 8080)}
                className="input-dark !w-32 font-mono text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Remote Device Port</label>
              <input
                type="number"
                min={1}
                max={65535}
                value={remotePort}
                onChange={(e) => setRemotePort(Number(e.target.value) || 8080)}
                className="input-dark !w-32 font-mono text-xs"
              />
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-300 pb-2 cursor-pointer">
              <input
                type="checkbox"
                checked={reverseMode}
                onChange={(e) => setReverseMode(e.target.checked)}
                className="accent-brand-500"
              />
              Reverse (`adb reverse`)
            </label>
            <button
              type="button"
              disabled={!isAdbReady || busy}
              onClick={handleAddForward}
              className="btn-primary text-xs"
            >
              Add Rule
            </button>
          </div>

          <div className="space-y-1.5 text-xs">
            {forwards.length === 0 ? (
              <div className="text-slate-500 py-4">No active ADB port forwards.</div>
            ) : (
              forwards.map((f, i) => (
                <div
                  key={i}
                  className="p-2.5 rounded-lg bg-surface-950 border border-slate-800 font-mono flex items-center justify-between"
                >
                  <span className="text-slate-400">{f.serial}</span>
                  <span className="text-brand-300">
                    {f.local} → {f.remote}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Tab 5: Multi-Device Batch Runner */}
      {tab === 'batch' && (
        <div className="card-panel p-5 space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <h2 className="text-sm font-semibold text-white">Multi-Device Concurrent Batch Runner</h2>
            <div className="flex items-center gap-2">
              <select
                value={batchAction}
                onChange={(e) => setBatchAction(e.target.value as typeof batchAction)}
                className="input-dark !w-52 text-xs"
              >
                <option value="battery-check">Battery Health Check</option>
                <option value="reboot-system">Reboot System</option>
                <option value="reboot-recovery">Reboot Recovery</option>
                <option value="reboot-bootloader">Reboot Bootloader</option>
                <option value="reboot-fastboot">Reboot Fastbootd</option>
              </select>
              <button
                type="button"
                disabled={adbDevices.length === 0 || busy}
                onClick={handleRunBatch}
                className="btn-primary text-xs"
              >
                <Play className="w-3.5 h-3.5" /> Execute Across Devices
              </button>
            </div>
          </div>

          {adbDevices.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500">
              Connect one or more authorized ADB devices to run concurrent shop batch operations.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {adbDevices.map((d) => {
                const checked = selectedBatchSerials.includes(d.serial);
                return (
                  <label
                    key={d.serial}
                    className="flex items-center gap-2.5 p-3 rounded-lg bg-surface-950 border border-slate-800 text-xs cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) =>
                        setSelectedBatchSerials((prev) =>
                          e.target.checked ? [...prev, d.serial] : prev.filter((s) => s !== d.serial)
                        )
                      }
                      className="accent-brand-500"
                    />
                    <span className="font-semibold text-white">
                      {d.manufacturer} {d.model}
                    </span>
                    <span className="font-mono text-slate-400 ml-auto">
                      {maskSerial ? d.maskedSerial : d.serial}
                    </span>
                  </label>
                );
              })}
            </div>
          )}

          {batchResults.length > 0 && (
            <div className="space-y-1.5 text-xs">
              {batchResults.map((r, i) => (
                <div
                  key={i}
                  className={`p-2.5 rounded-lg border font-mono ${
                    r.success
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                      : 'bg-red-500/10 border-red-500/30 text-red-200'
                  }`}
                >
                  {r.serial}: {r.output}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingBootImg)}
        title="Confirm Temporary Fastboot RAM Boot"
        description={`Boot "${pendingBootImg}" temporarily in device RAM via fastboot boot?`}
        warningText="This does not flash persistent storage, but booting an incompatible kernel may cause a freeze requiring a hardware force-restart."
        confirmLabel="Boot in RAM"
        onConfirm={handleConfirmRamBoot}
        onCancel={() => setPendingBootImg(null)}
      />
    </div>
  );
};
