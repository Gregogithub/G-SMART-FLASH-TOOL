import fs from 'fs';
import path from 'path';
import { spawn, ChildProcess } from 'child_process';
import type { AdbCommandResult } from '../../shared/types';
import { AdbService } from './adb-service';
import {
  isExistingLocalFile,
  isValidHostPort,
  isValidPackageName,
  isValidPairingCode,
  isValidRemotePath,
  isValidSerial,
  quoteRemoteShellArg,
} from '../security';

export interface RemoteFileEntry {
  name: string;
  path: string;
  isDirectory: boolean;
  isSymlink: boolean;
  size: number;
  permissions: string;
  modified: string;
}

export interface LogcatLine {
  raw: string;
  level: 'V' | 'D' | 'I' | 'W' | 'E' | 'F' | '?';
  tag: string;
}

export interface AppBackupResult {
  packageName: string;
  backupDir: string;
  files: string[];
  versionName: string;
}

/**
 * Parses one line of `ls -la` output from Android toybox.
 * Example: "drwxrwx--x 4 root sdcard_rw 3488 2026-01-02 10:11 Download"
 */
export function parseLsLine(line: string, parentPath: string): RemoteFileEntry | null {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith('total')) return null;
  const m = trimmed.match(
    /^([dlcbps-][rwxsStT-]{9}\S*)\s+\d+\s+\S+\s+\S+\s+(\d+)\s+(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2})\s+(.+)$/
  );
  if (!m) return null;
  const perms = m[1];
  let name = m[4];
  const isSymlink = perms.startsWith('l');
  if (isSymlink && name.includes(' -> ')) {
    name = name.split(' -> ')[0];
  }
  if (name === '.' || name === '..') return null;
  const base = parentPath.endsWith('/') ? parentPath : `${parentPath}/`;
  return {
    name,
    path: `${base}${name}`,
    isDirectory: perms.startsWith('d') || isSymlink,
    isSymlink,
    size: Number(m[2]),
    permissions: perms,
    modified: m[3],
  };
}

/** Parses threadtime logcat format: "MM-DD HH:MM:SS.mmm PID TID L TAG: message" */
export function parseLogcatLine(raw: string): LogcatLine {
  const m = raw.match(/^\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}\.\d{3}\s+\d+\s+\d+\s+([VDIWEF])\s+([^:]*):/);
  if (m) {
    return { raw, level: m[1] as LogcatLine['level'], tag: m[2].trim() };
  }
  return { raw, level: '?', tag: '' };
}

export class AdbExtendedService {
  private logcatProcess: ChildProcess | null = null;

  constructor(private adb: AdbService) {}

  private requireAdb(): string {
    const p = this.adb.getExecutablePath();
    if (!p) throw new Error('ADB executable is not configured or not found. Configure platform-tools in Settings.');
    return p;
  }

  // ---------------- Live Logcat Streaming ----------------

  isLogcatRunning(): boolean {
    return this.logcatProcess !== null;
  }

  startLogcatStream(
    serial: string,
    onLines: (lines: LogcatLine[]) => void,
    onExit: (code: number | null) => void,
    options: { clearFirst?: boolean } = {}
  ): void {
    const adb = this.requireAdb();
    if (!isValidSerial(serial)) throw new Error('Invalid device serial.');
    this.stopLogcatStream();

    const launch = () => {
      const child = spawn(adb, ['-s', serial, 'logcat', '-v', 'threadtime'], {
        windowsHide: true,
        shell: false,
      });
      this.logcatProcess = child;

      let buffer = '';
      let pending: LogcatLine[] = [];
      // Batch lines every 250 ms so a busy device doesn't flood IPC
      const flushTimer = setInterval(() => {
        if (pending.length > 0) {
          onLines(pending);
          pending = [];
        }
      }, 250);

      child.stdout.on('data', (chunk: Buffer) => {
        buffer += chunk.toString('utf8');
        const parts = buffer.split(/\r?\n/);
        buffer = parts.pop() || '';
        for (const p of parts) {
          if (p.trim()) pending.push(parseLogcatLine(p));
        }
        if (pending.length > 2000) pending = pending.slice(-2000);
      });
      child.stderr.on('data', (chunk: Buffer) => {
        pending.push({ raw: `[adb] ${chunk.toString('utf8').trim()}`, level: 'E', tag: 'adb' });
      });
      child.on('close', (code) => {
        clearInterval(flushTimer);
        if (pending.length > 0) onLines(pending);
        if (this.logcatProcess === child) this.logcatProcess = null;
        onExit(code);
      });
      child.on('error', () => {
        clearInterval(flushTimer);
        if (this.logcatProcess === child) this.logcatProcess = null;
        onExit(-1);
      });
    };

    if (options.clearFirst) {
      this.adb.runRaw(['-s', serial, 'logcat', '-c'], 5000).finally(launch);
    } else {
      launch();
    }
  }

  stopLogcatStream(): boolean {
    if (this.logcatProcess) {
      this.logcatProcess.kill();
      this.logcatProcess = null;
      return true;
    }
    return false;
  }

  // ---------------- Device File Browser ----------------

  async listDirectory(serial: string, remoteDir: string): Promise<RemoteFileEntry[]> {
    if (!isValidSerial(serial)) throw new Error('Invalid device serial.');
    if (!isValidRemotePath(remoteDir)) throw new Error('Invalid remote directory path.');
    const dir = remoteDir.endsWith('/') ? remoteDir : `${remoteDir}/`;
    const res = await this.adb.runRaw(['-s', serial, 'shell', `ls -la ${quoteRemoteShellArg(dir)}`], 15000);
    if (!res.success && !res.stdout) {
      throw new Error(res.stderr || 'Unable to list directory (permission denied or path missing).');
    }
    const entries = res.stdout
      .split(/\r?\n/)
      .map((l) => parseLsLine(l, remoteDir))
      .filter((e): e is RemoteFileEntry => e !== null);
    entries.sort((a, b) => {
      if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    return entries;
  }

  async deleteRemotePath(serial: string, remotePath: string): Promise<AdbCommandResult> {
    if (!isValidSerial(serial)) throw new Error('Invalid device serial.');
    if (!isValidRemotePath(remotePath)) throw new Error('Invalid remote path.');
    // Deletion is restricted to shared user storage to prevent damaging system areas.
    const normalized = remotePath.replace(/\/+$/, '');
    if (!/^\/(sdcard|storage\/emulated\/0)\/.+/.test(normalized)) {
      throw new Error('Deletion is only permitted inside user storage (/sdcard or /storage/emulated/0).');
    }
    return this.adb.runRaw(['-s', serial, 'shell', `rm -rf ${quoteRemoteShellArg(normalized)}`], 30000);
  }

  async createRemoteDirectory(serial: string, remotePath: string): Promise<AdbCommandResult> {
    if (!isValidSerial(serial)) throw new Error('Invalid device serial.');
    if (!isValidRemotePath(remotePath)) throw new Error('Invalid remote path.');
    if (!/^\/(sdcard|storage\/emulated\/0)\/.+/.test(remotePath)) {
      throw new Error('Folders can only be created inside user storage.');
    }
    return this.adb.runRaw(['-s', serial, 'shell', `mkdir -p ${quoteRemoteShellArg(remotePath)}`], 10000);
  }

  // ---------------- App Backup / Restore ----------------

  async getApkPaths(serial: string, packageName: string): Promise<string[]> {
    if (!isValidSerial(serial)) throw new Error('Invalid device serial.');
    if (!isValidPackageName(packageName)) throw new Error('Invalid package name.');
    const res = await this.adb.runRaw(['-s', serial, 'shell', 'pm', 'path', packageName], 10000);
    if (!res.success) throw new Error(res.stderr || 'Package not found.');
    return res.stdout
      .split(/\r?\n/)
      .map((l) => l.replace(/^package:/, '').trim())
      .filter((p) => p.endsWith('.apk'));
  }

  async backupApp(serial: string, packageName: string, backupRoot: string): Promise<AppBackupResult> {
    const apkPaths = await this.getApkPaths(serial, packageName);
    if (apkPaths.length === 0) throw new Error('No APK files found for this package.');

    const info = await this.adb.runRaw(
      ['-s', serial, 'shell', 'dumpsys', 'package', packageName],
      10000
    );
    const versionMatch = info.stdout.match(/versionName=([^\s]+)/);
    const versionName = versionMatch ? versionMatch[1] : 'unknown';

    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupDir = path.join(backupRoot, 'app-backups', `${packageName}_${versionName}_${stamp}`);
    fs.mkdirSync(backupDir, { recursive: true });

    const files: string[] = [];
    for (const remote of apkPaths) {
      const local = path.join(backupDir, path.posix.basename(remote));
      const res = await this.adb.runRaw(['-s', serial, 'pull', remote, local], 300000);
      if (!res.success) throw new Error(`Failed to pull ${remote}: ${res.stderr}`);
      files.push(local);
    }

    fs.writeFileSync(
      path.join(backupDir, 'gsmart-backup.json'),
      JSON.stringify(
        { packageName, versionName, apkCount: files.length, createdAt: new Date().toISOString() },
        null,
        2
      )
    );

    return { packageName, backupDir, files, versionName };
  }

  /** Restores a backup folder (single or split APKs) using install / install-multiple. */
  async restoreApp(serial: string, backupDir: string): Promise<AdbCommandResult> {
    if (!isValidSerial(serial)) throw new Error('Invalid device serial.');
    if (!backupDir || !fs.existsSync(backupDir) || !fs.statSync(backupDir).isDirectory()) {
      throw new Error('Backup folder does not exist.');
    }
    const apks = fs
      .readdirSync(backupDir)
      .filter((f) => f.toLowerCase().endsWith('.apk'))
      .map((f) => path.join(backupDir, f))
      .filter(isExistingLocalFile);
    if (apks.length === 0) throw new Error('No .apk files found in the selected backup folder.');

    // base.apk must come first for install-multiple
    apks.sort((a, b) => (path.basename(a) === 'base.apk' ? -1 : path.basename(b) === 'base.apk' ? 1 : 0));
    const args =
      apks.length === 1
        ? ['-s', serial, 'install', '-r', apks[0]]
        : ['-s', serial, 'install-multiple', '-r', ...apks];
    return this.adb.runRaw(args, 300000);
  }

  // ---------------- Wireless ADB ----------------

  async pair(hostPort: string, code: string): Promise<AdbCommandResult> {
    if (!isValidHostPort(hostPort)) throw new Error('Invalid pairing address. Use IP:PORT (e.g. 192.168.1.20:37099).');
    if (!isValidPairingCode(code)) throw new Error('Pairing code must be 6 digits.');
    return this.adb.runRaw(['pair', hostPort.trim(), code.trim()], 20000);
  }

  async connect(hostPort: string): Promise<AdbCommandResult> {
    if (!isValidHostPort(hostPort)) throw new Error('Invalid address. Use IP:PORT (e.g. 192.168.1.20:5555).');
    const res = await this.adb.runRaw(['connect', hostPort.trim()], 15000);
    // adb connect exits 0 even on failure; detect from output.
    if (/failed|unable|cannot|refused/i.test(res.stdout)) {
      return { ...res, success: false, stderr: res.stdout };
    }
    return res;
  }

  async disconnect(hostPort?: string): Promise<AdbCommandResult> {
    if (hostPort && !isValidHostPort(hostPort)) throw new Error('Invalid address.');
    return this.adb.runRaw(hostPort ? ['disconnect', hostPort.trim()] : ['disconnect'], 10000);
  }

  /** Switches a USB-connected device to TCP/IP mode on the given port (legacy wireless ADB). */
  async enableTcpip(serial: string, port = 5555): Promise<{ result: AdbCommandResult; deviceIp: string | null }> {
    if (!isValidSerial(serial)) throw new Error('Invalid device serial.');
    if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Port must be 1024-65535.');

    const ipRes = await this.adb.runRaw(['-s', serial, 'shell', 'ip', '-f', 'inet', 'addr', 'show', 'wlan0'], 8000);
    const ipMatch = ipRes.stdout.match(/inet\s+(\d+\.\d+\.\d+\.\d+)/);
    const result = await this.adb.runRaw(['-s', serial, 'tcpip', String(port)], 10000);
    return { result, deviceIp: ipMatch ? ipMatch[1] : null };
  }
}
