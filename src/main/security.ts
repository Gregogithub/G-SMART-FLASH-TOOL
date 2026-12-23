import path from 'path';
import fs from 'fs';

/**
 * Security & validation utilities for G-SMART FLASH.
 * All external process executions use spawn/execFile with shell: false
 * and strict allowlist/pattern validation.
 */

/**
 * Protected identity/calibration partitions that must NEVER be overwritten via Fastboot
 * (protects IMEI, baseband calibration, and factory security keys).
 */
export const PROTECTED_IDENTITY_PARTITIONS = new Set([
  'efs',
  'sec_efs',
  'nvram',
  'nvdata',
  'nvcfg',
  'protect1',
  'protect2',
  'proinfo',
  'persist',
  'modemst1',
  'modemst2',
  'fsg',
  'fsc',
  'imei',
  'frp',
]);

/**
 * Common Android partition names used only as filename-matching hints when scanning archives.
 * Actual flashing accepts any valid partition name reported by the device (except PROTECTED_IDENTITY_PARTITIONS).
 */
export const ALLOWED_FLASH_PARTITIONS = new Set([
  'boot',
  'boot_a',
  'boot_b',
  'init_boot',
  'init_boot_a',
  'init_boot_b',
  'vendor_boot',
  'vendor_boot_a',
  'vendor_boot_b',
  'recovery',
  'recovery_a',
  'recovery_b',
  'dtbo',
  'dtbo_a',
  'dtbo_b',
  'vbmeta',
  'vbmeta_a',
  'vbmeta_b',
  'vbmeta_system',
  'vbmeta_vendor',
  'system',
  'system_a',
  'system_b',
  'system_ext',
  'system_dlkm',
  'vendor',
  'vendor_a',
  'vendor_b',
  'vendor_dlkm',
  'product',
  'product_a',
  'product_b',
  'odm',
  'odm_a',
  'odm_b',
  'super',
  'userdata',
  'cache',
  'metadata',
  'radio',
  'modem',
  'bootloader',
  'abl',
  'xbl',
  'lk',
  'logo',
  'dsp',
  'cust',
]);

export interface ApprovedAdbCommand {
  id: string;
  label: string;
  description: string;
  args: string[];
  category: 'info' | 'diagnostics' | 'power' | 'storage';
}

export const APPROVED_ADB_COMMANDS: ApprovedAdbCommand[] = [
  {
    id: 'get-state',
    label: 'Get Device State',
    description: 'Query current ADB connection state',
    args: ['get-state'],
    category: 'info',
  },
  {
    id: 'get-serialno',
    label: 'Get Serial Number',
    description: 'Read reported device serial number',
    args: ['get-serialno'],
    category: 'info',
  },
  {
    id: 'getprop-summary',
    label: 'System Properties (ro.*)',
    description: 'Read Android build and hardware properties',
    args: ['shell', 'getprop'],
    category: 'info',
  },
  {
    id: 'dumpsys-battery',
    label: 'Battery Diagnostics',
    description: 'Inspect battery health, voltage, temperature, and charge level',
    args: ['shell', 'dumpsys', 'battery'],
    category: 'diagnostics',
  },
  {
    id: 'storage-df',
    label: 'Storage Utilization (df -h)',
    description: 'Display mounted partition sizes and available space',
    args: ['shell', 'df', '-h'],
    category: 'storage',
  },
  {
    id: 'memory-info',
    label: 'Memory Info (/proc/meminfo)',
    description: 'Inspect RAM capacity and free memory',
    args: ['shell', 'head', '-n', '20', '/proc/meminfo'],
    category: 'diagnostics',
  },
  {
    id: 'cpu-info',
    label: 'CPU & Hardware Info',
    description: 'Display CPU architecture and hardware identifiers',
    args: ['shell', 'getprop', 'ro.hardware'],
    category: 'info',
  },
  {
    id: 'logcat-tail',
    label: 'Recent System Logcat (100 lines)',
    description: 'Capture the last 100 lines of Android system logcat',
    args: ['logcat', '-d', '-t', '100'],
    category: 'diagnostics',
  },
  {
    id: 'list-3p-packages',
    label: 'List Third-Party Packages',
    description: 'List user-installed Android applications',
    args: ['shell', 'pm', 'list', 'packages', '-3'],
    category: 'info',
  },
  {
    id: 'uptime',
    label: 'Device Uptime',
    description: 'Show device uptime and load average',
    args: ['shell', 'uptime'],
    category: 'diagnostics',
  },
];

export function isValidSerial(serial: string): boolean {
  if (!serial || typeof serial !== 'string') return false;
  return /^[A-Za-z0-9._:-]{2,128}$/.test(serial.trim());
}

export function isValidPackageName(pkg: string): boolean {
  if (!pkg || typeof pkg !== 'string') return false;
  return /^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z0-9_]+)+$/.test(pkg.trim());
}

export function isValidPartitionName(partition: string): boolean {
  if (!partition || typeof partition !== 'string') return false;
  const clean = partition.trim().toLowerCase();
  if (!/^[a-z][a-z0-9_-]{1,47}$/.test(clean)) return false;
  if (PROTECTED_IDENTITY_PARTITIONS.has(clean)) return false;
  return true;
}

export function isValidRemotePath(remotePath: string): boolean {
  if (!remotePath || typeof remotePath !== 'string') return false;
  const trimmed = remotePath.trim();
  if (!trimmed.startsWith('/')) return false;
  if (trimmed.includes('..') || /[;&|`$<>\\]/.test(trimmed)) return false;
  return trimmed.length <= 512;
}

/** Validates "host:port" for wireless ADB (IPv4 or hostname, port 1-65535). */
export function isValidHostPort(hostPort: string): boolean {
  if (!hostPort || typeof hostPort !== 'string') return false;
  const m = hostPort.trim().match(/^([A-Za-z0-9.-]{1,253}):(\d{1,5})$/);
  if (!m) return false;
  const port = Number(m[2]);
  return port >= 1 && port <= 65535;
}

/** Android 11+ wireless debugging pairing codes are 6 digits. */
export function isValidPairingCode(code: string): boolean {
  return typeof code === 'string' && /^\d{6}$/.test(code.trim());
}

/** Quotes a remote path for the Android device shell (single-quote escaping). */
export function quoteRemoteShellArg(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

export function isExistingLocalFile(filePath: string): boolean {
  if (!filePath || typeof filePath !== 'string') return false;
  try {
    const resolved = path.resolve(filePath);
    return fs.existsSync(resolved) && fs.statSync(resolved).isFile();
  } catch {
    return false;
  }
}

export function maskSerial(serial: string): string {
  if (!serial) return 'UNKNOWN';
  if (serial.length <= 4) return '****';
  if (serial.length <= 8) return `${serial.slice(0, 2)}****${serial.slice(-2)}`;
  return `${serial.slice(0, 3)}${'*'.repeat(Math.min(serial.length - 6, 8))}${serial.slice(-3)}`;
}

export function getApprovedAdbCommand(commandId: string): ApprovedAdbCommand | null {
  return APPROVED_ADB_COMMANDS.find((c) => c.id === commandId) || null;
}
