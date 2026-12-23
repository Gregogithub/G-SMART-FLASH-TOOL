import React, { useEffect, useState } from 'react';
import { FolderOpen, RefreshCw, Save } from 'lucide-react';
import type { AppSettings, DeviceDetectionResult } from '@shared/types';

interface SettingsViewProps {
  settings: AppSettings | null;
  detection: DeviceDetectionResult | null;
  onSaveSettings: (partial: Partial<AppSettings>) => Promise<void>;
  onToast: (type: 'success' | 'error' | 'warn' | 'info', title: string, message?: string) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  detection,
  onSaveSettings,
  onToast,
}) => {
  const [form, setForm] = useState<AppSettings | null>(settings);
  const [saving, setSaving] = useState(false);
  const [updateMsg, setUpdateMsg] = useState<string | null>(null);

  useEffect(() => {
    if (settings) setForm(settings);
  }, [settings]);

  if (!form) {
    return (
      <div className="card-panel p-6 max-w-xl text-xs text-slate-300 space-y-2">
        <div className="text-sm font-semibold text-white">Loading Application Settings…</div>
        <p className="text-slate-400">
          Waiting for the local SQLite configuration from the G-SMART FLASH backend.
        </p>
      </div>
    );
  }

  const browseFile = async (field: keyof AppSettings, title: string) => {
    const picked = await window.gsmart.selectFile({
      title,
      filters: [{ name: 'Executable', extensions: ['exe'] }, { name: 'All Files', extensions: ['*'] }],
    });
    if (picked) setForm({ ...form, [field]: picked });
  };

  const browseDir = async (field: keyof AppSettings, title: string) => {
    const picked = await window.gsmart.selectDirectory(title);
    if (picked) setForm({ ...form, [field]: picked });
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSaveSettings(form);
      onToast('success', 'Settings Saved', 'Configuration saved to SQLite database.');
    } catch (e) {
      onToast('error', 'Save Failed', (e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleCheckUpdates = async () => {
    const res = await window.gsmart.checkUpdates();
    setUpdateMsg(res.message);
    onToast('info', 'Update Check', res.message);
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-bold text-white">Application Settings</h1>
          <p className="text-xs text-slate-400">
            Configure platform tools, firmware directories, authorized OEM tools, privacy, and backup preferences.
          </p>
        </div>
        <button type="button" onClick={handleSave} disabled={saving} className="btn-primary text-xs">
          <Save className="w-4 h-4" /> {saving ? 'Saving...' : 'Save Settings'}
        </button>
      </div>

      {/* Platform Tools */}
      <div className="card-panel p-5 space-y-4">
        <h2 className="text-sm font-semibold text-white">ADB &amp; Fastboot Executables</h2>
        <p className="text-xs text-slate-400">
          Leave blank to auto-detect from Android SDK Platform-Tools or system PATH.
          Current ADB: <span className="font-mono text-slate-200">{detection?.adbPath || 'Not detected'}</span>
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-slate-400 mb-1">Custom ADB Executable (adb.exe)</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={form.adbPath}
                onChange={(e) => setForm({ ...form, adbPath: e.target.value })}
                placeholder="Auto-detect"
                className="input-dark font-mono text-xs"
              />
              <button
                type="button"
                onClick={() => browseFile('adbPath', 'Select adb.exe')}
                className="btn-secondary !px-3"
              >
                <FolderOpen className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1">Custom Fastboot Executable (fastboot.exe)</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={form.fastbootPath}
                onChange={(e) => setForm({ ...form, fastbootPath: e.target.value })}
                placeholder="Auto-detect"
                className="input-dark font-mono text-xs"
              />
              <button
                type="button"
                onClick={() => browseFile('fastbootPath', 'Select fastboot.exe')}
                className="btn-secondary !px-3"
              >
                <FolderOpen className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Storage & Backup */}
      <div className="card-panel p-5 space-y-4">
        <h2 className="text-sm font-semibold text-white">Firmware Storage &amp; Backup Preferences</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-slate-400 mb-1">Firmware Storage Directory</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={form.firmwareDirectory}
                onChange={(e) => setForm({ ...form, firmwareDirectory: e.target.value })}
                className="input-dark font-mono text-xs"
              />
              <button
                type="button"
                onClick={() => browseDir('firmwareDirectory', 'Select Firmware Directory')}
                className="btn-secondary !px-3"
              >
                <FolderOpen className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1">Backup Directory</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={form.backupDirectory}
                onChange={(e) => setForm({ ...form, backupDirectory: e.target.value })}
                className="input-dark font-mono text-xs"
              />
              <button
                type="button"
                onClick={() => browseDir('backupDirectory', 'Select Backup Directory')}
                className="btn-secondary !px-3"
              >
                <FolderOpen className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
          <div>
            <label className="block text-xs text-slate-400 mb-1">Theme</label>
            <select
              value={form.theme}
              onChange={(e) => setForm({ ...form, theme: e.target.value as AppSettings['theme'] })}
              className="input-dark text-xs"
            >
              <option value="dark">Professional Dark (Default)</option>
              <option value="midnight">Midnight Slate</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Log Retention (Days)</label>
            <input
              type="number"
              min={1}
              max={365}
              value={form.logRetentionDays}
              onChange={(e) => setForm({ ...form, logRetentionDays: Number(e.target.value) || 30 })}
              className="input-dark text-xs"
            />
          </div>
          <div className="flex items-end">
            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer pb-2">
              <input
                type="checkbox"
                checked={form.maskSerialNumbers}
                onChange={(e) => setForm({ ...form, maskSerialNumbers: e.target.checked })}
                className="accent-brand-500"
              />
              Mask device serial numbers by default
            </label>
          </div>
        </div>
      </div>

      {/* Authorized Vendor Tools */}
      <div className="card-panel p-5 space-y-4">
        <h2 className="text-sm font-semibold text-white">Authorized Manufacturer Tool Paths (Optional)</h2>
        <p className="text-xs text-slate-400">
          Configure official OEM servicing executables for seamless handoff from Samsung, MediaTek, and Qualcomm modules.
        </p>
        <div className="space-y-3">
          {(
            [
              ['samsungOdinToolPath', 'Samsung Authorized Tool (Smart Switch / Odin)'],
              ['mtkAuthorizedToolPath', 'MediaTek Authorized Tool (SP Flash Tool)'],
              ['qualcommAuthorizedToolPath', 'Qualcomm Authorized Tool (QFIL / OEM Rescue)'],
            ] as const
          ).map(([key, label]) => (
            <div key={key}>
              <label className="block text-xs text-slate-400 mb-1">{label}</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={form[key]}
                  onChange={(e) => setForm({ ...form, [key]: e.target.value })}
                  placeholder="Optional path to authorized OEM executable..."
                  className="input-dark font-mono text-xs"
                />
                <button
                  type="button"
                  onClick={() => browseFile(key, `Select ${label}`)}
                  className="btn-secondary !px-3"
                >
                  <FolderOpen className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Updates & Driver Info */}
      <div className="card-panel p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="text-xs text-slate-300">
          <div className="font-semibold text-white">Application Updates</div>
          <div className="text-slate-400 mt-0.5">
            {updateMsg || 'Check for G-SMART FLASH software updates.'}
          </div>
        </div>
        <button type="button" onClick={handleCheckUpdates} className="btn-secondary text-xs">
          <RefreshCw className="w-3.5 h-3.5" /> Check for Updates
        </button>
      </div>
    </div>
  );
};
