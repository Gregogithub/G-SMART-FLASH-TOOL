import { execFile, spawn, ChildProcess } from 'child_process';
import { promisify } from 'util';
import type {
  AdbCommandResult,
  ConnectedDevice,
  FastbootLivePartition,
  FastbootVars,
  FlashProgressEvent,
  SlotStatusInfo,
} from '../../shared/types';
import {
  isExistingLocalFile,
  isValidPartitionName,
  isValidSerial,
  maskSerial,
  PROTECTED_IDENTITY_PARTITIONS,
} from '../security';

const execFileAsync = promisify(execFile);

export class FastbootService {
  private fastbootPath: string | null = null;
  private activeFlashProcess: ChildProcess | null = null;
  private activeFlashCancellable = false;

  setExecutablePath(exePath: string | null): void {
    this.fastbootPath = exePath;
  }

  private requireFastboot(): string {
    if (!this.fastbootPath) {
      throw new Error('Fastboot executable is not configured or not found. Configure platform-tools in Settings.');
    }
    return this.fastbootPath;
  }

  async runRaw(args: string[], timeoutMs = 15000): Promise<AdbCommandResult> {
    const fb = this.requireFastboot();
    const started = Date.now();
    try {
      const { stdout, stderr } = await execFileAsync(fb, args, {
        timeout: timeoutMs,
        maxBuffer: 8 * 1024 * 1024,
        windowsHide: true,
      });
      return {
        success: true,
        command: `fastboot ${args.join(' ')}`,
        stdout: stdout.trim(),
        stderr: stderr.trim(),
        exitCode: 0,
        durationMs: Date.now() - started,
      };
    } catch (err: unknown) {
      const e = err as { stdout?: string; stderr?: string; code?: number; message?: string };
      return {
        success: false,
        command: `fastboot ${args.join(' ')}`,
        stdout: (e.stdout || '').trim(),
        stderr: (e.stderr || e.message || 'Fastboot command failed').trim(),
        exitCode: typeof e.code === 'number' ? e.code : 1,
        durationMs: Date.now() - started,
      };
    }
  }

  async listDevices(): Promise<ConnectedDevice[]> {
    if (!this.fastbootPath) return [];
    const res = await this.runRaw(['devices'], 6000);
    if (!res.success) return [];

    const lines = res.stdout.split(/\r?\n/);
    const devices: ConnectedDevice[] = [];
    const now = new Date().toISOString();

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;
      const parts = line.split(/\s+/);
      if (parts.length < 2) continue;

      const serial = parts[0];
      const state = parts[1];
      if (!serial) continue;

      const device: ConnectedDevice = {
        serial,
        maskedSerial: maskSerial(serial),
        mode: 'fastboot',
        state,
        manufacturer: 'Fastboot Device',
        brand: 'Fastboot',
        model: 'Detecting...',
        deviceCode: 'Unknown',
        androidVersion: 'Bootloader Mode',
        sdkVersion: 'N/A',
        buildNumber: 'Bootloader Mode',
        securityPatch: 'N/A',
        batteryLevel: null,
        batteryStatus: null,
        chipsetPlatform: 'Unknown',
        cpuAbi: 'Unknown',
        bootloaderUnlocked: null,
        isAuthorized: true,
        isSupported: true,
        compatibilityNotes: [
          'Connected in Fastboot mode. Verify bootloader unlock status before flashing.',
        ],
        firstSeenAt: now,
        lastSeenAt: now,
      };

      try {
        const vars = await this.getVars(serial);
        if (vars.product && vars.product !== 'Unknown') {
          device.model = vars.product;
          device.deviceCode = vars.product;
        }
        if (vars.bootloaderVersion && vars.bootloaderVersion !== 'Unknown') {
          device.buildNumber = vars.bootloaderVersion;
        }
        const unlockedVal = (
          vars.unlocked ||
          vars.raw['is-unlocked'] ||
          vars.raw['device-state'] ||
          vars.raw['oem-unlocked'] ||
          ''
        ).toLowerCase();
        if (unlockedVal === 'yes' || unlockedVal === 'true' || unlockedVal === 'unlocked' || unlockedVal === '1') {
          device.bootloaderUnlocked = true;
        } else if (unlockedVal === 'no' || unlockedVal === 'false' || unlockedVal === 'locked' || unlockedVal === '0') {
          device.bootloaderUnlocked = false;
          device.compatibilityNotes.push(
            'Bootloader is LOCKED. G-SMART FLASH will not bypass bootloader locks or verified boot.'
          );
        }
      } catch {
        // leave defaults if getvar restricted
      }

      devices.push(device);
    }

    return devices;
  }

  async getVars(serial: string): Promise<FastbootVars> {
    if (!isValidSerial(serial)) throw new Error('Invalid Fastboot device serial.');
    const res = await this.runRaw(['-s', serial, 'getvar', 'all'], 8000);
    // Note: fastboot writes getvar output to stderr
    const combined = `${res.stdout}\n${res.stderr}`;
    const raw: Record<string, string> = {};
    for (const line of combined.split(/\r?\n/)) {
      const m = line.match(/^\(bootloader\)\s*([^:]+):\s*(.*)$/i);
      if (m) {
        raw[m[1].trim().toLowerCase()] = m[2].trim();
      }
    }

    return {
      product: raw['product'] || 'Unknown',
      variant: raw['variant'] || 'Unknown',
      bootloaderVersion: raw['version-bootloader'] || 'Unknown',
      basebandVersion: raw['version-baseband'] || 'Unknown',
      serialno: raw['serialno'] || serial,
      secure: raw['secure'] || 'Unknown',
      unlocked: raw['unlocked'] || 'Unknown',
      currentSlot: raw['current-slot'] || 'N/A',
      slotCount: raw['slot-count'] || 'N/A',
      maxDownloadSize: raw['max-download-size'] || 'Unknown',
      raw,
    };
  }

  async reboot(serial: string, target: 'system' | 'bootloader' | 'recovery' | 'fastboot'): Promise<AdbCommandResult> {
    if (!isValidSerial(serial)) throw new Error('Invalid Fastboot device serial.');
    const args =
      target === 'system'
        ? ['-s', serial, 'reboot']
        : target === 'bootloader'
          ? ['-s', serial, 'reboot-bootloader']
          : target === 'fastboot'
            ? ['-s', serial, 'reboot', 'fastboot']
            : ['-s', serial, 'reboot', 'recovery'];
    return this.runRaw(args, 15000);
  }

  async getSlotInfo(serial: string): Promise<SlotStatusInfo> {
    const vars = await this.getVars(serial);
    const slotCount = vars.slotCount || vars.raw['slot-count'] || '0';
    const currentSlot = vars.currentSlot || vars.raw['current-slot'] || 'N/A';
    return {
      currentSlot,
      slotCount,
      slotASuccessful: vars.raw['slot-successful:a'] || 'Unknown',
      slotBSuccessful: vars.raw['slot-successful:b'] || 'Unknown',
      slotAUnbootable: vars.raw['slot-unbootable:a'] || 'Unknown',
      slotBUnbootable: vars.raw['slot-unbootable:b'] || 'Unknown',
      isABDevice: Number(slotCount) >= 2 || currentSlot === 'a' || currentSlot === 'b',
    };
  }

  /**
   * Dynamically reads the connected device's actual partitions from `fastboot getvar all`
   * (`partition-type:<name>` and `partition-size:<name>`), excluding protected identity partitions.
   */
  async getLivePartitions(serial: string): Promise<FastbootLivePartition[]> {
    const vars = await this.getVars(serial);
    return parseFastbootPartitionsFromRaw(vars.raw);
  }

  /**
   * Erases a safe wipe partition (e.g. cache, userdata, metadata) when explicitly confirmed by user.
   */
  async erasePartition(serial: string, partition: string): Promise<AdbCommandResult> {
    if (!isValidSerial(serial)) throw new Error('Invalid Fastboot device serial.');
    const safeErase = new Set(['cache', 'userdata', 'metadata']);
    const clean = partition.trim().toLowerCase();
    if (!safeErase.has(clean)) {
      throw new Error(`Erase is restricted to safe wipe partitions (${Array.from(safeErase).join(', ')}).`);
    }
    return this.runRaw(['-s', serial, 'erase', clean], 60000);
  }

  async setActiveSlot(serial: string, slot: 'a' | 'b'): Promise<AdbCommandResult> {
    if (!isValidSerial(serial)) throw new Error('Invalid Fastboot device serial.');
    if (slot !== 'a' && slot !== 'b') throw new Error('Active slot must be "a" or "b".');
    return this.runRaw(['-s', serial, '--set-active=' + slot], 15000);
  }

  cancelActiveFlash(): boolean {
    if (this.activeFlashProcess && this.activeFlashCancellable) {
      this.activeFlashProcess.kill();
      this.activeFlashProcess = null;
      return true;
    }
    return false;
  }

  async flashPartition(
    operationId: number,
    serial: string,
    partition: string,
    imagePath: string,
    onProgress: (event: FlashProgressEvent) => void
  ): Promise<{ success: boolean; output: string }> {
    const fb = this.requireFastboot();
    if (!isValidSerial(serial)) throw new Error('Invalid Fastboot device serial.');
    if (!isValidPartitionName(partition)) {
      throw new Error(`Partition "${partition}" is not in the supported partition allowlist.`);
    }
    if (!isExistingLocalFile(imagePath)) {
      throw new Error('Target firmware image file does not exist on disk.');
    }
    if (this.activeFlashProcess) {
      throw new Error('Another flashing operation is already in progress.');
    }

    onProgress({
      operationId,
      stage: 'Preparing Fastboot Flash',
      progress: 10,
      logLine: `Initiating fastboot flash for partition "${partition}" on device ${maskSerial(serial)}...`,
      level: 'info',
      cancellable: true,
    });

    this.activeFlashCancellable = true;

    return new Promise((resolve) => {
      const child = spawn(fb, ['-s', serial, 'flash', partition.toLowerCase(), imagePath], {
        windowsHide: true,
        shell: false,
      });
      this.activeFlashProcess = child;

      let fullOutput = '';
      let currentProgress = 20;

      const handleChunk = (chunk: Buffer) => {
        const text = chunk.toString('utf8');
        fullOutput += text;
        for (const line of text.split(/\r?\n/).filter((l) => l.trim())) {
          const lower = line.toLowerCase();
          let stage = 'Flashing Partition';
          if (lower.includes('sending')) {
            stage = 'Sending Image to Device';
            currentProgress = Math.max(currentProgress, 45);
            this.activeFlashCancellable = true;
          } else if (lower.includes('writing')) {
            // Do NOT allow cancelling during active low-level NAND/UFS write!
            stage = 'Writing Partition (DO NOT DISCONNECT)';
            currentProgress = Math.max(currentProgress, 75);
            this.activeFlashCancellable = false;
          } else if (lower.includes('okay') || lower.includes('finished')) {
            currentProgress = Math.min(95, currentProgress + 10);
          }

          onProgress({
            operationId,
            stage,
            progress: currentProgress,
            logLine: line.trim(),
            level: lower.includes('failed') || lower.includes('error') ? 'error' : 'info',
            cancellable: this.activeFlashCancellable,
          });
        }
      };

      child.stdout.on('data', handleChunk);
      child.stderr.on('data', handleChunk);

      child.on('error', (err) => {
        this.activeFlashProcess = null;
        this.activeFlashCancellable = false;
        onProgress({
          operationId,
          stage: 'Flash Failed',
          progress: 100,
          logLine: `Process error: ${err.message}`,
          level: 'error',
          cancellable: false,
          done: true,
          success: false,
        });
        resolve({ success: false, output: `${fullOutput}\n${err.message}` });
      });

      child.on('close', (code) => {
        this.activeFlashProcess = null;
        this.activeFlashCancellable = false;
        const ok = code === 0;
        onProgress({
          operationId,
          stage: ok ? 'Flash Completed Successfully' : 'Flash Failed',
          progress: 100,
          logLine: ok
            ? `Partition "${partition}" flashed successfully.`
            : `Fastboot exited with code ${code}.`,
          level: ok ? 'success' : 'error',
          cancellable: false,
          done: true,
          success: ok,
        });
        resolve({ success: ok, output: fullOutput });
      });
    });
  }
}

export function parseFastbootPartitionsFromRaw(raw: Record<string, string>): FastbootLivePartition[] {
  const map = new Map<string, { type: string; sizeHex: string }>();
  for (const [k, v] of Object.entries(raw)) {
    const typeMatch = k.match(/^partition-type:(.+)$/i);
    if (typeMatch) {
      const name = typeMatch[1].trim().toLowerCase();
      if (PROTECTED_IDENTITY_PARTITIONS.has(name)) continue;
      const entry = map.get(name) || { type: 'raw', sizeHex: '' };
      entry.type = v.trim() || 'raw';
      map.set(name, entry);
      continue;
    }
    const sizeMatch = k.match(/^partition-size:(.+)$/i);
    if (sizeMatch) {
      const name = sizeMatch[1].trim().toLowerCase();
      if (PROTECTED_IDENTITY_PARTITIONS.has(name)) continue;
      const entry = map.get(name) || { type: 'raw', sizeHex: '' };
      entry.sizeHex = v.trim();
      map.set(name, entry);
    }
  }

  return Array.from(map.entries())
    .map(([name, info]) => {
      let sizeLabel = info.sizeHex || '—';
      const hexClean = info.sizeHex.replace(/^0x/i, '');
      if (/^[0-9a-f]+$/i.test(hexClean)) {
        const bytes = Number(BigInt(`0x${hexClean}`));
        if (Number.isFinite(bytes) && bytes > 0) {
          if (bytes >= 1024 * 1024 * 1024) sizeLabel = `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
          else if (bytes >= 1024 * 1024) sizeLabel = `${(bytes / 1024 / 1024).toFixed(1)} MB`;
          else if (bytes >= 1024) sizeLabel = `${(bytes / 1024).toFixed(1)} KB`;
          else sizeLabel = `${bytes} B`;
        }
      }
      return { name, type: info.type, sizeHex: info.sizeHex, sizeLabel };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}
