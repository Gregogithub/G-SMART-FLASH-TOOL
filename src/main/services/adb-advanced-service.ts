import type {
  AdbCommandResult,
  AdbPortForward,
  DevicePartitionSnapshot,
  DevicePerformanceSnapshot,
  ThermalZoneReading,
} from '../../shared/types';
import { AdbService } from './adb-service';
import { FastbootService } from './fastboot-service';
import { isExistingLocalFile, isValidSerial } from '../security';

export class AdbAdvancedService {
  constructor(
    private adb: AdbService,
    private fastboot: FastbootService
  ) {}

  async getPerformanceSnapshot(serial: string): Promise<DevicePerformanceSnapshot> {
    if (!isValidSerial(serial)) throw new Error('Invalid device serial.');

    const [loadRes, memRes, topRes, thermRes] = await Promise.all([
      this.adb.runRaw(['-s', serial, 'shell', 'cat', '/proc/loadavg'], 5000),
      this.adb.runRaw(['-s', serial, 'shell', 'head', '-n', '5', '/proc/meminfo'], 5000),
      this.adb.runRaw(['-s', serial, 'shell', 'top', '-b', '-n', '1', '-m', '12'], 8000),
      this.adb.runRaw(
        [
          '-s',
          serial,
          'shell',
          'for z in /sys/class/thermal/thermal_zone*; do echo "$z|$(cat $z/type 2>/dev/null)|$(cat $z/temp 2>/dev/null)"; done',
        ],
        6000
      ),
    ]);

    const memTotalMatch = memRes.stdout.match(/MemTotal:\s*(\d+)\s*kB/i);
    const memAvailMatch = memRes.stdout.match(/MemAvailable:\s*(\d+)\s*kB/i);

    const thermalZones: ThermalZoneReading[] = [];
    for (const line of thermRes.stdout.split(/\r?\n/)) {
      const parts = line.split('|');
      if (parts.length === 3 && parts[1].trim() && /^\d+$/.test(parts[2].trim())) {
        const raw = Number(parts[2].trim());
        const tempC = raw > 1000 ? (raw / 1000).toFixed(1) : raw > 100 ? (raw / 10).toFixed(1) : String(raw);
        thermalZones.push({
          zone: parts[0].split('/').pop() || 'zone',
          type: parts[1].trim(),
          tempC: `${tempC} °C`,
        });
      }
    }

    return {
      capturedAt: new Date().toISOString(),
      loadAvg: loadRes.stdout.trim() || 'Unavailable',
      memTotalMb: memTotalMatch ? `${Math.round(Number(memTotalMatch[1]) / 1024)} MB` : 'Unavailable',
      memAvailMb: memAvailMatch ? `${Math.round(Number(memAvailMatch[1]) / 1024)} MB` : 'Unavailable',
      topProcesses: topRes.stdout.trim() || topRes.stderr.trim() || 'Unavailable',
      thermalZones: thermalZones.slice(0, 16),
    };
  }

  async getPartitionSnapshot(serial: string): Promise<DevicePartitionSnapshot> {
    if (!isValidSerial(serial)) throw new Error('Invalid device serial.');

    const [propsRes, partsRes, byNameRes] = await Promise.all([
      this.adb.getDeviceProperties(serial).catch(() => ({} as Record<string, string>)),
      this.adb.runRaw(['-s', serial, 'shell', 'cat', '/proc/partitions'], 5000),
      this.adb.runRaw(['-s', serial, 'shell', 'ls', '-la', '/dev/block/by-name'], 5000),
    ]);

    return {
      slotSuffix: propsRes['ro.boot.slot_suffix'] || 'Single-Slot (Non-A/B)',
      dynamicPartitions: propsRes['ro.boot.dynamic_partitions'] || 'Unknown',
      encryptionState: propsRes['ro.crypto.state'] || 'Unknown',
      encryptionType: propsRes['ro.crypto.type'] || 'Unknown',
      partitionsRaw: partsRes.stdout.trim() || partsRes.stderr.trim() || 'Restricted by SELinux',
      byNameRaw: byNameRes.stdout.trim() || byNameRes.stderr.trim() || 'Restricted by SELinux (requires root/recovery)',
    };
  }

  async listPortForwards(): Promise<AdbPortForward[]> {
    const res = await this.adb.runRaw(['forward', '--list'], 6000);
    if (!res.success || !res.stdout) return [];
    const list: AdbPortForward[] = [];
    for (const line of res.stdout.split(/\r?\n/)) {
      const parts = line.trim().split(/\s+/);
      if (parts.length >= 3) {
        list.push({ serial: parts[0], local: parts[1], remote: parts[2] });
      }
    }
    return list;
  }

  async addPortForward(
    serial: string,
    localPort: number,
    remotePort: number,
    reverse = false
  ): Promise<AdbCommandResult> {
    if (!isValidSerial(serial)) throw new Error('Invalid device serial.');
    if (!Number.isInteger(localPort) || localPort < 1024 || localPort > 65535) {
      throw new Error('Local port must be between 1024 and 65535.');
    }
    if (!Number.isInteger(remotePort) || remotePort < 1 || remotePort > 65535) {
      throw new Error('Remote port must be between 1 and 65535.');
    }
    const verb = reverse ? 'reverse' : 'forward';
    return this.adb.runRaw(['-s', serial, verb, `tcp:${localPort}`, `tcp:${remotePort}`], 8000);
  }

  async removeAllForwards(serial: string): Promise<AdbCommandResult> {
    if (!isValidSerial(serial)) throw new Error('Invalid device serial.');
    return this.adb.runRaw(['-s', serial, 'forward', '--remove-all'], 8000);
  }

  /**
   * Boots a compatible image temporarily in RAM (`fastboot boot <img.img>`) without modifying NAND/UFS partitions.
   */
  async fastbootTemporaryBoot(serial: string, imagePath: string): Promise<AdbCommandResult> {
    if (!isValidSerial(serial)) throw new Error('Invalid Fastboot device serial.');
    if (!isExistingLocalFile(imagePath) || !imagePath.toLowerCase().endsWith('.img')) {
      throw new Error('Selected file must be an existing .img boot/recovery image.');
    }
    return this.fastboot.runRaw(['-s', serial, 'boot', imagePath], 45000);
  }

  /**
   * Executes a safe batch action across multiple connected ADB devices concurrently.
   */
  async runMultiDeviceAction(
    serials: string[],
    action: 'reboot-system' | 'reboot-recovery' | 'reboot-bootloader' | 'reboot-fastboot' | 'battery-check'
  ): Promise<{ serial: string; success: boolean; output: string }[]> {
    const valid = serials.filter(isValidSerial);
    return Promise.all(
      valid.map(async (serial) => {
        try {
          if (action === 'battery-check') {
            const res = await this.adb.runRaw(['-s', serial, 'shell', 'dumpsys', 'battery'], 6000);
            const lvl = res.stdout.match(/level:\s*(\d+)/i)?.[1];
            return {
              serial,
              success: res.success,
              output: lvl ? `Battery ${lvl}%` : res.stderr || 'Checked',
            };
          }
          const targetMap = {
            'reboot-system': 'system',
            'reboot-recovery': 'recovery',
            'reboot-bootloader': 'bootloader',
            'reboot-fastboot': 'fastboot',
          } as const;
          const res = await this.adb.reboot(serial, targetMap[action]);
          return {
            serial,
            success: res.success,
            output: res.success ? `Sent ${action}` : res.stderr || 'Failed',
          };
        } catch (err) {
          return { serial, success: false, output: (err as Error).message };
        }
      })
    );
  }
}
