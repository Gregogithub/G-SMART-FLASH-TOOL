import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileCheck2,
  FolderArchive,
  FolderOutput,
  Layers,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react';
import type {
  ConnectedDevice,
  DeepFirmwareInspection,
  FirmwareCompatibilityResult,
  FirmwarePackage,
} from '@shared/types';
import { ConfirmDialog } from '../components/ConfirmDialog';

interface FirmwareManagerViewProps {
  firmwareList: FirmwarePackage[];
  selectedDevice: ConnectedDevice | null;
  onRefreshFirmware: () => void;
  onToast: (type: 'success' | 'error' | 'warn' | 'info', title: string, message?: string) => void;
}

export const FirmwareManagerView: React.FC<FirmwareManagerViewProps> = ({
  firmwareList,
  selectedDevice,
  onRefreshFirmware,
  onToast,
}) => {
  const [search, setSearch] = useState('');
  const [mfrFilter, setMfrFilter] = useState('ALL');
  const [selectedId, setSelectedId] = useState<number | null>(firmwareList[0]?.id || null);
  const [expectedHash, setExpectedHash] = useState('');
  const [compatResult, setCompatResult] = useState<FirmwareCompatibilityResult | null>(null);
  const [deepResult, setDeepResult] = useState<DeepFirmwareInspection | null>(null);
  const [busy, setBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<FirmwarePackage | null>(null);

  const manufacturers = Array.from(new Set(firmwareList.map((f) => f.manufacturer))).sort();
  const filtered = firmwareList.filter((f) => {
    const matchesSearch =
      f.name.toLowerCase().includes(search.toLowerCase()) ||
      f.targetModel.toLowerCase().includes(search.toLowerCase()) ||
      f.firmwareVersion.toLowerCase().includes(search.toLowerCase());
    const matchesMfr = mfrFilter === 'ALL' || f.manufacturer === mfrFilter;
    return matchesSearch && matchesMfr;
  });

  const activeFw = firmwareList.find((f) => f.id === selectedId) || filtered[0] || null;

  const handleImport = async () => {
    const filePath = await window.gsmart.selectFile({
      title: 'Import Android Firmware Package',
      filters: [
        { name: 'Firmware Packages', extensions: ['zip', 'img', 'tar', 'md5'] },
        { name: 'All Files', extensions: ['*'] },
      ],
    });
    if (!filePath) return;

    setBusy(true);
    try {
      const imported = await window.gsmart.importFirmware(filePath);
      setSelectedId(imported.id);
      setCompatResult(null);
      onRefreshFirmware();
      onToast(
        imported.checksumVerified ? 'success' : 'warn',
        'Firmware Imported',
        `${imported.name} (${imported.format.toUpperCase()})`
      );
    } catch (e) {
      onToast('error', 'Import Failed', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyChecksum = async (fw: FirmwarePackage) => {
    setBusy(true);
    try {
      const res = await window.gsmart.verifyFirmwareChecksum(fw.id, expectedHash);
      onRefreshFirmware();
      onToast(
        res.verified ? 'success' : 'error',
        res.verified ? 'Checksum Verified' : 'Integrity Mismatch',
        res.verified ? `SHA-256 confirmed: ${res.sha256.slice(0, 16)}...` : res.warnings.join(' ') || 'Hash mismatch.'
      );
    } catch (e) {
      onToast('error', 'Verification Error', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleCheckCompatibility = async (fw: FirmwarePackage) => {
    setBusy(true);
    try {
      const res = await window.gsmart.checkFirmwareCompatibility(fw.id, selectedDevice?.serial || null);
      setCompatResult(res);
      onToast(
        res.severity === 'ok' ? 'success' : res.severity === 'warning' ? 'warn' : 'error',
        `Compatibility: ${res.severity.toUpperCase()}`,
        res.reasons[0]
      );
    } catch (e) {
      onToast('error', 'Compatibility Check Failed', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleExtract = async (fw: FirmwarePackage) => {
    const destDir = await window.gsmart.selectDirectory('Select Folder to Extract Firmware');
    if (!destDir) return;
    setBusy(true);
    try {
      const res = await window.gsmart.extractFirmware(fw.id, destDir);
      onToast('success', 'Extraction Complete', `Extracted ${res.extractedCount} file(s) to ${destDir}`);
    } catch (e) {
      onToast('error', 'Extraction Failed', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleDeepInspect = async (fw: FirmwarePackage) => {
    setBusy(true);
    try {
      const res = await window.gsmart.deepInspectFirmware(fw.id);
      setDeepResult(res);
      onToast(
        res.formatDetected !== 'none' ? 'success' : 'info',
        'Deep Partition Inspection',
        res.summary
      );
    } catch (e) {
      onToast('error', 'Deep Inspection Failed', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleVerifySidecar = async (fw: FirmwarePackage) => {
    const sidecarPath = await window.gsmart.selectFile({
      title: 'Select .sha256 or .md5 Checksum File',
      filters: [
        { name: 'Checksum Files', extensions: ['sha256', 'sha256sum', 'md5', 'txt'] },
        { name: 'All Files', extensions: ['*'] },
      ],
    });
    if (!sidecarPath) return;
    setBusy(true);
    try {
      const res = await window.gsmart.verifyFirmwareSidecar(fw.id, sidecarPath);
      onRefreshFirmware();
      onToast(res.verified ? 'success' : 'error', 'Checksum File Verification', res.message);
    } catch (e) {
      onToast('error', 'Checksum File Error', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const id = deleteTarget.id;
    setDeleteTarget(null);
    await window.gsmart.deleteFirmware(id);
    if (selectedId === id) setSelectedId(null);
    onRefreshFirmware();
    onToast('info', 'Removed from Library', 'Firmware record removed (original file on disk was not deleted).');
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-lg font-bold text-white">Firmware Manager</h1>
          <p className="text-xs text-slate-400">
            Inspect ZIP, IMG, TAR, and TAR.MD5 packages, verify SHA-256/MD5 integrity, and validate device compatibility.
          </p>
        </div>
        <button type="button" onClick={handleImport} disabled={busy} className="btn-primary text-xs">
          <Plus className="w-4 h-4" /> Import Firmware Package
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search firmware by filename, model, or version..."
            className="input-dark pl-9 text-xs"
          />
        </div>
        <select
          value={mfrFilter}
          onChange={(e) => setMfrFilter(e.target.value)}
          className="input-dark w-48 text-xs"
        >
          <option value="ALL">All Manufacturers</option>
          {manufacturers.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Library List */}
        <div className="card-panel p-4 space-y-2 max-h-[600px] overflow-y-auto">
          <div className="text-xs font-semibold text-slate-400 px-1 mb-2">
            Firmware Library ({filtered.length})
          </div>
          {filtered.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500">
              <FolderArchive className="w-8 h-8 mx-auto mb-2 text-slate-600" />
              No firmware packages imported yet. Click &quot;Import Firmware Package&quot; to inspect a file.
            </div>
          ) : (
            filtered.map((fw) => (
              <div
                key={fw.id}
                onClick={() => {
                  setSelectedId(fw.id);
                  setCompatResult(null);
                  setDeepResult(null);
                }}
                className={`p-3 rounded-xl border cursor-pointer transition-colors ${
                  activeFw?.id === fw.id
                    ? 'bg-brand-950/30 border-brand-500/60'
                    : 'bg-surface-950 border-slate-800 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-white truncate">{fw.name}</span>
                  <span className="px-1.5 py-0.5 rounded bg-surface-800 text-[10px] font-mono uppercase text-brand-300">
                    {fw.format}
                  </span>
                </div>
                <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
                  <span>
                    {fw.manufacturer} • {fw.targetModel}
                  </span>
                  <span>{formatBytes(fw.fileSize)}</span>
                </div>
                <div className="mt-1.5 flex items-center gap-1.5 text-[11px]">
                  {fw.checksumVerified ? (
                    <span className="text-emerald-400 inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" /> Integrity Verified
                    </span>
                  ) : (
                    <span className="text-red-400 inline-flex items-center gap-1">
                      <XCircle className="w-3 h-3" /> Unverified / Warning
                    </span>
                  )}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Package Inspector */}
        <div className="xl:col-span-2 card-panel p-5">
          {!activeFw ? (
            <div className="py-16 text-center text-xs text-slate-500">
              Select a firmware package from the library to inspect metadata, entries, checksums, and compatibility.
            </div>
          ) : (
            <div className="space-y-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-base font-bold text-white truncate">{activeFw.name}</h2>
                  <p className="text-xs text-slate-400 font-mono truncate mt-0.5">{activeFw.filePath}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(activeFw)}
                  className="btn-secondary !p-2 text-red-400 hover:text-red-300"
                  title="Remove from library"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <MetaBox label="Manufacturer" value={activeFw.manufacturer} />
                <MetaBox label="Target Model" value={activeFw.targetModel} />
                <MetaBox label="Firmware Version" value={activeFw.firmwareVersion} />
                <MetaBox label="File Size" value={formatBytes(activeFw.fileSize)} />
              </div>

              <div className="p-3 rounded-lg bg-surface-950 border border-slate-800 space-y-1.5 text-xs">
                <div className="text-slate-400">
                  SHA-256: <span className="font-mono text-slate-200 break-all">{activeFw.sha256}</span>
                </div>
                {activeFw.md5 && (
                  <div className="text-slate-400">
                    MD5: <span className="font-mono text-slate-200 break-all">{activeFw.md5}</span>
                  </div>
                )}
                {activeFw.notes && <div className="text-brand-300 pt-1">{activeFw.notes}</div>}
              </div>

              {activeFw.warnings.length > 0 && (
                <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 space-y-1">
                  <div className="font-semibold text-amber-300 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4" /> Package Inspection Warnings
                  </div>
                  {activeFw.warnings.map((w, i) => (
                    <div key={i}>• {w}</div>
                  ))}
                </div>
              )}

              {/* Actions */}
              <div className="flex flex-wrap items-center gap-2.5">
                <input
                  type="text"
                  value={expectedHash}
                  onChange={(e) => setExpectedHash(e.target.value)}
                  placeholder="Optional expected SHA-256 or MD5..."
                  className="input-dark flex-1 min-w-[200px] text-xs font-mono"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleVerifyChecksum(activeFw)}
                  className="btn-secondary text-xs"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" /> Verify Checksum
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleVerifySidecar(activeFw)}
                  className="btn-secondary text-xs"
                  title="Import official .sha256 or .md5 manifest file"
                >
                  <FileCheck2 className="w-3.5 h-3.5 text-sky-400" /> Import .sha256/.md5
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleDeepInspect(activeFw)}
                  className="btn-secondary text-xs"
                  title="Parse MediaTek scatter, Qualcomm rawprogram XML, or OTA payload.bin"
                >
                  <Layers className="w-3.5 h-3.5 text-brand-400" /> Deep Partition Table
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleCheckCompatibility(activeFw)}
                  className="btn-primary text-xs"
                >
                  Check Compatibility
                </button>
                {(activeFw.format === 'zip' || activeFw.format === 'tar' || activeFw.format === 'tar.md5') && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleExtract(activeFw)}
                    className="btn-secondary text-xs"
                  >
                    <FolderOutput className="w-3.5 h-3.5" /> Extract
                  </button>
                )}
              </div>

              {compatResult && (
                <div
                  className={`p-3.5 rounded-lg border text-xs space-y-1 ${
                    compatResult.severity === 'ok'
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                      : compatResult.severity === 'warning'
                        ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                        : 'bg-red-500/10 border-red-500/30 text-red-200'
                  }`}
                >
                  <div className="font-semibold uppercase">
                    Compatibility Result: {compatResult.severity}
                  </div>
                  {compatResult.reasons.map((r, i) => (
                    <div key={i}>• {r}</div>
                  ))}
                </div>
              )}

              {deepResult && (
                <div className="p-3.5 rounded-lg bg-surface-950 border border-brand-500/30 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-brand-300">{deepResult.summary}</span>
                    <span className="font-mono text-[10px] uppercase px-2 py-0.5 rounded bg-surface-800 text-slate-300">
                      {deepResult.formatDetected}
                    </span>
                  </div>
                  {deepResult.partitions.length > 0 && (
                    <div className="max-h-44 overflow-y-auto rounded border border-slate-800">
                      <table className="w-full text-left text-[11px]">
                        <thead className="bg-surface-900 text-slate-400 sticky top-0">
                          <tr>
                            <th className="py-1.5 px-2.5">Partition</th>
                            <th className="py-1.5 px-2.5">Image File</th>
                            <th className="py-1.5 px-2.5">Start / Offset</th>
                            <th className="py-1.5 px-2.5 text-right">Size</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/70">
                          {deepResult.partitions.map((p, idx) => (
                            <tr key={idx} className="text-slate-300">
                              <td className="py-1 px-2.5 font-mono text-brand-300">{p.partitionName}</td>
                              <td className="py-1 px-2.5 font-mono truncate max-w-[180px]">{p.fileName}</td>
                              <td className="py-1 px-2.5 font-mono text-slate-400">{p.startAddress}</td>
                              <td className="py-1 px-2.5 text-right font-mono text-slate-400">{p.sizeLabel}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* Entries table */}
              <div>
                <div className="text-xs font-semibold text-slate-300 mb-2">
                  Package Contents ({activeFw.entries.length} entries • Detected Partitions:{' '}
                  {activeFw.partitions.join(', ') || 'None'})
                </div>
                <div className="max-h-48 overflow-y-auto rounded-lg border border-slate-800 bg-surface-950">
                  <table className="w-full text-left text-xs">
                    <thead className="text-slate-400 border-b border-slate-800 sticky top-0 bg-surface-950">
                      <tr>
                        <th className="py-2 px-3">Entry Name</th>
                        <th className="py-2 px-3">Partition Hint</th>
                        <th className="py-2 px-3 text-right">Size</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {activeFw.entries.slice(0, 100).map((e, i) => (
                        <tr key={i} className="text-slate-300">
                          <td className="py-1.5 px-3 font-mono truncate max-w-xs">{e.name}</td>
                          <td className="py-1.5 px-3">
                            {e.partitionHint ? (
                              <span className="px-1.5 py-0.5 rounded bg-brand-500/15 text-brand-300 font-mono text-[10px]">
                                {e.partitionHint}
                              </span>
                            ) : (
                              <span className="text-slate-500">—</span>
                            )}
                          </td>
                          <td className="py-1.5 px-3 text-right text-slate-400">{formatBytes(e.size)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Remove Firmware from Library"
        description={`Remove "${deleteTarget?.name}" from the G-SMART FLASH SQLite library?`}
        confirmLabel="Remove Record"
        danger
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `${val.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

const MetaBox: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="p-2.5 rounded-lg bg-surface-950 border border-slate-800">
    <div className="text-[11px] text-slate-400">{label}</div>
    <div className="mt-0.5 font-semibold text-slate-100 truncate" title={value}>
      {value}
    </div>
  </div>
);
