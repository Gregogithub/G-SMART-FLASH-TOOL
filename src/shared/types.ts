export type ConnectionMode = 'adb' | 'fastboot' | 'recovery' | 'sideload' | 'unauthorized' | 'offline' | 'unknown';

export type DeviceHealthStatus =
  | 'connected'
  | 'disconnected'
  | 'detecting'
  | 'unsupported'
  | 'driver_issue';

export interface ConnectedDevice {
  serial: string;
  maskedSerial: string;
  mode: ConnectionMode;
  state: string;
  manufacturer: string;
  brand: string;
  model: string;
  deviceCode: string;
  androidVersion: string;
  sdkVersion: string;
  buildNumber: string;
  securityPatch: string;
  batteryLevel: number | null;
  batteryStatus: string | null;
  chipsetPlatform: string;
  cpuAbi: string;
  bootloaderUnlocked: boolean | null;
  isAuthorized: boolean;
  isSupported: boolean;
  compatibilityNotes: string[];
  transportId?: string;
  usbProduct?: string;
  firstSeenAt: string;
  lastSeenAt: string;
}

export interface UsbDriverDevice {
  friendlyName: string;
  instanceId: string;
  status: string;
  problemCode: number;
  manufacturer: string;
  service: string;
  vendorCategory: 'Android/ADB' | 'Fastboot' | 'Samsung' | 'MediaTek' | 'Qualcomm' | 'Other';
  hasDriverIssue: boolean;
  troubleshootingHint: string;
  vid?: string | null;
  pid?: string | null;
  comPort?: string | null;
}

export interface DeviceDetectionResult {
  status: DeviceHealthStatus;
  devices: ConnectedDevice[];
  usbDevices: UsbDriverDevice[];
  adbAvailable: boolean;
  adbVersion: string | null;
  adbPath: string | null;
  fastbootAvailable: boolean;
  fastbootVersion: string | null;
  fastbootPath: string | null;
  warnings: string[];
  checkedAt: string;
}

export interface AdbCommandResult {
  success: boolean;
  command: string;
  stdout: string;
  stderr: string;
  exitCode: number;
  durationMs: number;
}

export interface FastbootLivePartition {
  name: string;
  type: string;
  sizeHex: string;
  sizeLabel: string;
}

export interface FastbootVars {
  product: string;
  variant: string;
  bootloaderVersion: string;
  basebandVersion: string;
  serialno: string;
  secure: string;
  unlocked: string;
  currentSlot: string;
  slotCount: string;
  maxDownloadSize: string;
  raw: Record<string, string>;
}

export type FirmwareFormat = 'zip' | 'img' | 'tar' | 'tar.md5' | 'unknown';

export interface FirmwareEntry {
  name: string;
  size: number;
  partitionHint: string | null;
  isFlashableImage: boolean;
}

export interface FirmwarePackage {
  id: number;
  name: string;
  filePath: string;
  fileSize: number;
  format: FirmwareFormat;
  sha256: string;
  md5: string | null;
  checksumVerified: boolean;
  manufacturer: string;
  targetModel: string;
  firmwareVersion: string;
  androidVersion: string;
  partitions: string[];
  entries: FirmwareEntry[];
  warnings: string[];
  notes: string;
  importedAt: string;
}

export interface FirmwareCompatibilityResult {
  compatible: boolean;
  severity: 'ok' | 'warning' | 'blocked';
  reasons: string[];
  matchedDeviceModel: boolean;
  matchedManufacturer: boolean;
  checksumValid: boolean;
  supportedPartitions: string[];
  unsupportedEntries: string[];
}

export interface FlashPrecheck {
  deviceVerified: boolean;
  firmwareCompatible: boolean;
  firmwareIntegrityValid: boolean;
  batteryAdequate: boolean;
  bootloaderReady: boolean;
  canProceed: boolean;
  blockers: string[];
  warnings: string[];
  batteryLevel: number | null;
}

export interface FlashOperationRequest {
  serial: string;
  firmwareId: number;
  partition: string;
  imageEntryPath?: string;
  userConfirmed: boolean;
  wipeDataWarningAcknowledged: boolean;
}

export interface FlashProgressEvent {
  operationId: number;
  stage: string;
  progress: number;
  logLine: string;
  level: 'info' | 'warn' | 'error' | 'success';
  cancellable: boolean;
  done?: boolean;
  success?: boolean;
}

export interface OperationRecord {
  id: number;
  timestamp: string;
  operationType: string;
  category: 'adb' | 'fastboot' | 'firmware' | 'diagnostics' | 'samsung' | 'mediatek' | 'qualcomm' | 'system';
  deviceSerial: string | null;
  deviceModel: string | null;
  status: 'running' | 'success' | 'failed' | 'cancelled';
  summary: string;
  details: string;
  durationMs: number;
}

export interface DiagnosticCheckItem {
  id: string;
  name: string;
  category: 'adb' | 'fastboot' | 'usb' | 'driver' | 'device' | 'storage' | 'battery';
  status: 'pass' | 'warn' | 'fail' | 'info';
  summary: string;
  details: string;
  recommendation?: string;
}

export interface DiagnosticReport {
  id?: number;
  generatedAt: string;
  appVersion: string;
  deviceSerial: string | null;
  deviceModel: string | null;
  overallStatus: 'healthy' | 'warning' | 'critical';
  checks: DiagnosticCheckItem[];
  storageInfo: string | null;
  batteryInfo: string | null;
  buildInfo: Record<string, string>;
  recentLogs: string;
}

export interface AppSettings {
  theme: 'dark' | 'midnight';
  firmwareDirectory: string;
  adbPath: string;
  fastbootPath: string;
  autoRefreshIntervalMs: number;
  maskSerialNumbers: boolean;
  logRetentionDays: number;
  backupBeforeFlashPrompt: boolean;
  backupDirectory: string;
  checkUpdatesOnStartup: boolean;
  samsungOdinToolPath: string;
  mtkAuthorizedToolPath: string;
  qualcommAuthorizedToolPath: string;
}

export interface DeviceProfile {
  id: number;
  manufacturer: string;
  model: string;
  codename: string;
  chipset: 'Qualcomm' | 'MediaTek' | 'Exynos' | 'Tensor' | 'Kirin' | 'Unisoc' | 'Other';
  supportsFastboot: boolean;
  servicingMethod: string;
  notes: string;
}

export interface DeviceHistoryRecord {
  id: number;
  serial: string;
  manufacturer: string;
  model: string;
  androidVersion: string;
  buildNumber: string;
  lastMode: string;
  firstSeenAt: string;
  lastSeenAt: string;
  connectionCount: number;
}

export interface AppLogEntry {
  id: number;
  timestamp: string;
  level: 'info' | 'warn' | 'error';
  source: string;
  message: string;
}

export interface ServiceTicket {
  id: number;
  ticketNumber: string;
  customerName: string;
  customerContact: string;
  deviceSerial: string;
  deviceModel: string;
  reportedIssue: string;
  status: 'intake' | 'diagnosing' | 'servicing' | 'completed' | 'cancelled';
  technicianNotes: string;
  createdAt: string;
  updatedAt: string;
}

export interface SlotStatusInfo {
  currentSlot: string;
  slotCount: string;
  slotASuccessful: string;
  slotBSuccessful: string;
  slotAUnbootable: string;
  slotBUnbootable: string;
  isABDevice: boolean;
}

export interface BatchFlashRequest {
  serial: string;
  firmwareId: number;
  items: { partition: string; imageEntryPath: string }[];
  userConfirmed: boolean;
  wipeDataWarningAcknowledged: boolean;
}

export interface ParsedPartitionRow {
  partitionName: string;
  fileName: string;
  startAddress: string;
  sizeLabel: string;
  downloadable: boolean;
  source: 'mtk-scatter' | 'qcom-rawprogram' | 'ota-payload';
}

export interface DeepFirmwareInspection {
  formatDetected: 'mtk-scatter' | 'qcom-rawprogram' | 'ota-payload' | 'none';
  summary: string;
  partitions: ParsedPartitionRow[];
  warnings: string[];
}

export interface HardwareSelfTestResult {
  capturedAt: string;
  batteryTempC: string;
  batteryVoltageMv: string;
  batteryHealth: string;
  batteryLevel: string;
  displaySize: string;
  displayDensity: string;
  wifiState: string;
  ramSummary: string;
  storageSummary: string;
  sensorsCount: number;
  sensorsSample: string[];
}

export interface LiveConsoleLine {
  id: string;
  timestamp: string;
  level: 'info' | 'ok' | 'warn' | 'fail';
  source: string;
  message: string;
}

export interface AndroidImageDetail {
  fileName: string;
  fileSize: number;
  kind: 'android-boot' | 'android-sparse' | 'vbmeta' | 'dtbo' | 'elf' | 'unknown';
  summary: string;
  fields: Record<string, string>;
}

export interface AdbPortForward {
  serial: string;
  local: string;
  remote: string;
}

export interface ThermalZoneReading {
  zone: string;
  type: string;
  tempC: string;
}

export interface DevicePerformanceSnapshot {
  capturedAt: string;
  loadAvg: string;
  memTotalMb: string;
  memAvailMb: string;
  topProcesses: string;
  thermalZones: ThermalZoneReading[];
}

export interface DevicePartitionSnapshot {
  slotSuffix: string;
  dynamicPartitions: string;
  encryptionState: string;
  encryptionType: string;
  partitionsRaw: string;
  byNameRaw: string;
}

export type NavSection =
  | 'dashboard'
  | 'devices'
  | 'models'
  | 'quickservice'
  | 'advanced'
  | 'adb'
  | 'logcat'
  | 'files'
  | 'apps'
  | 'wireless'
  | 'fastboot'
  | 'flashing'
  | 'firmware'
  | 'samsung'
  | 'mediatek'
  | 'qualcomm'
  | 'diagnostics'
  | 'recovery'
  | 'tickets'
  | 'history'
  | 'settings'
  | 'about';
