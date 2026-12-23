import { execFile, spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { promisify } from 'util';
import type {
  AdbCommandResult,
  ConnectedDevice,
  ConnectionMode,
  HardwareSelfTestResult,
} from '../../shared/types';
import {
  getApprovedAdbCommand,
  isExistingLocalFile,
  isValidPackageName,
  isValidRemotePath,
  isValidSerial,
  maskSerial,
} from '../security';

const execFileAsync = promisify(execFile);

export class AdbService {
  private adbPath: string | null = null;

  setExecutablePath(exePath: string | null): void {
    this.adbPath = exePath;
  }

  getExecutablePath(): string | null {
    return this.adbPath;
  }

  private requireAdb(): string {
    if (!this.adbPath) {
      throw new Error('ADB executable is not configured or not found. Configure platform-tools in Settings.');
    }
    return this.adbPath;
  }

  async runRaw(args: string[], timeoutMs = 15000): Promise<AdbCommandResult> {
    const adb = this.requireAdb();
    const started = Date.now();
    try {
      const { stdout, stderr } = await execFileAsync(adb, args, {
        timeout: timeoutMs,
        maxBuffer: 8 * 1024 * 1024,
        windowsHide: true,
      });
      return {
        success: true,
        command: `adb ${args.join(' ')}`,
        stdout: stdout.trim(),
        stderr: stderr.trim(),
        exitCode: 0,
        durationMs: Date.now() - started,
      };
    } catch (err: unknown) {
      const e = err as { stdout?: string; stderr?: string; code?: number; message?: string };
      return {
        success: false,
        command: `adb ${args.join(' ')}`,
        stdout: (e.stdout || '').trim(),
        stderr: (e.stderr || e.message || 'ADB command failed').trim(),
        exitCode: typeof e.code === 'number' ? e.code : 1,
        durationMs: Date.now() - started,
      };
    }
  }

  async listDevices(): Promise<ConnectedDevice[]> {
    if (!this.adbPath) return [];
    const res = await this.runRaw(['devices', '-l'], 8000);
    if (!res.success) return [];

    const lines = res.stdout.split(/\r?\n/).slice(1);
    const devices: ConnectedDevice[] = [];
    const now = new Date().toISOString();

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line || line.startsWith('*')) continue;

      const parts = line.split(/\s+/);
      if (parts.length < 2) continue;

      const serial = parts[0];
      const state = parts[1];
      const meta: Record<string, string> = {};
      for (const token of parts.slice(2)) {
        const [k, v] = token.split(':');
        if (k && v) meta[k] = v;
      }

      let mode: ConnectionMode = 'unknown';
      if (state === 'device') mode = 'adb';
      else if (state === 'recovery') mode = 'recovery';
      else if (state === 'sideload') mode = 'sideload';
      else if (state === 'unauthorized') mode = 'unauthorized';
      else if (state === 'offline') mode = 'offline';

      const device: ConnectedDevice = {
        serial,
        maskedSerial: maskSerial(serial),
        mode,
        state,
        manufacturer: 'Unknown',
        brand: 'Unknown',
        model: meta.model ? meta.model.replace(/_/g, ' ') : 'Unknown',
        deviceCode: meta.device || 'Unknown',
        androidVersion: 'Unavailable',
        sdkVersion: 'Unavailable',
        buildNumber: 'Unavailable',
        securityPatch: 'Unavailable',
        batteryLevel: null,
        batteryStatus: null,
        chipsetPlatform: 'Unknown',
        cpuAbi: 'Unknown',
        bootloaderUnlocked: null,
        isAuthorized: state === 'device' || state === 'recovery' || state === 'sideload',
        isSupported: state === 'device' || state === 'recovery' || state === 'sideload',
        compatibilityNotes: [],
        transportId: meta.transport_id,
        usbProduct: meta.product,
        firstSeenAt: now,
        lastSeenAt: now,
      };

      if (state === 'unauthorized') {
        device.compatibilityNotes.push(
          'USB Debugging is unauthorized. Unlock the device screen and tap "Allow USB debugging".'
        );
      } else if (state === 'offline') {
        device.compatibilityNotes.push(
          'Device is offline. Reconnect the USB cable or toggle USB Debugging in Developer Options.'
        );
      } else if (state === 'device') {
        await this.enrichDeviceProperties(device);
      }

      devices.push(device);
    }

    return devices;
  }

  private async enrichDeviceProperties(device: ConnectedDevice): Promise<void> {
    const propsRes = await this.runRaw(['-s', device.serial, 'shell', 'getprop'], 6000);
    if (propsRes.success && propsRes.stdout) {
      const props = parseGetProp(propsRes.stdout);
      device.manufacturer = props['ro.product.manufacturer'] || props['ro.product.vendor.manufacturer'] || device.manufacturer;
      device.brand = props['ro.product.brand'] || device.brand;
      device.model = props['ro.product.model'] || props['ro.product.vendor.model'] || device.model;
      device.deviceCode = props['ro.product.device'] || props['ro.product.name'] || device.deviceCode;
      device.androidVersion = props['ro.build.version.release'] || device.androidVersion;
      device.sdkVersion = props['ro.build.version.sdk'] || device.sdkVersion;
      device.buildNumber = props['ro.build.display.id'] || props['ro.build.id'] || device.buildNumber;
      device.securityPatch = props['ro.build.version.security_patch'] || device.securityPatch;
      device.chipsetPlatform =
        props['ro.board.platform'] || props['ro.hardware'] || props['ro.mediatek.platform'] || device.chipsetPlatform;
      device.cpuAbi = props['ro.product.cpu.abi'] || device.cpuAbi;

      const flashLocked = props['ro.boot.flash.locked'];
      const verifiedBootState = props['ro.boot.verifiedbootstate'];
      if (flashLocked === '0' || verifiedBootState === 'orange') {
        device.bootloaderUnlocked = true;
      } else if (flashLocked === '1' || verifiedBootState === 'green') {
        device.bootloaderUnlocked = false;
      }

      if (device.manufacturer.toLowerCase().includes('samsung')) {
        device.compatibilityNotes.push(
          'Samsung device detected. Standard Fastboot flashing is not used on retail Samsung devices; use Samsung Services for authorized workflows.'
        );
      }
    }

    const batRes = await this.runRaw(['-s', device.serial, 'shell', 'dumpsys', 'battery'], 5000);
    if (batRes.success && batRes.stdout) {
      const levelMatch = batRes.stdout.match(/level:\s*(\d+)/i);
      if (levelMatch) {
        device.batteryLevel = Number(levelMatch[1]);
      }
      const statusMatch = batRes.stdout.match(/status:\s*(\d+)/i);
      if (statusMatch) {
        const statusMap: Record<string, string> = {
          '1': 'Unknown',
          '2': 'Charging',
          '3': 'Discharging',
          '4': 'Not Charging',
          '5': 'Full',
        };
        device.batteryStatus = statusMap[statusMatch[1]] || 'Unknown';
      }
    }
  }

  async getDeviceProperties(serial: string): Promise<Record<string, string>> {
    if (!isValidSerial(serial)) throw new Error('Invalid device serial.');
    const res = await this.runRaw(['-s', serial, 'shell', 'getprop'], 8000);
    if (!res.success) throw new Error(res.stderr || 'Failed to read device properties.');
    return parseGetProp(res.stdout);
  }

  async reboot(serial: string, target: 'system' | 'recovery' | 'bootloader' | 'fastboot'): Promise<AdbCommandResult> {
    if (!isValidSerial(serial)) throw new Error('Invalid device serial.');
    const args = target === 'system' ? ['-s', serial, 'reboot'] : ['-s', serial, 'reboot', target];
    return this.runRaw(args, 15000);
  }

  async installApk(serial: string, apkPath: string): Promise<AdbCommandResult> {
    if (!isValidSerial(serial)) throw new Error('Invalid device serial.');
    if (!isExistingLocalFile(apkPath) || !apkPath.toLowerCase().endsWith('.apk')) {
      throw new Error('Selected file must be an existing .apk package.');
    }
    return this.runRaw(['-s', serial, 'install', '-r', apkPath], 120000);
  }

  async listPackages(serial: string, thirdPartyOnly = true): Promise<string[]> {
    if (!isValidSerial(serial)) throw new Error('Invalid device serial.');
    const args = thirdPartyOnly
      ? ['-s', serial, 'shell', 'pm', 'list', 'packages', '-3']
      : ['-s', serial, 'shell', 'pm', 'list', 'packages'];
    const res = await this.runRaw(args, 15000);
    if (!res.success) throw new Error(res.stderr || 'Failed to list packages.');
    return res.stdout
      .split(/\r?\n/)
      .map((l) => l.replace(/^package:/, '').trim())
      .filter(Boolean)
      .sort();
  }

  async uninstallPackage(serial: string, packageName: string): Promise<AdbCommandResult> {
    if (!isValidSerial(serial)) throw new Error('Invalid device serial.');
    if (!isValidPackageName(packageName)) {
      throw new Error('Invalid Android package name format.');
    }
    return this.runRaw(['-s', serial, 'uninstall', packageName.trim()], 30000);
  }

  async pushFile(serial: string, localPath: string, remotePath: string): Promise<AdbCommandResult> {
    if (!isValidSerial(serial)) throw new Error('Invalid device serial.');
    if (!isExistingLocalFile(localPath)) throw new Error('Local file does not exist.');
    if (!isValidRemotePath(remotePath)) throw new Error('Invalid remote Android path (must start with /).');
    return this.runRaw(['-s', serial, 'push', localPath, remotePath.trim()], 120000);
  }

  async pullFile(serial: string, remotePath: string, localPath: string): Promise<AdbCommandResult> {
    if (!isValidSerial(serial)) throw new Error('Invalid device serial.');
    if (!isValidRemotePath(remotePath)) throw new Error('Invalid remote Android path (must start with /).');
    if (!localPath || !localPath.trim()) throw new Error('Destination path is required.');
    return this.runRaw(['-s', serial, 'pull', remotePath.trim(), localPath.trim()], 120000);
  }

  async runApprovedCommand(serial: string, commandId: string): Promise<AdbCommandResult> {
    if (!isValidSerial(serial)) throw new Error('Invalid device serial.');
    const approved = getApprovedAdbCommand(commandId);
    if (!approved) {
      throw new Error(`Command "${commandId}" is not in the approved ADB command allowlist.`);
    }
    return this.runRaw(['-s', serial, ...approved.args], 20000);
  }

  /**
   * Streams official signed OTA ZIP via `adb sideload` for devices in Stock Recovery sideload mode.
   */
  async sideloadOta(
    serial: string,
    otaZipPath: string,
    onProgress: (ev: { percent: number; line: string; done?: boolean; success?: boolean }) => void
  ): Promise<{ success: boolean; output: string }> {
    const adb = this.requireAdb();
    if (!isValidSerial(serial)) throw new Error('Invalid device serial.');
    if (!isExistingLocalFile(otaZipPath) || !otaZipPath.toLowerCase().endsWith('.zip')) {
      throw new Error('Selected OTA package must be an existing .zip file.');
    }

    onProgress({ percent: 2, line: `Starting ADB Sideload of ${path.basename(otaZipPath)}...` });

    return new Promise((resolve) => {
      const child = spawn(adb, ['-s', serial, 'sideload', otaZipPath], {
        windowsHide: true,
        shell: false,
      });
      let output = '';
      let lastPercent = 2;

      const handle = (chunk: Buffer) => {
        const text = chunk.toString('utf8');
        output += text;
        for (const line of text.split(/[\r\n]+/).filter((l) => l.trim())) {
          const pctMatch = line.match(/(\d{1,3})%/);
          if (pctMatch) {
            lastPercent = Math.min(99, Math.max(lastPercent, Number(pctMatch[1])));
          }
          onProgress({ percent: lastPercent, line: line.trim() });
        }
      };

      child.stdout.on('data', handle);
      child.stderr.on('data', handle);
      child.on('error', (err) => {
        onProgress({ percent: 100, line: `Sideload error: ${err.message}`, done: true, success: false });
        resolve({ success: false, output: `${output}\n${err.message}` });
      });
      child.on('close', (code) => {
        const ok = code === 0;
        onProgress({
          percent: 100,
          line: ok ? 'ADB Sideload completed successfully.' : `ADB Sideload exited with code ${code}.`,
          done: true,
          success: ok,
        });
        resolve({ success: ok, output });
      });
    });
  }

  /**
   * Captures a live PNG screenshot from an authorized ADB device.
   */
  async captureScreenshot(serial: string): Promise<{ dataUrl: string; byteLength: number }> {
    const adb = this.requireAdb();
    if (!isValidSerial(serial)) throw new Error('Invalid device serial.');

    return new Promise((resolve, reject) => {
      const child = spawn(adb, ['-s', serial, 'exec-out', 'screencap', '-p'], {
        windowsHide: true,
        shell: false,
      });
      const chunks: Buffer[] = [];
      let errText = '';

      child.stdout.on('data', (c: Buffer) => chunks.push(c));
      child.stderr.on('data', (c: Buffer) => {
        errText += c.toString('utf8');
      });
      child.on('error', reject);
      child.on('close', (code) => {
        const buf = Buffer.concat(chunks);
        if (code !== 0 || buf.length < 16) {
          reject(new Error(errText.trim() || 'Failed to capture device screenshot.'));
          return;
        }
        resolve({
          dataUrl: `data:image/png;base64,${buf.toString('base64')}`,
          byteLength: buf.length,
        });
      });
    });
  }

  /**
   * Captures filtered logcat output by priority level and optional tag/keyword filter.
   */
  async captureLogcat(
    serial: string,
    options: { level?: 'V' | 'D' | 'I' | 'W' | 'E' | 'F'; lines?: number; filterText?: string }
  ): Promise<AdbCommandResult> {
    if (!isValidSerial(serial)) throw new Error('Invalid device serial.');
    const level = options.level && ['V', 'D', 'I', 'W', 'E', 'F'].includes(options.level) ? options.level : 'W';
    const lines = Math.min(Math.max(Number(options.lines) || 150, 20), 1000);
    const res = await this.runRaw(['-s', serial, 'logcat', '-d', '-t', String(lines), `*:${level}`], 15000);
    if (res.success && options.filterText && options.filterText.trim()) {
      const q = options.filterText.trim().toLowerCase();
      res.stdout = res.stdout
        .split(/\r?\n/)
        .filter((l) => l.toLowerCase().includes(q))
        .join('\n');
    }
    return res;
  }

  /**
   * Generates a full Android bugreport ZIP archive to the chosen output path.
   */
  async captureBugreport(serial: string, outputZipPath: string): Promise<AdbCommandResult> {
    if (!isValidSerial(serial)) throw new Error('Invalid device serial.');
    if (!outputZipPath || !outputZipPath.trim()) throw new Error('Output path is required.');
    return this.runRaw(['-s', serial, 'bugreport', outputZipPath.trim()], 180000);
  }

  /**
   * Pre-Flash User Data Backup Assistant: pulls selected media/document folders into a timestamped backup folder.
   */
  async backupUserData(
    serial: string,
    backupRootDir: string,
    folders: string[]
  ): Promise<{ backupPath: string; results: { folder: string; success: boolean; detail: string }[] }> {
    if (!isValidSerial(serial)) throw new Error('Invalid device serial.');
    const allowedFolders = new Set([
      '/sdcard/DCIM',
      '/sdcard/Documents',
      '/sdcard/Download',
      '/sdcard/Pictures',
      '/sdcard/Music',
    ]);
    const validFolders = folders.filter((f) => allowedFolders.has(f));
    if (validFolders.length === 0) {
      throw new Error('Select at least one valid user folder to back up.');
    }

    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const targetRoot = path.join(backupRootDir, `backup-${maskSerial(serial).replace(/[^A-Za-z0-9_-]/g, '')}-${stamp}`);
    fs.mkdirSync(targetRoot, { recursive: true });

    const results: { folder: string; success: boolean; detail: string }[] = [];
    for (const remoteFolder of validFolders) {
      const subDir = path.join(targetRoot, path.basename(remoteFolder));
      fs.mkdirSync(subDir, { recursive: true });
      const res = await this.runRaw(['-s', serial, 'pull', remoteFolder, subDir], 180000);
      results.push({
        folder: remoteFolder,
        success: res.success,
        detail: res.success ? res.stdout || 'Backed up successfully' : res.stderr || 'Skipped / Not found',
      });
    }

    return { backupPath: targetRoot, results };
  }

  /**
   * Authorized Debloater / Package Freeze: safely disables or re-enables a user-selected package for user 0.
   */
  async setPackageState(serial: string, packageName: string, enabled: boolean): Promise<AdbCommandResult> {
    if (!isValidSerial(serial)) throw new Error('Invalid device serial.');
    if (!isValidPackageName(packageName)) throw new Error('Invalid Android package name format.');
    const args = enabled
      ? ['-s', serial, 'shell', 'pm', 'enable', packageName.trim()]
      : ['-s', serial, 'shell', 'pm', 'disable-user', '--user', '0', packageName.trim()];
    return this.runRaw(args, 15000);
  }

  async listDisabledPackages(serial: string): Promise<string[]> {
    if (!isValidSerial(serial)) throw new Error('Invalid device serial.');
    const res = await this.runRaw(['-s', serial, 'shell', 'pm', 'list', 'packages', '-d'], 15000);
    if (!res.success) throw new Error(res.stderr || 'Failed to list disabled packages.');
    return res.stdout
      .split(/\r?\n/)
      .map((l) => l.replace(/^package:/, '').trim())
      .filter(Boolean)
      .sort();
  }

  /**
   * Runs a non-destructive Hardware & Sensor Self-Test via authorized ADB dumpsys queries.
   */
  async runHardwareSelfTest(serial: string): Promise<HardwareSelfTestResult> {
    if (!isValidSerial(serial)) throw new Error('Invalid device serial.');

    const [batRes, wmSizeRes, wmDensityRes, wifiRes, memRes, dfRes, sensorRes] = await Promise.all([
      this.runRaw(['-s', serial, 'shell', 'dumpsys', 'battery'], 6000),
      this.runRaw(['-s', serial, 'shell', 'wm', 'size'], 5000),
      this.runRaw(['-s', serial, 'shell', 'wm', 'density'], 5000),
      this.runRaw(['-s', serial, 'shell', 'dumpsys', 'wifi'], 6000),
      this.runRaw(['-s', serial, 'shell', 'head', '-n', '3', '/proc/meminfo'], 5000),
      this.runRaw(['-s', serial, 'shell', 'df', '-h', '/data'], 5000),
      this.runRaw(['-s', serial, 'shell', 'dumpsys', 'sensorservice'], 7000),
    ]);

    const tempMatch = batRes.stdout.match(/temperature:\s*(\d+)/i);
    const voltMatch = batRes.stdout.match(/voltage:\s*(\d+)/i);
    const healthMatch = batRes.stdout.match(/health:\s*(\d+)/i);
    const levelMatch = batRes.stdout.match(/level:\s*(\d+)/i);
    const healthMap: Record<string, string> = {
      '2': 'Good',
      '3': 'Overheat',
      '4': 'Dead',
      '5': 'Over Voltage',
      '6': 'Unspecified Failure',
      '7': 'Cold',
    };

    const wifiEnabledMatch = wifiRes.stdout.match(/Wi-Fi is\s+(\w+)/i);
    const sensorLines = sensorRes.stdout
      .split(/\r?\n/)
      .filter((l) => l.includes('|') && !l.trim().startsWith('Sensor List'))
      .map((l) => l.split('|')[0].trim())
      .filter((s) => s.length > 2 && s.length < 80);

    const uniqueSensors = Array.from(new Set(sensorLines));

    return {
      capturedAt: new Date().toISOString(),
      batteryTempC: tempMatch ? `${(Number(tempMatch[1]) / 10).toFixed(1)} °C` : 'Unavailable',
      batteryVoltageMv: voltMatch ? `${voltMatch[1]} mV` : 'Unavailable',
      batteryHealth: healthMatch ? healthMap[healthMatch[1]] || `Code ${healthMatch[1]}` : 'Unavailable',
      batteryLevel: levelMatch ? `${levelMatch[1]}%` : 'Unavailable',
      displaySize: wmSizeRes.stdout.replace(/\r?\n/g, ' ').trim() || 'Unavailable',
      displayDensity: wmDensityRes.stdout.replace(/\r?\n/g, ' ').trim() || 'Unavailable',
      wifiState: wifiEnabledMatch ? wifiEnabledMatch[1] : 'Checked',
      ramSummary: memRes.stdout.replace(/\r?\n/g, ' | ').trim() || 'Unavailable',
      storageSummary: dfRes.stdout.split(/\r?\n/).slice(1).join(' ').trim() || 'Unavailable',
      sensorsCount: uniqueSensors.length,
      sensorsSample: uniqueSensors.slice(0, 12),
    };
  }
}

export function parseGetProp(output: string): Record<string, string> {
  const result: Record<string, string> = {};
  const regex = /^\[([^\]]+)\]:\s*\[([^\]]*)\]$/;
  for (const line of output.split(/\r?\n/)) {
    const match = line.trim().match(regex);
    if (match) {
      result[match[1]] = match[2];
    }
  }
  return result;
}
