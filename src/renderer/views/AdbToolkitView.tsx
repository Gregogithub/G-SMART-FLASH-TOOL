import React, { useEffect, useState } from 'react';
import {
  Camera,
  Download,
  FileArchive,
  HardDriveDownload,
  Package,
  Play,
  Power,
  RefreshCw,
  ScrollText,
  Terminal,
  Trash2,
  Upload,
} from 'lucide-react';
import type { ConnectedDevice } from '@shared/types';
import type { ApprovedAdbCmdInfo } from '../types/electron';
import { ConfirmDialog } from '../components/ConfirmDialog';

interface AdbToolkitViewProps {
  device: ConnectedDevice | null;
  approvedCommands: ApprovedAdbCmdInfo[];
  onToast: (type: 'success' | 'error' | 'warn' | 'info', title: string, message?: string) => void;
  onRefreshOperations: () => void;
}

export const AdbToolkitView: React.FC<AdbToolkitViewProps> = ({
  device,
  approvedCommands,
  onToast,
  onRefreshOperations,
}) => {
  const [busy, setBusy] = useState(false);
  const [consoleOutput, setConsoleOutput] = useState<string>('Ready. Select an ADB operation above.');
  const [packages, setPackages] = useState<string[]>([]);
  const [pkgFilter, setPkgFilter] = useState('');
  const [selectedCmdId, setSelectedCmdId] = useState(approvedCommands[0]?.id || 'get-state');
  const [pushRemotePath, setPushRemotePath] = useState('/sdcard/Download/');
  const [pullRemotePath, setPullRemotePath] = useState('/sdcard/Download/');
  const [uninstallTarget, setUninstallTarget] = useState<string | null>(null);
  const [screenshotUrl, setScreenshotUrl] = useState<string | null>(null);
  const [logLevel, setLogLevel] = useState<'V' | 'D' | 'I' | 'W' | 'E' | 'F'>('W');
  const [logFilter, setLogFilter] = useState('');
  const [sideloadPercent, setSideloadPercent] = useState<number | null>(null);
  const [backupFolders, setBackupFolders] = useState<string[]>([
    '/sdcard/DCIM',
    '/sdcard/Documents',
    '/sdcard/Download',
  ]);

  const isAdbReady = Boolean(device && device.mode === 'adb' && device.isAuthorized);
  const isSideloadReady = Boolean(device && (device.mode === 'sideload' || device.mode === 'recovery'));

  useEffect(() => {
    const unsub = window.gsmart?.onAdbSideloadProgress?.((ev) => {
      setSideloadPercent(ev.percent);
      appendLog(`ADB Sideload (${ev.percent}%)`, ev.line);
      if (ev.done) {
        setBusy(false);
        onRefreshOperations();
      }
    });
    return () => unsub?.();
  }, [onRefreshOperations]);

  useEffect(() => {
    if (approvedCommands.length > 0 && !selectedCmdId) {
      setSelectedCmdId(approvedCommands[0].id);
    }
  }, [approvedCommands, selectedCmdId]);

  const appendLog = (title: string, body: string) => {
    const stamp = new Date().toLocaleTimeString();
    setConsoleOutput((prev) => `[${stamp}] ${title}\n${body}\n${'─'.repeat(56)}\n${prev}`);
  };

  const handleReboot = async (target: 'system' | 'recovery' | 'bootloader' | 'fastboot') => {
    if (!device) return;
    setBusy(true);
    try {
      const res = await window.gsmart.adbReboot(device.serial, target);
      appendLog(`Reboot (${target})`, res.stdout || res.stderr || 'Command sent.');
      onToast(res.success ? 'success' : 'error', `Reboot (${target})`, res.success ? 'Command sent to device.' : res.stderr);
      onRefreshOperations();
    } catch (e) {
      onToast('error', 'Reboot Failed', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleInstallApk = async () => {
    if (!device) return;
    const apkPath = await window.gsmart.selectFile({
      title: 'Select Android APK Package',
      filters: [{ name: 'Android APK', extensions: ['apk'] }],
    });
    if (!apkPath) return;

    setBusy(true);
    try {
      const res = await window.gsmart.adbInstallApk(device.serial, apkPath);
      appendLog(`Install APK: ${apkPath}`, `${res.stdout}\n${res.stderr}`.trim());
      onToast(res.success ? 'success' : 'error', 'APK Installation', res.success ? 'APK installed.' : res.stderr);
      onRefreshOperations();
    } catch (e) {
      onToast('error', 'Install Failed', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleLoadPackages = async () => {
    if (!device) return;
    setBusy(true);
    try {
      const list = await window.gsmart.adbListPackages(device.serial, true);
      setPackages(list);
      appendLog('Loaded Third-Party Packages', `Found ${list.length} user-installed package(s).`);
    } catch (e) {
      onToast('error', 'Package List Failed', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmUninstall = async () => {
    if (!device || !uninstallTarget) return;
    const pkg = uninstallTarget;
    setUninstallTarget(null);
    setBusy(true);
    try {
      const res = await window.gsmart.adbUninstallApp(device.serial, pkg);
      appendLog(`Uninstall ${pkg}`, `${res.stdout}\n${res.stderr}`.trim());
      onToast(res.success ? 'success' : 'error', 'Uninstall Package', res.success ? `Removed ${pkg}` : res.stderr);
      if (res.success) {
        setPackages((prev) => prev.filter((p) => p !== pkg));
      }
      onRefreshOperations();
    } catch (e) {
      onToast('error', 'Uninstall Failed', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handlePushFile = async () => {
    if (!device) return;
    const localPath = await window.gsmart.selectFile({ title: 'Select File to Push to Device' });
    if (!localPath) return;
    setBusy(true);
    try {
      const res = await window.gsmart.adbPushFile(device.serial, localPath, pushRemotePath);
      appendLog(`Push File → ${pushRemotePath}`, `${res.stdout}\n${res.stderr}`.trim());
      onToast(res.success ? 'success' : 'error', 'File Transfer (Push)', res.success ? 'Transfer complete.' : res.stderr);
      onRefreshOperations();
    } catch (e) {
      onToast('error', 'Push Failed', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handlePullFile = async () => {
    if (!device) return;
    const destDir = await window.gsmart.selectDirectory('Select Destination Folder on PC');
    if (!destDir) return;
    setBusy(true);
    try {
      const res = await window.gsmart.adbPullFile(device.serial, pullRemotePath, destDir);
      appendLog(`Pull File ← ${pullRemotePath}`, `${res.stdout}\n${res.stderr}`.trim());
      onToast(res.success ? 'success' : 'error', 'File Transfer (Pull)', res.success ? 'Transfer complete.' : res.stderr);
      onRefreshOperations();
    } catch (e) {
      onToast('error', 'Pull Failed', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleRunApproved = async () => {
    if (!device || !selectedCmdId) return;
    setBusy(true);
    try {
      const res = await window.gsmart.adbRunApprovedCommand(device.serial, selectedCmdId);
      appendLog(res.command, res.stdout || res.stderr || '(No output)');
      onToast(res.success ? 'info' : 'error', 'ADB Command Executed', res.command);
      onRefreshOperations();
    } catch (e) {
      onToast('error', 'Command Error', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleSideloadOta = async () => {
    if (!device) return;
    const otaPath = await window.gsmart.selectFile({
      title: 'Select Official Signed OTA ZIP Package',
      filters: [{ name: 'OTA ZIP Package', extensions: ['zip'] }],
    });
    if (!otaPath) return;
    setBusy(true);
    setSideloadPercent(0);
    try {
      const res = await window.gsmart.adbSideload(device.serial, otaPath);
      onToast(
        res.success ? 'success' : 'error',
        'ADB Sideload OTA',
        res.success ? 'Official OTA sideload finished.' : 'Sideload failed — check console.'
      );
    } catch (e) {
      onToast('error', 'Sideload Error', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleCaptureScreenshot = async () => {
    if (!device) return;
    setBusy(true);
    try {
      const res = await window.gsmart.adbScreenshot(device.serial);
      setScreenshotUrl(res.dataUrl);
      appendLog('Screenshot Captured', `PNG captured (${Math.round(res.byteLength / 1024)} KB).`);
      onToast('success', 'Screenshot Captured', 'Live device screen captured.');
    } catch (e) {
      onToast('error', 'Screenshot Failed', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleCaptureLogcat = async () => {
    if (!device) return;
    setBusy(true);
    try {
      const res = await window.gsmart.adbLogcat(device.serial, {
        level: logLevel,
        lines: 250,
        filterText: logFilter,
      });
      appendLog(`Logcat (*:${logLevel}${logFilter ? ` | "${logFilter}"` : ''})`, res.stdout || res.stderr || '(No matching log lines)');
    } catch (e) {
      onToast('error', 'Logcat Failed', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleCaptureBugreport = async () => {
    if (!device) return;
    setBusy(true);
    try {
      const res = await window.gsmart.adbBugreport(device.serial);
      if (!res.canceled) {
        appendLog('Bugreport Export', res.success ? `Saved to ${res.filePath}` : res.stderr || 'Failed');
        onToast(res.success ? 'success' : 'error', 'Bugreport Capture', res.success ? res.filePath : res.stderr);
        onRefreshOperations();
      }
    } catch (e) {
      onToast('error', 'Bugreport Failed', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleBackupUserData = async () => {
    if (!device) return;
    setBusy(true);
    try {
      const res = await window.gsmart.adbBackupUserData(device.serial, backupFolders);
      appendLog(
        `Pre-Flash User Backup → ${res.backupPath}`,
        res.results.map((r) => `${r.folder}: ${r.success ? 'OK' : 'SKIPPED'} (${r.detail})`).join('\n')
      );
      onToast('success', 'User Data Backup Complete', res.backupPath);
      onRefreshOperations();
    } catch (e) {
      onToast('error', 'Backup Failed', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const filteredPackages = packages.filter((p) => p.toLowerCase().includes(pkgFilter.toLowerCase()));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-lg font-bold text-white">ADB Toolkit</h1>
        <p className="text-xs text-slate-400">
          Controlled Android Debug Bridge operations with backend input validation and allowlisted commands.
        </p>
      </div>

      {!isAdbReady && (
        <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200">
          Connect an authorized Android device in ADB mode to enable ADB Toolkit controls.
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Power & Reboot + Approved Commands */}
        <div className="space-y-6">
          <div className="card-panel p-5">
            <h2 className="text-sm font-semibold text-white flex items-center gap-2 mb-3">
              <Power className="w-4 h-4 text-brand-400" /> Power &amp; Reboot Controls
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <button
                type="button"
                disabled={!isAdbReady || busy}
                onClick={() => handleReboot('system')}
                className="btn-secondary text-xs"
              >
                System
              </button>
              <button
                type="button"
                disabled={!isAdbReady || busy}
                onClick={() => handleReboot('recovery')}
                className="btn-secondary text-xs"
              >
                Recovery
              </button>
              <button
                type="button"
                disabled={!isAdbReady || busy}
                onClick={() => handleReboot('bootloader')}
                className="btn-secondary text-xs"
              >
                Bootloader
              </button>
              <button
                type="button"
                disabled={!isAdbReady || busy}
                onClick={() => handleReboot('fastboot')}
                className="btn-secondary text-xs text-sky-300"
                title="Reboot into userspace Fastbootd for dynamic partitions"
              >
                Fastbootd
              </button>
            </div>
          </div>

          <div className="card-panel p-5">
            <h2 className="text-sm font-semibold text-white flex items-center gap-2 mb-3">
              <Terminal className="w-4 h-4 text-emerald-400" /> Approved ADB Commands
            </h2>
            <div className="flex gap-2">
              <select
                value={selectedCmdId}
                onChange={(e) => setSelectedCmdId(e.target.value)}
                className="input-dark flex-1"
              >
                {approvedCommands.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label} — {c.description}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={!isAdbReady || busy}
                onClick={handleRunApproved}
                className="btn-primary shrink-0"
              >
                <Play className="w-4 h-4" /> Execute
              </button>
            </div>
          </div>

          <div className="card-panel p-5 space-y-4">
            <h2 className="text-sm font-semibold text-white flex items-center gap-2">
              <Upload className="w-4 h-4 text-sky-400" /> File Transfer (PC ↔ Device)
            </h2>
            <div className="space-y-2">
              <label className="text-xs text-slate-400">Push Local File to Remote Android Path</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={pushRemotePath}
                  onChange={(e) => setPushRemotePath(e.target.value)}
                  className="input-dark font-mono text-xs"
                  placeholder="/sdcard/Download/"
                />
                <button
                  type="button"
                  disabled={!isAdbReady || busy}
                  onClick={handlePushFile}
                  className="btn-secondary shrink-0 text-xs"
                >
                  <Upload className="w-3.5 h-3.5" /> Push File
                </button>
              </div>
            </div>
            <div className="space-y-2">
              <label className="text-xs text-slate-400">Pull Remote Android File to PC</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={pullRemotePath}
                  onChange={(e) => setPullRemotePath(e.target.value)}
                  className="input-dark font-mono text-xs"
                  placeholder="/sdcard/Download/example.txt"
                />
                <button
                  type="button"
                  disabled={!isAdbReady || busy}
                  onClick={handlePullFile}
                  className="btn-secondary shrink-0 text-xs"
                >
                  <Download className="w-3.5 h-3.5" /> Pull File
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* APK Manager & Console Output */}
        <div className="space-y-6">
          <div className="card-panel p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                <Package className="w-4 h-4 text-purple-400" /> Application Manager
              </h2>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={!isAdbReady || busy}
                  onClick={handleInstallApk}
                  className="btn-primary !py-1.5 !px-3 text-xs"
                >
                  Install APK
                </button>
                <button
                  type="button"
                  disabled={!isAdbReady || busy}
                  onClick={handleLoadPackages}
                  className="btn-secondary !py-1.5 !px-3 text-xs"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Load Apps
                </button>
              </div>
            </div>

            <input
              type="text"
              value={pkgFilter}
              onChange={(e) => setPkgFilter(e.target.value)}
              placeholder="Filter user-installed packages..."
              className="input-dark text-xs mb-3"
            />

            <div className="max-h-48 overflow-y-auto space-y-1.5">
              {filteredPackages.length === 0 ? (
                <div className="text-xs text-slate-500 py-4 text-center">
                  Click &quot;Load Apps&quot; to inspect user-installed packages.
                </div>
              ) : (
                filteredPackages.map((pkg) => (
                  <div
                    key={pkg}
                    className="flex items-center justify-between px-3 py-2 rounded-lg bg-surface-950 border border-slate-800/80 text-xs"
                  >
                    <span className="font-mono text-slate-200 truncate">{pkg}</span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setUninstallTarget(pkg)}
                      className="text-red-400 hover:text-red-300 inline-flex items-center gap-1 ml-2 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Uninstall
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="card-panel p-5">
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-sm font-semibold text-white">Command Output Console</h2>
              <button
                type="button"
                onClick={() => setConsoleOutput('Console cleared.')}
                className="text-xs text-slate-400 hover:text-white"
              >
                Clear
              </button>
            </div>
            <pre className="p-3.5 rounded-lg bg-surface-950 border border-slate-800 text-[11px] font-mono text-slate-300 h-56 overflow-auto whitespace-pre-wrap break-all">
              {consoleOutput}
            </pre>
          </div>
        </div>
      </div>

      {/* Advanced Servicing Suite: Sideload OTA, Backup Assistant, Filtered Logcat & Screenshot */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* ADB Sideload OTA Wizard */}
        <div className="card-panel p-5 space-y-3">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <FileArchive className="w-4 h-4 text-brand-400" /> ADB Sideload OTA Wizard
          </h2>
          <p className="text-xs text-slate-400">
            Recover locked-bootloader devices by sideloading an official signed OTA ZIP from Stock Recovery (&quot;Apply update from ADB&quot;).
          </p>
          {sideloadPercent !== null && (
            <div className="w-full h-2 bg-surface-800 rounded-full overflow-hidden">
              <div className="h-full bg-brand-500 transition-all" style={{ width: `${sideloadPercent}%` }} />
            </div>
          )}
          <button
            type="button"
            disabled={!isSideloadReady || busy}
            onClick={handleSideloadOta}
            className="btn-primary w-full text-xs"
          >
            Select OTA ZIP &amp; Start Sideload
          </button>
          {!isSideloadReady && (
            <div className="text-[11px] text-slate-500">
              Reboot into Recovery → &quot;Apply update from ADB&quot; to enable Sideload.
            </div>
          )}
        </div>

        {/* Pre-Flash User Data Backup Assistant */}
        <div className="card-panel p-5 space-y-3">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <HardDriveDownload className="w-4 h-4 text-emerald-400" /> Pre-Flash User Data Backup
          </h2>
          <div className="grid grid-cols-2 gap-1.5 text-xs text-slate-300">
            {['/sdcard/DCIM', '/sdcard/Documents', '/sdcard/Download', '/sdcard/Pictures', '/sdcard/Music'].map(
              (folder) => (
                <label key={folder} className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={backupFolders.includes(folder)}
                    onChange={(e) =>
                      setBackupFolders((prev) =>
                        e.target.checked ? [...prev, folder] : prev.filter((f) => f !== folder)
                      )
                    }
                    className="accent-brand-500"
                  />
                  <span className="font-mono text-[11px]">{folder.replace('/sdcard/', '')}</span>
                </label>
              )
            )}
          </div>
          <button
            type="button"
            disabled={!isAdbReady || busy || backupFolders.length === 0}
            onClick={handleBackupUserData}
            className="btn-secondary w-full text-xs"
          >
            Back Up Selected Folders to PC
          </button>
        </div>

        {/* Live Filtered Logcat, Bugreport & Screenshot */}
        <div className="card-panel p-5 space-y-3">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <ScrollText className="w-4 h-4 text-amber-400" /> Logcat, Bugreport &amp; Screen
          </h2>
          <div className="flex gap-2">
            <select
              value={logLevel}
              onChange={(e) => setLogLevel(e.target.value as typeof logLevel)}
              className="input-dark w-28 text-xs"
            >
              <option value="E">Errors (E)</option>
              <option value="W">Warn+ (W)</option>
              <option value="I">Info+ (I)</option>
              <option value="D">Debug (D)</option>
            </select>
            <input
              type="text"
              value={logFilter}
              onChange={(e) => setLogFilter(e.target.value)}
              placeholder="Filter tag/text..."
              className="input-dark flex-1 text-xs"
            />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              disabled={!isAdbReady || busy}
              onClick={handleCaptureLogcat}
              className="btn-secondary text-xs !px-2"
            >
              Logcat
            </button>
            <button
              type="button"
              disabled={!isAdbReady || busy}
              onClick={handleCaptureBugreport}
              className="btn-secondary text-xs !px-2"
            >
              Bugreport
            </button>
            <button
              type="button"
              disabled={!isAdbReady || busy}
              onClick={handleCaptureScreenshot}
              className="btn-secondary text-xs !px-2"
            >
              <Camera className="w-3.5 h-3.5" /> Screen
            </button>
          </div>
          {screenshotUrl && (
            <div className="pt-2">
              <img
                src={screenshotUrl}
                alt="Captured Android Screen"
                className="max-h-40 mx-auto rounded-lg border border-slate-700"
              />
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(uninstallTarget)}
        title="Uninstall Android Application"
        description={`Are you sure you want to uninstall "${uninstallTarget}" from the connected device?`}
        warningText="App data stored locally by this application will be removed."
        confirmLabel="Uninstall App"
        danger
        onConfirm={handleConfirmUninstall}
        onCancel={() => setUninstallTarget(null)}
      />
    </div>
  );
};
