import React, { useState } from 'react';
import { Archive, FolderOpen, PackageCheck, RefreshCw, RotateCcw } from 'lucide-react';
import type { ConnectedDevice } from '@shared/types';

interface AppBackupViewProps {
  device: ConnectedDevice | null;
  onToast: (type: 'success' | 'error' | 'warn' | 'info', title: string, message?: string) => void;
  onRefreshOperations: () => void;
}

interface BackupLogEntry {
  time: string;
  text: string;
  ok: boolean;
}

export const AppBackupView: React.FC<AppBackupViewProps> = ({ device, onToast, onRefreshOperations }) => {
  const [packages, setPackages] = useState<string[]>([]);
  const [filter, setFilter] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [log, setLog] = useState<BackupLogEntry[]>([]);
  const [lastBackupDir, setLastBackupDir] = useState<string | null>(null);

  const isReady = Boolean(device && device.mode === 'adb' && device.isAuthorized);

  const addLog = (text: string, ok: boolean) =>
    setLog((prev) => [{ time: new Date().toLocaleTimeString(), text, ok }, ...prev].slice(0, 200));

  const loadPackages = async () => {
    if (!device) return;
    setBusy(true);
    try {
      const list = await window.gsmart.adbListPackages(device.serial, true);
      setPackages(list);
      setSelected(new Set());
    } catch (e) {
      onToast('error', 'Failed to Load Apps', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const toggle = (pkg: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(pkg)) next.delete(pkg);
      else next.add(pkg);
      return next;
    });

  const filtered = packages.filter((p) => p.toLowerCase().includes(filter.toLowerCase()));

  const handleBackup = async () => {
    if (!device || selected.size === 0) return;
    const list = Array.from(selected);
    setBusy(true);
    setProgress({ done: 0, total: list.length });
    let okCount = 0;
    for (let i = 0; i < list.length; i++) {
      const pkg = list[i];
      try {
        const res = await window.gsmart.appsBackup(device.serial, pkg);
        okCount++;
        setLastBackupDir(res.backupDir);
        addLog(`${pkg} v${res.versionName} → ${res.files.length} APK file(s) saved`, true);
      } catch (e) {
        addLog(`${pkg}: ${(e as Error).message}`, false);
      }
      setProgress({ done: i + 1, total: list.length });
    }
    setBusy(false);
    onRefreshOperations();
    onToast(okCount === list.length ? 'success' : 'warn', 'App Backup Finished', `${okCount}/${list.length} app(s) backed up.`);
  };

  const handleRestore = async () => {
    if (!device) return;
    const dir = await window.gsmart.selectDirectory('Select an app backup folder (contains .apk files)');
    if (!dir) return;
    setBusy(true);
    try {
      const res = await window.gsmart.appsRestore(device.serial, dir);
      addLog(`Restore ${dir}: ${res.success ? 'Success' : res.stderr || res.stdout}`, res.success);
      onToast(res.success ? 'success' : 'error', res.success ? 'App Restored' : 'Restore Failed', res.success ? dir : res.stderr || res.stdout);
      onRefreshOperations();
    } catch (e) {
      onToast('error', 'Restore Failed', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-lg font-bold text-white">App Backup &amp; Restore</h1>
          <p className="text-xs text-slate-400">
            Save installed apps (including split APKs) to the PC and reinstall them later. App data is not included.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" disabled={!isReady || busy} onClick={handleRestore} className="btn-secondary text-xs">
            <RotateCcw className="w-3.5 h-3.5" /> Restore From Backup Folder
          </button>
          {lastBackupDir && (
            <button type="button" onClick={() => window.gsmart.openPath(lastBackupDir)} className="btn-secondary text-xs">
              <FolderOpen className="w-3.5 h-3.5" /> Open Last Backup
            </button>
          )}
        </div>
      </div>

      {!isReady && (
        <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200">
          Connect an authorized device in ADB mode to back up or restore apps.
        </div>
      )}

      <div className="p-3 rounded-xl bg-surface-900 border border-slate-800 text-xs text-slate-300">
        Only APK files are copied. Private app data (logins, settings, game progress) is protected by Android and can't be
        read over ADB without root — use the app&apos;s own cloud backup for that.
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 card-panel p-5 space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h2 className="text-sm font-semibold text-white flex items-center gap-2">
              <PackageCheck className="w-4 h-4 text-brand-400" /> Installed User Apps ({packages.length})
            </h2>
            <div className="flex items-center gap-2">
              <button type="button" disabled={!isReady || busy} onClick={loadPackages} className="btn-secondary !py-1.5 text-xs">
                <RefreshCw className="w-3.5 h-3.5" /> Load Apps
              </button>
              <button
                type="button"
                disabled={filtered.length === 0}
                onClick={() => setSelected(new Set(filtered))}
                className="btn-secondary !py-1.5 text-xs"
              >
                Select All
              </button>
              <button
                type="button"
                disabled={selected.size === 0}
                onClick={() => setSelected(new Set())}
                className="btn-secondary !py-1.5 text-xs"
              >
                Clear
              </button>
            </div>
          </div>

          <input
            type="text"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter packages…"
            className="input-dark text-xs"
          />

          <div className="max-h-[380px] overflow-y-auto space-y-1">
            {filtered.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">Click &quot;Load Apps&quot; to list installed user apps.</div>
            ) : (
              filtered.map((pkg) => (
                <label
                  key={pkg}
                  className={`flex items-center gap-2.5 px-3 py-2 rounded-lg border text-xs cursor-pointer ${
                    selected.has(pkg) ? 'bg-brand-950/30 border-brand-500/40' : 'bg-surface-950 border-slate-800/80'
                  }`}
                >
                  <input type="checkbox" checked={selected.has(pkg)} onChange={() => toggle(pkg)} className="accent-brand-500" />
                  <span className="font-mono text-slate-200 truncate">{pkg}</span>
                </label>
              ))
            )}
          </div>

          <div className="flex items-center justify-between pt-1">
            <span className="text-xs text-slate-400">{selected.size} selected</span>
            <button type="button" disabled={!isReady || busy || selected.size === 0} onClick={handleBackup} className="btn-primary text-xs">
              <Archive className="w-3.5 h-3.5" /> Back Up Selected Apps
            </button>
          </div>

          {progress && (
            <div className="space-y-1">
              <div className="w-full h-2 bg-surface-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-brand-500 transition-all"
                  style={{ width: `${Math.round((progress.done / progress.total) * 100)}%` }}
                />
              </div>
              <div className="text-[11px] text-slate-400">
                {progress.done}/{progress.total} processed
              </div>
            </div>
          )}
        </div>

        <div className="card-panel p-5">
          <h2 className="text-sm font-semibold text-white mb-3">Activity</h2>
          <div className="space-y-1.5 max-h-[460px] overflow-y-auto">
            {log.length === 0 ? (
              <div className="text-xs text-slate-500">No backup or restore activity yet.</div>
            ) : (
              log.map((l, i) => (
                <div
                  key={i}
                  className={`p-2 rounded-lg border text-[11px] ${
                    l.ok ? 'border-emerald-500/20 bg-emerald-500/5 text-emerald-200' : 'border-red-500/20 bg-red-500/5 text-red-200'
                  }`}
                >
                  <span className="text-slate-500 mr-1.5">{l.time}</span>
                  {l.text}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
