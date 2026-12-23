import { contextBridge, ipcRenderer } from 'electron';
import type {
  AppSettings,
  BatchFlashRequest,
  DiagnosticReport,
  FlashOperationRequest,
  FlashProgressEvent,
  ServiceTicket,
} from '../shared/types';

/**
 * Sandboxed Electron preload bridge.
 * IMPORTANT: Because BrowserWindow uses `sandbox: true`, this file MUST NOT have
 * any runtime relative imports (`require('../...')`). Only `electron` may be imported at runtime.
 */
const api = {
  // App
  getAppInfo: () => ipcRenderer.invoke('app:get-info'),
  selectFile: (options?: { title?: string; filters?: { name: string; extensions: string[] }[] }) =>
    ipcRenderer.invoke('app:select-file', options),
  selectDirectory: (title?: string) => ipcRenderer.invoke('app:select-directory', title),
  saveFile: (options: { title?: string; defaultPath?: string; filters?: { name: string; extensions: string[] }[] }) =>
    ipcRenderer.invoke('app:save-file', options),
  openPath: (targetPath: string) => ipcRenderer.invoke('app:open-path', targetPath),
  openDeviceManager: () => ipcRenderer.invoke('app:open-device-manager'),
  checkUpdates: () => ipcRenderer.invoke('app:check-updates'),

  // Devices
  scanDevices: () => ipcRenderer.invoke('device:scan'),
  getDeviceHistory: () => ipcRenderer.invoke('device:get-history'),
  getDeviceProfiles: () => ipcRenderer.invoke('device:get-profiles'),

  // ADB
  adbGetProperties: (serial: string) => ipcRenderer.invoke('adb:get-properties', serial),
  adbReboot: (serial: string, target: 'system' | 'recovery' | 'bootloader' | 'fastboot') =>
    ipcRenderer.invoke('adb:reboot', serial, target),
  adbInstallApk: (serial: string, apkPath: string) =>
    ipcRenderer.invoke('adb:install-apk', serial, apkPath),
  adbListPackages: (serial: string, thirdPartyOnly = true) =>
    ipcRenderer.invoke('adb:list-packages', serial, thirdPartyOnly),
  adbUninstallApp: (serial: string, packageName: string) =>
    ipcRenderer.invoke('adb:uninstall-app', serial, packageName),
  adbPushFile: (serial: string, localPath: string, remotePath: string) =>
    ipcRenderer.invoke('adb:push-file', serial, localPath, remotePath),
  adbPullFile: (serial: string, remotePath: string, localPath: string) =>
    ipcRenderer.invoke('adb:pull-file', serial, remotePath, localPath),
  adbRunApprovedCommand: (serial: string, commandId: string) =>
    ipcRenderer.invoke('adb:run-approved-command', serial, commandId),
  adbSideload: (serial: string, otaZipPath: string) =>
    ipcRenderer.invoke('adb:sideload', serial, otaZipPath),
  onAdbSideloadProgress: (
    callback: (ev: { percent: number; line: string; done?: boolean; success?: boolean }) => void
  ) => {
    const listener = (
      _ev: Electron.IpcRendererEvent,
      data: { percent: number; line: string; done?: boolean; success?: boolean }
    ) => callback(data);
    ipcRenderer.on('adb:sideload-progress', listener);
    return () => ipcRenderer.removeListener('adb:sideload-progress', listener);
  },
  adbScreenshot: (serial: string) => ipcRenderer.invoke('adb:screenshot', serial),
  adbLogcat: (
    serial: string,
    options?: { level?: 'V' | 'D' | 'I' | 'W' | 'E' | 'F'; lines?: number; filterText?: string }
  ) => ipcRenderer.invoke('adb:logcat', serial, options),
  adbBugreport: (serial: string) => ipcRenderer.invoke('adb:bugreport', serial),
  adbBackupUserData: (serial: string, folders: string[]) =>
    ipcRenderer.invoke('adb:backup-user-data', serial, folders),

  // Fastboot & Flashing
  fastbootGetVars: (serial: string) => ipcRenderer.invoke('fastboot:get-vars', serial),
  fastbootGetPartitions: (serial: string) => ipcRenderer.invoke('fastboot:get-partitions', serial),
  fastbootErase: (serial: string, partition: string) =>
    ipcRenderer.invoke('fastboot:erase', serial, partition),
  fastbootReboot: (serial: string, target: 'system' | 'bootloader' | 'recovery' | 'fastboot') =>
    ipcRenderer.invoke('fastboot:reboot', serial, target),
  fastbootSlotInfo: (serial: string) => ipcRenderer.invoke('fastboot:slot-info', serial),
  fastbootSetActiveSlot: (serial: string, slot: 'a' | 'b') =>
    ipcRenderer.invoke('fastboot:set-active-slot', serial, slot),
  fastbootPrecheck: (serial: string, firmwareId: number, partition: string) =>
    ipcRenderer.invoke('fastboot:precheck', serial, firmwareId, partition),
  fastbootFlash: (req: FlashOperationRequest) => ipcRenderer.invoke('fastboot:flash', req),
  fastbootBatchFlash: (req: BatchFlashRequest) => ipcRenderer.invoke('fastboot:batch-flash', req),
  fastbootCancel: () => ipcRenderer.invoke('fastboot:cancel'),
  onFlashProgress: (callback: (event: FlashProgressEvent) => void) => {
    const listener = (_ev: Electron.IpcRendererEvent, data: FlashProgressEvent) => callback(data);
    ipcRenderer.on('fastboot:progress', listener);
    return () => ipcRenderer.removeListener('fastboot:progress', listener);
  },

  // Firmware
  listFirmware: () => ipcRenderer.invoke('firmware:list'),
  importFirmware: (filePath: string) => ipcRenderer.invoke('firmware:import', filePath),
  verifyFirmwareChecksum: (id: number, expectedHash?: string) =>
    ipcRenderer.invoke('firmware:verify-checksum', id, expectedHash),
  checkFirmwareCompatibility: (firmwareId: number, serial: string | null) =>
    ipcRenderer.invoke('firmware:check-compatibility', firmwareId, serial),
  deleteFirmware: (id: number) => ipcRenderer.invoke('firmware:delete', id),
  extractFirmware: (id: number, destDir: string) =>
    ipcRenderer.invoke('firmware:extract', id, destDir),
  deepInspectFirmware: (id: number) => ipcRenderer.invoke('firmware:deep-inspect', id),
  verifyFirmwareSidecar: (id: number, sidecarPath: string) =>
    ipcRenderer.invoke('firmware:verify-sidecar', id, sidecarPath),

  // Quick Servicing (Debloater & Hardware Self-Test)
  adbSetPackageState: (serial: string, packageName: string, enabled: boolean) =>
    ipcRenderer.invoke('adb:set-package-state', serial, packageName, enabled),
  adbListDisabledPackages: (serial: string) =>
    ipcRenderer.invoke('adb:list-disabled-packages', serial),
  adbHardwareSelfTest: (serial: string) =>
    ipcRenderer.invoke('adb:hardware-selftest', serial),

  // Vendor Modules
  inspectSamsung: () => ipcRenderer.invoke('vendor:inspect-samsung'),
  inspectMediaTek: () => ipcRenderer.invoke('vendor:inspect-mediatek'),
  inspectQualcomm: () => ipcRenderer.invoke('vendor:inspect-qualcomm'),

  // Diagnostics
  runDiagnostics: (serial: string | null) => ipcRenderer.invoke('diagnostics:run', serial),
  exportDiagnostics: (report: DiagnosticReport, format: 'json' | 'txt' | 'html') =>
    ipcRenderer.invoke('diagnostics:export', report, format),
  getDiagnosticsHistory: () => ipcRenderer.invoke('diagnostics:history'),

  // Operations & Logs
  listOperations: () => ipcRenderer.invoke('operations:list'),
  clearOperations: () => ipcRenderer.invoke('operations:clear'),
  listLogs: () => ipcRenderer.invoke('logs:list'),
  clearLogs: () => ipcRenderer.invoke('logs:clear'),

  // Service Tickets
  listTickets: () => ipcRenderer.invoke('tickets:list'),
  createTicket: (input: Omit<ServiceTicket, 'id' | 'ticketNumber' | 'createdAt' | 'updatedAt'>) =>
    ipcRenderer.invoke('tickets:create', input),
  updateTicket: (
    id: number,
    update: Partial<Pick<ServiceTicket, 'status' | 'technicianNotes' | 'reportedIssue' | 'deviceModel'>>
  ) => ipcRenderer.invoke('tickets:update', id, update),
  deleteTicket: (id: number) => ipcRenderer.invoke('tickets:delete', id),
  exportTicketHtml: (ticket: ServiceTicket) => ipcRenderer.invoke('tickets:export-html', ticket),

  // Live Logcat
  logcatStart: (serial: string, clearFirst = false) =>
    ipcRenderer.invoke('logcat:start', serial, clearFirst),
  logcatStop: () => ipcRenderer.invoke('logcat:stop'),
  logcatSave: (text: string) => ipcRenderer.invoke('logcat:save', text),
  onLogcatLines: (callback: (lines: { raw: string; level: string; tag: string }[]) => void) => {
    const listener = (_ev: Electron.IpcRendererEvent, data: { raw: string; level: string; tag: string }[]) =>
      callback(data);
    ipcRenderer.on('logcat:lines', listener);
    return () => ipcRenderer.removeListener('logcat:lines', listener);
  },
  onLogcatExit: (callback: (data: { code: number | null }) => void) => {
    const listener = (_ev: Electron.IpcRendererEvent, data: { code: number | null }) => callback(data);
    ipcRenderer.on('logcat:exit', listener);
    return () => ipcRenderer.removeListener('logcat:exit', listener);
  },

  // Device File Browser
  filesList: (serial: string, dir: string) => ipcRenderer.invoke('files:list', serial, dir),
  filesDelete: (serial: string, remotePath: string) =>
    ipcRenderer.invoke('files:delete', serial, remotePath),
  filesMkdir: (serial: string, remotePath: string) =>
    ipcRenderer.invoke('files:mkdir', serial, remotePath),

  // App Backup / Restore
  appsBackup: (serial: string, packageName: string) =>
    ipcRenderer.invoke('apps:backup', serial, packageName),
  appsRestore: (serial: string, backupDir: string) =>
    ipcRenderer.invoke('apps:restore', serial, backupDir),

  // Wireless ADB
  wirelessPair: (hostPort: string, code: string) => ipcRenderer.invoke('wireless:pair', hostPort, code),
  wirelessConnect: (hostPort: string) => ipcRenderer.invoke('wireless:connect', hostPort),
  wirelessDisconnect: (hostPort?: string) => ipcRenderer.invoke('wireless:disconnect', hostPort),
  wirelessTcpip: (serial: string, port: number) => ipcRenderer.invoke('wireless:tcpip', serial, port),

  // Advanced Engineering Lab
  advInspectImage: (filePath: string) => ipcRenderer.invoke('adv:inspect-image', filePath),
  advPerfSnapshot: (serial: string) => ipcRenderer.invoke('adv:perf-snapshot', serial),
  advPartitionSnapshot: (serial: string) => ipcRenderer.invoke('adv:partition-snapshot', serial),
  advForwardList: () => ipcRenderer.invoke('adv:forward-list'),
  advForwardAdd: (serial: string, localPort: number, remotePort: number, reverse = false) =>
    ipcRenderer.invoke('adv:forward-add', serial, localPort, remotePort, reverse),
  advForwardRemoveAll: (serial: string) => ipcRenderer.invoke('adv:forward-remove-all', serial),
  advFastbootBootImg: (serial: string, imagePath: string) =>
    ipcRenderer.invoke('adv:fastboot-boot-img', serial, imagePath),
  advMultiDeviceAction: (
    serials: string[],
    action: 'reboot-system' | 'reboot-recovery' | 'reboot-bootloader' | 'reboot-fastboot' | 'battery-check'
  ) => ipcRenderer.invoke('adv:multi-device-action', serials, action),

  // Settings
  getSettings: () => ipcRenderer.invoke('settings:get'),
  updateSettings: (partial: Partial<AppSettings>) =>
    ipcRenderer.invoke('settings:update', partial),
};

contextBridge.exposeInMainWorld('gsmart', api);

export type GSmartApi = typeof api;
