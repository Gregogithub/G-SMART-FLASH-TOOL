import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FolderOpen,
  RefreshCw,
  ShieldCheck,
  Trash2,
  XCircle,
  Zap,
  StopCircle,
} from 'lucide-react';
import type {
  ConnectedDevice,
  FastbootLivePartition,
  FirmwarePackage,
  FlashPrecheck,
  FlashProgressEvent,
} from '@shared/types';
import { ConfirmDialog } from '../components/ConfirmDialog';

interface FlashingWorkspaceViewProps {
  device: ConnectedDevice | null;
  firmwareList: FirmwarePackage[];
  onRefreshFirmware?: () => void;
  onToast: (type: 'success' | 'error' | 'warn' | 'info', title: string, message?: string) => void;
  onRefreshOperations: () => void;
}

export const FlashingWorkspaceView: React.FC<FlashingWorkspaceViewProps> = ({
  device,
  firmwareList,
  onRefreshFirmware,
  onToast,
  onRefreshOperations,
}) => {
  const [selectedFwId, setSelectedFwId] = useState<number | ''>(firmwareList[0]?.id || '');
  const [flashMode, setFlashMode] = useState<'single' | 'batch'>('single');
  const [partition, setPartition] = useState('');
  const [livePartitions, setLivePartitions] = useState<FastbootLivePartition[]>([]);
  const [loadingParts, setLoadingParts] = useState(false);
  const [eraseTarget, setEraseTarget] = useState<'cache' | 'userdata' | 'metadata' | null>(null);
  const [imageEntry, setImageEntry] = useState('');
  const [selectedBatchEntries, setSelectedBatchEntries] = useState<string[]>([]);
  const [precheck, setPrecheck] = useState<FlashPrecheck | null>(null);
  const [dataLossAck, setDataLossAck] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [flashing, setFlashing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState('Idle — Complete Pre-Flash Verification');
  const [cancellable, setCancellable] = useState(false);
  const [flashStatus, setFlashStatus] = useState<'idle' | 'running' | 'success' | 'failed'>('idle');
  const [logs, setLogs] = useState<string[]>([]);

  const selectedFw = firmwareList.find((f) => f.id === Number(selectedFwId)) || null;
  const zipImgEntries = selectedFw?.entries.filter((e) => e.isFlashableImage) || [];

  const loadLivePartitions = async () => {
    if (!device || device.mode !== 'fastboot') {
      setLivePartitions([]);
      return;
    }
    setLoadingParts(true);
    try {
      const parts = await window.gsmart.fastbootGetPartitions(device.serial);
      setLivePartitions(parts);
      if (!partition && parts.length > 0) {
        setPartition(parts[0].name);
      }
    } catch {
      setLivePartitions([]);
    } finally {
      setLoadingParts(false);
    }
  };

  useEffect(() => {
    loadLivePartitions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [device?.serial, device?.mode]);

  const handleBrowseAndImport = async () => {
    const filePath = await window.gsmart.selectFile({
      title: 'Select Firmware Image (.img) or Factory Archive (.zip)',
      filters: [
        { name: 'Flashable Firmware', extensions: ['img', 'zip'] },
        { name: 'All Files', extensions: ['*'] },
      ],
    });
    if (!filePath) return;
    try {
      const imported = await window.gsmart.importFirmware(filePath);
      onRefreshFirmware?.();
      setSelectedFwId(imported.id);
      if (imported.partitions.length > 0) {
        setPartition(imported.partitions[0]);
      }
      setPrecheck(null);
      onToast('success', 'Firmware Loaded', `${imported.name} ready for pre-flash check.`);
    } catch (e) {
      onToast('error', 'Import Failed', (e as Error).message);
    }
  };

  const handleConfirmErase = async () => {
    if (!device || !eraseTarget) return;
    const part = eraseTarget;
    setEraseTarget(null);
    try {
      const res = await window.gsmart.fastbootErase(device.serial, part);
      setLogs((prev) => [
        ...prev,
        `[${new Date().toLocaleTimeString()}] fastboot erase ${part}: ${res.success ? 'OK' : res.stderr}`,
      ]);
      onToast(
        res.success ? 'success' : 'error',
        `Erase ${part}`,
        res.success ? `Partition "${part}" erased.` : res.stderr
      );
      onRefreshOperations();
    } catch (e) {
      onToast('error', 'Erase Failed', (e as Error).message);
    }
  };

  const dynamicPartitionSuggestions = Array.from(
    new Set([
      ...livePartitions.map((p) => p.name),
      ...(selectedFw?.partitions || []),
    ])
  );

  useEffect(() => {
    if (selectedFw && selectedFw.partitions.length > 0) {
      setPartition(selectedFw.partitions[0]);
    }
    if (selectedFw && selectedFw.format === 'zip') {
      const flashable = selectedFw.entries.filter((e) => e.isFlashableImage && e.partitionHint);
      setImageEntry(flashable[0]?.name || selectedFw.entries.find((e) => e.isFlashableImage)?.name || '');
      setSelectedBatchEntries(flashable.map((e) => e.name));
    } else {
      setImageEntry('');
      setSelectedBatchEntries([]);
      setFlashMode('single');
    }
    setPrecheck(null);
  }, [selectedFwId]);

  useEffect(() => {
    const unsubscribe = window.gsmart?.onFlashProgress?.((ev: FlashProgressEvent) => {
      setStage(ev.stage);
      setProgress(ev.progress);
      setCancellable(ev.cancellable);
      setLogs((prev) => [...prev, `[${new Date().toLocaleTimeString()}] [${ev.level.toUpperCase()}] ${ev.logLine}`]);
      if (ev.done) {
        setFlashing(false);
        setFlashStatus(ev.success ? 'success' : 'failed');
        onRefreshOperations();
      }
    });
    return () => unsubscribe?.();
  }, [onRefreshOperations]);

  const handleRunPrecheck = async () => {
    if (!device || !selectedFw) {
      onToast('warn', 'Missing Selection', 'Select both a connected Fastboot device and a firmware package.');
      return;
    }
    try {
      const res = await window.gsmart.fastbootPrecheck(device.serial, selectedFw.id, partition);
      setPrecheck(res);
      if (res.canProceed) {
        onToast('success', 'Pre-Flash Checks Passed', 'All safety gates passed. Review data-loss warning before flashing.');
      } else {
        onToast('error', 'Flashing Blocked', res.blockers[0] || 'Safety requirements not met.');
      }
    } catch (e) {
      onToast('error', 'Precheck Error', (e as Error).message);
    }
  };

  const handleExecuteFlash = async () => {
    if (!device || !selectedFw) return;
    setConfirmOpen(false);
    setFlashing(true);
    setFlashStatus('running');
    setProgress(5);
    setStage('Starting Flashing Operation...');
    setLogs([`[${new Date().toLocaleTimeString()}] Starting Fastboot flash (${partition}) using ${selectedFw.name}`]);

    try {
      const res =
        flashMode === 'batch' && selectedFw.format === 'zip'
          ? await window.gsmart.fastbootBatchFlash({
              serial: device.serial,
              firmwareId: selectedFw.id,
              items: selectedFw.entries
                .filter((e) => selectedBatchEntries.includes(e.name) && e.partitionHint)
                .map((e) => ({ partition: e.partitionHint!, imageEntryPath: e.name })),
              userConfirmed: true,
              wipeDataWarningAcknowledged: dataLossAck,
            })
          : await window.gsmart.fastbootFlash({
              serial: device.serial,
              firmwareId: selectedFw.id,
              partition,
              imageEntryPath: selectedFw.format === 'zip' ? imageEntry : undefined,
              userConfirmed: true,
              wipeDataWarningAcknowledged: dataLossAck,
            });
      setFlashing(false);
      setFlashStatus(res.success ? 'success' : 'failed');
      onToast(
        res.success ? 'success' : 'error',
        res.success ? 'Flash Completed' : 'Flash Failed',
        res.success
          ? flashMode === 'batch'
            ? `Batch flash completed for ${selectedBatchEntries.length} partition(s).`
            : `Partition "${partition}" flashed successfully.`
          : 'Check real-time logs for details.'
      );
      onRefreshOperations();
    } catch (e) {
      setFlashing(false);
      setFlashStatus('failed');
      setStage('Flash Blocked / Failed');
      setLogs((prev) => [...prev, `[ERROR] ${(e as Error).message}`]);
      onToast('error', 'Flash Failed', (e as Error).message);
    }
  };

  const handleCancel = async () => {
    const res = await window.gsmart.fastbootCancel();
    if (res.cancelled) {
      setFlashing(false);
      setFlashStatus('failed');
      setStage('Cancelled safely before partition write');
      onToast('warn', 'Flash Cancelled', 'Operation cancelled before low-level write began.');
    } else {
      onToast('warn', 'Cannot Cancel Now', 'Low-level partition write is active. Interrupting could brick the device.');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-lg font-bold text-white">Flashing Workspace</h1>
        <p className="text-xs text-slate-400">
          Verified partition flashing with mandatory 6-step safety verification, real-time logs, and brick-prevention guards.
        </p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Left: Configuration & 6-Step Checklist */}
        <div className="xl:col-span-2 space-y-5">
          <div className="card-panel p-5 space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <h2 className="text-sm font-semibold text-white">1. Target &amp; Package Configuration</h2>
              {selectedFw?.format === 'zip' && (
                <div className="flex items-center gap-1 bg-surface-950 p-1 rounded-lg border border-slate-800 text-xs">
                  <button
                    type="button"
                    onClick={() => setFlashMode('single')}
                    className={`px-2.5 py-1 rounded ${
                      flashMode === 'single' ? 'bg-brand-600 text-white' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Single Partition
                  </button>
                  <button
                    type="button"
                    onClick={() => setFlashMode('batch')}
                    className={`px-2.5 py-1 rounded ${
                      flashMode === 'batch' ? 'bg-brand-600 text-white' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Multi-Partition Factory Batch
                  </button>
                </div>
              )}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-3 rounded-lg bg-surface-950 border border-slate-800">
                <div className="text-[11px] text-slate-400">Selected Device</div>
                <div className="text-sm font-semibold text-white mt-0.5">
                  {device ? `${device.manufacturer} ${device.model}` : 'No device connected'}
                </div>
                <div className="text-xs text-slate-400 mt-0.5">
                  Mode: <span className="uppercase font-mono text-brand-300">{device?.mode || 'N/A'}</span>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs text-slate-400">Firmware Package</label>
                  <button
                    type="button"
                    onClick={handleBrowseAndImport}
                    disabled={flashing}
                    className="text-[11px] text-brand-400 hover:text-brand-300 inline-flex items-center gap-1"
                  >
                    <FolderOpen className="w-3 h-3" /> Browse .img / .zip
                  </button>
                </div>
                <select
                  value={selectedFwId}
                  onChange={(e) => setSelectedFwId(e.target.value ? Number(e.target.value) : '')}
                  className="input-dark"
                >
                  <option value="">-- Select Firmware from Library --</option>
                  {firmwareList.map((fw) => (
                    <option key={fw.id} value={fw.id}>
                      {fw.name} ({fw.format.toUpperCase()} • {fw.targetModel})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs text-slate-400">
                    Target Partition {livePartitions.length > 0 ? `(${livePartitions.length} live from device)` : ''}
                  </label>
                  {device?.mode === 'fastboot' && (
                    <button
                      type="button"
                      onClick={loadLivePartitions}
                      disabled={loadingParts}
                      className="text-[11px] text-sky-400 hover:text-sky-300 inline-flex items-center gap-1"
                    >
                      <RefreshCw className={`w-3 h-3 ${loadingParts ? 'animate-spin' : ''}`} /> Read Live
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  list="live-fastboot-partitions"
                  value={partition}
                  onChange={(e) => setPartition(e.target.value.trim().toLowerCase())}
                  placeholder="Enter or pick live partition (e.g. boot_a, init_boot, super)"
                  className="input-dark font-mono text-xs"
                />
                <datalist id="live-fastboot-partitions">
                  {dynamicPartitionSuggestions.map((p) => {
                    const live = livePartitions.find((lp) => lp.name === p);
                    return (
                      <option key={p} value={p}>
                        {live ? `${p} (${live.type} • ${live.sizeLabel})` : p}
                      </option>
                    );
                  })}
                </datalist>
              </div>

              {selectedFw?.format === 'zip' && flashMode === 'single' && (
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Image Entry Inside ZIP</label>
                  <select value={imageEntry} onChange={(e) => setImageEntry(e.target.value)} className="input-dark">
                    <option value="">-- Select .img entry --</option>
                    {zipImgEntries.map((entry) => (
                      <option key={entry.name} value={entry.name}>
                        {entry.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {selectedFw?.format === 'zip' && flashMode === 'batch' && (
              <div className="p-3 rounded-lg bg-surface-950 border border-slate-800 space-y-2">
                <div className="text-xs font-semibold text-slate-300">
                  Select Partitions for Sequential Batch Flash ({selectedBatchEntries.length} selected)
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-36 overflow-y-auto">
                  {zipImgEntries
                    .filter((e) => Boolean(e.partitionHint))
                    .map((entry) => {
                      const checked = selectedBatchEntries.includes(entry.name);
                      return (
                        <label
                          key={entry.name}
                          className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setSelectedBatchEntries((prev) =>
                                e.target.checked
                                  ? [...prev, entry.name]
                                  : prev.filter((n) => n !== entry.name)
                              )
                            }
                            className="accent-brand-500"
                          />
                          <span className="font-mono truncate">{entry.partitionHint}</span>
                        </label>
                      );
                    })}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between flex-wrap gap-2 pt-2">
              <button
                type="button"
                onClick={handleRunPrecheck}
                disabled={!device || !selectedFw || !partition || flashing}
                className="btn-secondary text-xs"
              >
                <ShieldCheck className="w-4 h-4 text-brand-400" /> Run 6-Step Pre-Flash Verification
              </button>
              {device?.mode === 'fastboot' && (
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] text-slate-400">Safe Wipe:</span>
                  {(['cache', 'metadata', 'userdata'] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      disabled={flashing}
                      onClick={() => setEraseTarget(p)}
                      className="px-2 py-1 rounded bg-surface-950 border border-slate-800 hover:border-red-500/40 text-[11px] text-slate-300 hover:text-red-300 inline-flex items-center gap-1"
                    >
                      <Trash2 className="w-3 h-3" /> {p}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* 6-Step Verification Checklist */}
          <div className="card-panel p-5 space-y-3">
            <h2 className="text-sm font-semibold text-white">2. Mandatory Pre-Flash Safety Checklist</h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
              <CheckRow label="1. Verify Device Identity & Fastboot Mode" ok={precheck?.deviceVerified} />
              <CheckRow label="2. Verify Firmware Compatibility" ok={precheck?.firmwareCompatible} />
              <CheckRow label="3. Verify Firmware Integrity (Checksum)" ok={precheck?.firmwareIntegrityValid} />
              <CheckRow
                label={`4. Battery & Power Check (${precheck?.batteryLevel !== null && precheck?.batteryLevel !== undefined ? precheck.batteryLevel + '%' : 'USB Power'})`}
                ok={precheck?.batteryAdequate}
              />
            </div>

            {precheck && precheck.blockers.length > 0 && (
              <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-200 space-y-1">
                <div className="font-semibold text-red-300">Flashing Blocked by Safety Checks:</div>
                {precheck.blockers.map((b, i) => (
                  <div key={i}>• {b}</div>
                ))}
              </div>
            )}

            {precheck && precheck.warnings.length > 0 && (
              <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 space-y-1">
                <div className="font-semibold text-amber-300">Compatibility Warnings:</div>
                {precheck.warnings.map((w, i) => (
                  <div key={i}>• {w}</div>
                ))}
              </div>
            )}

            <label className="flex items-start gap-2.5 p-3 rounded-lg bg-surface-950 border border-slate-800 cursor-pointer text-xs text-slate-300">
              <input
                type="checkbox"
                checked={dataLossAck}
                onChange={(e) => setDataLossAck(e.target.checked)}
                className="mt-0.5 accent-brand-500"
              />
              <span>
                <strong className="text-amber-300">5. Data-Loss &amp; Bricking Warning:</strong> I have backed up
                important data, verified the exact device model, and understand that modifying device partitions
                carries risk of data loss or boot failure if power or USB is disconnected.
              </span>
            </label>

            <div className="flex items-center gap-3 pt-1">
              <button
                type="button"
                disabled={!precheck?.canProceed || !dataLossAck || flashing}
                onClick={() => setConfirmOpen(true)}
                className="btn-danger"
              >
                <Zap className="w-4 h-4" /> 6. Confirm &amp; Flash Partition
              </button>

              {flashing && (
                <button
                  type="button"
                  disabled={!cancellable}
                  onClick={handleCancel}
                  className="btn-secondary text-xs"
                  title={
                    cancellable
                      ? 'Safely cancel before partition write'
                      : 'Cancellation disabled during active NAND/UFS write'
                  }
                >
                  <StopCircle className="w-4 h-4 text-amber-400" />
                  {cancellable ? 'Cancel (Safe Stage)' : 'Writing — Do Not Interrupt'}
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Right: Live Progress & Logs */}
        <div className="card-panel p-5 flex flex-col">
          <h2 className="text-sm font-semibold text-white mb-3">Execution Progress &amp; Logs</h2>

          <div className="p-3.5 rounded-lg bg-surface-950 border border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-300 font-medium truncate">{stage}</span>
              <span className="font-mono text-brand-400">{progress}%</span>
            </div>
            <div className="w-full h-2.5 bg-surface-800 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${
                  flashStatus === 'failed'
                    ? 'bg-red-500'
                    : flashStatus === 'success'
                      ? 'bg-emerald-500'
                      : 'bg-brand-500'
                }`}
                style={{ width: `${progress}%` }}
              />
            </div>
            <div className="text-[11px] text-slate-400">
              Status:{' '}
              <span
                className={`font-semibold uppercase ${
                  flashStatus === 'success'
                    ? 'text-emerald-400'
                    : flashStatus === 'failed'
                      ? 'text-red-400'
                      : flashStatus === 'running'
                        ? 'text-brand-400'
                        : 'text-slate-400'
                }`}
              >
                {flashStatus}
              </span>
            </div>
          </div>

          <pre className="mt-4 flex-1 p-3 rounded-lg bg-surface-950 border border-slate-800 text-[11px] font-mono text-slate-300 min-h-[260px] max-h-[380px] overflow-auto whitespace-pre-wrap break-all">
            {logs.length > 0 ? logs.join('\n') : 'Real-time flashing logs will appear here.'}
          </pre>
        </div>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title="Final Flashing Confirmation"
        description={`Flash "${selectedFw?.name}" to partition "${partition}" on ${device?.manufacturer} ${device?.model}?`}
        warningText="DO NOT disconnect the USB cable or power off the PC/device while writing is in progress."
        confirmLabel="Begin Partition Flash"
        danger
        onConfirm={handleExecuteFlash}
        onCancel={() => setConfirmOpen(false)}
      />

      <ConfirmDialog
        open={Boolean(eraseTarget)}
        title={`Confirm Fastboot Erase (${eraseTarget})`}
        description={`Erase partition "${eraseTarget}" on ${device?.manufacturer} ${device?.model}?`}
        warningText={
          eraseTarget === 'userdata'
            ? 'Erasing userdata permanently wipes all personal photos, apps, and settings on the device.'
            : `Erasing ${eraseTarget} clears cached system/recovery data.`
        }
        confirmLabel={`Erase ${eraseTarget}`}
        danger
        onConfirm={handleConfirmErase}
        onCancel={() => setEraseTarget(null)}
      />
    </div>
  );
};

const CheckRow: React.FC<{ label: string; ok?: boolean }> = ({ label, ok }) => (
  <div className="flex items-center gap-2 p-2.5 rounded-lg bg-surface-950 border border-slate-800/80">
    {ok === undefined ? (
      <AlertTriangle className="w-4 h-4 text-slate-500 shrink-0" />
    ) : ok ? (
      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
    ) : (
      <XCircle className="w-4 h-4 text-red-400 shrink-0" />
    )}
    <span className="text-slate-200">{label}</span>
  </div>
);
