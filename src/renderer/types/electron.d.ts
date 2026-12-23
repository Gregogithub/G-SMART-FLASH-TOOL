import type {
  AdbCommandResult,
  AdbPortForward,
  AndroidImageDetail,
  AppLogEntry,
  AppSettings,
  BatchFlashRequest,
  DeepFirmwareInspection,
  DeviceDetectionResult,
  DeviceHistoryRecord,
  DevicePartitionSnapshot,
  DevicePerformanceSnapshot,
  DeviceProfile,
  DiagnosticReport,
  FastbootLivePartition,
  FastbootVars,
  FirmwareCompatibilityResult,
  FirmwarePackage,
  FlashOperationRequest,
  FlashPrecheck,
  FlashProgressEvent,
  HardwareSelfTestResult,
  OperationRecord,
  ServiceTicket,
  SlotStatusInfo,
} from '@shared/types';

export interface LogcatLineInfo {
  raw: string;
  level: 'V' | 'D' | 'I' | 'W' | 'E' | 'F' | '?';
  tag: string;
}

export interface RemoteFileEntryInfo {
  name: string;
  path: string;
  isDirectory: boolean;
  isSymlink: boolean;
  size: number;
  permissions: string;
  modified: string;
}

export interface ApprovedAdbCmdInfo {
  id: string;
  label: string;
  description: string;
  args: string[];
  category: 'info' | 'diagnostics' | 'power' | 'storage';
}

export interface VendorSummary {
  vendor: 'Samsung' | 'MediaTek' | 'Qualcomm';
  detectedDevices: DeviceDetectionResult['devices'];
  usbInterfaces: DeviceDetectionResult['usbDevices'];
  compatibleFirmwareCount: number;
  authorizedToolConfigured: boolean;
  authorizedToolPath: string;
  driverHealthy: boolean;
  supportedOperations: string[];
  unsupportedOperations: string[];
  guidanceSteps: string[];
}

export interface GSmartBridge {
  getAppInfo: () => Promise<{
    name: string;
    developer: string;
    tagline: string;
    version: string;
    electronVersion: string;
    nodeVersion: string;
    platform: string;
    arch: string;
    approvedAdbCommands: ApprovedAdbCmdInfo[];
  }>;
  selectFile: (options?: {
    title?: string;
    filters?: { name: string; extensions: string[] }[];
  }) => Promise<string | null>;
  selectDirectory: (title?: string) => Promise<string | null>;
  saveFile: (options: {
    title?: string;
    defaultPath?: string;
    filters?: { name: string; extensions: string[] }[];
  }) => Promise<string | null>;
  openPath: (targetPath: string) => Promise<{ success: boolean; error?: string }>;
  openDeviceManager: () => Promise<{ success: boolean; error?: string }>;
  checkUpdates: () => Promise<{
    currentVersion: string;
    latestVersion: string;
    updateAvailable: boolean;
    checkedAt: string;
    message: string;
  }>;

  scanDevices: () => Promise<DeviceDetectionResult>;
  getDeviceHistory: () => Promise<DeviceHistoryRecord[]>;
  getDeviceProfiles: () => Promise<DeviceProfile[]>;

  adbGetProperties: (serial: string) => Promise<Record<string, string>>;
  adbReboot: (serial: string, target: 'system' | 'recovery' | 'bootloader' | 'fastboot') => Promise<AdbCommandResult>;
  adbInstallApk: (serial: string, apkPath: string) => Promise<AdbCommandResult>;
  adbListPackages: (serial: string, thirdPartyOnly?: boolean) => Promise<string[]>;
  adbUninstallApp: (serial: string, packageName: string) => Promise<AdbCommandResult>;
  adbPushFile: (serial: string, localPath: string, remotePath: string) => Promise<AdbCommandResult>;
  adbPullFile: (serial: string, remotePath: string, localPath: string) => Promise<AdbCommandResult>;
  adbRunApprovedCommand: (serial: string, commandId: string) => Promise<AdbCommandResult>;
  adbSideload: (serial: string, otaZipPath: string) => Promise<{ success: boolean; output: string }>;
  onAdbSideloadProgress: (
    callback: (ev: { percent: number; line: string; done?: boolean; success?: boolean }) => void
  ) => () => void;
  adbScreenshot: (serial: string) => Promise<{ dataUrl: string; byteLength: number }>;
  adbLogcat: (
    serial: string,
    options?: { level?: 'V' | 'D' | 'I' | 'W' | 'E' | 'F'; lines?: number; filterText?: string }
  ) => Promise<AdbCommandResult>;
  adbBugreport: (serial: string) => Promise<{ canceled: boolean; filePath?: string; success?: boolean; stderr?: string }>;
  adbBackupUserData: (
    serial: string,
    folders: string[]
  ) => Promise<{ backupPath: string; results: { folder: string; success: boolean; detail: string }[] }>;

  fastbootGetVars: (serial: string) => Promise<FastbootVars>;
  fastbootGetPartitions: (serial: string) => Promise<FastbootLivePartition[]>;
  fastbootErase: (serial: string, partition: string) => Promise<AdbCommandResult>;
  fastbootReboot: (serial: string, target: 'system' | 'bootloader' | 'recovery' | 'fastboot') => Promise<AdbCommandResult>;
  fastbootSlotInfo: (serial: string) => Promise<SlotStatusInfo>;
  fastbootSetActiveSlot: (serial: string, slot: 'a' | 'b') => Promise<AdbCommandResult>;
  fastbootPrecheck: (serial: string, firmwareId: number, partition: string) => Promise<FlashPrecheck>;
  fastbootFlash: (req: FlashOperationRequest) => Promise<{ success: boolean; output: string; operationId: number }>;
  fastbootBatchFlash: (req: BatchFlashRequest) => Promise<{ success: boolean; output: string; operationId: number }>;
  fastbootCancel: () => Promise<{ cancelled: boolean }>;
  onFlashProgress: (callback: (event: FlashProgressEvent) => void) => () => void;

  listFirmware: () => Promise<FirmwarePackage[]>;
  importFirmware: (filePath: string) => Promise<FirmwarePackage>;
  verifyFirmwareChecksum: (
    id: number,
    expectedHash?: string
  ) => Promise<{ verified: boolean; sha256: string; md5: string | null; warnings: string[] }>;
  checkFirmwareCompatibility: (
    firmwareId: number,
    serial: string | null
  ) => Promise<FirmwareCompatibilityResult>;
  deleteFirmware: (id: number) => Promise<{ deleted: boolean }>;
  extractFirmware: (id: number, destDir: string) => Promise<{ extractedCount: number; files: string[] }>;
  deepInspectFirmware: (id: number) => Promise<DeepFirmwareInspection>;
  verifyFirmwareSidecar: (
    id: number,
    sidecarPath: string
  ) => Promise<{
    matched: boolean;
    verified: boolean;
    algorithm: 'sha256' | 'md5' | null;
    expectedHash: string | null;
    actualHash: string;
    message: string;
  }>;

  adbSetPackageState: (serial: string, packageName: string, enabled: boolean) => Promise<AdbCommandResult>;
  adbListDisabledPackages: (serial: string) => Promise<string[]>;
  adbHardwareSelfTest: (serial: string) => Promise<HardwareSelfTestResult>;

  inspectSamsung: () => Promise<VendorSummary>;
  inspectMediaTek: () => Promise<VendorSummary>;
  inspectQualcomm: () => Promise<VendorSummary>;

  runDiagnostics: (serial: string | null) => Promise<DiagnosticReport>;
  exportDiagnostics: (
    report: DiagnosticReport,
    format: 'json' | 'txt' | 'html'
  ) => Promise<{ exported: boolean; filePath?: string }>;
  getDiagnosticsHistory: () => Promise<DiagnosticReport[]>;

  listOperations: () => Promise<OperationRecord[]>;
  clearOperations: () => Promise<{ cleared: boolean }>;
  listLogs: () => Promise<AppLogEntry[]>;
  clearLogs: () => Promise<{ cleared: boolean }>;

  listTickets: () => Promise<ServiceTicket[]>;
  createTicket: (
    input: Omit<ServiceTicket, 'id' | 'ticketNumber' | 'createdAt' | 'updatedAt'>
  ) => Promise<ServiceTicket>;
  updateTicket: (
    id: number,
    update: Partial<Pick<ServiceTicket, 'status' | 'technicianNotes' | 'reportedIssue' | 'deviceModel'>>
  ) => Promise<{ updated: boolean }>;
  deleteTicket: (id: number) => Promise<{ deleted: boolean }>;
  exportTicketHtml: (ticket: ServiceTicket) => Promise<{ exported: boolean; filePath?: string }>;

  logcatStart: (serial: string, clearFirst?: boolean) => Promise<{ started: boolean }>;
  logcatStop: () => Promise<{ stopped: boolean }>;
  logcatSave: (text: string) => Promise<{ saved: boolean; filePath?: string }>;
  onLogcatLines: (callback: (lines: LogcatLineInfo[]) => void) => () => void;
  onLogcatExit: (callback: (data: { code: number | null }) => void) => () => void;

  filesList: (serial: string, dir: string) => Promise<RemoteFileEntryInfo[]>;
  filesDelete: (serial: string, remotePath: string) => Promise<AdbCommandResult>;
  filesMkdir: (serial: string, remotePath: string) => Promise<AdbCommandResult>;

  appsBackup: (
    serial: string,
    packageName: string
  ) => Promise<{ packageName: string; backupDir: string; files: string[]; versionName: string }>;
  appsRestore: (serial: string, backupDir: string) => Promise<AdbCommandResult>;

  wirelessPair: (hostPort: string, code: string) => Promise<AdbCommandResult>;
  wirelessConnect: (hostPort: string) => Promise<AdbCommandResult>;
  wirelessDisconnect: (hostPort?: string) => Promise<AdbCommandResult>;
  wirelessTcpip: (serial: string, port: number) => Promise<{ result: AdbCommandResult; deviceIp: string | null }>;

  advInspectImage: (filePath: string) => Promise<AndroidImageDetail>;
  advPerfSnapshot: (serial: string) => Promise<DevicePerformanceSnapshot>;
  advPartitionSnapshot: (serial: string) => Promise<DevicePartitionSnapshot>;
  advForwardList: () => Promise<AdbPortForward[]>;
  advForwardAdd: (
    serial: string,
    localPort: number,
    remotePort: number,
    reverse?: boolean
  ) => Promise<AdbCommandResult>;
  advForwardRemoveAll: (serial: string) => Promise<AdbCommandResult>;
  advFastbootBootImg: (serial: string, imagePath: string) => Promise<AdbCommandResult>;
  advMultiDeviceAction: (
    serials: string[],
    action: 'reboot-system' | 'reboot-recovery' | 'reboot-bootloader' | 'reboot-fastboot' | 'battery-check'
  ) => Promise<{ serial: string; success: boolean; output: string }[]>;

  getSettings: () => Promise<AppSettings>;
  updateSettings: (partial: Partial<AppSettings>) => Promise<AppSettings>;
}

declare global {
  interface Window {
    gsmart: GSmartBridge;
  }
}
