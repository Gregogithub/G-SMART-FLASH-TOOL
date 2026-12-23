import type { GSmartBridge } from '../types/electron';

const DESKTOP_ONLY_MSG =
  'Desktop hardware bridge unavailable. Launch the G-SMART FLASH Electron desktop app for live USB, ADB, Fastboot, and SQLite access.';

/**
 * Installs a safe, non-crashing fallback on `window.gsmart` ONLY if the app is opened
 * outside Electron (e.g. in a regular web browser at localhost:5173).
 * Inside the real Electron app, `src/preload/index.ts` exposes the genuine IPC bridge first.
 */
export function ensureBridgeFallback(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.gsmart) return true;

  const noopUnsub = () => () => {};
  const failCmd = async () => ({
    success: false,
    command: '',
    stdout: '',
    stderr: DESKTOP_ONLY_MSG,
    exitCode: 1,
    durationMs: 0,
  });

  const fallback: GSmartBridge = {
    getAppInfo: async () => ({
      name: 'G-SMART FLASH',
      developer: 'GREG-SMART IMARA TECHNOLOGIES',
      tagline: 'SMART DEVICE SERVICING & RECOVERY',
      version: '1.0.0',
      electronVersion: 'Browser Preview',
      nodeVersion: 'N/A',
      platform: 'browser',
      arch: 'x64',
      approvedAdbCommands: [],
    }),
    selectFile: async () => null,
    selectDirectory: async () => null,
    saveFile: async () => null,
    openPath: async () => ({ success: false, error: DESKTOP_ONLY_MSG }),
    openDeviceManager: async () => ({ success: false, error: DESKTOP_ONLY_MSG }),
    checkUpdates: async () => ({
      currentVersion: '1.0.0',
      latestVersion: '1.0.0',
      updateAvailable: false,
      checkedAt: new Date().toISOString(),
      message: DESKTOP_ONLY_MSG,
    }),

    scanDevices: async () => ({
      status: 'disconnected',
      devices: [],
      usbDevices: [],
      adbAvailable: false,
      adbVersion: null,
      adbPath: null,
      fastbootAvailable: false,
      fastbootVersion: null,
      fastbootPath: null,
      warnings: [DESKTOP_ONLY_MSG],
      checkedAt: new Date().toISOString(),
    }),
    getDeviceHistory: async () => [],
    getDeviceProfiles: async () => [],

    adbGetProperties: async () => ({}),
    adbReboot: failCmd,
    adbInstallApk: failCmd,
    adbListPackages: async () => [],
    adbUninstallApp: failCmd,
    adbPushFile: failCmd,
    adbPullFile: failCmd,
    adbRunApprovedCommand: failCmd,
    adbSideload: async () => ({ success: false, output: DESKTOP_ONLY_MSG }),
    onAdbSideloadProgress: noopUnsub,
    adbScreenshot: async () => {
      throw new Error(DESKTOP_ONLY_MSG);
    },
    adbLogcat: failCmd,
    adbBugreport: async () => ({ canceled: true }),
    adbBackupUserData: async () => {
      throw new Error(DESKTOP_ONLY_MSG);
    },

    fastbootGetVars: async () => {
      throw new Error(DESKTOP_ONLY_MSG);
    },
    fastbootGetPartitions: async () => [],
    fastbootErase: failCmd,
    fastbootReboot: failCmd,
    fastbootSlotInfo: async () => {
      throw new Error(DESKTOP_ONLY_MSG);
    },
    fastbootSetActiveSlot: failCmd,
    fastbootPrecheck: async () => ({
      deviceVerified: false,
      firmwareCompatible: false,
      firmwareIntegrityValid: false,
      batteryAdequate: false,
      bootloaderReady: false,
      canProceed: false,
      blockers: [DESKTOP_ONLY_MSG],
      warnings: [],
      batteryLevel: null,
    }),
    fastbootFlash: async () => ({ success: false, output: DESKTOP_ONLY_MSG, operationId: 0 }),
    fastbootBatchFlash: async () => ({ success: false, output: DESKTOP_ONLY_MSG, operationId: 0 }),
    fastbootCancel: async () => ({ cancelled: false }),
    onFlashProgress: noopUnsub,

    listFirmware: async () => [],
    importFirmware: async () => {
      throw new Error(DESKTOP_ONLY_MSG);
    },
    verifyFirmwareChecksum: async () => ({
      verified: false,
      sha256: '',
      md5: null,
      warnings: [DESKTOP_ONLY_MSG],
    }),
    checkFirmwareCompatibility: async () => ({
      compatible: false,
      severity: 'blocked',
      reasons: [DESKTOP_ONLY_MSG],
      matchedDeviceModel: false,
      matchedManufacturer: false,
      checksumValid: false,
      supportedPartitions: [],
      unsupportedEntries: [],
    }),
    deleteFirmware: async () => ({ deleted: false }),
    extractFirmware: async () => ({ extractedCount: 0, files: [] }),
    deepInspectFirmware: async () => ({
      formatDetected: 'none',
      summary: DESKTOP_ONLY_MSG,
      partitions: [],
      warnings: [DESKTOP_ONLY_MSG],
    }),
    verifyFirmwareSidecar: async () => ({
      matched: false,
      verified: false,
      algorithm: null,
      expectedHash: null,
      actualHash: '',
      message: DESKTOP_ONLY_MSG,
    }),

    adbSetPackageState: failCmd,
    adbListDisabledPackages: async () => [],
    adbHardwareSelfTest: async () => {
      throw new Error(DESKTOP_ONLY_MSG);
    },

    inspectSamsung: async () => ({
      vendor: 'Samsung',
      detectedDevices: [],
      usbInterfaces: [],
      compatibleFirmwareCount: 0,
      authorizedToolConfigured: false,
      authorizedToolPath: '',
      driverHealthy: true,
      supportedOperations: ['Samsung ADB detection, TAR.MD5 inspection, Download Mode guidance'],
      unsupportedOperations: ['Independent unauthenticated Odin flashing or security bypasses'],
      guidanceSteps: [DESKTOP_ONLY_MSG],
    }),
    inspectMediaTek: async () => ({
      vendor: 'MediaTek',
      detectedDevices: [],
      usbInterfaces: [],
      compatibleFirmwareCount: 0,
      authorizedToolConfigured: false,
      authorizedToolPath: '',
      driverHealthy: true,
      supportedOperations: ['MediaTek chipset detection, scatter inspection, VCOM driver diagnostics'],
      unsupportedOperations: ['BootROM exploits or SLA/DAA bypasses'],
      guidanceSteps: [DESKTOP_ONLY_MSG],
    }),
    inspectQualcomm: async () => ({
      vendor: 'Qualcomm',
      detectedDevices: [],
      usbInterfaces: [],
      compatibleFirmwareCount: 0,
      authorizedToolConfigured: false,
      authorizedToolPath: '',
      driverHealthy: true,
      supportedOperations: ['Qualcomm chipset detection, rawprogram XML inspection, HS-USB diagnostics'],
      unsupportedOperations: ['Unauthorized EDL/Firehose authentication bypasses'],
      guidanceSteps: [DESKTOP_ONLY_MSG],
    }),

    runDiagnostics: async () => ({
      generatedAt: new Date().toISOString(),
      appVersion: '1.0.0',
      deviceSerial: null,
      deviceModel: null,
      overallStatus: 'warning',
      checks: [],
      storageInfo: null,
      batteryInfo: null,
      buildInfo: {},
      recentLogs: '',
    }),
    exportDiagnostics: async () => ({ exported: false }),
    getDiagnosticsHistory: async () => [],

    listOperations: async () => [],
    clearOperations: async () => ({ cleared: false }),
    listLogs: async () => [],
    clearLogs: async () => ({ cleared: false }),

    listTickets: async () => [],
    createTicket: async () => {
      throw new Error(DESKTOP_ONLY_MSG);
    },
    updateTicket: async () => ({ updated: false }),
    deleteTicket: async () => ({ deleted: false }),
    exportTicketHtml: async () => ({ exported: false }),

    logcatStart: async () => ({ started: false }),
    logcatStop: async () => ({ stopped: false }),
    logcatSave: async () => ({ saved: false }),
    onLogcatLines: noopUnsub,
    onLogcatExit: noopUnsub,

    filesList: async () => [],
    filesDelete: failCmd,
    filesMkdir: failCmd,

    appsBackup: async () => {
      throw new Error(DESKTOP_ONLY_MSG);
    },
    appsRestore: failCmd,

    wirelessPair: failCmd,
    wirelessConnect: failCmd,
    wirelessDisconnect: failCmd,
    wirelessTcpip: async () => ({ result: await failCmd(), deviceIp: null }),

    advInspectImage: async () => {
      throw new Error(DESKTOP_ONLY_MSG);
    },
    advPerfSnapshot: async () => {
      throw new Error(DESKTOP_ONLY_MSG);
    },
    advPartitionSnapshot: async () => {
      throw new Error(DESKTOP_ONLY_MSG);
    },
    advForwardList: async () => [],
    advForwardAdd: failCmd,
    advForwardRemoveAll: failCmd,
    advFastbootBootImg: failCmd,
    advMultiDeviceAction: async () => [],

    getSettings: async () => ({
      theme: 'dark',
      firmwareDirectory: '',
      adbPath: '',
      fastbootPath: '',
      autoRefreshIntervalMs: 5000,
      maskSerialNumbers: true,
      logRetentionDays: 30,
      backupBeforeFlashPrompt: true,
      backupDirectory: '',
      checkUpdatesOnStartup: false,
      samsungOdinToolPath: '',
      mtkAuthorizedToolPath: '',
      qualcommAuthorizedToolPath: '',
    }),
    updateSettings: async (partial) => ({
      theme: 'dark',
      firmwareDirectory: '',
      adbPath: '',
      fastbootPath: '',
      autoRefreshIntervalMs: 5000,
      maskSerialNumbers: true,
      logRetentionDays: 30,
      backupBeforeFlashPrompt: true,
      backupDirectory: '',
      checkUpdatesOnStartup: false,
      samsungOdinToolPath: '',
      mtkAuthorizedToolPath: '',
      qualcommAuthorizedToolPath: '',
      ...partial,
    }),
  };

  window.gsmart = fallback;
  return false;
}
