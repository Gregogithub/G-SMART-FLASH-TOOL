import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowUp,
  Download,
  File,
  Folder,
  FolderPlus,
  Home,
  Link2,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import type { ConnectedDevice } from '@shared/types';
import type { RemoteFileEntryInfo } from '../types/electron';
import { ConfirmDialog } from '../components/ConfirmDialog';

const QUICK_PATHS = ['/sdcard', '/sdcard/Download', '/sdcard/DCIM', '/sdcard/Documents', '/sdcard/Pictures', '/data/local/tmp'];

interface FileBrowserViewProps {
  device: ConnectedDevice | null;
  onToast: (type: 'success' | 'error' | 'warn' | 'info', title: string, message?: string) => void;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

function parentOf(p: string): string {
  const trimmed = p.replace(/\/+$/, '');
  const idx = trimmed.lastIndexOf('/');
  return idx <= 0 ? '/' : trimmed.slice(0, idx);
}

export const FileBrowserView: React.FC<FileBrowserViewProps> = ({ device, onToast }) => {
  const [currentPath, setCurrentPath] = useState('/sdcard');
  const [pathInput, setPathInput] = useState('/sdcard');
  const [entries, setEntries] = useState<RemoteFileEntryInfo[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<RemoteFileEntryInfo | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<RemoteFileEntryInfo | null>(null);
  const [newFolderName, setNewFolderName] = useState('');

  const isReady = Boolean(device && device.mode === 'adb' && device.isAuthorized);
  const isUserStorage = /^\/(sdcard|storage\/emulated\/0)(\/|$)/.test(currentPath);

  const load = useCallback(
    async (dir: string) => {
      if (!device || !isReady) return;
      setLoading(true);
      setError(null);
      setSelected(null);
      try {
        const list = await window.gsmart.filesList(device.serial, dir);
        setEntries(list);
        setCurrentPath(dir);
        setPathInput(dir);
      } catch (e) {
        setError((e as Error).message);
        setEntries([]);
      } finally {
        setLoading(false);
      }
    },
    [device, isReady]
  );

  useEffect(() => {
    if (isReady) load(currentPath);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [device?.serial, isReady]);

  const handleOpen = (entry: RemoteFileEntryInfo) => {
    if (entry.isDirectory) load(entry.path);
    else setSelected(entry);
  };

  const handlePull = async (entry: RemoteFileEntryInfo) => {
    if (!device) return;
    const destDir = await window.gsmart.selectDirectory('Select destination folder on PC');
    if (!destDir) return;
    setLoading(true);
    try {
      const res = await window.gsmart.adbPullFile(device.serial, entry.path, destDir);
      onToast(res.success ? 'success' : 'error', res.success ? 'Downloaded to PC' : 'Download Failed', res.success ? destDir : res.stderr);
    } catch (e) {
      onToast('error', 'Download Failed', (e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handlePush = async () => {
    if (!device) return;
    const local = await window.gsmart.selectFile({ title: 'Select file to upload to device' });
    if (!local) return;
    setLoading(true);
    try {
      const target = currentPath.endsWith('/') ? currentPath : `${currentPath}/`;
      const res = await window.gsmart.adbPushFile(device.serial, local, target);
      onToast(res.success ? 'success' : 'error', res.success ? 'Uploaded to Device' : 'Upload Failed', res.success ? target : res.stderr);
      await load(currentPath);
    } catch (e) {
      onToast('error', 'Upload Failed', (e as Error).message);
      setLoading(false);
    }
  };

  const handleMkdir = async () => {
    if (!device || !newFolderName.trim()) return;
    if (/[\/\\;&|`$<>]/.test(newFolderName) || newFolderName.includes('..')) {
      onToast('warn', 'Invalid Folder Name');
      return;
    }
    const target = `${currentPath.replace(/\/+$/, '')}/${newFolderName.trim()}`;
    try {
      const res = await window.gsmart.filesMkdir(device.serial, target);
      if (res.success) {
        setNewFolderName('');
        await load(currentPath);
        onToast('success', 'Folder Created', target);
      } else {
        onToast('error', 'Create Folder Failed', res.stderr);
      }
    } catch (e) {
      onToast('error', 'Create Folder Failed', (e as Error).message);
    }
  };

  const handleConfirmDelete = async () => {
    if (!device || !deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    try {
      const res = await window.gsmart.filesDelete(device.serial, target.path);
      onToast(res.success ? 'success' : 'error', res.success ? 'Deleted' : 'Delete Failed', res.success ? target.path : res.stderr);
      await load(currentPath);
    } catch (e) {
      onToast('error', 'Delete Failed', (e as Error).message);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-lg font-bold text-white">Device File Browser</h1>
          <p className="text-xs text-slate-400">
            Browse device storage over ADB, download files to PC, upload files, and manage folders in user storage.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" disabled={!isReady || loading} onClick={handlePush} className="btn-primary text-xs">
            <Upload className="w-3.5 h-3.5" /> Upload Here
          </button>
          <button type="button" disabled={!isReady || loading} onClick={() => load(currentPath)} className="btn-secondary text-xs">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>
      </div>

      {!isReady && (
        <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200">
          Connect an authorized device in ADB mode to browse its files.
        </div>
      )}

      <div className="card-panel p-3 space-y-3">
        <div className="flex items-center gap-2">
          <button type="button" disabled={!isReady} onClick={() => load('/sdcard')} className="btn-secondary !p-2" title="Home (/sdcard)">
            <Home className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={!isReady || currentPath === '/'}
            onClick={() => load(parentOf(currentPath))}
            className="btn-secondary !p-2"
            title="Up one level"
          >
            <ArrowUp className="w-4 h-4" />
          </button>
          <form
            className="flex-1 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              load(pathInput.trim() || '/sdcard');
            }}
          >
            <input
              type="text"
              value={pathInput}
              onChange={(e) => setPathInput(e.target.value)}
              className="input-dark font-mono text-xs"
              aria-label="Remote path"
            />
            <button type="submit" disabled={!isReady} className="btn-secondary text-xs">
              Go
            </button>
          </form>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {QUICK_PATHS.map((p) => (
            <button
              key={p}
              type="button"
              disabled={!isReady}
              onClick={() => load(p)}
              className={`px-2.5 py-1 rounded-md text-[11px] font-mono border ${
                currentPath === p
                  ? 'bg-brand-600/20 border-brand-500/40 text-brand-200'
                  : 'bg-surface-950 border-slate-800 text-slate-400 hover:text-white'
              }`}
            >
              {p}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <div className="xl:col-span-2 card-panel overflow-hidden">
          {error ? (
            <div className="p-6 text-xs text-red-300">{error}</div>
          ) : entries.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              {loading ? 'Loading…' : 'This folder is empty or not accessible.'}
            </div>
          ) : (
            <div className="max-h-[520px] overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-surface-950 text-slate-400 border-b border-slate-800 sticky top-0">
                  <tr>
                    <th className="py-2 px-3">Name</th>
                    <th className="py-2 px-3 text-right">Size</th>
                    <th className="py-2 px-3">Modified</th>
                    <th className="py-2 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {entries.map((e) => (
                    <tr
                      key={e.path}
                      onClick={() => setSelected(e)}
                      onDoubleClick={() => handleOpen(e)}
                      className={`cursor-pointer ${selected?.path === e.path ? 'bg-brand-950/30' : 'hover:bg-surface-800/50'}`}
                    >
                      <td className="py-2 px-3">
                        <span className="inline-flex items-center gap-2 text-slate-200">
                          {e.isSymlink ? (
                            <Link2 className="w-4 h-4 text-sky-400 shrink-0" />
                          ) : e.isDirectory ? (
                            <Folder className="w-4 h-4 text-amber-300 shrink-0" />
                          ) : (
                            <File className="w-4 h-4 text-slate-400 shrink-0" />
                          )}
                          <span className="truncate max-w-[280px]">{e.name}</span>
                        </span>
                      </td>
                      <td className="py-2 px-3 text-right text-slate-400 font-mono">{e.isDirectory ? '—' : formatSize(e.size)}</td>
                      <td className="py-2 px-3 text-slate-400 font-mono">{e.modified}</td>
                      <td className="py-2 px-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={(ev) => {
                            ev.stopPropagation();
                            handlePull(e);
                          }}
                          className="text-brand-300 hover:text-brand-200 mr-3"
                          title="Download to PC"
                        >
                          <Download className="w-3.5 h-3.5 inline" />
                        </button>
                        {isUserStorage && (
                          <button
                            type="button"
                            onClick={(ev) => {
                              ev.stopPropagation();
                              setDeleteTarget(e);
                            }}
                            className="text-red-400 hover:text-red-300"
                            title="Delete"
                          >
                            <Trash2 className="w-3.5 h-3.5 inline" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="space-y-4">
          <div className="card-panel p-4 text-xs space-y-2">
            <h2 className="text-sm font-semibold text-white">Details</h2>
            {selected ? (
              <>
                <div className="font-mono text-slate-200 break-all">{selected.path}</div>
                <div className="text-slate-400">
                  Type: {selected.isSymlink ? 'Symbolic link' : selected.isDirectory ? 'Folder' : 'File'}
                </div>
                {!selected.isDirectory && <div className="text-slate-400">Size: {formatSize(selected.size)}</div>}
                <div className="text-slate-400">Modified: {selected.modified}</div>
                <div className="text-slate-400 font-mono">Permissions: {selected.permissions}</div>
                <div className="flex gap-2 pt-2">
                  {selected.isDirectory && (
                    <button type="button" onClick={() => handleOpen(selected)} className="btn-secondary text-xs">
                      Open
                    </button>
                  )}
                  <button type="button" onClick={() => handlePull(selected)} className="btn-primary text-xs">
                    <Download className="w-3.5 h-3.5" /> Download
                  </button>
                </div>
              </>
            ) : (
              <div className="text-slate-500">Select an item. Double-click a folder to open it.</div>
            )}
          </div>

          <div className="card-panel p-4 text-xs space-y-2">
            <h2 className="text-sm font-semibold text-white flex items-center gap-2">
              <FolderPlus className="w-4 h-4 text-emerald-400" /> New Folder
            </h2>
            {isUserStorage ? (
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  placeholder="Folder name"
                  className="input-dark text-xs"
                />
                <button type="button" disabled={!newFolderName.trim()} onClick={handleMkdir} className="btn-secondary text-xs">
                  Create
                </button>
              </div>
            ) : (
              <div className="text-slate-500">
                Creating and deleting is limited to user storage (/sdcard) to protect system files.
              </div>
            )}
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete ${deleteTarget?.isDirectory ? 'Folder' : 'File'}`}
        description={`Permanently delete "${deleteTarget?.path}" from the device?`}
        warningText={deleteTarget?.isDirectory ? 'All files inside this folder will be deleted. This cannot be undone.' : 'This cannot be undone.'}
        confirmLabel="Delete"
        danger
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
